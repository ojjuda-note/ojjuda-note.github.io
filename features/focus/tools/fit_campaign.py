"""Fit the Instagram apparel-reference bank. Usage: python tools/fit_campaign.py ASSETS IMAGE_CACHE
The campaign filenames and SHA-256 are given in licenses/campaign-study.tsv, and negative calibration
photos in photo-study.tsv and venue-study.tsv use <sample>.jpg. Supply multiple cache directories as needed.
The CC0 lookbook is a 3x2 contact sheet; the six panels form one collection and one prototype.
"""
import csv
import hashlib
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps


def unit(v):
    return v/max(1e-10,np.linalg.norm(v))


def read(assets,name):
    with (assets/'licenses'/name).open() as source:
        return list(csv.DictReader(source, delimiter='\t', quoting=csv.QUOTE_NONE))


def fit(assets,caches,encode,negative):
    prototypes=[]
    panel_aspect=None
    for row in read(assets,'campaign-study.tsv'):
        filename=row['sample']+'.jpg'
        path=next(p/filename for p in caches if (p/filename).exists())
        assert hashlib.sha256(path.read_bytes()).hexdigest()==row['sha256']
        with Image.open(path) as raw:
            im=ImageOps.exif_transpose(raw).convert('RGB')
            if row['genre']=='lookbook':
                w,h=im.size
                panel_aspect=(w/3)/(h/2)
                boxes=[(round(i*w/3),round(j*h/2),round((i+1)*w/3),round((j+1)*h/2)) for j in range(2) for i in range(3)]
            else:
                boxes=[(0,0,*im.size)]
            prototypes.append(unit(np.mean([encode(im.crop(box)) for box in boxes],axis=0)))
    labels=read(assets,'photo-study.tsv')+read(assets,'venue-study.tsv')
    negatives=np.stack([negative(r) for r in labels if r['split']=='train' and r['genre']!='apparel'])
    # Training negatives calibrate rejection only. Use conservative minimums for the two single-photo exemplars.
    threshold=np.maximum([.57,.68,.68],(negatives @ np.stack(prototypes).T).max(axis=0)+.03)
    # Hand-labelled crown/shoe bounds in the two uncropped looks on the board, normalized within a panel.
    # Panels touching a border cannot teach how much space the photographer left outside the garment.
    top=np.median([13/320,20/320]);bottom=np.median([(320-312)/320,(320-310)/320])
    # Reserve additional clear space for a moving shoe and detector uncertainty.
    geometry=[top+.012,bottom+.025,panel_aspect]
    with (assets/'campaign.bin').open('wb') as out:
        for data in (*prototypes,threshold,geometry):out.write(np.asarray(data,dtype='<f4').tobytes())
    print('gates',threshold,'head/foot',geometry)


if __name__=='__main__':
    import onnxruntime as ort
    ort.disable_telemetry_events()
    assets=Path(sys.argv[1]);caches=list(map(Path,sys.argv[2:]))
    opt=ort.SessionOptions();opt.intra_op_num_threads=2;opt.inter_op_num_threads=1
    model=ort.InferenceSession(str(assets/'scene.onnx'),opt,providers=['CPUExecutionProvider'])
    def encode(im):
        image=np.asarray(ImageOps.fit(im.convert('RGB'),(224,224),method=Image.Resampling.BILINEAR),dtype=np.float32)/255
        x=(image-np.array([.48145466,.4578275,.40821073],np.float32))/np.array([.26862954,.26130258,.27577711],np.float32)
        return unit(model.run(None,{model.get_inputs()[0].name:x.transpose(2,0,1)[None].copy()})[0].ravel())
    def negative(row):
        p=next(d/(row['sample']+'.jpg') for d in caches if (d/(row['sample']+'.jpg')).exists())
        assert hashlib.sha256(p.read_bytes()).hexdigest()==row['sha256']
        with Image.open(p) as im:return encode(im)
    fit(assets,caches,encode,negative)
