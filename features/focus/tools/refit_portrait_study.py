"""Update the shipped 0.16.52 contrast profile from the December portrait study.

Usage: python refit_portrait_study.py reference-bundle.aab Focus-AI-training-references.zip
The previous profile summarizes two earlier collections. Give the new, mostly
indoor collection one quarter of the combined weight to limit lighting bias.
Three entire photographs are reserved for evaluation, including a night scene.
"""
import argparse
import zipfile
import numpy as np
import onnxruntime as ort
from ai_edge_litert.interpreter import Interpreter
from fit_portrait_finish import photo_measurements, study_photos, target

PREVIOUS = np.array([0.5005, 0.1561, 0.1170])
HOLDOUT = {
    "ref-9860eaa407db9a92",  # wine display
    "ref-f7df1eb715ceef10",  # night tree
    "ref-2a6573a93127efdb",  # window light
}


def load_models(bundle):
    with zipfile.ZipFile(bundle) as source:
        prefix = "base/assets/" if "base/assets/group_faces.onnx" in source.namelist() else "assets/"
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.log_severity_level = 3
        detector = ort.InferenceSession(source.read(prefix + "group_faces.onnx"), options,
                                        providers=["CPUExecutionProvider"])
        contours = Interpreter(model_content=source.read(prefix + "models_bundled/contours.tfl"), num_threads=1)
    contours.allocate_tensors()
    return detector, contours


def refit(bundle, archive):
    detector, contours = load_models(bundle)
    training, validation = [], {}
    for name, photo in study_photos(archive):
        values, count = photo_measurements(photo, detector, contours)
        if count:
            if name in HOLDOUT:
                validation[name] = values
            else:
                training.append(values)
    if len(training) < 5 or set(validation) != HOLDOUT:
        raise ValueError("Too few resolved training or validation photographs")
    fitted = 0.75 * PREVIOUS + 0.25 * target(np.array(training))
    print(f"Measured photographs: {len(training)} training, {len(validation)} validation")
    print("Eye contrast, lip contrast, cheek imbalance:", fitted.round(4))
    return fitted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle")
    parser.add_argument("archive")
    args = parser.parse_args()
    refit(args.bundle, args.archive)
