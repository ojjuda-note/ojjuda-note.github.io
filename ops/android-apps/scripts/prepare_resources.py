#!/usr/bin/env python3
"""Build the local monthly launcher artwork and TWA resources. No signing."""
import hashlib
import json
import os
from datetime import date, datetime, timedelta, timezone
import shutil
import struct
import subprocess
from pathlib import Path
from xml.sax.saxutils import escape

from launch_routes import LAUNCH_ROUTES, NEW_APPS, direct_entry

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parent.parent
OUTPUT = PROJECT / 'app/build/generated/seasonal'
APPS = tuple(LAUNCH_ROUTES)
BASELINE_APPS = ('agit', 'park', 'pajang')
LEGACY_DEFAULT_ALIASES = ('lifetime', 'star')
CALENDAR_THEMES = ('spring', 'summer', 'autumn', 'winter', 'newyear', 'seollal', 'chuseok', 'christmas')
# Retain the older alias component IDs when adding the extra monthly designs.
# The first twelve keys, in order, are the ordinary months of the year.
LAUNCHER_ART = {
    'winter': 'm01', 'm02': 'm02', 'spring': 'm03', 'm04': 'm04',
    'm05': 'm05', 'summer': 'm06', 'm07': 'm07', 'm08': 'm08',
    'autumn': 'm09', 'm10': 'm10', 'm11': 'm11', 'christmas': 'christmas',
    'newyear': 'newyear', 'seollal': 'seollal', 'chuseok': 'chuseok',
}
THEMES = tuple(LAUNCHER_ART)
CALENDAR_PATH = REPO / 'shared/app-icons/calendar.json'


def initial_theme(today=None):
    """Use the build's Seoul date until the device can apply its local date."""
    if today is None:
        override = os.environ.get('OJJUDA_ICON_DATE')
        today = date.fromisoformat(override) if override else datetime.now(timezone(timedelta(hours=9))).date()
    if today.month == 12:
        return 'christmas' if today.day <= 25 else 'newyear'
    if today.month == 1 and today.day == 1:
        return 'newyear'
    calendar = json.loads(CALENDAR_PATH.read_text(encoding='utf-8'))
    for event in calendar['datedEvents']:
        if event['theme'] in ('seollal', 'chuseok') and event['start'] <= today.isoformat() <= event['end']:
            return event['theme']
    return THEMES[today.month - 1]


# Foreground map location belongs only to Agit; the other reconstructed apps keep their permissions.
AGIT_LOCATION_PERMISSIONS = '''
  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
'''
# Foreground map location is optional; users can open Agit without location hardware.
AGIT_LOCATION_FEATURES = '''
  <uses-feature android:name="android.hardware.location" android:required="false" />
  <uses-feature android:name="android.hardware.location.gps" android:required="false" />
  <uses-feature android:name="android.hardware.location.network" android:required="false" />
'''
AGIT_LOCATION_COMPONENTS = '''
    <activity android:name="kr.ojjuda.agit.EnableLocationActivity" android:exported="true"
        android:theme="@android:style/Theme.Translucent.NoTitleBar"
        android:excludeFromRecents="true" android:configChanges="orientation|screenSize|keyboardHidden">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="ojjuda" android:host="agit-location" android:path="/enable" />
      </intent-filter>
    </activity>
'''


LIFETIME_PERMISSIONS = '''
  <uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />
  <uses-permission android:name="com.google.android.gms.permission.ACTIVITY_RECOGNITION" android:maxSdkVersion="28" />
  <uses-permission android:name="android.permission.health.READ_STEPS" />
  <uses-permission android:name="android.permission.health.READ_SLEEP" />
  <uses-permission android:name="android.permission.READ_CALENDAR" />
  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_HEALTH" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
  <uses-feature android:name="android.hardware.location" android:required="false" />
  <uses-feature android:name="android.hardware.location.gps" android:required="false" />
  <uses-feature android:name="android.hardware.location.network" android:required="false" />
  <uses-feature android:name="android.hardware.sensor.stepcounter" android:required="false" />
  <uses-feature android:name="android.hardware.sensor.stepdetector" android:required="false" />
'''
LIFETIME_COMPONENTS = '''
    <activity android:name="kr.ojjuda.lifetime.recording.TrackingActivity"
        android:exported="true" android:launchMode="singleTop"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="ojjuda" android:host="lifetime" android:path="/tracking" />
      </intent-filter>
    </activity>
    <activity android:name="kr.ojjuda.lifetime.recording.CalendarActivity"
        android:exported="true" android:launchMode="singleTop"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="ojjuda" android:host="lifetime" android:path="/calendar" />
      </intent-filter>
    </activity>
    <activity android:name="kr.ojjuda.lifetime.recording.PrivacyActivity"
        android:exported="true" android:permission="android.permission.START_VIEW_PERMISSION_USAGE"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">
      <intent-filter>
        <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
        <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
      </intent-filter>
    </activity>
    <receiver android:name="kr.ojjuda.lifetime.recording.SleepReceiver" android:exported="false" />
    <receiver android:name="kr.ojjuda.lifetime.recording.WalkBootReceiver" android:exported="false">
      <intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /></intent-filter>
    </receiver>
    <service android:name="kr.ojjuda.lifetime.recording.WalkService" android:exported="false" android:foregroundServiceType="health" />
    <service android:name="kr.ojjuda.lifetime.recording.PathService" android:exported="false" android:foregroundServiceType="location" />
    <service android:name="androidx.browser.customtabs.PostMessageService" android:exported="true" />
'''


def xml_string(value):
    # Android resource quoting preserves JSON quotation marks and Korean text literally.
    return '"' + escape(str(value)).replace('\\', '\\\\').replace('"', '\\"').replace("'", "\\'") + '"'


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8')


def metadata(indent='      '):
    pairs = [
        ('android.support.customtabs.trusted.DEFAULT_URL', 'value', '@string/launchUrl'),
        ('android.support.customtabs.trusted.STATUS_BAR_COLOR', 'resource', '@color/colorPrimary'),
        ('android.support.customtabs.trusted.STATUS_BAR_COLOR_DARK', 'resource', '@color/colorPrimaryDark'),
        ('android.support.customtabs.trusted.NAVIGATION_BAR_COLOR', 'resource', '@color/navigationColor'),
        ('android.support.customtabs.trusted.NAVIGATION_BAR_COLOR_DARK', 'resource', '@color/navigationColorDark'),
        ('androix.browser.trusted.NAVIGATION_BAR_DIVIDER_COLOR', 'resource', '@color/navigationDividerColor'),
        ('androix.browser.trusted.NAVIGATION_BAR_DIVIDER_COLOR_DARK', 'resource', '@color/navigationDividerColorDark'),
        ('android.support.customtabs.trusted.SPLASH_IMAGE_DRAWABLE', 'resource', '@drawable/splash'),
        ('android.support.customtabs.trusted.SPLASH_SCREEN_BACKGROUND_COLOR', 'resource', '@color/backgroundColor'),
        ('android.support.customtabs.trusted.SPLASH_SCREEN_FADE_OUT_DURATION', 'value', '@integer/splashScreenFadeOutDuration'),
        ('android.support.customtabs.trusted.FILE_PROVIDER_AUTHORITY', 'value', '@string/providerAuthority'),
        ('android.support.customtabs.trusted.FALLBACK_STRATEGY', 'value', '@string/fallbackType'),
        ('android.support.customtabs.trusted.SCREEN_ORIENTATION', 'value', '@string/orientation'),
        ('android.support.customtabs.trusted.ADDITIONAL_TRUSTED_ORIGINS', 'resource', '@array/additional_trusted_origins'),
        ('android.app.shortcuts', 'resource', '@xml/shortcuts'),
    ]
    return '\n'.join(f'{indent}<meta-data android:name="{name}" android:{kind}="{value}" />' for name, kind, value in pairs)


def app_links_filters(app):
    # Shared login and query-routed World links can belong to more than one service.
    # The browser resolves those; each app claims only unambiguous service paths.
    directories = {
        'agit': ('agit', 'groups'),
        'park': ('park', 'note'),
        'pajang': ('pajang', 'features/pajang'),
        'lifetime': ('lifetime',),
        'star': ('star',),
        'sleep': ('sleep',),
        'admin': ('admin',),
    }[app]
    hosts = ('ojjuda.kr', 'ojjuda.com') if app in BASELINE_APPS else ('ojjuda.kr',)
    filters = []
    for host in hosts:
        rules = []
        if host == 'ojjuda.com' and app == 'park':
            rules.append(('path', '/'))  # Original Park app start URL.
        for directory in directories:
            rules.extend([('path', '/' + directory), ('pathPrefix', '/' + directory + '/')])
        paths = '\n'.join(f'        <data android:{kind}="{value}" />' for kind, value in rules)
        filters.append(f'''      <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="https" android:host="{host}" />
{paths}
      </intent-filter>''')
    return '\n'.join(filters)


def main_manifest():
    """Shared manifest: product components live in each flavor manifest."""
    return '''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <queries><intent><action android:name="android.intent.action.VIEW" /><category android:name="android.intent.category.BROWSABLE" /><data android:scheme="https" /></intent></queries>
  <application />
</manifest>
'''


def flavor_manifest(app, initial=None):
    initial = initial or initial_theme()
    if initial not in LAUNCHER_ART:
        raise ValueError(f'Unknown initial launcher: {initial}')
    permissions = '  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n'
    if app == 'agit':
        permissions = AGIT_LOCATION_PERMISSIONS + AGIT_LOCATION_FEATURES
    elif app == 'lifetime':
        permissions += LIFETIME_PERMISSIONS
    elif app == 'star':
        permissions += ('  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n'
                        '  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n')
    # Keep one queries block. Chrome is explicitly discoverable for Lifetime's
    # pinned channel, even when another TWA provider is preferred.
    channel_queries = ('<package android:name="com.android.chrome" />'
                       '<intent><action android:name="android.support.customtabs.action.CustomTabsService" /></intent>'
                       if app == 'lifetime' else '')
    aliases = []
    if app in LEGACY_DEFAULT_ALIASES:
        # Old pinned explicit intents still resolve, but the launcher never lists this bridge.
        aliases.append(f'''    <activity-alias android:name="${{applicationId}}.icon.default"
        android:targetActivity="${{applicationId}}.LauncherActivity"
        android:enabled="true" android:exported="true"
        android:label="@string/launcherName" android:icon="@mipmap/icon_{initial}">
{metadata()}
    </activity-alias>''')
    for theme in THEMES:
        enabled = str(theme == initial).lower()
        aliases.append(f'''    <activity-alias android:name="${{applicationId}}.icon.{theme}"
        android:targetActivity="${{applicationId}}.LauncherActivity"
        android:enabled="{enabled}" android:exported="true"
        android:label="@string/launcherName" android:icon="@mipmap/icon_{theme}">
      <intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter>
{metadata()}
    </activity-alias>''')
    if app == 'sleep':
        icons = '\n'.join(aliases).replace(metadata(), '')
        return f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.WAKE_LOCK" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
  <application android:allowBackup="false" android:label="@string/appName"
      android:icon="@mipmap/icon_{initial}" android:theme="@android:style/Theme.Material.NoActionBar">
    <activity android:name="${{applicationId}}.LauncherActivity" android:exported="true"
        android:launchMode="singleTask" android:configChanges="orientation|screenSize|keyboardHidden|screenLayout|smallestScreenSize">
{app_links_filters(app)}
    </activity>
{icons}
    <service android:name="${{applicationId}}.SleepService" android:exported="false"
        android:stopWithTask="true" android:foregroundServiceType="mediaPlayback" />
  </application>
</manifest>
'''
    activity_options = ('android:theme="@android:style/Theme.Material.Light.NoActionBar" '
                        'android:configChanges="orientation|screenSize|keyboardHidden|screenLayout|smallestScreenSize" '
                        'android:windowSoftInputMode="adjustResize" ' if app == 'agit' else '')
    return '''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
''' + permissions + '''  <queries><intent><action android:name="android.intent.action.VIEW" /><category android:name="android.intent.category.BROWSABLE" /><data android:scheme="https" /></intent>''' + channel_queries + '''</queries>
  <application android:name="${applicationId}.Application" android:allowBackup="''' + ('false' if app in ('agit', 'lifetime') else 'true') + '''"
      android:extractNativeLibs="false" android:supportsRtl="true"
      android:icon="@mipmap/icon_''' + initial + '''" android:label="@string/appName"
      android:theme="@android:style/Theme.Translucent.NoTitleBar"
      android:manageSpaceActivity="com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity">
    <meta-data android:name="asset_statements" android:resource="@string/assetStatements" />
    <meta-data android:name="web_manifest_url" android:value="@string/webManifestUrl" />
    <meta-data android:name="twa_generator" android:value="@string/generatorApp" />
    <activity android:name="com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity"
        android:enabled="@bool/enableSiteSettingsShortcut" android:exported="false" android:excludeFromRecents="true">
      <meta-data android:name="android.support.customtabs.trusted.MANAGE_SPACE_URL" android:value="@string/launchUrl" />
      <intent-filter><action android:name="android.intent.action.APPLICATION_PREFERENCES" /><category android:name="android.intent.category.DEFAULT" /></intent-filter>
    </activity>
    <!-- Keep the old actual activity enabled for existing explicit/deep-link intents. -->
    <activity android:name="${applicationId}.LauncherActivity" android:exported="true"
        ''' + activity_options + '''android:alwaysRetainTaskState="true" android:label="@string/launcherName">
''' + metadata() + '''
''' + app_links_filters(app) + '''
    </activity>
''' + '\n'.join(aliases) + '''
    <activity android:name="com.google.androidbrowserhelper.trusted.FocusActivity" />
    <activity android:name="com.google.androidbrowserhelper.trusted.WebViewFallbackActivity" android:configChanges="orientation|screenSize" />
    <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider"
        android:exported="false" android:grantUriPermissions="true">
      <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/filepaths" />
    </provider>
    <service android:name="${applicationId}.DelegationService" android:enabled="@bool/enableNotification" android:exported="@bool/enableNotification">
      <intent-filter><action android:name="android.support.customtabs.trusted.TRUSTED_WEB_ACTIVITY_SERVICE" /><category android:name="android.intent.category.DEFAULT" /></intent-filter>
    </service>
    <service android:name="kr.ojjuda.shell.SeasonalIconJobService" android:exported="true" android:permission="android.permission.BIND_JOB_SERVICE" />
    <receiver android:name="kr.ojjuda.shell.SeasonalIconReceiver" android:exported="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
        <action android:name="android.intent.action.TIME_SET" />
        <action android:name="android.intent.action.TIMEZONE_CHANGED" />
      </intent-filter>
    </receiver>
''' + (AGIT_LOCATION_COMPONENTS if app == 'agit' else LIFETIME_COMPONENTS if app == 'lifetime' else '') + '''  </application>
</manifest>
'''


def themes_for(app):
    if app not in APPS:
        raise ValueError(f'Unknown app: {app}')
    return THEMES


def prepare():
    from monthly_art import write_icon

    magick = shutil.which('magick')
    if not magick:
        raise SystemExit('ImageMagick 7 (magick) is required for splash images.')
    initial = initial_theme()
    masters = {}
    for app in APPS:
        if app in BASELINE_APPS:
            baseline = PROJECT / f'baselines/{app}.json'
            if not baseline.is_file():
                raise SystemExit(f'Missing verified original metadata: {baseline.name}')
        elif app not in NEW_APPS:
            raise SystemExit(f'Unknown app without baseline: {app}')
        splash_name = 'summer' if app in BASELINE_APPS else 'default'
        source = REPO / f'brand/app-icons/seasonal/{app}/{splash_name}.png'
        if app == 'sleep':
            source = PROJECT / 'app/src/sleep/moon.png'
        if not source.is_file():
            raise SystemExit(f'Missing prepared splash: {source.relative_to(REPO)}')
        data = source.read_bytes()
        if data[:8] != b'\x89PNG\r\n\x1a\n' or struct.unpack('>II', data[16:24]) != (1024, 1024):
            raise SystemExit(f'Splash master must be 1024×1024 PNG: {source.name}')
        opaque = subprocess.check_output([magick, 'identify', '-format', '%[opaque]', str(source)], text=True)
        if opaque.lower() != 'true':
            raise SystemExit(f'Splash master must be opaque: {source.name}')
        masters[app] = source
    calendar_text = CALENDAR_PATH.read_text(encoding='utf-8')
    calendar = json.loads(calendar_text)
    if calendar.get('schemaVersion') != 1 or calendar.get('timezone') != 'Asia/Seoul' or set(calendar.get('themes', [])) != set(CALENDAR_THEMES):
        raise SystemExit('Unsupported shared calendar')
    # Only this generator owns this build directory. Drop obsolete density-specific PNGs.
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    write(OUTPUT / 'main/AndroidManifest.xml', main_manifest())
    inventory = []
    for app in APPS:
        if app in BASELINE_APPS:
            baseline = json.loads((PROJECT / f'baselines/{app}.json').read_text())
            if baseline['package'] != f'kr.ojjuda.{app}':
                raise SystemExit(f'Unexpected original package for {app}')
            colors, booleans, integers = baseline['colors'], baseline['booleans'], baseline['integers']
            origins = ('https://ojjuda.kr', 'https://ojjuda.com')
        else:
            baseline = None
            spec = NEW_APPS[app]
            colors, booleans, integers = spec['colors'], spec['booleans'], spec['integers']
            origins = ('https://ojjuda.kr',)
        booleans = {**booleans, 'enableNotification': True}
        res = OUTPUT / app / 'res'
        write(OUTPUT / app / 'AndroidManifest.xml', flavor_manifest(app, initial))
        strings, web_manifest = direct_entry(app, baseline)
        strings['launcher_initial_theme'] = initial
        statements = [{'relation': ['delegate_permission/common.handle_all_urls'], 'target': {'namespace': 'web', 'site': origin}} for origin in origins]
        strings['assetStatements'] = json.dumps(statements, ensure_ascii=False)
        strings['generatorApp'] = 'ojjuda-seasonal-reconstruction' if baseline else 'ojjuda-twa'
        if app == 'sleep':
            strings['generatorApp'] = 'ojjuda-native'
        entries = [f'  <string name="{key}" translatable="false">{xml_string(value)}</string>' for key, value in strings.items()]
        entries += [f'  <color name="{key}">{value}</color>' for key, value in colors.items()]
        entries += [f'  <bool name="{key}">{str(value).lower()}</bool>' for key, value in booleans.items()]
        entries += [f'  <integer name="{key}">{value}</integer>' for key, value in integers.items()]
        if baseline:
            entries.append('  <string-array name="additional_trusted_origins"><item>https://ojjuda.com</item></string-array>')
        else:
            entries.append('  <string-array name="additional_trusted_origins" />')
        write(res / 'values/twa.xml', '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + '\n'.join(entries) + '\n</resources>\n')
        write(res / 'xml/filepaths.xml', '<paths xmlns:android="http://schemas.android.com/apk/res/android"><files-path name="twa_splash" path="twa_splash/"/></paths>\n')
        write(res / 'xml/shortcuts.xml', '<shortcuts xmlns:android="http://schemas.android.com/apk/res/android" />\n')
        write(res / 'raw/seasonal_icon_calendar.json', calendar_text)
        write(res / 'raw/web_app_manifest.json', json.dumps(web_manifest, ensure_ascii=False, indent=2) + '\n')
        for alias, artwork in LAUNCHER_ART.items():
            write_icon(res, app, artwork, alias)
        for xml in sorted(res.glob('*/*.xml')):
            if xml.parent.name.startswith(('drawable', 'mipmap')):
                raw = xml.read_bytes()
                inventory.append({'path': str(xml.relative_to(OUTPUT)), 'size': len(raw),
                                  'sha256': hashlib.sha256(raw).hexdigest()})
        splash = res / 'drawable-nodpi/splash.png'
        splash.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([magick, str(masters[app]), '-resize', '512x512', '-strip', str(splash)], check=True)
    write(OUTPUT / 'inventory.json', json.dumps(inventory, indent=2) + '\n')
    print(f'Prepared {len(THEMES) * len(APPS)} launcher designs, {len(APPS)} app manifests and {len(APPS)} bundled calendars. No signing performed.')


if __name__ == '__main__':
    prepare()

