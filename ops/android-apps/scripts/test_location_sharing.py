"""Native location boundaries; no member data, GPS, emulator or network is used."""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

from prepare_resources import PROJECT, flavor_manifest, main_manifest

ANDROID = '{http://schemas.android.com/apk/res/android}'
PACKAGE = 'kr.ojjuda.agit.location.'


class TestLocationManifest(unittest.TestCase):
    def test_device_settings_are_behind_one_agit_only_route(self):
        name = 'kr.ojjuda.agit.EnableLocationActivity'
        for flavor in ('agit', 'park', 'pajang', 'lifetime', 'star', 'admin'):
            app = ET.fromstring(flavor_manifest(flavor)).find('application')
            routes = app.findall("activity[@" + ANDROID + "name='" + name + "']")
            self.assertEqual(len(routes), int(flavor == 'agit'))
            for activity in routes:
                data = activity.find('intent-filter/data')
                self.assertEqual({k.removeprefix(ANDROID):v for k,v in data.attrib.items()},
                                 {'scheme':'ojjuda', 'host':'agit-location', 'path':'/enable'})
                self.assertEqual(activity.get(ANDROID+'exported'), 'true')

    def test_only_agit_adds_location_permissions(self):
        expected = {'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'FOREGROUND_SERVICE',
                    'FOREGROUND_SERVICE_LOCATION', 'POST_NOTIFICATIONS', 'WAKE_LOCK'}
        # The foreground sampler permissions belong only to Agit. Notifications are shared
        # by all five apps, and 별보기 also declares the two browser location permissions.
        sharing_only = {'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION',
                        'WAKE_LOCK'}
        for app in ('agit', 'park', 'pajang', 'lifetime', 'star'):
            root = ET.fromstring(flavor_manifest(app))
            permissions = {p.get(ANDROID + 'name').removeprefix('android.permission.')
                           for p in root.findall('uses-permission')}
            if app == 'agit':
                self.assertTrue(expected <= permissions, permissions)
            else:
                self.assertEqual(permissions & sharing_only, set(), app)
            self.assertIn('POST_NOTIFICATIONS', permissions, app)
            self.assertEqual('ACCESS_FINE_LOCATION' in permissions, app in ('agit', 'star'), app)
        # The shared manifest keeps no permissions or components of its own.
        common = ET.fromstring(main_manifest())
        self.assertEqual(common.findall('uses-permission'), [])
        self.assertIsNotNone(common.find('application'))

    def test_agit_location_hardware_is_optional(self):
        root = ET.fromstring(flavor_manifest('agit'))
        features = {feature.get(ANDROID + 'name'): feature.get(ANDROID + 'required')
                    for feature in root.findall('uses-feature')}
        for name in ('android.hardware.location', 'android.hardware.location.gps',
                     'android.hardware.location.network'):
            self.assertEqual(features.get(name), 'false',
                             f'Optional sharing must not filter out devices without {name}')

    def test_only_visible_consent_is_exported_and_sampler_is_private(self):
        app = ET.fromstring(flavor_manifest('agit')).find('application')
        activity = app.find("activity[@" + ANDROID + "name='" + PACKAGE + "LocationSharingActivity']")
        self.assertEqual(activity.get(ANDROID + 'exported'), 'true')
        route = activity.find('intent-filter/data')
        self.assertEqual({k.removeprefix(ANDROID): v for k, v in route.attrib.items()},
                         {'scheme': 'ojjuda', 'host': 'doori-location', 'path': '/share'})
        service = app.find("service[@" + ANDROID + "name='" + PACKAGE + "LocationSharingService']")
        self.assertEqual(service.get(ANDROID + 'exported'), 'false')
        self.assertEqual(service.get(ANDROID + 'foregroundServiceType'), 'location')
        receiver = app.find("receiver[@" + ANDROID + "name='" + PACKAGE + "LocationSharingWakeReceiver']")
        self.assertEqual(receiver.get(ANDROID + 'exported'), 'false')
        self.assertEqual(receiver.findall('intent-filter'), [], 'No boot/implicit restart of location collection')

    def test_other_flavors_have_no_location_components(self):
        for app in ('park', 'pajang', 'lifetime', 'star'):
            xml = ET.fromstring(flavor_manifest(app))
            self.assertFalse(any(PACKAGE in element.get(ANDROID + 'name', '') for element in xml.iter()))

    def test_real_policy_rejects_untrusted_entries_and_expired_or_stale_samples(self):
        java_home = os.environ.get('JAVA_HOME')
        javac = str(Path(java_home) / 'bin/javac') if java_home else shutil.which('javac')
        java = str(Path(java_home) / 'bin/java') if java_home else shutil.which('java')
        self.assertTrue(javac and java, 'A JDK is required; these tests do not silently skip native policy verification')
        policy = PROJECT / 'app/src/agit/java/kr/ojjuda/agit/location/LocationSharePolicy.java'
        regression = PROJECT / 'app/src/testAgit/java/kr/ojjuda/agit/location/LocationSharePolicyRegression.java'
        with tempfile.TemporaryDirectory(prefix='doori-native-policy-') as output:
            subprocess.run([javac, '--release', '8', '-d', output, str(policy), str(regression)], check=True)
            subprocess.run([java, '-cp', output, PACKAGE + 'LocationSharePolicyRegression'], check=True)


if __name__ == '__main__':
    unittest.main()
