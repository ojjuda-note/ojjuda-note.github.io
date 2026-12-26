#!/usr/bin/env python3
"""Export approved Android path artwork as web SVGs; no fonts or image packages."""
import argparse
import sys
from pathlib import Path
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / 'android-apps' / 'scripts'))
from monthly_art import BRANDS, THEMES, artwork

ANDROID = '{http://schemas.android.com/apk/res/android}'
ATTRIBUTES = {
    'pathData': 'd', 'fillColor': 'fill', 'strokeColor': 'stroke',
    'strokeWidth': 'stroke-width', 'strokeLineCap': 'stroke-linecap',
    'strokeLineJoin': 'stroke-linejoin', 'fillAlpha': 'fill-opacity',
    'strokeAlpha': 'stroke-opacity',
}
MASK = 'M400 0C707 0 800 93 800 400S707 800 400 800 0 707 0 400 93 0 400 0Z'


def svg_icon(app, theme):
    # Use the same 800-unit crop and squircle as the approved monthly previews.
    native = ET.fromstring(artwork(app, theme).xml(800, 48))
    return svg_document(native, True)


def svg_document(native, masked=False):
    svg = ET.Element('svg', xmlns='http://www.w3.org/2000/svg',
                     width='800', height='800', viewBox='0 0 800 800', fill='none')
    body = svg
    if masked:
        defs = ET.SubElement(svg, 'defs')
        clip = ET.SubElement(defs, 'clipPath', id='icon-mask')
        ET.SubElement(clip, 'path', d=MASK)
        body = ET.SubElement(svg, 'g', {'clip-path': 'url(#icon-mask)'})

    def convert(source, target):
        attrs = {key.removeprefix(ANDROID): value for key, value in source.attrib.items()}
        if source.tag == 'group':
            allowed = {'translateX', 'translateY', 'rotation', 'scaleX', 'scaleY'}
            if set(attrs) - allowed:
                raise ValueError('Unsupported group attributes: ' + str(attrs))
            transform = (f'translate({attrs.get("translateX", "0")} {attrs.get("translateY", "0")}) '
                         f'rotate({attrs.get("rotation", "0")}) '
                         f'scale({attrs.get("scaleX", "1")} {attrs.get("scaleY", "1")})')
            group = ET.SubElement(target, 'g', transform=transform)
            for child in source:
                convert(child, group)
        elif source.tag == 'path':
            if set(attrs) - ATTRIBUTES.keys():
                raise ValueError('Unsupported path attributes: ' + str(attrs))
            ET.SubElement(target, 'path', {ATTRIBUTES[key]: value for key, value in attrs.items()})
        else:
            raise ValueError('Unsupported artwork element: ' + source.tag)

    for child in native:
        convert(child, body)
    return ET.tostring(svg, encoding='unicode') + '\n'


def build(output_root):
    for app in (*BRANDS, 'sleep'):
        directory = output_root / 'shared' / 'app-icons' / 'monthly' / app
        directory.mkdir(parents=True, exist_ok=True)
        for theme in THEMES:
            (directory / (theme + '.svg')).write_text(svg_icon(app, theme), encoding='utf-8')
    return (len(BRANDS) + 1) * len(THEMES)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    print(f'Built {build(args.output)} monthly web icons.')
