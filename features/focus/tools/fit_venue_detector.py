"""Fit the small space classifier used on top of the camera's existing TinyCLIP image embedding.

Usage: python tools/fit_venue_detector.py app/src/main/assets CACHE [CACHE ...] --teacher places_fp16.tflite
Supply the credited <sample>.jpg files in the caches. Requires NumPy, Pillow, onnxruntime and ai-edge-litert.
The training set alone determines all weights. The reporter counts abstentions as misses for venue photos.
"""
import argparse
import csv
import hashlib
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

GENRES = ('cafe', 'room', 'lodge', 'other')
PLACES = ((75, 99, 284), (52, 182), (74, 87, 107, 193))
TEACHER_HASH = '8eb6c7ee5ec21be435d6d11f24bd68e13199bb457ff4c01fb07bde213f289d39'


def observations(assets, caches, teacher):
    import onnxruntime as rt
    rt.disable_telemetry_events()
    from ai_edge_litert.interpreter import Interpreter

    if hashlib.sha256(teacher.read_bytes()).hexdigest() != TEACHER_HASH:
        raise ValueError('Unexpected Places365 weights')
    model = Interpreter(model_path=str(teacher), num_threads=2)
    model.allocate_tensors()
    options = rt.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    enc = rt.InferenceSession(str(assets / 'scene.onnx'), options, providers=['CPUExecutionProvider'])
    norms = np.array([[.48145466,.4578275,.40821073], [.26862954,.26130258,.27577711],
                      [.485,.456,.406], [.229,.224,.225]], dtype=np.float32)
    def observe(row):
        filename = row['sample'] + '.jpg'
        path = next(p/filename for p in caches if (p/filename).is_file())
        if hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError(f'Unexpected image {filename}')
        with Image.open(path) as im:
            rgb = np.asarray(ImageOps.fit(im.convert('RGB'), (224,224), method=Image.Resampling.BILINEAR),
                             dtype=np.float32) / 255
        def tensor(i):
            return ((rgb-norms[i])/norms[i+1]).transpose(2,0,1)[None].copy()
        model.set_tensor(model.get_input_details()[0]['index'], tensor(2))
        model.invoke()
        logits = model.get_tensor(model.get_output_details()[0]['index'])[0]
        prob = np.exp(logits-logits.max())
        vec = enc.run(None, {enc.get_inputs()[0].name:tensor(0)})[0].reshape(-1)
        return vec/np.linalg.norm(vec), prob/prob.sum()
    return observe


def fit(assets, observe):
    rows = []
    for manifest in ('photo-study.tsv', 'venue-study.tsv'):
        with (assets/'licenses'/manifest).open(encoding='utf8') as source:
            rows.extend(csv.DictReader(source, delimiter='\t', quoting=csv.QUOTE_NONE))
    # Some older photo-study creators may span genres. Keep every test creator out of training.
    held = {row['author'] for row in rows if row['split'] != 'train'}
    train = np.array([r['split']=='train' and r['author'] not in held for r in rows])
    test = np.array([r['split']!='train' for r in rows])
    cls = np.array([GENRES.index(r['genre']) if r['genre'] in GENRES else 3 for r in rows])
    vectors, soft = [], []
    for row in rows:
        v, prob = observe(row)
        places = [prob[list(ids)].sum() for ids in PLACES]
        vectors.append(v)
        soft.append(places + [max(0, 1-sum(places))])
    x = np.array(vectors, dtype=np.float64)
    targets = .8*np.eye(4)[cls] + .2*np.array(soft)
    frequencies = Counter((cls[i],rows[i]['author']) for i in np.flatnonzero(train))
    weight = np.array([1/max(1,frequencies[c,r['author']]) for c,r in zip(cls,rows)])
    for c in range(4):
        weight[cls==c] *= train.sum()/(4*weight[train & (cls==c)].sum())
    wt = weight[train]
    center = np.average(x[train],axis=0,weights=wt)
    intercept = np.average(targets[train],axis=0,weights=wt)
    design = (x[train]-center)*np.sqrt(wt[:,None])
    rhs = (targets[train]-intercept)*np.sqrt(wt[:,None])
    coef = design.T @ np.linalg.solve(design@design.T+.18*np.eye(len(design)),rhs)
    bias = intercept-center@coef
    np.column_stack((coef.T,bias)).astype('<f4').tofile(assets/'venue_detector.bin')
    scores = x@coef+bias
    for c,name in enumerate(GENRES):
        results = Counter()
        for s in scores[test & (cls==c)]:
            rank = np.argsort(s)
            top = rank[-1]
            pick = top if top<3 and s[top]>=.49 and s[top]-s[rank[-2]]>=.13 else 3
            results[GENRES[pick]]+=1
        print(name, 'train', int((train & (cls==c)).sum()), 'held-out', dict(results))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets',type=Path)
    parser.add_argument('caches',nargs='+',type=Path)
    parser.add_argument('--teacher',required=True,type=Path)
    args = parser.parse_args()
    fit(args.assets, observations(args.assets,args.caches,args.teacher))
