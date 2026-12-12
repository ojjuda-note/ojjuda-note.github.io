"""Estimate an arm association rejection limit, never a body-shape target.

Run with Python 3.9+ from any directory. Use projected distances from the
unpaired December study. Keep the same three holdouts as refit_portrait_study.
"""
import json
import math
from pathlib import Path
from statistics import quantiles

STUDY = Path(__file__).resolve().parents[1] / "training/portrait-reference-study-20261210.jsonl"
HOLDOUT = {"ref-9860eaa407db9a92", "ref-f7df1eb715ceef10", "ref-2a6573a93127efdb"}


def arm_ratio(row):
    pose = row.get("visible_pose_xy", {})
    if not all(str(i) in pose for i in range(5, 13)):
        return None
    aspect = row["width"] / row["height"]
    points = {int(i): (aspect * x, y) for i, (x, y) in pose.items()}
    span = math.dist(points[5], points[6])
    if not 0.045 <= span <= 0.84:
        return None
    return max(math.dist(points[i], points[i + 2]) for i in range(5, 9)) / span


def fit(rows):
    train, check, seen = [], [], set()
    for row in rows:
        if row["purpose"] != "portrait_reference" or row["paired_edit"] is not False:
            continue
        if "두 사람" in row["framing"] or row["image_sha256"] in seen:
            continue
        seen.add(row["image_sha256"])
        (check if row["id"] in HOLDOUT else train).append(arm_ratio(row))
    usable = [r for r in train if r is not None]
    if len(usable) < 10 or len(check) != len(HOLDOUT):
        raise ValueError("Incomplete study or holdout")
    q1, _, q3 = quantiles(usable, method="inclusive")
    limit = math.ceil(100 * (q3 + 1.5 * (q3 - q1))) / 100
    print(f"Train eligible {len(usable)}/{len(train)}, upper fence {limit:.2f}")
    print(f"Holdout missing or foreshortened {check.count(None)}/{len(check)}, "
          f"within limit {sum(r is not None and r <= limit for r in check)}")
    return limit


if __name__ == "__main__":
    with STUDY.open(encoding="utf-8") as source:
        fit(map(json.loads, source))
