"""Fit the night-show meter and bounded SDR look. Requires the supplied clip, ffmpeg, numpy, scipy, Pillow and scikit-learn.

python tools/fit_night_show.py input.mp4 app/src/main/java/kr/framenote/camera/NightShowCoefficients.java
"""
from hashlib import sha256
from pathlib import Path
import argparse
import subprocess
import textwrap
from sklearn.ensemble import RandomForestClassifier

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.optimize import least_squares
from scipy.ndimage import gaussian_filter, map_coordinates

SOURCE = 'c5a939306c3b2248205fa9d71ae55b82db3dc9050195ce4ad8ee3af1d9b3ba9e'
W,H = 32,18
KINDS = ('facade','city','lamps','fireworks','person','day','concert','neutral','flat')
LUMA = np.array([.213,.715,.072])


def frames(path, start, duration, fps):
    command = ['ffmpeg','-loglevel','error','-threads','1','-ss',str(start),'-i',str(path),
               '-t',str(duration),'-vf',f'fps={fps},scale=540:629','-f','rawvideo','-pix_fmt','rgb24','pipe:1']
    raw = subprocess.check_output(command)
    return np.frombuffer(raw,np.uint8).reshape(-1,629,540,3)


def meter(im):
    return np.asarray(im.resize((W,H),Image.Resampling.NEAREST),dtype=float)


def camera_meter(image):
    # GL_LINEAR samples four neighbours at pixel centres without averaging the whole image.
    rgb=np.asarray(image,dtype=float)
    h,w=rgb.shape[:2]
    ys=(np.arange(H)+.5)*h/H-.5
    xs=(np.arange(W)+.5)*w/W-.5
    coords=np.stack(np.meshgrid(ys,xs,indexing='ij'))
    return np.stack([map_coordinates(rgb[:,:,c],coords,order=1,mode='nearest') for c in range(3)],axis=-1).round()


def descriptors(m):
    r,g,b = m.transpose(2,0,1)
    y = m @ LUMA
    lit = y>57
    painted = (b-np.minimum(r,g)>18)&(b>64)&lit
    warm = (r>b+17)&(r>=g*.96)&lit
    skin = (r>g+10)&(g>b+6)&(r-g<78)&(y>55)
    textured = np.abs(y[:,1:]-y[:,:-1])>18
    textured_v = np.abs(y[1:]-y[:-1])>18
    n = W*H
    patches = painted.mean()
    adjacent = (np.count_nonzero(painted[:,1:]&painted[:,:-1])+np.count_nonzero(painted[1:]&painted[:-1]))/(2*n)
    edges = (np.count_nonzero(textured)+np.count_nonzero(textured_v))/(2*n)
    painted_edges = (np.count_nonzero(textured&(painted[:,:-1]|painted[:,1:]))+
                     np.count_nonzero(textured_v&(painted[1:]|painted[:-1])))/(2*n)
    return np.array([(y<50).mean(),lit.mean(),(y>182).mean(),patches,adjacent,warm.mean(),skin.mean(),
                     edges,painted_edges, np.minimum(1,painted_edges/max(.012,patches)),
                     np.std(y)/110])


def source_views(im, pro=False):
    # Recover metering samples only from the scene inside the social-video viewfinder.
    # The pro and wipe segments place captions in different rows. The pro preview has
    # two narrow vertical grid lines. Do not train a camera detector on text or UI.
    if pro:
        view=np.concatenate((im[83:197,176:396],im[254:370,176:396]))
        return Image.fromarray(np.delete(view,[*range(47,54),*range(131,139)],axis=1))
    return Image.fromarray(np.concatenate([im[35:154,145:418],im[205:434,145:418]]))


def source_augmented(crop, rng):
    w,h=crop.size
    x,y=rng.integers(0,max(2,w//8)),rng.integers(0,max(2,h//8))
    crop=crop.crop((x,y,w-rng.integers(0,w//12),h-rng.integers(0,h//14)))
    return np.clip(camera_meter(crop.rotate(int(rng.choice([0,90,180,270])),expand=True))*rng.uniform(.78,1.13),0,255)


def generated(kind,rng):
    n=144
    im=Image.new('RGB',(n,n),tuple(rng.integers(4,40,3).tolist()))
    draw=ImageDraw.Draw(im)
    def cool():
        return tuple(int(c) for c in rng.choice([[68,142,242],[109,184,211],[193,107,212],[197,178,212],[97,100,192],[187,71,161]]))
    def amber():
        return tuple(int(c) for c in rng.choice([[242,184,102],[218,190,152],[215,220,204],[154,123,91]]))
    def xy(low=0,high=n): return int(rng.integers(low,high))
    def warm_wall(): return tuple(int(c) for c in rng.integers(24,59,3))
    if kind=='facade':
        start,end=xy(7,36),xy(95,143)
        floor=xy(104,140)
        for x in range(0,n,9):
            for j in range(1,xy(2,6)):
                y=floor-j*8
                if rng.random()<.52: draw.rectangle((x,y,x+xy(1,4),y+xy(1,4)),fill=amber())
        for x in range(start,end,xy(7,17)):
            width,height=xy(8,20),xy(17,78); top=floor-height
            draw.rectangle((x,top,x+width,floor),fill=cool())
            draw.polygon([(x-2,top),(x+width//2,top-xy(4,23)),(x+width+2,top)],fill=cool())
            for y in range(top+4,floor-2,7):
                for col in range(x+1,x+width-1,5):
                    draw.rectangle((col,y,col+2,y+3),fill=warm_wall() if rng.random()<.6 else amber())
    elif kind=='city':
        for x in range(0,n,12):
            top=xy(26,109)
            draw.rectangle((x,top,x+10,n),fill=warm_wall())
            for y in range(top+3,n-2,6):
                for col in (x+2,x+7):
                    if rng.random()<.7:draw.rectangle((col,y,col+2,y+2),fill=amber())
    elif kind=='lamps':
        for i in range(xy(5,36)):
            x,y,rad=xy(),xy(),xy(2,12)
            draw.ellipse((x-rad,y-rad,x+rad,y+rad),fill=amber() if rng.random()<.8 else cool())
        im=im.filter(ImageFilter.GaussianBlur(2))
    elif kind=='fireworks':
        for i in range(xy(1,4)):
            x,y,rad=xy(18,124),xy(18,120),xy(15,51); c=cool() if rng.random()<.7 else amber()
            for t in rng.uniform(0,2*np.pi,xy(18,64)):
                rr=rad*rng.uniform(.65,1.15)
                draw.line((x+.32*rr*np.cos(t),y+.32*rr*np.sin(t),x+rr*np.cos(t),y+rr*np.sin(t)),fill=c,width=xy(1,3))
    elif kind in ('person','concert'):
        # A broad cool coat or a bright wash around a face is a particularly hard negative.
        x,y=xy(42,103),xy(32,79);rx,ry=xy(12,25),xy(19,33)
        if kind=='concert':
            for _ in range(8):
                a,b=xy(),xy()
                draw.polygon([(a,0),(a+9,0),(b,n)],fill=cool())
        draw.ellipse((x-2*rx,y+ry//2,x+2*rx,n+18),fill=cool())
        draw.ellipse((x-rx,y-ry,x+rx,y+ry),fill=tuple(map(int,rng.choice([[165,109,84],[204,147,116],[132,98,119],[193,136,135]]))))
        draw.arc((x-rx,y-ry,x+rx,y+ry//3),180,360,fill=(26,21,29),width=5)
    elif kind=='day':
        draw.rectangle((0,0,n,n),fill=(xy(60,170),xy(120,207),xy(180,246)))
        for x in range(0,n,12):
            y=xy(25,123)
            draw.rectangle((x,y,x+17,n),fill=amber() if rng.random()<.7 else cool())
    elif kind=='neutral':
        for a in range(12):
            x,y=xy(),xy();v=xy(15,235)
            draw.rectangle((x,y,x+xy(1,23),y+xy(1,25)),fill=(v,v,v))
    elif kind=='flat':
        x,y=xy(4,59),xy(19,70)
        draw.rectangle((x,y,x+xy(20,75),y+xy(20,66)),fill=cool())
    return np.clip(meter(im.rotate(int(rng.choice([0,90,180,270])),expand=True))*rng.uniform(.78,1.18),0,255)


def fit_classifier(clip):
    rng=np.random.default_rng(12938)
    X=[];labels=[];weights=[]
    def add(m, positive, w):
        X.append(descriptors(m));labels.append(1 if positive else -1);weights.append(w)
    for seconds in (.39,2.50,13.02,15.62,17.13,19.08,21.06,21.34,23.86,24.00):
        frame=frames(clip,seconds,.2,6)[0]
        view=source_views(frame,pro=seconds<20)
        for angle in (0,90,180,270):
            exact=camera_meter(view.rotate(angle,expand=True))
            for gain in (.94,.98,1.,1.02,1.06):
                add(np.clip(exact*gain,0,255).round(),True,2)
        for _ in range(40):
            add(source_augmented(view,rng).round(),True,1.2)
    samples={'facade':600,'fireworks':800,'lamps':800,'concert':400}
    for kind in KINDS:
        for _ in range(samples.get(kind,140)):
            add(generated(kind,rng),kind=='facade',1)
    forest=RandomForestClassifier(n_estimators=7,max_depth=7,max_features=None,min_samples_leaf=3,random_state=47)
    forest.fit(np.asarray(X),labels,sample_weight=weights)
    return forest


def verify(forest):
    # The reporting seed differs from the seeds used for fitting and development.
    rng=np.random.default_rng(7109824)
    for kind in KINDS:
        a=np.array([descriptors(generated(kind,rng).round()) for _ in range(192)])
        p=forest.predict_proba(a)[:,1]
        accepted=(a[:,0]>=.25)&(a[:,0]<=.965)&(a[:,3]>=.015)&(a[:,4]>=.0025)&(a[:,8]>=.014)&(p>=.91)
        print(kind,'unseen generated scenes',np.count_nonzero(accepted),'/',len(a))


def smooth(lo,hi,x):
    v=np.clip((x-lo)/(hi-lo),0,1);return v*v*(3-2*v)


def fit_grade(clip):
    # The edit is a right-to-left wipe. Use the before and after of each column within 0.25 s.
    # Castle and bridge only. The sky above supplies a clean location for the wipe boundary.
    f=frames(clip,20.94,2.85,24).astype(float)/255
    sky=np.median(f[:,85:147,155:414,2]-f[:,85:147,155:414,0],axis=1)
    pairs=[]; shifts=[]
    for center in range(184,389,6):
        x=center-155
        crossings=np.nonzero(sky[:,x]<-.012)[0]
        if not len(crossings): continue
        t=crossings[0]
        if t<4 or t+4>=len(f):continue
        before,after=f[t-3],f[t+3]
        # Find translation by local gradient correlation on enough surrounding structure.
        y0,y1=216,426
        l0=gaussian_filter(before@LUMA,1.4);l1=gaussian_filter(after@LUMA,1.4)
        best=(-2,0,0)
        for dy in range(-8,9):
            for dx in range(-8,9):
                a=np.diff(l0[y0:y1,center-8:center+9],axis=0).ravel()
                b=np.diff(l1[y0+dy:y1+dy,center+dx-8:center+dx+9],axis=0).ravel()
                corr=(a@b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)
                if corr>best[0]:best=(corr,dx,dy)
        corr,dx,dy=best
        if corr<.74:continue
        shifts.append((dx,dy))
        a=before[y0:y1,center-2:center+3];b=after[y0+dy:y1+dy,center-2+dx:center+3+dx]
        # Ignore saturated emitters, compression seams, moving content and sharp contours.
        edge=np.abs(np.gradient(a@LUMA,axis=0))+np.abs(np.gradient(a@LUMA,axis=1))
        keep=(edge<.14)&(a.max(axis=2)<.955)&(b.max(axis=2)<.975)&(np.sqrt(((a-b)**2).sum(2))<.55)
        pairs.append((a[keep],b[keep]))
    if len(pairs)<12:raise ValueError('Insufficient spatially registered strips')
    train=[v for i,v in enumerate(pairs) if i%3!=0]
    test=[v for i,v in enumerate(pairs) if i%3==0]
    def data(rows): return np.concatenate([a for a,b in rows]),np.concatenate([b for a,b in rows])
    def basis(a):
        y=a@LUMA; mx=a.max(1); mn=a.min(1); span=mx-mn
        mids=smooth(.04,.32,y)*(1-smooth(.70,.98,y))
        room=smooth(0,.055,mn)*(1-smooth(.945,1,mx))
        warm=smooth(.012,.09,a[:,0]-a[:,1])*smooth(.005,.06,a[:,1]-a[:,2])
        k=room*mids*(1-.78*smooth(.10,.45,span))*(1-.65*warm)
        sat=room*mids*(1-.85*warm)
        return np.stack((k[:,None]*(np.array([1,0,0])-LUMA[0]),
                         k[:,None]*(np.array([0,0,1])-LUMA[2]),
                         sat[:,None]*(a-y[:,None])),axis=-1)
    a,b=data(train);X=basis(a).reshape(-1,3);d=(b-a).ravel()
    q=least_squares(lambda p:X@p-d,[0,0,.05],bounds=([-.028,-.028,-.03],[.028,.028,.14]),loss='soft_l1',f_scale=.035).x
    # Compute the shadow multiplier from static lower-exposure architecture, not the black bars.
    y=a@LUMA;dim=(y>.045)&(y<.24)
    delta=np.median((b@LUMA-y)[dim])
    retain=np.clip(1+delta/.08,.20,.90)
    a,b=data(test);base=np.mean(np.abs(b-a));err=np.mean(np.abs(a+np.einsum('ijk,k->ij',basis(a),q)-b))
    print('registered strips',len(pairs),'training/holdout pixels',len(d)//3,len(a),'median alignment',np.median(shifts,axis=0),
          'held-out mean RGB error before/after',round(base*255,3),round(err*255,3),'shadow-retain',round(retain,3))
    if err>base:raise ValueError('Grade does not improve held-out strip residual')
    return np.r_[q,retain]


def java_array(name, kind, items, fmt):
    values=', '.join(fmt(x) for x in items)
    rows=textwrap.wrap(values,width=104,break_long_words=False,break_on_hyphens=False)
    return '    static final '+kind+'[] '+name+' = {\n            '+('\n            '.join(rows))+'\n    };\n'


def export(path, forest, grade):
    roots=[];split=[];right=[];value=[]
    for estimator in forest.estimators_:
        tree=estimator.tree_
        base=len(split)
        roots.append(base)
        for i in range(tree.node_count):
            leaf=tree.children_left[i]<0
            if not leaf and tree.children_left[i]!=i+1:
                raise ValueError('Expected preorder decision tree')
            split.append(-1 if leaf else int(tree.feature[i]))
            right.append(0 if leaf else int(base+tree.children_right[i]))
            counts=tree.value[i,0]
            value.append(counts[1]/sum(counts) if leaf else tree.threshold[i])
    decimal=lambda n:f'{n:.7f}f'
    listing='package kr.framenote.camera;\n\n/** Fitted by tools/fit_night_show.py. */\nfinal class NightShowCoefficients {\n'
    for key,element,values,format_value in [('ROOT','short',roots,str),('FEATURE','byte',split,str),
            ('RIGHT','short',right,str),('VALUE','float',value,decimal)]:
        listing+=java_array(key,element,values,format_value)
    for key,v in zip(('RED','BLUE','SATURATION','SHADOW_RETAIN'),grade):
        listing+='    static final float '+key+' = '+decimal(v)+';\n'
    path.write_text(listing+'    private NightShowCoefficients() {}\n}\n')
    print('on-device trees',len(roots),'nodes',len(split))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('video',type=Path)
    parser.add_argument('java',type=Path)
    args=parser.parse_args()
    if sha256(args.video.read_bytes()).hexdigest()!=SOURCE:
        raise ValueError('Unexpected reference video')
    forest=fit_classifier(args.video)
    grade=fit_grade(args.video)
    export(args.java, forest, grade)
    verify(forest)
