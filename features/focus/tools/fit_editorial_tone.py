"""Recompute genre ranges from the credited JPEG thumbnails using Pillow and NumPy.

Usage: python tools/fit_editorial_tone.py app/src/main/assets/licenses/photo-study.tsv thumbnail-cache
Files in the cache are named <sample>.jpg. Missing files are fetched from the manifest.
Train and test creators are disjoint within each genre. SHA-256 detects changed thumbnails.
"""
import csv
import hashlib
import io
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image


def measurements(data):
    with Image.open(io.BytesIO(data)) as source:
        image = Image.new("RGB", (64, 64))
        image.paste(source.convert("RGB").resize(image.size, Image.Resampling.BOX))
    rgb = np.asarray(image, dtype=np.int32)
    light = (54 * rgb[:, :, 0] + 183 * rgb[:, :, 1] + 19 * rgb[:, :, 2] + 128) >> 8
    chroma = np.ptp(rgb, axis=2)
    return np.array([light.mean(), chroma.mean()])


def sample(row, cache):
    path = cache / (row["sample"] + ".jpg")
    if not path.exists():
        req = urllib.request.Request(row["thumbnail"], headers={"User-Agent": "OjjudaFocusPhotoStudy/1.0 (https://ojjuda.kr)"})
        with urllib.request.urlopen(req, timeout=30) as response:
            payload = response.read(2_000_000)
        if hashlib.sha256(payload).hexdigest() != row["sha256"]:
            raise ValueError("Changed thumbnail: " + row["title"])
        path.write_bytes(payload)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError("Unexpected image: " + row["title"])
    return measurements(data)


def fit(rows, cache):
    by_genre = defaultdict(list)
    for row in rows:
        by_genre[row["genre"]].append((row, sample(row, cache)))
    for genre, examples in by_genre.items():
        training = defaultdict(list)
        test_creators = set()
        test = []
        for row, value in examples:
            if row["split"] == "train":
                training[row["author"]].append(value)
            else:
                test_creators.add(row["author"])
                test.append(value)
        assert not (test_creators & training.keys())
        # Each creator receives one vote, regardless of the number of photos submitted.
        votes = np.stack([np.median(values, axis=0) for values in training.values()])
        limits = np.rint(np.quantile(votes, [.2, .8], axis=0)).astype(int)
        print(genre, "train", sum(map(len, training.values())), "holdout", len(test),
              "light", limits[:, 0].tolist(), "chroma", limits[:, 1].tolist())
        yield genre, limits, np.stack(test)


if __name__ == "__main__":
    cache = Path(sys.argv[2])
    cache.mkdir(parents=True, exist_ok=True)
    with open(sys.argv[1], encoding="utf-8") as manifest:
        list(fit(csv.DictReader(manifest, delimiter="\t", quoting=csv.QUOTE_NONE), cache))
