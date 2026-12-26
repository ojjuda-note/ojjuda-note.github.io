"""Reviewed direct start routes for the rebuilt Android TWA variants.

Original AAB metadata in baselines/ stays immutable. A signed app update is
required before an already installed native app can use these new URLs.

New products have no original AAB, so their native
strings and web manifest are defined here instead of being read from a
baseline.
"""
from copy import deepcopy
from monthly_art import BRANDS
from urllib.parse import urlparse

WEB_ORIGIN = "https://ojjuda.kr"
LAUNCH_ROUTES = {
    "agit": {
        "start": "/world.html?tab=hub&play_store=1",
        "manifest": "/manifest.webmanifest",
        "id": "/world.html",
        "scope": "/",
        "icons": "/",
    },
    "park": {
        "start": "/park/",
        "manifest": "/park/manifest.webmanifest",
        "id": "/world.html?place=park",
        "scope": "/park/",
        "icons": "/park/assets/",
    },
    "pajang": {
        "start": "/features/pajang/",
        "manifest": "/features/pajang/manifest.webmanifest",
        "id": "/features/pajang/",
        "scope": "/features/pajang/",
        "icons": "/features/pajang/assets/",
    },
    "lifetime": {
        "start": "/lifetime/",
        "manifest": "/lifetime/manifest.webmanifest",
        "id": "/lifetime/",
        "scope": "/lifetime/",
        "icons": "/lifetime/",
    },
    "star": {
        "start": "/star/",
        "manifest": "/star/manifest.webmanifest",
        "id": "/star/",
        "scope": "/star/",
        "icons": "/star/",
    },
    "sleep": {
        "start": "/sleep/", "manifest": "/sleep/manifest.webmanifest",
        "id": "/sleep/", "scope": "/sleep/", "icons": "/sleep/",
    },
    "admin": {
        "start": "/admin/",
        "manifest": "/admin/manifest.webmanifest",
        "id": "/admin/",
        "scope": "/admin/",
        "icons": "/admin/app/",
    },
}

# New products: no original upload exists, so these values are the source of truth.
NEW_APPS = {
    "sleep": {
        "name": "오쭈다 별밤", "short_name": "오쭈다 별밤",
        "description": "90분 동안 함께하는 밤의 풍경과 소리",
        "colors": {"backgroundColor": "#ff000000", "colorPrimary": "#ff000000"},
        "booleans": {}, "integers": {},
    },
    "lifetime": {
        "name": "오쭈다 건강노트",
        "short_name": "오쭈다 건강노트",
        "description": "내 생의 24시간과 오늘의 걸음, 수면, 생리 주기, 병원 일정, 하루 이동 경로를 한곳에서 확인하세요.",
        "colors": {
            "backgroundColor": "#fff5f6f8",
            "colorPrimary": "#ffffce2c",
            "colorPrimaryDark": "#ff182137",
            "navigationColor": "#fff5f6f8",
            "navigationColorDark": "#ff182137",
            "navigationDividerColor": "#ffe7e9ed",
            "navigationDividerColorDark": "#ff182137",
        },
        "booleans": {
            "enableNotification": True,
            "enableSiteSettingsShortcut": True,
        },
        "integers": {"splashScreenFadeOutDuration": 200},
    },
    "star": {
        "name": "오쭈다 별밤",
        "short_name": "오쭈다 별밤",
        "description": "현재 위치와 휴대폰 방향을 따라 움직이는 실시간 별지도와 별 이야기를 담았습니다.",
        "colors": {
            "backgroundColor": "#ff0a0e16",
            "colorPrimary": "#ff0a0e16",
            "colorPrimaryDark": "#ff000000",
            "navigationColor": "#ff0a0e16",
            "navigationColorDark": "#ff000000",
            "navigationDividerColor": "#ff000000",
            "navigationDividerColorDark": "#ff000000",
        },
        "booleans": {
            "enableNotification": True,
            "enableSiteSettingsShortcut": True,
        },
        "integers": {"splashScreenFadeOutDuration": 200},
    },
    "admin": {
        "name": "오쭈다 관리자",
        "short_name": "관리자",
        "description": "오쭈다 운영 도구를 여는 관리자 전용 앱입니다.",
        "colors": {
            "backgroundColor": "#fff4f6f7",
            "colorPrimary": "#ff253650",
            "colorPrimaryDark": "#ff172238",
            "navigationColor": "#fff4f6f7",
            "navigationColorDark": "#ff172238",
            "navigationDividerColor": "#ffd8dfe8",
            "navigationDividerColorDark": "#ff172238",
        },
        "booleans": {
            "enableNotification": True,
            "enableSiteSettingsShortcut": True,
        },
        "integers": {"splashScreenFadeOutDuration": 200},
    },
}


def native_strings(app):
    """Return the TWA meta-data strings for an app, from a baseline or the new-app spec."""
    if app not in LAUNCH_ROUTES:
        raise ValueError("Unknown app: " + str(app))
    route = LAUNCH_ROUTES[app]
    start = urlparse(WEB_ORIGIN + route["start"])
    if (start.scheme != "https" or start.netloc != "ojjuda.kr"
            or start.fragment or not start.path.startswith(route["scope"])):
        raise ValueError("Untrusted start route for " + app)
    if app in NEW_APPS:
        if app != 'admin' and NEW_APPS[app]['short_name'] != '오쭈다 ' + BRANDS['star' if app == 'sleep' else app][0]:
            raise ValueError('Launcher lettering does not match ' + app)
        spec = NEW_APPS[app]
        strings = {
            "appName": spec["name"],
            "launcherName": spec["name"],
            "launchUrl": WEB_ORIGIN + route["start"],
            "hostName": "ojjuda.kr",
            "webManifestUrl": WEB_ORIGIN + route["manifest"],
            "generatorApp": "ojjuda-twa",
            "providerAuthority": "kr.ojjuda." + app + ".fileprovider",
            "fallbackType": "customtabs",
            "orientation": "default",
            "assetStatements": "",
        }
        manifest = app_manifest(app)
        return strings, manifest
    return None, None


def app_manifest(app):
    route = LAUNCH_ROUTES[app]
    spec = NEW_APPS[app]
    icons = [
        {"src": route["icons"] + "icon-192.png", "sizes": "192x192", "type": "image/png"},
        {"src": route["icons"] + "icon-512.png", "sizes": "512x512", "type": "image/png"},
    ]
    if app != "admin":
        icons.append({"src": route["icons"] + "icon-maskable-512.png", "sizes": "512x512",
                      "type": "image/png", "purpose": "maskable"})
    prefix = "#" if app == "sleep" else ""
    return {
        "id": route["id"],
        "name": spec["name"],
        "short_name": spec["short_name"],
        "lang": "ko",
        "description": spec["description"],
        "start_url": route["start"],
        "scope": route["scope"],
        "display": "standalone",
        "orientation": "any",
        "background_color": prefix + spec["colors"]["backgroundColor"][3:],
        "theme_color": prefix + spec["colors"]["colorPrimary"][3:],
        "icons": icons,
    }


def direct_entry(app, original):
    """Return safe native strings and bundled web manifest without rewriting a baseline."""
    if app not in LAUNCH_ROUTES:
        raise ValueError("Unknown app: " + str(app))
    if original is None:
        return native_strings(app)
    if original.get("package") != "kr.ojjuda." + app:
        raise ValueError("Verified application ID does not match " + app)
    route = LAUNCH_ROUTES[app]
    display_name = '오쭈다 ' + BRANDS[app][0]
    strings = dict(original["strings"])
    strings.update({
        "appName": display_name, "launcherName": display_name,
        "launchUrl": WEB_ORIGIN + route["start"],
        "hostName": "ojjuda.kr",
        "webManifestUrl": WEB_ORIGIN + route["manifest"],
    })
    web_manifest = deepcopy(original["webManifest"])
    web_manifest.update({
        "name": display_name, "short_name": display_name,
        "id": route["id"],
        "start_url": route["start"],
        "scope": route["scope"],
        "icons": [
            {"src": route["icons"] + "icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": route["icons"] + "icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": route["icons"] + "icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    })
    return strings, web_manifest
