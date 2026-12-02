import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import predict as pr  # noqa: E402

IDS = [f"d{n}" for n in range(1, 7)]


def synthetic():
    """Random made-up seasons in the F1DB shape. For tests only."""
    rng, races = random.Random(1), []
    for year in (2023, 2024, 2025, 2026):
        for rnd in range(1, 7):
            future = year == 2026 and rnd == 6
            order = sorted(IDS, key=lambda d: int(d[1:]) + rng.uniform(0, 4))
            res = [{"driverId": d, "constructorId": "t" + d[1:], "positionNumber": pos,
                    "gridPositionNumber": pos, "points": 7 - pos} for pos, d in enumerate(order, 1)]
            table = [{"positionDisplayOrder": n, "driverId": d} for n, d in enumerate(IDS, 1)]
            races.append({"id": len(races) + 1, "year": year, "round": rnd,
                          "date": f"{year}-{rnd + 2:02d}-10", "circuitId": f"c{rnd}",
                          "grandPrixId": "gp", "raceResults": None if future else res,
                          "driverStandings": None if future else table})
    return {"races": races, "grandsPrix": [{"id": "gp", "fullName": "Sample Grand Prix"}],
            "drivers": [{"id": d, "name": "Sample " + d} for d in IDS],
            "constructors": [{"id": "t" + d[1:], "name": "Sample team " + d[1:]} for d in IDS]}


class PredictTest(unittest.TestCase):
    def run_main(self, tmp, db, today, grid=None):
        (tmp / "db.json").write_text(json.dumps(db))
        (tmp / "grid.json").write_text(json.dumps(grid or {"date": "", "grid": []}))
        pr.main(["--input", str(tmp / "db.json"), "--out", str(tmp), "--today", today,
                 "--history", str(tmp / "h.json"), "--grid", str(tmp / "grid.json")])
        return json.loads((tmp / "predictions.json").read_text())

    def test_early_grid_and_scoring(self):
        with tempfile.TemporaryDirectory() as t:
            tmp, db = Path(t), synthetic()
            early = self.run_main(tmp, db, "2026-08-01")
            self.assertEqual(early["prediction"]["version"], "early")
            self.assertEqual(len(early["backtest"]["grid"]), 3)
            grid = {"date": "2026-08-10", "grid": IDS}
            updated = self.run_main(tmp, db, "2026-08-09", grid)
            self.assertEqual(updated["prediction"]["version"], "grid")
            self.assertEqual(updated["prediction"]["baseline"], ["Sample d1", "Sample d2", "Sample d3"])
            self.assertEqual(len(updated["history"]), 2)
            # Once results arrive, both published predictions get a score.
            db["races"][-1]["raceResults"] = [
                {"driverId": d, "constructorId": "t" + d[1:], "positionNumber": n,
                 "gridPositionNumber": n, "points": 7 - n} for n, d in enumerate(IDS, 1)]
            final = self.run_main(tmp, db, "2026-08-11")
            self.assertIsNone(final["prediction"])
            self.assertEqual([h["baselineHits"] for h in final["history"]], [3, 3])

    def test_race_day_not_recorded(self):
        with tempfile.TemporaryDirectory() as t:
            self.assertEqual(self.run_main(Path(t), synthetic(), "2026-08-10")["history"], [])

    def test_bad_manual_grid(self):
        with tempfile.TemporaryDirectory() as t, self.assertRaises(ValueError):
            self.run_main(Path(t), synthetic(), "2026-08-01",
                          {"date": "2026-08-10", "grid": ["nobody"]})


if __name__ == "__main__":
    unittest.main()
