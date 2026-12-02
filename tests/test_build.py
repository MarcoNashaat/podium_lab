import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "pipeline"), str(ROOT / "tests")]
import build_data as bd  # noqa: E402
from sample import DB    # noqa: E402


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.summary, self.done = bd.build_summary(DB, "2026-12-03")

    def test_next_race(self):
        self.assertEqual(self.summary["nextRace"]["date"], "2026-12-06")
        self.assertIsNone(bd.build_summary(DB, "2027-01-01")[0]["nextRace"])

    def test_circuit_history(self):
        h = self.summary["circuitHistory"]
        self.assertEqual(h["races"], 2)
        self.assertEqual(h["winFromPolePct"], 50.0)
        self.assertEqual(h["averageWinnerGrid"], 2.0)
        self.assertEqual(h["podiumFromTop3GridPct"], 83.3)

    def test_recent_form(self):
        top = self.summary["recentForm"][0]
        self.assertEqual((top["points"], top["podiums"]), (43, 2))

    def test_features_do_not_leak(self):
        rows = list(bd.model_rows(self.done))
        self.assertTrue(all(r["driver_avg_points_last5"] == "" for r in rows if r["race_id"] == 1))
        second = next(r for r in rows if r["race_id"] == 2 and r["driver_id"] == "d1")
        self.assertEqual(second["driver_avg_points_last5"], 25)
        self.assertEqual(second["team_avg_points_last5"], 43)

    def test_end_to_end_from_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            with zipfile.ZipFile(tmp / "db.zip", "w") as zf:
                zf.writestr("f1db.json", json.dumps(DB))
            bd.main(["--input", str(tmp / "db.zip"), "--out", str(tmp / "out"),
                     "--dataset", str(tmp / "m.csv"), "--today", "2026-12-03"])
            self.assertTrue((tmp / "out" / "summary.json").exists())
            self.assertEqual(len((tmp / "m.csv").read_text().splitlines()), 9)


if __name__ == "__main__":
    unittest.main()
