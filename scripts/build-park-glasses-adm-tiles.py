"""Split the Korean administrative-dong boundaries into small JSON tiles for the glasses.

Run from the repository root after `pip install shapely`:

    python3 scripts/build-park-glasses-adm-tiles.py

The Even G2 page asks for one tile by its coordinate key
(`https://ojjuda.kr/park/adm-tiles/{lat}_{lon}.json`) and reads the 읍·면·동 name
under the city name. The tile files stay out of the packaged app.
"""
import hashlib
import json
import math
import re
import sys
from pathlib import Path
from urllib.request import urlopen

from shapely import make_valid
from shapely.geometry import box as shapely_box, shape

SOURCE = "https://raw.githubusercontent.com/vuski/admdongkor/078ef4ac13b8bfeb215d2eabace49f4fdea71d5e/ver20261001/HangJeongDong_ver20261001.geojson"
BLOB = "877acdc676ee332414cd0d6dd0a2b143dbfbd7d7"
CREDITS = (
    "경계: 통계청 SGIS (https://sgis.kostat.go.kr), 공공누리 제1유형. "
    "가공: vuski/admdongkor (https://github.com/vuski/admdongkor), CC BY 4.0 "
    "(https://creativecommons.org/licenses/by/4.0/). 2026-10-01 자료를 읍·면·동 단위로 단순화해 격자 타일로 나눔."
)
TILE = 0.2           # one tile is 0.2° of latitude and longitude
SCALE = round(1 / TILE)   # Math.floor(lat * SCALE)
SIMPLIFY = 0.0005
OUT = Path("park/adm-tiles")


def city_name(full_name):
    """The name the offline city polygons already return for this point."""
    province, *parts = full_name.split()
    if province == "전남광주통합특별시":
        if not parts or parts[0].endswith("구") or parts[0].startswith("광주"):
            return "광주"
    elif province.endswith(("광역시", "특별자치시", "특별시")):
        return re.sub(r"(광역시|특별자치시|특별시)$", "", province)
    if not parts:
        raise ValueError(full_name)
    match = re.fullmatch(r"(.+?[시군])(?:[가-힣]+구)?", parts[0])
    if not match:
        raise ValueError(full_name)
    return match.group(1)


def district_name(full_name, city):
    """구·읍·면·동 only: the city name is already shown on the line above."""
    tokens = full_name.split()[1:]
    if not tokens:
        return ""
    head = tokens[0]
    if head == city:
        tokens = tokens[1:]
    elif head.startswith(city) and head[len(city):].endswith("구"):
        tokens[0] = head[len(city):]
    elif head.replace("시", "") == city:
        tokens = tokens[1:]
    return " ".join(tokens)


def polygons(geometry):
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def ring_coords(ring):
    points = [(round(x * 10000), round(y * 10000)) for x, y in list(ring.coords)[:-1]]
    return [coordinate for point in points for coordinate in point]


def tile_keys(bounds):
    west, south, east, north = bounds
    # A polygon that crosses a tile edge is stored in every tile it touches, so a
    # point read from a tile always finds its boundary.
    for lat in range(math.floor(south * SCALE), math.floor(north * SCALE) + 1):
        for lon in range(math.floor(west * SCALE), math.floor(east * SCALE) + 1):
            yield f"{lat}_{lon}"


def main():
    with urlopen(SOURCE, timeout=120) as response:
        body = response.read()
    if hashlib.sha1(b"blob %d\0" % len(body) + body).hexdigest() != BLOB:
        raise ValueError("Boundary asset digest mismatch")

    tiles = {}
    labels = set()
    for feature in json.loads(body)["features"]:
        full_name = feature["properties"]["adm_nm"]
        city = city_name(full_name)
        district = district_name(full_name, city)
        if not district:
            raise ValueError(f"Missing district name: {full_name}")
        labels.add((city, district))
        geometry = make_valid(shape(feature["geometry"])).simplify(SIMPLIFY, preserve_topology=True)
        for polygon in polygons(geometry):
            rings = [ring_coords(r) for r in (polygon.exterior, *polygon.interiors)]
            rings = [r for r in rings if len(r) >= 6]
            if not rings:
                continue
            record = [city, district, [round(n * 10000) for n in polygon.bounds], rings]
            for key in tile_keys(polygon.bounds):
                tiles.setdefault(key, []).append(record)
    if len(labels) < 3000:
        raise ValueError("Incomplete administrative boundaries")

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.json"):
        old.unlink()
    sizes = []
    for key, records in sorted(tiles.items()):
        records.sort(key=lambda r: (r[0], r[1]))
        payload = {"v": 1, "areas": records}
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        path = OUT / f"{key}.json"
        path.write_bytes(body)
        sizes.append((key, len(records), len(body)))

    index = {
        "version": 1,
        "tileDegrees": TILE,
        "source": BLOB,
        "districts": len(labels),
        "tiles": {key: {"areas": count, "bytes": size} for key, count, size in sizes},
    }
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    (OUT / "CREDITS.txt").write_text(CREDITS + "\n", encoding="utf-8")

    total = sum(size for _, _, size in sizes)
    largest = max(sizes, key=lambda item: item[2])
    print(f"districts={len(labels)} tiles={len(sizes)} bytes={total} ({total / 1024:.0f} KiB) "
          f"largest={largest[0]} {largest[2]}B areas={largest[1]}", file=sys.stderr)


if __name__ == "__main__":
    main()
