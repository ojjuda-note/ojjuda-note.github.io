#!/usr/bin/env python3
"""Restore the existing Focus model bytes from the owner's released AAB."""

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "model-assets.json"
ASSETS = ROOT / "app/src/main/assets"


def digest(path):
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(block)
    return value.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", nargs="?", type=Path, help="Existing signed Focus 0.16.50 AAB")
    parser.add_argument("--verify", action="store_true", help="Only verify already restored model assets")
    args = parser.parse_args()
    inventory = json.loads(MANIFEST.read_text(encoding="utf-8"))
    files = inventory["files"]

    for item in files:
        name = item["name"]
        if Path(name).name != name or name in (".", ".."):
            raise SystemExit("Invalid model inventory path")

    if not args.verify:
        if args.bundle is None:
            parser.error("Provide the existing AAB, or use --verify")
        if digest(args.bundle) != inventory["source_bundle"]["sha256"]:
            raise SystemExit("The source bundle does not match the recorded release")
        with zipfile.ZipFile(args.bundle) as archive:
            # Validate every input and preserve any different local model before writing.
            for item in files:
                data = archive.read("base/assets/" + item["name"])
                if len(data) != item["size"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
                    raise SystemExit("Source model mismatch: " + item["name"])
                target = ASSETS / item["name"]
                if target.exists() and digest(target) != item["sha256"]:
                    raise SystemExit("Preserving a different local model: " + item["name"])
            ASSETS.mkdir(parents=True, exist_ok=True)
            for item in files:
                target = ASSETS / item["name"]
                if not target.exists():
                    target.write_bytes(archive.read("base/assets/" + item["name"]))

    for item in files:
        target = ASSETS / item["name"]
        if not target.is_file() or target.stat().st_size != item["size"] or digest(target) != item["sha256"]:
            raise SystemExit("Model missing or changed: " + item["name"])
    print("Verified " + str(len(files)) + " original Focus model assets")


if __name__ == "__main__":
    main()
