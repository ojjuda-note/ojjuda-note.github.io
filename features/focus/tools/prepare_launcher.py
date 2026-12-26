"""Build Focus icons and a local calendar using the same theme IDs as the Android shells."""
from pathlib import Path
import shutil
import sys
from xml.etree import ElementTree as ET

FOCUS = Path(__file__).resolve().parents[1]
ROOT = FOCUS.parents[1]
SCRIPTS = ROOT / 'ops/android-apps/scripts'
sys.path.insert(0, str(SCRIPTS))
from monthly_art import write_icon
from prepare_resources import LAUNCHER_ART, initial_theme


def prepare(res):
    initial = initial_theme()
    # A component name is a persistent launcher ID. Its artwork key can differ.
    android = '{http://schemas.android.com/apk/res/android}'
    aliases = ET.parse(FOCUS / 'app/src/main/AndroidManifest.xml').findall('application/activity-alias')
    found = {node.get(android + 'name').split('.icon.')[-1]:
             (node.get(android + 'icon'), node.get(android + 'enabled'))
             for node in aliases if node.get(android + 'targetActivity') == '.MainActivity'}
    expected = {key: ('@mipmap/icon_' + art, '@bool/launcher_' + key)
                for key, art in LAUNCHER_ART.items()}
    if found != expected or initial not in found:
        raise ValueError('Focus launcher aliases do not match the calendar')

    for art in dict.fromkeys(LAUNCHER_ART.values()):
        write_icon(res, 'focus', art, art)
    (res / 'raw').mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / 'shared/app-icons/calendar.json', res / 'raw/seasonal_icon_calendar.json')
    (res / 'values').mkdir(parents=True, exist_ok=True)
    entries = ['<resources>',
               f'    <string name="launcher_initial_theme" translatable="false">{initial}</string>',
               f'    <item type="mipmap" name="focus_initial_icon">@mipmap/icon_{LAUNCHER_ART[initial]}</item>']
    entries.extend(f'    <bool name="launcher_{key}">{str(key == initial).lower()}</bool>' for key in LAUNCHER_ART)
    (res / 'values/focus_launcher.xml').write_text('\n'.join(entries + ['</resources>', '']), encoding='utf-8')


if __name__ == '__main__':
    prepare(Path(sys.argv[1]))
