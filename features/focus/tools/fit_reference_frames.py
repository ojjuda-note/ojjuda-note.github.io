"""Fit reference prototypes from upright photo-only images.
Usage: python tools/fit_reference_frames.py OUT.bin autumn gold-right gold-left boots red-portrait red-tree duo light-outfit
Each input is a local image path. The output contains only normalized composition, histogram and palette statistics.
Face and waist coordinates are reference annotations in whole-frame fractions; there are no face embeddings.
"""
import sys
import numpy as np
from PIL import Image,ImageOps

# Eye centre and waist position marked in each upright photo. The final scene has no foreground model.
anchors=[(.60,.42,.62),(.635,.397,.735),(.336,.414,.736),(.466,.075,.433),(.417,.317,.594),(.5,.5,.5),(.55,.415,.415),(.493,.406,.679)]

def features(img,x,y,person):
    rgb=np.asarray(ImageOps.exif_transpose(img).convert('RGB').resize((64,64),Image.Resampling.BOX),dtype=int)
    yy,xx=np.mgrid[:64,:64];px=(xx+.5)/64;py=(yy+.5)/64
    eligible=(xx>=2)&(xx<62)&(yy>=2)&(yy<62)
    if person: eligible &= ~((abs(px-x)<.17)&(py>y-.09)&(py<y+.48))
    r,g,b=rgb[eligible].T
    lum=(54*r+183*g+19*b+128)//256
    c=np.maximum.reduce([r,g,b])-np.minimum.reduce([r,g,b])
    q=np.sort(lum)[[int(p*(len(lum)-1)) for p in (.1,.5,.9)]]
    chromatic=c>28
    red=chromatic&(r>g*1.5)&(r>b*1.28)
    gold=chromatic&(r>=g)&(g>b*1.18)&~red
    green=chromatic&(g>r)&(g>b*1.10)
    blue=chromatic&(b>r*1.08)&(b>g)
    return [*(q/255),(r-b).mean()/255,c.mean()/255,red.mean(),gold.mean(),green.mean(),blue.mean(),((r>246)&(g>236)&(b>224)).mean()]
if __name__=='__main__':
    if len(sys.argv)!=len(anchors)+2:raise SystemExit(__doc__)
    rows=[]
    for i,(path,(x,y,waist)) in enumerate(zip(sys.argv[2:],anchors)):
        with Image.open(path) as im:values=features(im,x,y,i!=5)
        rows.append([x,y,waist-y,*values])
    np.asarray(rows,dtype='<f4').tofile(sys.argv[1])
    for i,r in enumerate(rows):print(i,'shadow/mid/high',np.rint(np.array(r[3:6])*255).astype(int).tolist(),'warmth/chroma',np.round(r[6:8],3))
