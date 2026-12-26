"""Offline validation of all seven Korean wordmark icon families."""
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from monthly_art import BRANDS, THEMES, LETTERS, write_icon, HIGHLIGHTS, ACCENTS, artwork

A = '{http://schemas.android.com/apk/res/android}'


class TestMonthlyArtwork(unittest.TestCase):
    def test_names_colours_and_months(self):
        self.assertEqual([v[0] for v in BRANDS.values()],
                         ['라운지', '소개팅', '마음', '카메라', '별밤', '건강노트', '관리자'])
        self.assertEqual(len(set(v[2] for v in BRANDS.values())), 7)
        self.assertEqual(len(THEMES), 24)
        self.assertEqual(set(THEMES), set(HIGHLIGHTS))
        self.assertEqual(set(THEMES), set(ACCENTS))
        for app in (*BRANDS, 'sleep'):
            self.assertEqual(len({artwork(app, t).xml(800, 48) for t in THEMES}), 24)
        for name, *_ in BRANDS.values():
            self.assertTrue(set(name) <= LETTERS.keys())

    def test_all_designs_have_adaptive_and_legacy_resources(self):
        with tempfile.TemporaryDirectory() as temp:
            for app in BRANDS:
                res = Path(temp) / app
                for theme in THEMES:
                    write_icon(res, app, theme, theme)
                    with self.subTest(app=app, theme=theme):
                        legacy = ET.parse(res / f'mipmap-anydpi/icon_{theme}.xml').getroot()
                        background = ET.parse(res / f'drawable/monthly_{theme}.xml').getroot()
                        adaptive = ET.parse(res / f'mipmap-anydpi-v26/icon_{theme}.xml').getroot()
                        self.assertEqual(legacy.tag, 'vector')
                        self.assertEqual(legacy.get(A+'viewportWidth'), '800')
                        self.assertEqual(background.get(A+'viewportWidth'), '1200')
                        self.assertGreater(len(background.findall('.//path')), 80)
                        self.assertEqual(adaptive.find('background').get(A+'drawable'),
                                         '@drawable/monthly_'+theme)
                        for vector in (legacy, background):
                            for path in vector.findall('.//path'):
                                self.assertTrue(path.get(A+'pathData'))
                                for field in ('fillColor', 'strokeColor'):
                                    colour = path.get(A+field)
                                    if colour:
                                        self.assertRegex(colour, r'^#[0-9A-Fa-f]{6}$')
                self.assertEqual(len(list(res.rglob('*.xml'))), 72)


if __name__ == '__main__':
    unittest.main()
