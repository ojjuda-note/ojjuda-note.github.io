"""Record actual Focus UI on an empty Android test device; never record a user's photos or keys."""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

API = sys.argv[1]
APP = "kr.framenote.camera.studio"
OUT = Path("recording")
OUT.mkdir(exist_ok=True)
NAME = "Focus-Review-Rocket.jpg"
SHARED = "/sdcard/Pictures/" + NAME

def adb(*parts, check=True):
    return subprocess.run(["adb", *parts], check=check, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, timeout=28).stdout.decode(errors="replace").strip()

def shell(*parts, check=True):
    return adb("shell", *parts, check=check)

def nodes():
    out = adb("exec-out", "uiautomator", "dump", "/dev/tty", check=False)
    start, end = out.find("<?xml"), out.find("</hierarchy>")
    if start < 0 or end < 0:
        return []
    return [n.attrib for n in ET.fromstring(out[start:end + len("</hierarchy>")]).iter("node")]

def locate(predicate, timeout=42):
    until = time.monotonic() + timeout
    last = []
    while time.monotonic() < until:
        last = nodes()
        for n in last:
            if n.get("enabled") == "true" and predicate(n) and re.search(r"\d", n.get("bounds", "")):
                return n
        time.sleep(.45)
    visible = [(n.get("text"), n.get("content-desc"), n.get("resource-id")) for n in last if any(n.get(k) for k in ("text", "resource-id", "content-desc"))]
    print("Visible controls:", visible, flush=True)
    raise RuntimeError("Visible control not found")

def label(name):
    return lambda n: name in (n.get("text"), n.get("content-desc"))

def touch(n):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", n["bounds"]))
    shell("input", "tap", str((x1+x2)//2), str((y1+y2)//2))
    time.sleep(.6)

def tap(name, timeout=42):
    print("Tap", name, flush=True)
    touch(locate(label(name), timeout))

def gallery():
    shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", "ojjudafocus://gallery", "-p", APP)

def put_sample():
    # Public-domain SpaceX launch image distributed by scikit-image, with no private photos.
    with tempfile.TemporaryDirectory() as td:
        photo = Path(td) / NAME
        try:
            urllib.request.urlretrieve("https://raw.githubusercontent.com/scikit-image/scikit-image/v0.24.0/skimage/data/rocket.jpg", photo)
            if photo.read_bytes()[:2] != b"\xff\xd8":
                raise ValueError("not JPEG")
        except Exception:
            subprocess.run([sys.executable, "-m", "pip", "download", "--only-binary=:all:", "--no-deps",
                            "--dest", td, "scikit-image==0.25.2"], check=True)
            with zipfile.ZipFile(next(Path(td).glob("*.whl"))) as z:
                entry = next(n for n in z.namelist() if n.endswith("/data/rocket.jpg"))
                photo.write_bytes(z.read(entry))
        adb("push", str(photo), SHARED)
    shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", "file://" + SHARED)
    time.sleep(2)

def import_once():
    gallery()
    tap("사진 열기")
    def is_thumbnail(n):
        rid = n.get("resource-id","").split("/")[-1]
        desc = n.get("content-desc","").lower()
        return (rid in ("icon_thumbnail","thumbnail","thumb","image_thumbnail","item_image","photo_grid_item")
                or "photo taken" in desc or NAME.lower() in (desc, n.get("text","").lower()))
    touch(locate(is_thumbnail))
    def confirm(n):
        t = " ".join((n.get("text",""), n.get("content-desc",""))).strip().lower()
        return (n.get("resource-id","").endswith(("/button_add","/picker_selection_confirm_button","/action_menu_select","/button1")) or
                re.match(r"^(add|done|select|open|추가|완료|열기|선택)([ (]|$)",t))
    if not any(label("백그라운드")(n) for n in nodes()):
        touch(locate(confirm,20))
    locate(label("백그라운드"),60)
    shell("input","keyevent","4")
    gallery()
    return locate(lambda n: "가져온 사진" in n.get("content-desc","") or NAME in n.get("content-desc",""))

def begin_movie(tag):
    path = "/sdcard/" + tag + ".mp4"
    proc = subprocess.Popen(["adb","shell","screenrecord","--size","720x1280","--bit-rate","5000000",
                             "--time-limit","170",path])
    time.sleep(1.8)
    return proc,path

def end_movie(proc,path):
    shell("pkill","-INT","screenrecord",check=False)
    try:
        proc.wait(timeout=12)
    except subprocess.TimeoutExpired:
        proc.terminate()
        proc.wait(timeout=5)
    adb("pull",path,str(OUT/Path(path).name))

def dismiss_shade():
    shell("cmd","statusbar","collapse")
    time.sleep(1)

def notification(expected):
    return locate(lambda n: expected in n.get("text","") or expected in n.get("content-desc",""),95)

def media_rows():
    return shell("content","query","--uri","content://media/external/images/media","--projection","_id:_display_name")

def auto_ids():
    return set(re.findall(r"_display_name=(AI_auto_[^\r\n]+)",media_rows()))

def main():
    actual=shell("dumpsys","package",APP)
    if "versionCode=119 " not in actual or "versionName=0.16.50" not in actual:
        raise ValueError("Installed build does not match release 119")
    put_sample()
    original = import_once()
    proc,path=begin_movie("Focus-01650-API"+API+"-local")
    try:
        touch(original)
        tap("색감",75)
        tap("자동 보정")
        locate(label("백그라운드"))
        time.sleep(1.6)
        tap("백그라운드")
        locate(label("휴대폰 · 고화질"))
        time.sleep(1.6)
        before=auto_ids()
        tap("휴대폰 · 고화질")
        shell("input","keyevent","3")
        time.sleep(.8)
        shell("cmd","statusbar","expand-notifications")
        notification("포커스 편집 결과")
        notification("1장 저장")
        after=auto_ids()-before
        if not after:
            raise ValueError("The edit produced no new MediaStore image")
        print("New edited photo:",sorted(after),flush=True)
        time.sleep(2.5)
        # Tapping the actual system result notification opens the Focus gallery.
        touch(notification("포커스 편집 결과"))
        locate(label("편집본"),25)
        tap("편집본")
        touch(locate(lambda n:any(name in n.get("content-desc","") for name in after)))
        locate(label("사진 보기"))
        time.sleep(2.8)
    finally:
        end_movie(proc,path)
    (OUT/"local-verified.txt").write_text("Focus 0.16.50 (119), API "+API+"\nForeground job launched from an actual tap; completion notification displayed; new output verified in MediaStore and opened in the gallery.\n",encoding="utf-8")
    if API != "34":
        return
    # Show the real external-provider flow separately. A clearly marked test value
    # deliberately does not authorize paid processing. The real error is retained.
    dismiss_shade()
    gallery()
    if any(label("사진 보기")(n) for n in nodes()):
        tap("닫기")
    if any(n.get("content-desc")=="편집본 선택됨, 전체 사진 보기" for n in nodes()):
        tap("편집본 선택됨, 전체 사진 보기")
    original=locate(lambda n:"가져온 사진" in n.get("content-desc","") or NAME in n.get("content-desc",""))
    proc,path=begin_movie("Focus-01650-API34-network")
    try:
        touch(original)
        tap("백그라운드")
        tap("Gemini API")
        locate(label("Gemini로 편집"))
        time.sleep(3)
        field=locate(lambda n:n.get("class")=="android.widget.EditText" and ("키" in n.get("text","") or "키" in n.get("content-desc","") or n.get("password")=="true"))
        touch(field)
        shell("input","text","DEMO-INVALID-KEY")
        shell("input","keyevent","4")
        tap("전송")
        shell("input","keyevent","3")
        time.sleep(.8)
        shell("cmd","statusbar","expand-notifications")
        notification("실패 1장")
        time.sleep(2.5)
    finally:
        end_movie(proc,path)
    (OUT/"network-observed.txt").write_text("Actual optional Gemini submission, using public-domain sample and intentionally invalid demonstration credential. The notification reports one failure. No successful external edit is claimed.\n",encoding="utf-8")

try:
    main()
except Exception:
    (OUT/"screen-on-error.png").write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))
    (OUT/"controls-on-error.txt").write_text(str(nodes()))
    raise
