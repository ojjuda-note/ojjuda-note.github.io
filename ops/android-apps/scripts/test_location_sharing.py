"""Native location boundaries; no member data, GPS, emulator or network is used."""
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

from prepare_resources import flavor_manifest, main_manifest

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

    def test_location_permissions_are_separate_for_each_app(self):
        expected = {'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'POST_NOTIFICATIONS'}
        sharing_only = {'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION',
                        'WAKE_LOCK'}
        for app in ('agit', 'park', 'pajang', 'lifetime', 'star'):
            root = ET.fromstring(flavor_manifest(app))
            permissions = {p.get(ANDROID + 'name').removeprefix('android.permission.')
                           for p in root.findall('uses-permission')}
            if app == 'agit':
                self.assertTrue(expected <= permissions, permissions)
            if app == 'lifetime':
                self.assertEqual(permissions & sharing_only, {'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION'})
                self.assertTrue({'ACTIVITY_RECOGNITION', 'health.READ_STEPS', 'FOREGROUND_SERVICE_HEALTH'} <= permissions)
                self.assertFalse({'ACCESS_BACKGROUND_LOCATION','health.WRITE_STEPS','health.READ_SLEEP'} & permissions)
                services = root.find('application').findall('service')
                for name, kind in [('PathService','location'),('WalkService','health')]:
                    service, = [s for s in services if s.get(ANDROID+'name').endswith('.'+name)]
                    self.assertEqual(service.get(ANDROID+'exported'), 'false')
                    self.assertEqual(service.get(ANDROID+'foregroundServiceType'), kind)
            else:
                self.assertEqual(permissions & sharing_only, set(), app)
                self.assertNotIn('health.READ_STEPS', permissions)
                self.assertNotIn('ACTIVITY_RECOGNITION', permissions)
            self.assertIn('POST_NOTIFICATIONS', permissions, app)
            self.assertEqual('ACCESS_FINE_LOCATION' in permissions, app in ('agit', 'star', 'lifetime'), app)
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
                             f'Optional location must not filter out devices without {name}')

    def test_no_background_location_or_couple_routes(self):
        doc = flavor_manifest('agit')
        self.assertNotIn('doori-location', doc)
        self.assertNotIn('LocationSharing', doc)
        self.assertNotIn('ACCESS_BACKGROUND_LOCATION', doc)
        app = ET.fromstring(doc).find('application')
        self.assertNotIn('OutingMapActivity', doc)
        self.assertNotIn('OutingFixActivity', doc)
        self.assertNotIn('PostMessageService', doc)
        self.assertEqual(app.get(ANDROID + 'allowBackup'), 'false')
        launcher = app.find("activity[@" + ANDROID + "name='${applicationId}.LauncherActivity']")
        self.assertEqual(launcher.get(ANDROID + 'theme'), '@android:style/Theme.Material.Light.NoActionBar')

    def test_other_flavors_have_no_location_components(self):
        for app in ('park', 'pajang', 'lifetime', 'star'):
            xml = ET.fromstring(flavor_manifest(app))
            self.assertFalse(any(PACKAGE in element.get(ANDROID + 'name', '') for element in xml.iter()))

if __name__ == '__main__':
    unittest.main()
