"""Stage the verified on-device Focus editor runtime into a Pages build."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
import shutil
import sys
import tarfile
import time

ORT_FILES = {
    "ort.wasm.min.mjs": "6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265",
    "ort-wasm-simd-threaded.mjs": "30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8",
    "ort-wasm-simd-threaded.wasm": "71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4",
}
MODEL_SHA = "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b"
MODEL_URLS = [
    "https://huggingface.co/andraniksargsyan/migan/resolve/406830d0fa60666da0071c342ad2fbc8f30c5c64/migan_pipeline_v2.onnx",
    "https://raw.githubusercontent.com/Rootport-AI/MI-GAN-Eraser/1a9205a5db532aedb9b2522cfd89b2c6575e8312/migan_pipeline_v2.onnx",
]
ORT_URL = "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz"


def valid(path, digest):
    return path.is_file() and sha256(path.read_bytes()).hexdigest() == digest


def download(url, destination):
    request = Request(url, headers={"User-Agent": "Ojjuda-Focus-Pages/1.0"})
    with urlopen(request, timeout=75) as response, destination.open("wb") as output:
        shutil.copyfileobj(response, output)


def stage(destination):
    destination.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination) as temporary:
        temp = Path(temporary)
        if not all(valid(destination / name, digest) for name, digest in ORT_FILES.items()):
            for attempt in range(3):
                try:
                    archive = temp / "runtime.tgz"
                    download(ORT_URL, archive)
                    with tarfile.open(archive, "r:gz") as bundle:
                        for name, digest in ORT_FILES.items():
                            with bundle.extractfile("package/dist/" + name) as member:
                                (temp / name).write_bytes(member.read())
                            if not valid(temp / name, digest):
                                raise ValueError("Unexpected ONNX Runtime file: " + name)
                    break
                except (OSError, tarfile.TarError, ValueError):
                    if attempt == 2:
                        raise
                    time.sleep(2)
            for name in ORT_FILES:
                (temp / name).replace(destination / name)
        if not valid(destination / "migan.onnx", MODEL_SHA):
            for url in MODEL_URLS * 2:
                try:
                    download(url, temp / "model")
                    if valid(temp / "model", MODEL_SHA):
                        (temp / "model").replace(destination / "migan.onnx")
                        break
                except OSError as error:
                    print("Retrying pinned model download:", type(error).__name__, flush=True)
            else:
                raise RuntimeError("Could not stage the verified MI-GAN weights")
    print("Verified Focus runtime and MI-GAN model.", flush=True)


if __name__ == "__main__":
    stage(Path(sys.argv[1]) / "features/focus/runtime")
