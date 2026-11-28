"""Build individually loadable Pajang previews from the same sprites as the application."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "features/pajang/assets/hd"
MASTERS = ROOT / "ops/pajang-art/masters"
ART = ROOT / "scripts/pajang-art"
CELL = (624, 984)
SIZE = (1248, 1968)


def catalog():
    # Bundle into a temporary directory so a build never publishes the member application.
    esbuild = ROOT / "features/pajang/node_modules/.bin/esbuild"
    with tempfile.TemporaryDirectory() as scratch:
        program = Path(scratch) / "catalog.cjs"
        subprocess.run([esbuild, ART / "catalog.mjs", "--bundle", "--platform=node",
                        "--format=cjs", "--jsx=automatic", "--log-level=warning",
                        "--outfile=" + str(program)], check=True)
        return json.loads(subprocess.check_output(["node", program], text=True))


@lru_cache(maxsize=1)
def model():
    # Vendored MIT-licensed Anime4K v4.0.1 shader, commit 4029bf701ecaa15f163cdc49cffe5501c1acf410.
    # GLSL mat4 literals are column-major. A row of four NumPy channels multiplies
    # this reshaped matrix directly to obtain the four output channels.
    source = (ART / "Anime4K_Upscale_CNN_x2_S.glsl").read_text()
    layers = []
    for block in source.split("//!DESC")[1:]:
        if "mat4(" not in block:
            continue
        taps = []
        for weights, group, x, y in re.findall(
            r"mat4\(([^)]+)\) \* go_([01])\(([-0-9.]+), ([-0-9.]+)\)", block
        ):
            matrix = np.fromstring(weights, sep=",", dtype=np.float32).reshape(4, 4)
            taps.append((int(group), int(float(x)), int(float(y)), matrix))
        bias = re.search(r"result \+= vec4\(([^)]+)\)", block)[1]
        layers.append((taps, np.fromstring(bias, sep=",", dtype=np.float32)))
    if [len(taps) for taps, _ in layers] != [9, 18, 18, 18]:
        raise ValueError("Unexpected convolution layout in the pinned preview shader")
    return layers


def residual(rgb):
    height, width = rgb.shape[:2]
    features = rgb
    for index, (taps, bias) in enumerate(model()):
        padded = np.pad(features, ((1, 1), (1, 1), (0, 0)), mode="edge")
        if index:
            inputs = [np.maximum(padded, 0), np.maximum(-padded, 0)]
        else:
            inputs = [padded]
        output = np.empty((height, width, 4), dtype=np.float32)
        output[:] = bias
        for group, x, y, matrix in taps:
            region = inputs[group][1+y:1+y+height, 1+x:1+x+width]
            output += region @ matrix[:region.shape[2]]
        features = output
    # Depth-to-space maps the four residuals to the four subpixels of each source pixel.
    return features.reshape(height, width, 2, 2).transpose(0, 2, 1, 3).reshape(height*2, width*2)


def recover_lines(art):
    # Strengthen wider, soft transitions while retaining the original hue. A local
    # range clamp prevents white halos around dark eyes, hair, and clothing seams.
    color = np.array(art)
    y = art.convert("RGB").convert("L")
    luma = np.asarray(y, dtype=np.float32)
    low = np.asarray(y.filter(ImageFilter.GaussianBlur(1.6)), dtype=np.float32)
    delta = np.clip((luma - low) * 0.95, -12, 12)
    minimum = np.asarray(y.filter(ImageFilter.MinFilter(3)), dtype=np.float32)
    maximum = np.asarray(y.filter(ImageFilter.MaxFilter(3)), dtype=np.float32)
    safe = np.clip(luma + delta, minimum, maximum) - luma
    solid = np.asarray(art.getchannel("A").filter(ImageFilter.MinFilter(3))) > 248
    color[:, :, :3] = np.clip(np.rint(color[:, :, :3] + (safe*solid)[:, :, None]), 0, 255)
    return Image.fromarray(color)


def render(cell):
    bounds = cell.getchannel("A").getbbox()
    if not bounds:
        raise ValueError("Empty avatar cell")
    # The convolution has a four-pixel radius. Padding also preserves antialiasing
    # around loose hair and boots without processing a mostly empty canvas.
    l, t, r, b = bounds
    box = (max(0, l-7), max(0, t-7), min(cell.width, r+7), min(cell.height, b+7))
    art = recover_lines(cell.crop(box))
    double = (art.width*2, art.height*2)
    base = art.resize(double, Image.Resampling.LANCZOS)
    colors = np.asarray(art, dtype=np.float32) / 255
    alpha = colors[:, :, 3:4]
    opaque = colors[:, :, :3]*alpha + 0.5*(1-alpha)
    detail = residual(opaque)
    # Only reconstruct opaque linework. Keep the source alpha and translucent edge
    # colors from the premultiplied Lanczos resize to avoid fringes on chat backgrounds.
    output = np.array(base)
    mask = np.clip((output[:, :, 3:4].astype(np.float32)-192)/63, 0, 1)
    linear = np.asarray(art.resize(double, Image.Resampling.BILINEAR), dtype=np.float32)[:, :, :3]
    prediction = linear + (detail*255)[:, :, None]
    original = output[:, :, :3].astype(np.float32)
    output[:, :, :3] = np.clip(np.rint(original + 0.85*mask*(prediction-original)), 0, 255)
    canvas = Image.new("RGBA", SIZE)
    canvas.paste(Image.fromarray(output), (box[0]*2, box[1]*2))
    return canvas


def build_sheet(job):
    source, entries, destination, atlas_dir = job
    completed = 0
    with Image.open(SOURCE / source) as sheet:
        if atlas_dir:
            hd_sheet = sheet.convert("RGBA")
            with Image.open(SOURCE.parent / source) as sd:
                sd_sheet = sd.convert("RGBA")
        for entry in entries:
            if sheet.size != (CELL[0]*entry["columns"], CELL[1]*entry["rows"]):
                raise ValueError("Unexpected atlas dimensions: " + source)
            x, y = entry["column"]*CELL[0], entry["row"]*CELL[1]
            cell = sheet.crop((x, y, x+CELL[0], y+CELL[1])).convert("RGBA")
            name = str(entry["id"]) + "-" + entry["form"]
            target = destination / (name + ".webp")
            # Match a native master to the exact source pixels so redrawn outfits
            # automatically stop using older artwork, even when the ID is retained.
            fingerprint = hashlib.sha256(cell.tobytes()).hexdigest()[:16]
            master = MASTERS / (name + "-" + fingerprint + ".webp")
            if master.is_file():
                with Image.open(master) as im:
                    if im.size != SIZE or im.mode != "RGBA":
                        raise ValueError("Invalid native master: " + str(master))
                    picture = im.copy() if atlas_dir else None
                shutil.copyfile(master, target)
            else:
                picture = render(cell)
                picture.save(target, "WEBP", quality=94, alpha_quality=100, method=3)
            if atlas_dir:
                # Keep the exact grid, padding and transparent gutters expected by
                # gallery thumbnails, chat, feed portraits and the profile circle.
                hd_tile = picture.resize(CELL, Image.Resampling.LANCZOS)
                hd_sheet.paste(hd_tile, (x, y))
                sd_sheet.paste(picture.resize((312, 492), Image.Resampling.LANCZOS), (x//2, y//2))
            completed += 1
        if atlas_dir:
            for atlas, path in ((hd_sheet, atlas_dir / "hd" / source), (sd_sheet, atlas_dir / source)):
                atlas.save(path, "WEBP", quality=95, alpha_quality=100, method=3)
    return completed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--atlases", type=Path, help="also write the SD and HD display sheets here")
    parser.add_argument("--ids", help="comma-separated character IDs to build")
    args = parser.parse_args()
    entries = catalog()
    if args.ids:
        wanted = {int(i) for i in args.ids.split(",")}
        entries = [entry for entry in entries if entry["id"] in wanted]
        if {entry["id"] for entry in entries} != wanted:
            parser.error("unknown character ID")
    args.output.mkdir(parents=True, exist_ok=True)
    if args.atlases:
        (args.atlases / "hd").mkdir(parents=True, exist_ok=True)
    sheets = defaultdict(list)
    for entry in entries:
        sheets[entry["file"]].append(entry)
    jobs = [(file, cells, args.output, args.atlases) for file, cells in sheets.items()]
    with ThreadPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        count = sum(pool.map(build_sheet, jobs))
    print(f"{count} character previews at {SIZE[0]} × {SIZE[1]}", flush=True)


if __name__ == "__main__":
    main()
