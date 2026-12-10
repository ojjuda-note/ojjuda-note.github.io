"""Run from the repository root with Python's unittest discovery."""
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

SPEC = importlib.util.spec_from_file_location('focus_launcher', Path(__file__).with_name('prepare_launcher.py'))
launcher = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(launcher)
A = '{http://schemas.android.com/apk/res/android}'


class TestFocusLauncher(unittest.TestCase):
    def test_every_month_and_holiday_has_one_enabled_launcher(self):
        dates = [(f'2036-{m:02d}-12', key) for m, key in enumerate(launcher.LAUNCHER_ART, 1) if m <= 11]
        dates += [('2026-12-01', 'christmas'), ('2026-12-25', 'christmas'),
                  ('2026-12-26', 'newyear'), ('2027-01-01', 'newyear'),
                  ('2027-01-02', 'winter')]
        # Select the maintained lunar event dates rather than guessing them.
        import json
        calendar = launcher.ROOT / 'shared/app-icons/calendar.json'
        dates += [(e['eventDate'], e['theme']) for e in json.loads(calendar.read_text())['datedEvents']]
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp)
            for day, expected in dates:
                with self.subTest(day=day), patch.dict(os.environ, OJJUDA_ICON_DATE=day):
                    launcher.prepare(out)
                    xml = ET.parse(out / 'values/focus_launcher.xml')
                    enabled = [b.get('name') for b in xml.findall('bool') if b.text == 'true']
                    self.assertEqual(enabled, ['launcher_'+expected])
                    self.assertEqual(xml.find('string').text, expected)
                    self.assertEqual(xml.find('item').text, '@mipmap/icon_'+launcher.LAUNCHER_ART[expected])
            self.assertEqual(len(list((out / 'mipmap-anydpi-v26').glob('*.xml'))), 15)
            self.assertEqual((out / 'raw/seasonal_icon_calendar.json').read_bytes(), calendar.read_bytes())

    def test_all_legacy_entrypoints_remain(self):
        root = ET.parse(launcher.FOCUS / 'app/src/main/AndroidManifest.xml')
        main = root.find('application/activity[@'+A+'name=".MainActivity"]')
        self.assertIsNotNone(main)
        self.assertIsNone(main.find('intent-filter'))
        self.assertEqual(main.get(A+'exported'), 'true')
        self.assertIsNotNone(root.find('.//data[@'+A+'scheme="ojjudafocus"]'))
        aliases = [a for a in root.findall('application/activity-alias') if a.get(A+'targetActivity') == '.MainActivity']
        self.assertEqual(len(aliases), 15)
        self.assertEqual(len(set(a.get(A+'name') for a in aliases)), 15)


if __name__ == '__main__':
    unittest.main()
