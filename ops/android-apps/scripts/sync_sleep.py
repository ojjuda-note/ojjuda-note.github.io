"""Export the web contract for the workflow's Android-only sparse checkout."""
from pathlib import Path
import re
import sys

project = Path(__file__).resolve().parents[1]
web = project.parents[1] / 'sleep'
source = (web / 'core.mjs').read_text()
body = re.search(r'export function fade\(t\) (\{.*?\n\})', source, re.S)[1]
warmth = re.search(r'export function warmth\(t\) (\{.*?\n\})', source, re.S)[1]
fade_in = re.search(r'export const FADE_IN = ([0-9.]+)', source)[1]
intro = re.search(r'export function fadeIn\(t\) (\{.*?\n\})', source, re.S)[1]
brightness = re.search(r'export const START_BRIGHTNESS = ([0-9.]+)', source)[1]
warm_alpha = re.search(r'export const MAX_WARM_ALPHA = ([0-9.]+)', source)[1]
generated = """// Generated from sleep/core.mjs by scripts/sync_sleep.py
package kr.ojjuda.sleep;

public final class Fade {
    private Fade() {}
    public static final float FADE_IN = """ + fade_in + """f;
    public static double fadeIn(double t) """ + intro.replace('\n', '\n    ') + """
    public static final float START_BRIGHTNESS = """ + brightness + """f;
    public static final float MAX_WARM_ALPHA = """ + warm_alpha + """f;
    public static double fade(double t) """ + body.replace('\n', '\n    ') + """
    public static double warmth(double t) """ + warmth.replace('\n', '\n    ') + '\n}\n'
for name, content in {
    'core/src/main/java/kr/ojjuda/sleep/Fade.java': generated,
    'app/src/sleep/assets/catalog.json': (web / 'catalog.json').read_text()
}.items():
    path = project / name
    if '--check' in sys.argv:
        if path.read_text() != content:
            sys.exit(f'Stale {name}: run python3 ops/android-apps/scripts/sync_sleep.py')
    else:
        path.write_text(content)
