"""Train the podium model and write site/data/predictions.json.

    python pipeline/predict.py                      # download the latest F1DB release
    python pipeline/predict.py --input f1db.json    # use a local file

"early" uses form and circuit history. "grid" also uses the starting grid, taken
from pipeline/manual_grid.json or from F1DB when it is available.
"""
import argparse
import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import build_data as bd

FORM = ["driver_avg_points_last5", "team_avg_points_last5", "driver_podium_rate_at_circuit"]
FEATURES = {"early": FORM, "grid": ["grid"] + FORM}
NO_GRID = 22  # pit-lane starts and unknown slots count as the back of the field


def matrix(rows, version):
    return [[float(r[f]) if r[f] != "" else (NO_GRID if f == "grid" else 0.0)
             for f in FEATURES[version]] for r in rows]


def train(rows, version):
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
    model.fit(matrix(rows, version), [r["podium"] for r in rows])
    return model


def rank(model, rows, version):
    """Return (probability, row) pairs, most likely first."""
    probs = model.predict_proba(matrix(rows, version))[:, 1]
    return sorted(zip(probs.tolist(), rows), key=lambda p: (-p[0], p[1]["driver_id"]))


def actual_podium(race):
    return {r["driverId"] for r in bd.results(race) if (r.get("positionNumber") or 99) <= 3}


def championship_top3(previous, entrants):
    table = sorted(previous.get("driverStandings") or [], key=lambda s: s["positionDisplayOrder"])
    return [s["driverId"] for s in table if s["driverId"] in entrants][:3]


def backtest(done, rows, version, seasons=3):
    """For each recent season, train only on earlier seasons and predict it."""
    by_race = {}
    for row in rows:
        by_race.setdefault(row["race_id"], []).append(row)
    previous = {done[i]["id"]: done[i - 1] for i in range(1, len(done))}
    out = []
    for year in sorted({r["year"] for r in rows})[-seasons:]:
        past = [r for r in rows if r["year"] < year]
        if len({r["podium"] for r in past}) < 2:
            continue
        model = train(past, version)
        hits = base_hits = count = 0
        for race in done:
            if race["year"] != year or race["id"] not in by_race or race["id"] not in previous:
                continue
            field = by_race[race["id"]]
            truth = actual_podium(race)
            picks = [r["driver_id"] for _, r in rank(model, field, version)[:3]]
            if version == "grid":
                base = [r["driver_id"] for r in field if r["grid"] != "" and r["grid"] <= 3]
            else:
                base = championship_top3(previous[race["id"]], {r["driver_id"] for r in field})
            hits += len(truth & set(picks))
            base_hits += len(truth & set(base))
            count += 1
        if count:
            out.append({"season": year, "races": count,
                        "modelHitsPerRace": round(hits / count, 2),
                        "baselineHitsPerRace": round(base_hits / count, 2)})
    return out


def manual_grid(path, race_date):
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    return data.get("grid", []) if data.get("date") == race_date else []


def line_up(race, done, grid_ids):
    """Who is expected to start, and from which slot if known."""
    latest = {r["driverId"]: r["constructorId"] for r in bd.results(done[-1])}
    if grid_ids:
        unknown = [d for d in grid_ids if d not in latest]
        if unknown or len(set(grid_ids)) != len(grid_ids):
            raise ValueError(f"manual_grid.json has unknown or repeated drivers: {unknown}. "
                             f"Valid ids: {sorted(latest)}")
        slots = {d: i for i, d in enumerate(grid_ids, 1)}
        return [{"driverId": d, "constructorId": t, "gridPositionNumber": slots.get(d)}
                for d, t in latest.items()], "manual grid"
    official = race.get("startingGridPositions") or []
    if official:
        return [{"driverId": g["driverId"], "constructorId": g["constructorId"],
                 "gridPositionNumber": g.get("positionNumber")} for g in official], "F1DB grid"
    return [{"driverId": d, "constructorId": t, "gridPositionNumber": None}
            for d, t in latest.items()], None


def update_history(history, db_races, entry, today):
    """Keep the last prediction made before race day, then score finished races."""
    if entry and today < entry["date"]:
        history = [h for h in history
                   if (h["date"], h["version"]) != (entry["date"], entry["version"])]
        history.append(entry)
    finished = {r["date"]: r for r in db_races if bd.results(r)}
    for h in history:
        if h["date"] in finished:
            truth = actual_podium(finished[h["date"]])
            h["hits"] = len(truth & set(h["driverIds"]))
            h["baselineHits"] = len(truth & set(h["baselineIds"]))
    return sorted(history, key=lambda h: (h["date"], h["version"]))


def predict(db, today, grid_path):
    done = bd.completed(db["races"])
    rows = list(bd.model_rows(done))
    drivers, teams = bd.by_id(db["drivers"]), bd.by_id(db["constructors"])
    gps = bd.by_id(db["grandsPrix"])
    race = bd.find_next(db["races"], today)
    prediction, entry = None, None
    if race:
        field, grid_source = line_up(race, done, manual_grid(grid_path, race["date"]))
        version = "grid" if grid_source else "early"
        # Features for the upcoming race are built from earlier races only.
        pending = dict(race, raceResults=field)
        upcoming = [r for r in bd.model_rows(done + [pending]) if r["race_id"] == race["id"]]
        ranked = rank(train(rows, version), upcoming, version)
        if version == "grid":
            base = [r["driver_id"] for r in sorted(
                (r for r in upcoming if r["grid"] != ""), key=lambda r: r["grid"])[:3]]
        else:
            base = championship_top3(done[-1], {r["driver_id"] for r in upcoming})

        def name(d):
            return drivers.get(d, {}).get("name", d)

        prediction = {
            "race": gps.get(race["grandPrixId"], {}).get("fullName", race["grandPrixId"]),
            "date": race["date"], "version": version, "gridSource": grid_source,
            "baseline": [name(d) for d in base],
            "drivers": [{
                "driver": name(r["driver_id"]),
                "team": teams.get(r["constructor_id"], {}).get("name", r["constructor_id"]),
                "probability": round(p, 4),
                "grid": r["grid"] or None,
                "formPoints": r["driver_avg_points_last5"] or 0,
                "circuitPodiumRate": r["driver_podium_rate_at_circuit"] or 0,
            } for p, r in ranked[:10]],
        }
        entry = {"race": prediction["race"], "date": race["date"], "version": version,
                 "driverIds": [r["driver_id"] for _, r in ranked[:3]],
                 "drivers": [d["driver"] for d in prediction["drivers"][:3]],
                 "baselineIds": base,
                 "madeAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    output = {"prediction": prediction,
              "backtest": {v: backtest(done, rows, v) for v in FEATURES}}
    return output, entry


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--input")
    ap.add_argument("--out", default=bd.ROOT / "site" / "data", type=Path)
    ap.add_argument("--history", default=bd.ROOT / "history" / "predictions.json", type=Path)
    ap.add_argument("--grid", default=bd.ROOT / "pipeline" / "manual_grid.json", type=Path)
    ap.add_argument("--today", default=date.today().isoformat())
    args = ap.parse_args(argv)

    db = bd.load(args.input)
    output, entry = predict(db, args.today, args.grid)
    history = (json.loads(args.history.read_text(encoding="utf-8"))
               if args.history.exists() else [])
    history = update_history(history, db["races"], entry, args.today)
    args.history.parent.mkdir(parents=True, exist_ok=True)
    args.history.write_text(json.dumps(history, indent=2, ensure_ascii=False) + "\n",
                            encoding="utf-8")
    output["history"] = history
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "predictions.json").write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")

    p = output["prediction"]
    if p:
        print(f"{p['race']} ({p['version']}):",
              ", ".join(f"{d['driver']} {d['probability']:.0%}" for d in p["drivers"][:3]))
        print("Driver ids for manual_grid.json:",
              ", ".join(sorted(r["driverId"] for r in bd.results(bd.completed(db["races"])[-1]))))
    else:
        print("No upcoming race listed, so no prediction.")
    for version, seasons in output["backtest"].items():
        for s in seasons:
            print(f"Backtest {version} {s['season']}: model {s['modelHitsPerRace']} "
                  f"vs baseline {s['baselineHitsPerRace']} hits per race ({s['races']} races)")


if __name__ == "__main__":
    sys.exit(main())
