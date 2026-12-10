"""Measure relative facial lighting in the photo panels of the supplied portrait guides.

Run with the original two sheets and the APK whose bundled models are being used:
python fit_portrait_finish.py couples.jpg portraits.jpg focus.apk --reference-photo press.png glasses.png rink.png

The profile distributed in 0.16.19 used a portrait at the NASA/JSC media briefing
(JSC2008-E-004174), a crop of Ban Ki-moon at the US Department of State
(14 February 2005), and Kim Yuna Training Sochi 01 (Korea.net/KOCIS, 2014).

Han & Kwak (2023), doi:10.17289/jkscs.37.2.202305.5, informs the restrained local
cheek texture softening; Rho (2016), doi:10.18106/kphoto.2016..37.007, informs
the chroma-preserving limit. The algorithm's numeric gains are engineering limits.

Requires NumPy, Pillow, ONNX Runtime and ai-edge-litert. Only three aggregate
contrast measurements are used by NaturalFaceFinish. No face crops, raw skin
colours, landmark coordinates or identifiers are distributed with the profile.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile
import numpy as np
from PIL import Image
from fit_composition_examples import COLUMNS, ROWS, SOLO_COLUMNS, SOLO_ROWS


def face_boxes(photo, detector):
    scale = min(320 / photo.width, 240 / photo.height)
    size = (round(photo.width * scale), round(photo.height * scale))
    origin = np.array([(320 - size[0]) // 2, (240 - size[1]) // 2])
    pad = Image.new("RGB", (320, 240), (127, 127, 127))
    pad.paste(photo.resize(size, Image.Resampling.BILINEAR), tuple(origin))
    array = (np.asarray(pad, dtype=np.float32) - 127) / 128
    scores, boxes = detector.run(None, {"input": array.transpose(2, 0, 1)[None]})
    kept = []
    for index in np.argsort(scores[0, :, 1])[::-1]:
        if scores[0, index, 1] < 0.76:
            break
        box = (boxes[0, index].reshape(2, 2) * [320, 240] - origin) / size * photo.size
        low, high = np.clip(box, [0, 0], photo.size)
        if min(high - low) < 24:
            continue
        for a, b in kept:
            common = np.prod(np.maximum(0, np.minimum(b, high) - np.maximum(a, low)))
            if common > 0.4 * min(np.prod(b - a), np.prod(high - low)):
                break
        else:
            kept.append((low, high))
    return kept


def contours(photo, low, high, model):
    side = 1.38 * max(high - low)
    start = (high + low) / 2 - side * np.array([0.5, 0.52])
    crop = photo.transform((192, 192), Image.Transform.EXTENT, (*start, *(start + side)), Image.Resampling.BILINEAR)
    model.set_tensor(model.get_input_details()[0]["index"], (np.float32(crop) / 127.5 - 1)[None])
    model.invoke()
    points, score = [model.get_tensor(item["index"]).ravel() for item in model.get_output_details()]
    if score[0] <= 3:
        return None
    return start + side * points.reshape(133, 2) / 192


def measurements(photo, low, high, pts):
    rgb = np.asarray(photo, dtype=np.int32)
    lum = (54 * rgb[:, :, 0] + 183 * rgb[:, :, 1] + 19 * rgb[:, :, 2] + 128) // 256
    def sample(points):
        xy = np.clip(np.floor(points + 0.5).astype(int), [0, 0], np.array(photo.size) - 1)
        return lum[xy[:, 1], xy[:, 0]]
    radius = max(1, min(6, round(min(high-low) * .005)))
    offsets = np.array([(i*radius, j*radius) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    cheeks = np.array([sample(pt + offsets).mean() for pt in pts[131:133]])
    # Exposure-relative contrast. No absolute skin brightness or hue target.
    base = cheeks.mean()
    if min(cheeks) < 16 or max(cheeks) > 236:
        return None
    def contrast(path):
        values = np.sort(sample(np.vstack([path, path.mean(axis=0)])))
        dark = values[len(values) // 4]
        return (base - dark) / (base + 24)
    eye = (contrast(pts[56:72]) + contrast(pts[72:88])) * .5
    lips = contrast(pts[106:126])
    balance = abs(cheeks[0] - cheeks[1]) / (base + 24)
    return [eye, lips, balance]


def photo_measurements(photo, detector, model):
    samples = []
    for low, high in face_boxes(photo, detector):
        points = contours(photo, low, high, model)
        if points is not None:
            values = measurements(photo, low, high, points)
            if values is not None:
                samples.append(values)
    return (np.median(samples, axis=0), len(samples)) if samples else (None, 0)


def target(values):
    return np.array([np.median(values[:, 0]), np.median(values[:, 1]), np.quantile(values[:, 2], .75)])


def study_photos(archive):
    catalog = Path(__file__).resolve().parents[1] / "training" / "portrait-reference-study-20261210.jsonl"
    with zipfile.ZipFile(archive) as bundle:
        metadata = [json.loads(line) for line in bundle.read("metadata.jsonl").splitlines()]
        by_id = {row["id"]: row for row in metadata}
        if len(by_id) != len(metadata):
            raise ValueError("Duplicate study image ID")
        for line in catalog.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            if "skin_texture_at_available_resolution" not in row["reference_regions"]:
                continue
            item = by_id[row["id"]]
            data = bundle.read(item["file_name"])
            if hashlib.sha256(data).hexdigest() != row["image_sha256"]:
                raise ValueError(f"Damaged study image: {row['id']}")
            with Image.open(io.BytesIO(data)) as photo:
                yield row["id"], photo.convert("RGB")


def fit(couples, portraits, apk, reference_photos, study_archive=None):
    if not reference_photos:
        raise ValueError("Include documented Korean portrait references with --reference-photo")

    import onnxruntime as ort
    from ai_edge_litert.interpreter import Interpreter

    with zipfile.ZipFile(apk) as z:
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 1
        opt.log_severity_level = 3
        detector = ort.InferenceSession(z.read("assets/group_faces.onnx"), opt)
        model = Interpreter(model_content=z.read("assets/models_bundled/contours.tfl"), num_threads=1)
    model.allocate_tensors()
    stats = []
    faces = 0
    for path, cols, rows in [(couples, COLUMNS, ROWS), (portraits, SOLO_COLUMNS, SOLO_ROWS)]:
        with Image.open(path) as image:
            for t, b in rows:
                for l, r in cols:
                    photo = image.crop((l, t, r, b)).convert("RGB")
                    panel, count = photo_measurements(photo, detector, model)
                    if count:
                        stats.append(panel)
                        faces += count
    if len(stats) < 5:
        raise ValueError("Too few well-resolved photograph panels for a profile")
    guide = target(np.array(stats))
    print(f"Guide sheets: {len(stats)} eligible photographs, {faces} measured faces")
    reference = []
    reference_faces = 0
    for path in reference_photos:
        with Image.open(path) as source:
            stats, count = photo_measurements(source.convert("RGB"), detector, model)
        if count != 1:
            raise ValueError(f"Expected one resolved face in the documented photo crop: {path}")
        reference.append(stats)
        reference_faces += count
    # Equal weight for the two source collections, and one vote per photograph
    # within each, so repeated guide panels do not dominate the reference portraits.
    documented_count = len(reference)
    if study_archive is not None:
        study = []
        for _, photo in study_photos(study_archive):
            stats, count = photo_measurements(photo, detector, model)
            if count:
                study.append(stats)
        if not study:
            raise ValueError("No resolved faces in the portrait study")
        # Count the curated collection once so many similar portraits do not overwhelm the original samples.
        reference.append(np.median(study, axis=0))
        print(f"Portrait study: {len(study)} eligible photographs")
    combined = (guide + target(np.array(reference))) / 2
    print(f"Documented references: {documented_count} photographs, {reference_faces} measured faces")
    print(f"Eye contrast {combined[0]:.4f}")
    print(f"Lip contrast {combined[1]:.4f}")
    print(f"Upper quartile cheek imbalance {combined[2]:.4f}")



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for argument in ["couples", "portraits", "apk"]:
        parser.add_argument(argument)
    parser.add_argument("--reference-photo", nargs="+", required=True, help="Portrait crops with sources identifying the Korean subjects")
    parser.add_argument("--study-archive", help="Optional Focus-AI-training-references.zip")
    options = parser.parse_args()
    fit(options.couples, options.portraits, options.apk, options.reference_photo, options.study_archive)
