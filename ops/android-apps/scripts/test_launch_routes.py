"""Native app launch tests; run after prepare_resources.py in Android CI."""
import json
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

from launch_routes import LAUNCH_ROUTES, NEW_APPS, WEB_ORIGIN, direct_entry
from prepare_resources import OUTPUT, PROJECT, app_links_filters, flavor_manifest, themes_for

ANDROID = "{http://schemas.android.com/apk/res/android}"
SEASONAL_APPS = ("agit", "park", "pajang")


class TestNativeLaunchRoutes(unittest.TestCase):
    def test_every_app_opens_its_service_instead_of_a_second_splash(self):
        self.assertEqual(set(LAUNCH_ROUTES), {"agit", "park", "pajang", "lifetime", "star"})
        self.assertEqual(LAUNCH_ROUTES["agit"]["start"], "/world.html?tab=hub&play_store=1")
        self.assertEqual(LAUNCH_ROUTES["park"]["start"], "/park/")
        self.assertEqual(LAUNCH_ROUTES["pajang"]["start"], "/features/pajang/")
        self.assertEqual(LAUNCH_ROUTES["lifetime"]["start"], "/lifetime/")
        self.assertEqual(LAUNCH_ROUTES["star"]["start"], "/star/")
        for app, route in LAUNCH_ROUTES.items():
            with self.subTest(app=app):
                baseline_path = PROJECT / "baselines" / (app + ".json")
                if app in SEASONAL_APPS:
                    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
                    original = baseline_path.read_bytes()
                    strings, manifest_json = direct_entry(app, baseline)
                    self.assertEqual(baseline_path.read_bytes(), original, "original AAB evidence is immutable")
                    self.assertTrue(baseline["strings"]["launchUrl"].startswith("https://ojjuda.com/"),
                                    "historic entry route remains recorded as originally shipped")
                else:
                    self.assertFalse(baseline_path.exists(), "a new product has no original AAB metadata")
                    strings, manifest_json = direct_entry(app, None)
                    self.assertEqual(NEW_APPS[app]["name"], strings["appName"])
                self.assertEqual(strings["launchUrl"], WEB_ORIGIN + route["start"])
                self.assertEqual(strings["hostName"], "ojjuda.kr")
                self.assertEqual(strings["webManifestUrl"], WEB_ORIGIN + route["manifest"])
                self.assertEqual(manifest_json["start_url"], route["start"])
                self.assertEqual(manifest_json["id"], route["id"])
                self.assertEqual(manifest_json["scope"], route["scope"])
                self.assertTrue(all(icon["src"].startswith(route["icons"]) for icon in manifest_json["icons"]))
                self.assertEqual([icon["sizes"] for icon in manifest_json["icons"]], ["192x192", "512x512", "512x512"])

    def test_wrong_package_and_unlisted_apps_are_rejected(self):
        original = json.loads((PROJECT / "baselines/agit.json").read_text(encoding="utf-8"))
        with self.assertRaises(ValueError):
            direct_entry("park", original)
        with self.assertRaises(ValueError):
            direct_entry("other", original)
        with self.assertRaises(ValueError):
            direct_entry("other", None)

    def test_only_one_app_claims_each_service_link(self):
        for host in ("ojjuda.kr", "ojjuda.com"):
            for path, expected in (
                ("/park", "park"), ("/park/", "park"), ("/park/guardian/", "park"),
                ("/note/index.html", "park"), ("/pajang", "pajang"), ("/pajang/", "pajang"),
                ("/features/pajang/station.html", "pajang"), ("/agit/", "agit"),
                ("/lifetime/", "lifetime"), ("/star/", "star"), ("/star/stories.html", "star"),
                ("/parked/", None), ("/pajang-story/", None), ("/world.html", None),
                ("/", "park" if host == "ojjuda.com" else None),
            ):
                with self.subTest(host=host, path=path):
                    owners = []
                    for app in LAUNCH_ROUTES:
                        wrapped = ('<manifest xmlns:android="http://schemas.android.com/apk/res/android">'
                                   + app_links_filters(app) + "</manifest>")
                        for intent in ET.fromstring(wrapped).findall("intent-filter"):
                            data = intent.findall("data")
                            if not any(item.get(ANDROID + "host") == host for item in data):
                                continue
                            if any(item.get(ANDROID + "path") == path
                                   or (item.get(ANDROID + "pathPrefix") is not None
                                       and path.startswith(item.get(ANDROID + "pathPrefix")))
                                   for item in data):
                                owners.append(app)
                    # New products are published on ojjuda.kr only; the legacy .com
                    # domain keeps its original three apps.
                    if host == "ojjuda.com" and expected in ("lifetime", "star"):
                        expected = None
                    self.assertEqual(owners, [expected] if expected else [])

    def test_seasonal_apps_keep_eight_icon_aliases_and_new_apps_keep_one(self):
        for app in LAUNCH_ROUTES:
            with self.subTest(app=app):
                xml = ET.fromstring(flavor_manifest(app))
                aliases = [node.get(ANDROID + "name") for node in xml.findall(".//activity-alias")]
                enabled = [node for node in xml.findall(".//activity-alias")
                           if node.get(ANDROID + "enabled") == "true"]
                if app in SEASONAL_APPS:
                    self.assertEqual(len(aliases), 8)
                    self.assertEqual([node.get(ANDROID + "name") for node in enabled],
                                     ["${applicationId}.icon.summer"])
                    self.assertIsNotNone(xml.find(".//receiver"))
                else:
                    self.assertEqual(aliases, ["${applicationId}.icon.default"])
                    self.assertEqual(len(enabled), 1)
                    self.assertIsNone(xml.find(".//receiver"))
                    launcher = [node for node in xml.findall(".//activity")
                                if node.get(ANDROID + "name") == "${applicationId}.LauncherActivity"]
                    self.assertEqual(len(launcher), 1)
                    self.assertEqual(launcher[0].get(ANDROID + "exported"), "true")
                    self.assertEqual(themes_for(app), ("default",))

    def test_generated_native_resources_use_approved_start(self):
        # Android CI runs this test immediately after prepare_resources.py.
        for app, route in LAUNCH_ROUTES.items():
            with self.subTest(app=app):
                base = OUTPUT / app / "res"
                xml = ET.parse(base / "values/twa.xml")
                strings = {
                    tag.attrib["name"]: (tag.text or "").strip('"')
                    for tag in xml.getroot().findall("string")
                }
                self.assertEqual(strings["launchUrl"], WEB_ORIGIN + route["start"])
                self.assertEqual(strings["hostName"], "ojjuda.kr")
                self.assertEqual(strings["webManifestUrl"], WEB_ORIGIN + route["manifest"])
                bundled = json.loads((base / "raw/web_app_manifest.json").read_text(encoding="utf-8"))
                self.assertEqual(bundled["start_url"], route["start"])
                self.assertEqual(bundled["scope"], route["scope"])
                self.assertEqual(bundled["id"], route["id"])
                self.assertTrue((base / "drawable-nodpi/splash.png").is_file())
                self.assertTrue((base / "mipmap-anydpi-v26/icon_default.xml").is_file()
                                if app not in SEASONAL_APPS
                                else (base / "mipmap-anydpi-v26/icon_summer.xml").is_file())


if __name__ == "__main__":
    unittest.main()
