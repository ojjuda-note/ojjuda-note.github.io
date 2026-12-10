#!/usr/bin/env python3
"""Restore original Focus models and resources from the owner's released AAB."""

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
    parser.add_argument("--verify", action="store_true", help="Only verify already restored models and resources")
    args = parser.parse_args()
    inventory = json.loads(MANIFEST.read_text(encoding="utf-8"))
    files = inventory["files"]
    resources = inventory.get("resources", [])
    entries = []

    for item in files:
        name = item["name"]
        if Path(name).name != name or name in (".", ".."):
            raise SystemExit("Invalid model inventory path")
        entries.append(dict(item, path=ASSETS / name, archive_path="base/assets/" + name))
    for item in resources:
        relative = Path(item["path"])
        source = Path(item["archive_path"])
        if relative.parts[:4] != ("app", "src", "main", "res") or ".." in relative.parts:
            raise SystemExit("Invalid resource inventory path")
        if source.parts[:2] != ("base", "res") or ".." in source.parts:
            raise SystemExit("Invalid archive resource path")
        entries.append(dict(item, name=item["path"], path=ROOT / relative))

    if not args.verify:
        if args.bundle is None:
            parser.error("Provide the existing AAB, or use --verify")
        if digest(args.bundle) != inventory["source_bundle"]["sha256"]:
            raise SystemExit("The source bundle does not match the recorded release")
        with zipfile.ZipFile(args.bundle) as archive:
            # Validate every input and preserve any different local file before writing.
            for item in entries:
                data = archive.read(item["archive_path"])
                if len(data) != item["size"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
                    raise SystemExit("Source file mismatch: " + item["name"])
                target = item["path"]
                if target.exists() and digest(target) != item["sha256"]:
                    raise SystemExit("Preserving a different local file: " + item["name"])
            for item in entries:
                target = item["path"]
                if not target.exists():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with target.open("xb") as output:
                        output.write(archive.read(item["archive_path"]))

    for item in entries:
        target = item["path"]
        if not target.is_file() or target.stat().st_size != item["size"] or digest(target) != item["sha256"]:
            raise SystemExit("File missing or changed: " + item["name"])
    print("Verified " + str(len(files)) + " original Focus models and " + str(len(resources)) + " resources")


if __name__ == "__main__":
    main()
