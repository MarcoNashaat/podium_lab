"""Download F1DB and turn it into the small JSON/CSV files the website reads.

Uses only the Python standard library.

    python pipeline/build_data.py                      # download the latest release
    python pipeline/build_data.py --input f1db.json    # use a local file (.json or .zip)
"""
import argparse
import csv
import io
import json
import sys
import urllib.request
import zipfile
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path

URL = "https://github.com/f1db/f1db/releases/latest/download/f1db-json-single.zip"
ROOT = Path(__file__).resolve().parents[1]


def load(path=None):
    """Return the F1DB database as a dict."""
    if path and not str(path).endswith(".zip"):
        return json.loads(Path(path).read_text(encoding="utf-8"))
    if path:
        raw = Path(path).read_bytes()
    else:
        req = urllib.request.Request(URL, headers={"User-Agent": "podium-lab-pipeline"})
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = [n for n in zf.namelist()
                 if n.endswith(".json") and not n.endswith(".schema.json")]
        if len(names) != 1:
            raise ValueError(f"Expected one data file in the zip, found: {names}")
        return json.loads(zf.read(names[0]))


def by_id(rows):
    return {r["id"]: r for r in rows}


def results(race):
    return race.get("raceResults") or []


def completed(races):
    return sorted((r for r in races if results(r)), key=lambda r: (r["date"], r["id"]))


def find_next(races, today):
    upcoming = [r for r in races if not results(r) and r["date"] >= today]
    return min(upcoming, key=lambda r: r["date"], default=None)


def standings(race, key, id_field, names, limit=10):
    rows = sorted(race.get(key) or [], key=lambda s: s["positionDisplayOrder"])
    return [{"position": s.get("positionText"),
             "name": names.get(s[id_field], {}).get("name", s[id_field]),
             "points": s["points"]} for s in rows[:limit]]


def circuit_history(done, circuit_id, drivers, teams, last=10):
    """Stats over the most recent `last` races held at this circuit."""
    held = [r for r in done if r["circuitId"] == circuit_id][-last:]
    winners, grids, podium_grids = [], [], []
    for race in reversed(held):
        for res in results(race):
            pos, grid = res.get("positionNumber"), res.get("gridPositionNumber")
            if pos is None or pos > 3:
                continue
            if grid is not None:
                podium_grids.append(grid)
            if pos == 1:
                winners.append({
                    "year": race["year"],
                    "driver": drivers.get(res["driverId"], {}).get("name", res["driverId"]),
                    "team": teams.get(res["constructorId"], {}).get("name", res["constructorId"]),
                    "grid": grid})
                if grid is not None:
                    grids.append(grid)

    def share(values, test):
        return round(100 * sum(map(test, values)) / len(values), 1) if values else None

    most = Counter(w["driver"] for w in winners).most_common(1)
    return {
        "races": len(held),
        "winFromPolePct": share(grids, lambda g: g == 1),
        "podiumFromTop3GridPct": share(podium_grids, lambda g: g <= 3),
        "averageWinnerGrid": round(sum(grids) / len(grids), 1) if grids else None,
        "mostWins": {"driver": most[0][0], "wins": most[0][1]} if most else None,
        "winners": winners,
    }


def recent_form(done, drivers, teams, window=5, limit=10):
    """Points (race + sprint) and podiums over the last `window` races."""
    table = {}
    for race in done[-window:]:
        for key in ("raceResults", "sprintRaceResults"):
            for res in race.get(key) or []:
                row = table.setdefault(res["driverId"], {"points": 0, "podiums": 0})
                row["points"] += res.get("points") or 0
                row["team"] = teams.get(res["constructorId"], {}).get("name", res["constructorId"])
                if key == "raceResults" and (res.get("positionNumber") or 99) <= 3:
                    row["podiums"] += 1
    ranked = sorted(table.items(), key=lambda kv: (-kv[1]["points"], -kv[1]["podiums"], kv[0]))
    return [{"driver": drivers.get(d, {}).get("name", d), **v} for d, v in ranked[:limit]]


def model_rows(done, since=2014):
    """One row per driver per race. Every feature uses only earlier races
    (plus the starting grid), so the model cannot peek at the result."""
    driver_hist, team_hist, track_hist = {}, {}, {}

    def avg(values):
        return round(sum(values) / len(values), 3) if values else ""

    for race in done:
        for res in results(race):
            d, t = res["driverId"], res["constructorId"]
            if race["year"] >= since:
                yield {
                    "race_id": race["id"], "year": race["year"], "round": race["round"],
                    "date": race["date"], "circuit_id": race["circuitId"],
                    "driver_id": d, "constructor_id": t,
                    "grid": res.get("gridPositionNumber") or "",
                    "driver_avg_points_last5": avg(driver_hist.get(d, [])[-5:]),
                    "team_avg_points_last5": avg(team_hist.get(t, [])[-5:]),
                    "driver_podium_rate_at_circuit": avg(track_hist.get((d, race["circuitId"]), [])),
                    "podium": int((res.get("positionNumber") or 99) <= 3),
                }
        # Update history only after the whole race has been emitted.
        team_points = Counter()
        for res in results(race):
            d, t = res["driverId"], res["constructorId"]
            points = res.get("points") or 0
            driver_hist.setdefault(d, []).append(points)
            team_points[t] += points
            track_hist.setdefault((d, race["circuitId"]), []).append(
                int((res.get("positionNumber") or 99) <= 3))
        for t, points in team_points.items():
            team_hist.setdefault(t, []).append(points)


def build_summary(db, today):
    drivers, teams = by_id(db["drivers"]), by_id(db["constructors"])
    circuits, gps = by_id(db["circuits"]), by_id(db["grandsPrix"])
    countries = by_id(db.get("countries", []))
    done = completed(db["races"])
    if not done:
        raise ValueError("No completed races found: the data format may have changed.")
    latest = done[-1]
    race = find_next(db["races"], today)

    summary = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "lastCompletedRace": {
            "name": gps.get(latest["grandPrixId"], {}).get("fullName", latest["grandPrixId"]),
            "date": latest["date"]},
        "nextRace": None,
        "circuitHistory": None,
        "driverStandings": standings(latest, "driverStandings", "driverId", drivers),
        "constructorStandings": standings(latest, "constructorStandings", "constructorId", teams),
        "recentForm": recent_form(done, drivers, teams),
    }
    if race:
        circuit = circuits.get(race["circuitId"], {})
        summary["nextRace"] = {
            "name": gps.get(race["grandPrixId"], {}).get("fullName", race["grandPrixId"]),
            "year": race["year"], "round": race["round"],
            "date": race["date"], "time": race.get("time"),
            "sprintDate": race.get("sprintRaceDate"),
            "qualifyingDate": race.get("qualifyingDate"),
            "circuit": {
                "name": circuit.get("fullName", race["circuitId"]),
                "place": circuit.get("placeName"),
                "country": countries.get(circuit.get("countryId"), {}).get("name"),
                "lengthKm": race.get("courseLength"),
                "turns": race.get("turns"),
                "laps": race.get("scheduledLaps") or race.get("laps"),
            },
        }
        summary["circuitHistory"] = circuit_history(done, race["circuitId"], drivers, teams)
    return summary, done


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--input", help="local f1db .json or .zip instead of downloading")
    ap.add_argument("--out", default=ROOT / "site" / "data", type=Path)
    ap.add_argument("--dataset", default=ROOT / "build" / "model_dataset.csv", type=Path)
    ap.add_argument("--today", default=date.today().isoformat())
    args = ap.parse_args(argv)

    summary, done = build_summary(load(args.input), args.today)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    rows = list(model_rows(done))
    if rows:
        args.dataset.parent.mkdir(parents=True, exist_ok=True)
        with args.dataset.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)

    nxt = summary["nextRace"]
    print(f"Latest result: {summary['lastCompletedRace']['name']} ({summary['lastCompletedRace']['date']})")
    print(f"Next race: {nxt['name']} ({nxt['date']})" if nxt else "Next race: none listed yet")
    print(f"Model dataset rows: {len(rows)}")


if __name__ == "__main__":
    sys.exit(main())
