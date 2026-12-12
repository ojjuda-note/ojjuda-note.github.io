"""Reproduce the December food study with python tools/fit_food_video.py recording.mp4.

Use only the interior food area and per-frame statistics. Two compositions
move between frames, so they cannot supply pixel-aligned targets.
"""
import hashlib
from pathlib import Path
import subprocess
import sys

import numpy as np

SOURCE = "5aafd482f15ca5b53f08b8789eabd035f4c0052438364a835e3ecdcefa86e3ac"
SCENES = ["tea", "slice", "rolls", "salad", "rice", "house_cake",
          "lunch_boxes", "egg", "strawberries"]
HOLDOUT = {"house_cake", "strawberries"}


def measure(frame):
    light = frame @ [54, 183, 19] / 256
    return light.mean(), np.ptp(frame, axis=2).mean()


def fit(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCE:
        raise ValueError("Expected the original 18-second food recording")
    raw = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-i", str(path), "-vf",
        "fps=10,crop=960:1220:60:625,scale=96:122", "-pix_fmt", "rgb24",
        "-f", "rawvideo", "-"
    ])
    frames = np.frombuffer(raw, np.uint8).reshape(-1, 122, 96, 3).astype(float)
    rows = ["scene\tsplit\tbefore_s\tafter_s\tlight_before\tchroma_before\tlight_after\tchroma_after"]
    training = []
    for index, scene in enumerate(SCENES):
        # Sample the stable middle of each card once, before playback loops.
        start = 6 + 16 * index
        values = (*measure(frames[start]), *measure(frames[start + 8]))
        split = "validation" if scene in HOLDOUT else "train"
        if split == "train":
            training.append(values)
        rows.append(f"{scene}\t{split}\t{start/10:.1f}\t{(start+8)/10:.1f}\t" +
                    "\t".join(f"{value:.2f}" for value in values))
    output = Path(__file__).resolve().parents[1] / "training" / "food-video-20261213.tsv"
    output.write_text("\n".join(rows) + "\n", encoding="utf-8")
    light, chroma, result, _ = np.array(training).T
    print("Median target, median lift, maximum input chroma:",
          round(np.median(result)), round(np.median(result - light)), round(max(chroma)))


if __name__ == "__main__":
    fit(Path(sys.argv[1]))
