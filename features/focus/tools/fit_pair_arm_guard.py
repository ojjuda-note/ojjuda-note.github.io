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


def torso_ratios(row):
    """Projected span, longest arm segment and side imbalance. No inferred joints."""
    pose = row.get("visible_pose_xy", {})
    if not all(str(i) in pose for i in range(5, 13)):
        return None
    aspect = row["width"] / row["height"]
    p = {int(i): (aspect * x, y) for i, (x, y) in pose.items()}
    def middle(i):
        return tuple((a+b)/2 for a,b in zip(p[i], p[i+1]))
    torso = math.dist(middle(5), middle(11))
    sides = [math.dist(p[i], p[i+6]) for i in (5, 6)]
    if not torso or not min(sides):
        return None
    return (math.dist(p[5], p[6])/torso,
            max(math.dist(p[i], p[i+2]) for i in range(5, 9))/torso,
            max(sides)/min(sides))


def torso_limits(train, check):
    # Include foreshortened shoulders even when excluded by arm_ratio(). These
    # fences decide whether to re-measure or veto, never how much to reshape.
    samples = [v for row in train if (v := torso_ratios(row)) is not None]
    if len(samples) < 10:
        raise ValueError("Insufficient complete torsos")
    limits = []
    for i, values in enumerate(zip(*samples)):
        q1, _, q3 = quantiles(values, method="inclusive")
        margin = 1.5 * (q3-q1)
        limits.append((math.floor(100*(q1-margin)) if i == 0 else math.ceil(100*(q3+margin)))/100)
    narrow, arm, imbalance = limits
    validation = [v for row in check if (v := torso_ratios(row)) is not None]
    print(f"Complete torsos {len(samples)}/{len(train)}, narrow below {narrow:.2f}, "
          f"retry arm ceiling {arm:.2f}, side imbalance ceiling {imbalance:.2f}")
    print(f"Narrow training projections {sum(s < narrow for s, _, _ in samples)}, "
          f"complete holdouts {len(validation)}/{len(check)}, "
          f"within side limit {sum(b <= imbalance for _, _, b in validation)}")
    return limits


def fit(rows):
    train, check, seen = [], [], set()
    rows = list(rows)
    reserved = {r["image_sha256"] for r in rows if r["id"] in HOLDOUT}
    for row in rows:
        if row["id"] not in HOLDOUT and row["image_sha256"] in reserved:
            continue
        if row["purpose"] != "portrait_reference" or row["paired_edit"] is not False:
            continue
        if "두 사람" in row["framing"] or row["image_sha256"] in seen:
            continue
        seen.add(row["image_sha256"])
        (check if row["id"] in HOLDOUT else train).append(row)
    usable = [r for row in train if (r := arm_ratio(row)) is not None]
    if len(usable) < 10 or {row["id"] for row in check} != HOLDOUT or len(check) != len(HOLDOUT):
        raise ValueError("Incomplete study or holdout")
    torso_limits(train, check)
    check = list(map(arm_ratio, check))
    q1, _, q3 = quantiles(usable, method="inclusive")
    limit = math.ceil(100 * (q3 + 1.5 * (q3 - q1))) / 100
    print(f"Train eligible {len(usable)}/{len(train)}, upper fence {limit:.2f}")
    print(f"Holdout missing or foreshortened {check.count(None)}/{len(check)}, "
          f"within limit {sum(r is not None and r <= limit for r in check)}")
    return limit


if __name__ == "__main__":
    with STUDY.open(encoding="utf-8") as source:
        fit(map(json.loads, source))
