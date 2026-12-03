"""Run the six demo queries once against live MySQL and write snapshot.json,
so the app can fall back to DATA_SOURCE=snapshot if MySQL isn't available
during the demo. Re-run this any time the seed data changes.
"""
import json
from pathlib import Path

from dotenv import load_dotenv

import db
import queries as q

load_dotenv()

OUT_PATH = Path(__file__).parent / "snapshot.json"

JOBS = [
    ("episodes", q.Q2_EPISODES, None, None),
    ("search", q.Q1_SEARCH, q.Q1_SET_SEARCH, ("Hektor",)),
    ("pairs", q.Q3_PAIRS, None, None),
    ("journeys", q.Q4_JOURNEYS, None, None),
    ("iconography", q.Q5_ICONOGRAPHY, None, None),
    ("confidence", q.Q6_CONFIDENCE, None, None),
    ("journeys_map", q.JOURNEYS_MAP_COORDS, None, None),
    ("journeys_place_labels", q.JOURNEYS_PLACE_LABELS, None, None),
]


def main():
    snapshot = {}
    for key, sql, setup_sql, setup_params in JOBS:
        try:
            columns, rows = db.run_live(
                sql, setup_sql=setup_sql, setup_params=setup_params
            )
            snapshot[key] = {"columns": columns, "rows": [list(r) for r in rows]}
            print(f"{key}: {len(rows)} rows")
        except db.QueryFailed as e:
            snapshot[key] = {"error": str(e)}
            print(f"{key}: FAILED ({e})")

    OUT_PATH.write_text(json.dumps(snapshot, indent=2, default=str))
    print(f"\nWrote {OUT_PATH}")


if __name__ == "__main__":
    main()
