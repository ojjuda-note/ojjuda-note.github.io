"""Stage responsive copies of the public Park backgrounds in the Pages artifact."""
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageOps


WIDTHS = (480, 800, 1200)
KEYS = range(10, 298)
INK_KEYS = range(190, 298)


def generated_files():
    """Only generated JPEGs and responsive WebPs belong in the cache."""
    yield from (Path(f"{key}.jpg") for key in INK_KEYS)
    yield from (Path("cards") / str(width) / f"{key}.webp"
                for width in WIDTHS for key in KEYS)


def copy_generated(source, target, files):
    for relative in files:
        destination = target / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / relative, destination)


def render(site, assets):
    subprocess.run([sys.executable, Path(__file__).with_name("build-park-ink-washes.py"), site], check=True)
    for width in WIDTHS:
        (assets / "cards" / str(width)).mkdir(parents=True, exist_ok=True)
    for key in KEYS:
        with Image.open(assets / f"{key}.jpg") as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
            for width in WIDTHS:
                height = round(width * image.height / image.width)
                image.resize((width, height), Image.Resampling.LANCZOS).save(
                    assets / "cards" / str(width) / f"{key}.webp", "WEBP", quality=80, method=4
                )


def stage(site, cache_dir=None):
    assets = site / "note" / "assets"
    files = tuple(generated_files())
    # The workflow supplies a cache keyed by all inputs. An incomplete or
    # unavailable cache must fall back to the original renderer.
    if cache_dir is not None and all(
        (cache_dir / relative).is_file() and (cache_dir / relative).stat().st_size > 0
        for relative in files
    ):
        copy_generated(cache_dir, assets, files)
        print(f"Reused {len(files)} generated Park backgrounds")
    else:
        render(site, assets)
        if cache_dir is not None:
            copy_generated(assets, cache_dir, files)
            print(f"Cached {len(files)} generated Park backgrounds")

    # Always mark the current staged HTML, never restore HTML from the cache.
    # Raw checkouts continue to use the originals until all variants are available.
    page = site / "park" / "index.html"
    html = page.read_text()
    tag = '<html lang="ko">'
    if tag not in html:
        raise ValueError("Park document tag missing")
    page.write_text(html.replace(tag, '<html lang="ko" data-park-webp>', 1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path)
    parser.add_argument("--cache-dir", type=Path)
    args = parser.parse_args()
    stage(args.site, args.cache_dir)
