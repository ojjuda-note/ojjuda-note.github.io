"""Fit a compact outfit recognizer on the app's frozen TinyCLIP image embeddings.
Usage: python tools/fit_outfit_detector.py app/src/main/assets cached-photo-directory
Reads the licensed photo-study manifest and writes outfit_detector.bin. Only training
photographs participate in fitting centers and rejection thresholds.
"""
import csv
import hashlib
import sys
from collections import Counter
from pathlib import Path
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps


def unit(v):
    return v / np.maximum(1e-8, np.linalg.norm(v, axis=-1, keepdims=True))


def centers(x, weights):
    # Farthest-first initialization, followed by weighted spherical k-means.
    middle = unit(np.average(x, axis=0, weights=weights))
    c = [x[np.argmax(x @ middle)]]
    while len(c) < 3:
        distances = (x @ np.stack(c).T).max(axis=1)
        c.append(x[distances.argmin()])
    c = np.stack(c)
    for _ in range(16):
        groups = (x @ c.T).argmax(axis=1)
        for i in range(3):
            members = groups == i
            if members.any():
                c[i] = unit(np.average(x[members], axis=0, weights=weights[members]))
    return c


def main(assets, cache):
    with (assets / 'licenses/photo-study.tsv').open(encoding='utf-8') as f:
        rows = list(csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(assets / 'scene.onnx'), options, providers=['CPUExecutionProvider'])
    vectors = []
    for row in rows:
        file = cache / (row['sample'] + '.jpg')
        assert hashlib.sha256(file.read_bytes()).hexdigest() == row['sha256']
        with Image.open(file) as im:
            tile = ImageOps.fit(im.convert('RGB'), (224, 224), method=Image.Resampling.BILINEAR)
        pixels = np.asarray(tile, dtype=np.float32) / 255
        norm = (pixels - [.48145466, .4578275, .40821073]) / [.26862954, .26130258, .27577711]
        batch = norm.transpose(2, 0, 1)[None].astype(np.float32)
        vectors.append(unit(session.run(None, {session.get_inputs()[0].name: batch})[0].reshape(-1)))
    vectors = np.stack(vectors)
    categories = ['landscape', 'food', 'apparel']
    labels = np.array([categories.index(row['genre']) for row in rows])
    train = np.array([row['split'] == 'train' for row in rows])
    authors = np.array([r['author'] for r in rows])
    fitted = []
    for i in range(len(categories)):
        mask = train & (labels == i)
        counts = Counter(authors[mask])
        weights = np.array([1 / counts[a] for a in authors[mask]])
        fitted.extend(centers(vectors[mask], weights))
    scores = (vectors @ np.stack(fitted).T).reshape(-1, 3, 3).max(axis=2)
    apparel = scores[:, 2]
    margin = apparel - scores[:, :2].max(axis=1)
    threshold = max(.51, np.quantile(apparel[train & (labels != 2)], .98)+.015)
    lead = max(.055, np.quantile(margin[train & (labels != 2)], .98)+.015)
    with (assets / 'outfit_detector.bin').open('wb') as f:
        np.asarray(fitted, dtype='<f4').tofile(f)
        np.array([threshold, lead], dtype='<f4').tofile(f)
    match = (apparel >= threshold) & (margin >= lead)
    for i, category in enumerate(categories):
        held = (labels == i) & ~train
        print(category, int((held & match).sum()), '/', int(held.sum()), 'matched as outfit')
    print('score threshold', round(threshold, 4), 'margin', round(lead, 4))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
