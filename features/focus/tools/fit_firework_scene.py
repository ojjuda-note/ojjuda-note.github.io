"""Fit a conservative still-camera scene detector using the supplied fireworks demonstration.

Usage: python tools/fit_firework_scene.py input.mp4 app/src/main/assets
Uses ffmpeg, Pillow, NumPy and CPU ONNX Runtime. Writes only a small linear head.
Source crops, timestamps, deterministic synthetic scenes and decision calibration are below.
"""
import argparse
import hashlib
import io
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps
import onnxruntime as ort

SOURCE = "7f7ceae4d1bdef3492b27b063522e2e65728e9750fa836a7667fd7bdb1129951"
ENCODER = "0c0dc84f851b55901cfaadf18b52c77338c530cf2fb22d0409eeebb33b488ea5"
TYPES = ("burst", "rain", "windows", "lamps", "stars", "wheel", "sun", "sparks")
# Locations were marked on a 450-wide playback; crop at native resolution.
# These regions omit buttons, captions, watermarks, the AF reticle and app chrome.
TRAIN = (
    (4.63, (220, 159, 276, 194), "pink"),
    (6.20, (252, 158, 296, 242), "sparse"),
    (7.51, (253, 174, 290, 242), "sparse"),
    (11.92, (132, 121, 317, 239), "gold"),  # The art inside the print border.
    (13.04, (166, 69, 317, 184), "cool"),
    (14.08, (156, 65, 327, 181), "cool"),
)
CHECK = (
    (5.10, (218, 158, 279, 193), "pink"),
    (8.55, (251, 173, 295, 243), "sparse"),
    (13.55, (159, 68, 326, 184), "cool"),
)
BACKGROUND = (
    (0.45, (120, 65, 184, 151)), (4.32, (264, 74, 306, 118)),
    (7.51, (119, 254, 179, 300)), (13.03, (121, 234, 182, 274)),
    (13.03, (124, 315, 179, 345)), (13.55, (269, 194, 326, 246)),
)


def crop(video, time, roi, grid=True):
    still = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-ss", str(time),
        "-i", str(video), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-threads", "1", "-"])
    rgb = np.array(Image.open(io.BytesIO(still)).convert("RGB"))
    scale = rgb.shape[1] / 450
    if grid:
        # Remove the preview grid by interpolating on either side of each stroke.
        for x in (189, 261):
            x = round(x * scale)
            for d in range(-3, 4):
                rgb[:,x+d] = ((4-d)*rgb[:,x-4].astype(float)+(4+d)*rgb[:,x+4])/8
        for y in (155.5, 250):
            y = round(y * scale)
            for d in range(-3, 4):
                rgb[y+d] = ((4-d)*rgb[y-4].astype(float)+(4+d)*rgb[y+4])/8
    return Image.fromarray(rgb).crop(tuple(round(k*scale) for k in roi))


def variant(im, number):
    im = ImageOps.fit(im, (224,224), method=Image.Resampling.BILINEAR)
    if number & 1:
        im = ImageOps.mirror(im)
    if number in (2,3):
        im = ImageEnhance.Brightness(im).enhance(.66)
    elif number in (4,5):
        sky = Image.new("RGB", im.size, (10,12,19))
        sky.paste(im.resize((128,128),Image.Resampling.BILINEAR), (48,42))
        im = sky.filter(ImageFilter.GaussianBlur(.5))
    return im


def simulated(kind, seed):
    rng = np.random.default_rng(seed)
    n = 224
    dark = rng.integers(2,31)
    noise = rng.normal(0,2,(n,n,1)) + np.linspace(0,10,n)[:,None,None]
    im = Image.fromarray(np.clip(np.array([dark*.75,dark*.85,dark])+noise,0,255).astype("uint8"))
    d = ImageDraw.Draw(im)
    x,y = map(int, rng.integers(65,155,size=2))
    c = tuple(int(v) for v in rng.choice([[255,222,146],[223,234,255],[255,89,120],[182,156,255]]))
    radius = int(rng.integers(30,78))
    if kind == "burst":
        for a in rng.uniform(0,2*np.pi,int(rng.integers(24,82))):
            l = radius*rng.uniform(.54,1.14)
            start = rng.uniform(.03,.56)
            curve = rng.uniform(.02,.26)
            path = [(x+l*t*np.cos(a), y+l*(t*np.sin(a)+curve*t*t))
                    for t in np.linspace(start,1,5)]
            d.line(path,fill=tuple(int(v*rng.uniform(.57,1)) for v in c),width=int(rng.integers(1,3)))
    elif kind == "rain":
        for _ in range(240):
            a,b = rng.integers(-5,n,size=2)
            d.line([(a,b),(a-4,b+int(rng.integers(4,24)))], fill=(100,111,120))
    elif kind == "windows":
        for i in range(0,n,27):
            top = int(rng.integers(70,160))
            d.rectangle([i,top,i+23,n],fill=(14,16,21))
            for row in range(top+5,n,10):
                for col in range(i+3,i+21,7):
                    if rng.uniform()>.40: d.rectangle([col,row,col+2,row+3],fill=c)
    elif kind in ("lamps","stars","sparks"):
        for _ in range(int(rng.integers(14,63))):
            a,b = rng.integers(0,n,size=2)
            r = int(rng.integers(2,13)) if kind=="lamps" else 1
            if kind == "sparks":
                d.line([(a,b),(a+4,b+5)],fill=c)
            else:
                d.ellipse([a-r,b-r,a+r,b+r],fill=c)
        if kind=="lamps": im=im.filter(ImageFilter.GaussianBlur(3))
    elif kind=="sun":
        d.ellipse([x-radius,y-radius,x+radius,y+radius],fill=c)
        im=im.filter(ImageFilter.GaussianBlur(8))
    else:
        d.ellipse([x-radius,y-radius,x+radius,y+radius],outline=c,width=2)
        for a in np.linspace(0,2*np.pi,20,endpoint=False):
            d.line([(x,y),(x+radius*np.cos(a),y+radius*np.sin(a))],fill=c)
    return im


def fit(video, assets):
    model = assets/"scene.onnx"
    for path, digest in ((video,SOURCE),(model,ENCODER)):
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected source {path.name}")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    encoder = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    key = encoder.get_inputs()[0].name
    def vector(im):
        rgb=np.asarray(im,dtype=np.float32)/255
        mean=np.array([.48145466,.4578275,.40821073],np.float32)
        sd=np.array([.26862954,.26130258,.27577711],np.float32)
        tensor=((rgb-mean)/sd).transpose(2,0,1)[None].copy()
        vec=encoder.run(None,{key:tensor})[0].reshape(-1)
        return vec/np.linalg.norm(vec)
    x, labels, weights = [], [], []
    def add(im, label, weight):
        x.append(vector(im)); labels.append(label); weights.append(weight)
    for time,roi,kind in TRAIN:
        im=crop(video,time,roi,kind!="gold")
        for i in range(6):
            add(variant(im,i),1,1/6)
    for time,roi in BACKGROUND:
        im=crop(video,time,roi)
        for i in range(2):
            add(variant(im,i),-1,.5)
    for k,kind in enumerate(TYPES):
        for i in range(10):
            add(simulated(kind,1000*k+i),1 if kind=="burst" else -1,.30)
    x=np.array(x,dtype=np.float64)
    y=np.array(labels)
    w=np.array(weights)
    for label in (1,-1):
        w[y==label] *= 10 / w[y==label].sum()
    center=np.average(x,axis=0,weights=w)
    design=(x-center)*np.sqrt(w[:,None])
    coef=design.T@np.linalg.solve(design@design.T+.12*np.eye(len(x)), y*np.sqrt(w))
    bias=-center@coef
    np.r_[coef,bias].astype('<f4').tofile(assets/'firework_scene.bin')
    def score(im): return float(vector(im)@coef+bias)
    print("source training crops",len(TRAIN),"source background crops",len(BACKGROUND),"synthetic training",len(TYPES)*10)
    for time,roi,kind in CHECK:
        print("additional time in same recording",time,kind,round(score(variant(crop(video,time,roi),0)),3))
    for k,kind in enumerate(TYPES):
        scores=[score(simulated(kind,50_000+1000*k+i)) for i in range(20)]
        print(kind,"independent generated scenes",len(scores),"detected",sum(v>=.55 for v in scores),
              "min/max",round(min(scores),3),round(max(scores),3))

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video',type=Path)
    parser.add_argument('assets',type=Path)
    args=parser.parse_args()
    fit(args.video,args.assets)
