"""Native app launch tests; run after prepare_resources.py in Android CI."""
import json
import re
import subprocess
import tempfile
from datetime import date
import unittest
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit
from xml.etree import ElementTree as ET

from launch_routes import LAUNCH_ROUTES, NEW_APPS, WEB_ORIGIN, direct_entry
from prepare_resources import OUTPUT, PROJECT, app_links_filters, flavor_manifest, themes_for, initial_theme, LAUNCHER_ART, CALENDAR_PATH

ANDROID = "{http://schemas.android.com/apk/res/android}"
BASELINE_APPS = ("agit", "park", "pajang")


class TestNativeLaunchRoutes(unittest.TestCase):
    def test_lifetime_channel_manifest_is_pinned_and_read_only(self):
        lifetime = ET.fromstring(flavor_manifest("lifetime"))
        queries = lifetime.findall("queries")
        self.assertEqual(len(queries), 1)
        self.assertIsNotNone(queries[0].find("package[@" + ANDROID + "name='com.android.chrome']"))
        self.assertIsNotNone(queries[0].find("intent/action[@" + ANDROID + "name='android.support.customtabs.action.CustomTabsService']"))
        service = lifetime.find(".//service[@" + ANDROID + "name='androidx.browser.customtabs.PostMessageService']")
        self.assertIsNotNone(service)
        self.assertEqual(service.get(ANDROID + "exported"), "true")
        for name, kind in [("WalkService", "health"), ("PathService", "location")]:
            component = lifetime.find(".//service[@" + ANDROID + "name='kr.ojjuda.lifetime.recording." + name + "']")
            self.assertIsNotNone(component)
            self.assertEqual(component.get(ANDROID + "exported"), "false")
            self.assertEqual(component.get(ANDROID + "foregroundServiceType"), kind)
        for app in set(LAUNCH_ROUTES) - {"lifetime"}:
            xml = ET.fromstring(flavor_manifest(app))
            self.assertIsNone(xml.find(".//service[@" + ANDROID + "name='androidx.browser.customtabs.PostMessageService']"))
            self.assertIsNone(xml.find("queries/package[@" + ANDROID + "name='com.android.chrome']"))

    def test_lifetime_channel_state_machine(self):
        # Also runs in the existing manual Android CI (before Gradle). The
        # same harness is used by tests/lifetime-channel.test.cjs.
        source = (PROJECT / "app/src/lifetime/java/kr/ojjuda/lifetime/DeviceChannel.java").read_text()
        harness = (PROJECT / "scripts/DeviceChannelCheck.java").read_text()
        imports = re.findall(r"^import .*;$", source, re.MULTILINE)
        source = re.sub(r"^package[^;]+;|^import .*;$", "", source, flags=re.MULTILINE)
        harness = re.sub(r"^package[^;]+;", "", harness)
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "DeviceChannelCheck.java"
            file.write_text("\n".join(imports) + "\n" + harness + "\n" + source, encoding="utf-8")
            result = subprocess.run(["java", str(file)], check=True, capture_output=True, text=True)
            self.assertEqual(result.stdout.strip(), "ok")

    def test_every_app_opens_its_service_instead_of_a_second_splash(self):
        self.assertEqual(set(LAUNCH_ROUTES), {"agit", "park", "pajang", "lifetime", "star", "sleep", "admin"})
        self.assertEqual(LAUNCH_ROUTES["agit"]["start"], "/world.html?tab=hub&play_store=1")
        self.assertEqual(LAUNCH_ROUTES["park"]["start"], "/park/")
        self.assertEqual(LAUNCH_ROUTES["pajang"]["start"], "/features/pajang/")
        self.assertEqual(LAUNCH_ROUTES["lifetime"]["start"], "/lifetime/")
        self.assertEqual(LAUNCH_ROUTES["star"]["start"], "/star/")
        self.assertEqual(LAUNCH_ROUTES["sleep"]["start"], "/sleep/")
        self.assertEqual(LAUNCH_ROUTES["admin"]["start"], "/admin/")
        for app, route in LAUNCH_ROUTES.items():
            with self.subTest(app=app):
                baseline_path = PROJECT / "baselines" / (app + ".json")
                if app in BASELINE_APPS:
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
                sizes = ["192x192", "512x512"] if app == "admin" else ["192x192", "512x512", "512x512"]
                self.assertEqual([icon["sizes"] for icon in manifest_json["icons"]], sizes)

    @unittest.skipUnless((PROJECT.parents[1] / "admin/manifest.webmanifest").is_file(),
                         "the public site is outside the sparse Android checkout")
    def test_admin_public_manifest_matches_native_manifest(self):
        _, manifest = direct_entry("admin", None)
        repo = PROJECT.parents[1]
        published = json.loads((repo / "admin/manifest.webmanifest").read_text(encoding="utf-8"))
        published_icons = published.pop("icons")
        native_icons = manifest.pop("icons")
        self.assertEqual(published, manifest)
        self.assertEqual(len(published_icons), len(native_icons))
        for icon, native_icon in zip(published_icons, native_icons):
            source = urlsplit(icon["src"])
            # Web artwork may refresh its cache version without changing the
            # native app's icon paths, dimensions, type, or manifest identity.
            self.assertLessEqual({key for key, _ in parse_qsl(source.query)}, {"v"})
            self.assertEqual({**icon, "src": source._replace(query="").geturl()}, native_icon)
            data = (repo / source.path.lstrip("/")).read_bytes()
            edge = int(icon["sizes"].split("x")[0])
            self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual(int.from_bytes(data[16:20], "big"), edge)
            self.assertEqual(int.from_bytes(data[20:24], "big"), edge)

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
                ("/sleep/", "sleep"), ("/sleeping", None),
                ("/admin", "admin"), ("/admin/", "admin"), ("/admin/focus-review/", "admin"),
                ("/administrator/", None), ("/parked/", None), ("/pajang-story/", None), ("/world.html", None),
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
                    if host == "ojjuda.com" and expected in ("lifetime", "star", "sleep", "admin"):
                        expected = None
                    self.assertEqual(owners, [expected] if expected else [])

    def test_only_one_launcher_per_app_with_previous_component_ids_preserved(self):
        for app in LAUNCH_ROUTES:
            for initial in LAUNCHER_ART:
                with self.subTest(app=app, initial=initial):
                    xml = ET.fromstring(flavor_manifest(app, initial))
                    all_aliases = xml.findall(".//activity-alias")
                    launchers = [a for a in all_aliases if a.find(
                        "intent-filter/category[@" + ANDROID + "name='android.intent.category.LAUNCHER']") is not None]
                    enabled = [a for a in launchers if a.get(ANDROID + "enabled") == "true"]
                    self.assertEqual(len(launchers), 28)
                    self.assertEqual([a.get(ANDROID + "name") for a in enabled],
                                     ["${applicationId}.icon." + initial])
                    self.assertEqual([a.get(ANDROID + "name") for a in launchers],
                                     ["${applicationId}.icon." + key for key in themes_for(app)])
                    for a in all_aliases:
                        self.assertEqual(a.get(ANDROID + "targetActivity"), "${applicationId}.LauncherActivity")
                    bridge = [a for a in all_aliases if a not in launchers]
                    self.assertEqual([a.get(ANDROID + "name") for a in bridge],
                                     ["${applicationId}.icon.default"] if app in ("lifetime", "star") else [])
                    for a in bridge:
                        self.assertIsNone(a.find("intent-filter"))
                    self.assertIsNotNone(xml.find(".//service[@" + ANDROID + "name='kr.ojjuda.shell.SeasonalIconJobService']"))
                    if app == "sleep":
                        self.assertNotIn("trusted", flavor_manifest(app, initial))
                        self.assertEqual(xml.find(".//service").get(ANDROID + "foregroundServiceType"), "mediaPlayback")
                        self.assertIsNotNone(xml.find(".//activity[@" + ANDROID + "name='${applicationId}.LauncherActivity']"))
                        continue
                    self.assertIsNotNone(xml.find(".//receiver[@" + ANDROID + "name='kr.ojjuda.shell.SeasonalIconReceiver']"))
                    self.assertIsNotNone(xml.find(".//activity[@" + ANDROID + "name='${applicationId}.LauncherActivity']"))

    def test_initial_theme_matches_the_korean_calendar(self):
        self.assertEqual(len(set(LAUNCHER_ART.values())), 24)
        for month in range(1, 13):
            self.assertEqual(LAUNCHER_ART[initial_theme(date(2036, month, 17))], f"m{month:02}")
        for day, expected in [
            ("2026-11-30", "m11"), ("2026-12-01", "m12"), ("2026-12-18", "christmas"), ("2026-12-25", "christmas"),
            ("2026-12-26", "newyear"), ("2027-01-01", "newyear"), ("2027-01-02", "m01"), ("2028-02-22", "m02"), ("2028-02-23", "samil"),
        ]:
            self.assertEqual(initial_theme(date.fromisoformat(day)), expected)
        for event in json.loads(CALENDAR_PATH.read_text())["datedEvents"]:
            for name in ("start", "eventDate", "end"):
                expected = event['theme']
                if event[name] in ('2030-05-02', '2033-04-29'):
                    expected = 'children'
                self.assertEqual(initial_theme(date.fromisoformat(event[name])), expected, event[name])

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
                self.assertEqual((base / "raw/seasonal_icon_calendar.json").read_text(), CALENDAR_PATH.read_text())
                active = ET.parse(base.parent / "AndroidManifest.xml").findall(".//activity-alias")
                self.assertEqual([a.get(ANDROID + "icon") for a in active
                                  if a.get(ANDROID + "enabled") == "true" and a.find("intent-filter") is not None],
                                 ["@mipmap/icon_" + strings["launcher_initial_theme"]])
                self.assertFalse(list(base.glob("mipmap-*/*.png")))
                for alias in themes_for(app):
                    self.assertEqual(ET.parse(base / f"mipmap-anydpi/icon_{alias}.xml").getroot().tag, "vector")
                    adaptive = ET.parse(base / f"mipmap-anydpi-v26/icon_{alias}.xml").getroot()
                    self.assertEqual(adaptive.tag, "adaptive-icon")
                    bg = adaptive.find("background").get(ANDROID + "drawable")
                    self.assertEqual(bg, "@drawable/monthly_" + alias)
                    self.assertEqual(ET.parse(base / f"drawable/monthly_{alias}.xml").getroot().tag, "vector")


if __name__ == "__main__":
    unittest.main()
