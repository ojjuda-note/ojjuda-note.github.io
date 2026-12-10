"""Fit Android composition references. Usage:
python tools/fit_landscape_examples.py landscape-image general-image portrait-image travel-image
Requires a JDK (JAVA_HOME or PATH), NumPy, Pillow and ONNX Runtime. Run from any directory.
Exports only pooled scene descriptors and normalized TinyCLIP features. The fitted model contains no photographs.
"""
import argparse
import io
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'app/src/main/assets'
JAVA = ROOT / 'app/src/main/java/kr/framenote/camera'
# Bounding boxes of the photo half of each labeled panel (excluding titles, sketches and cell outlines).
SHEETS = (
    ((1516, 1536), [(263, 405), (598, 737), (933, 1072), (1267, 1406)],
     [(83, 365), (453, 730), (819, 1094), (1186, 1458)]),
    ((626, 1536), [(100, 165), (246, 307), (385, 447), (529, 590)],
     [(388, 456), (498, 566), (608, 675), (718, 780), (825, 895)]),
    ((626, 1536), [(109, 166), (248, 303), (386, 442), (524, 580)],
     [(324, 408), (447, 531), (569, 651), (692, 774), (815, 895)]),
    ((626, 1536), [(109, 166), (248, 304), (386, 442), (524, 580)],
     [(325, 439), (477, 590), (629, 741), (780, 894)]),
)
EXAMPLES, FEATURES = 4, 160

def panels(paths):
    for path, (size, columns, rows) in zip(paths, SHEETS):
        with Image.open(path) as image:
            if image.size != size:
                raise ValueError(f'{path}: expected original sheet size {size}, got {image.size}')
            image = image.convert('RGB')
            for top, bottom in rows:
                for left, right in columns:
                    yield image.crop((left, top, right, bottom))

def variants(image):
    w, h = image.size
    for left, top, right, bottom in [(0, 0, 0, 0), (.07, .05, .07, .05),
                                     (.085, .025, .015, .075), (.015, .075, .085, .025)]:
        yield image.crop((round(w*left), round(h*top), w-round(w*right), h-round(h*bottom)))

def java_executable(name):
    return str(Path(os.environ['JAVA_HOME'])/'bin'/name) if 'JAVA_HOME' in os.environ else shutil.which(name) or name

def descriptors(samples):
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run([java_executable('javac'), '-d', temp, JAVA/'LandscapeFeatures.java',
                        ROOT/'tools/FitFramingDescriptors.java'], check=True)
        raw = io.BytesIO()
        raw.write(struct.pack('>I', len(samples)))
        for im in samples:
            raw.write(im.resize((64, 64), Image.Resampling.BILINEAR).tobytes())
        result = subprocess.run([java_executable('java'), '-cp', temp, 'kr.framenote.camera.FitFramingDescriptors'],
                                input=raw.getvalue(), stdout=subprocess.PIPE, check=True)
    return result.stdout

def encode(session, sample):
    # Matches centered crop, planar RGB and normalization in Vision.sceneEmbedding().
    view = ImageOps.fit(sample, (224, 224), method=Image.Resampling.BILINEAR)
    rgb = np.array(view, dtype=np.float32) / 255
    rgb -= np.array([.48145466, .4578275, .40821073], dtype=np.float32)
    rgb /= np.array([.26862954, .26130258, .27577711], dtype=np.float32)
    tensor = rgb.transpose(2, 0, 1)[None].copy()
    vec = session.run(None, {session.get_inputs()[0].name: tensor})[0].reshape(-1)
    return vec / np.linalg.norm(vec)

def fit(paths, destination):
    examples = list(panels(paths))
    spatial = descriptors([aug for im in examples for aug in variants(im)])
    if len(examples) != 72 or len(spatial) != 4*FEATURES*EXAMPLES*len(examples):
        raise ValueError('Invalid reference count')
    options = ort.SessionOptions()
    options.intra_op_num_threads, options.inter_op_num_threads = 2, 1
    session = ort.InferenceSession(str(ASSETS/'scene.onnx'), options, providers=['CPUExecutionProvider'])
    semantic = []
    for image in examples:
        wider = image.resize((224, 224), Image.Resampling.BILINEAR)
        centroid = np.mean([encode(session, view) for view in (image, ImageOps.mirror(image), wider)], axis=0)
        semantic.append(centroid / np.linalg.norm(centroid))
    size = len(semantic[0])
    if not np.isfinite(semantic).all() or size != 512:
        raise ValueError('Invalid scene embedding')
    header = struct.pack('>5I', 0x434d5032, len(examples), EXAMPLES, FEATURES, size)
    destination.write_bytes(header + spatial + np.asarray(semantic, dtype='>f4').tobytes())

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sheets', type=Path, nargs=4, metavar='SHEET')
    parser.add_argument('--output', type=Path, default=ASSETS/'landscape_compositions.bin')
    args = parser.parse_args()
    fit(args.sheets, args.output)
