#!/usr/bin/env python3
"""Render the Pajang water entrance with deterministic analytic ray tracing.

Requires Python 3, NumPy, Pillow and ffmpeg. No textures, assets, services or GPU.
The optical model is deliberately quiet: a single clear drop, capillary waves,
studio reflections and a restrained camera pullback. All colour arithmetic is
linear until the final filmic display transform. Output is silent H.264.
"""
from __future__ import annotations
import argparse, hashlib, json, math, os, subprocess, time
from fractions import Fraction
from pathlib import Path
import numpy as np
from PIL import Image

DTYPE=np.float32
PI=np.float32(math.pi)

def smooth(a,b,t):
    x=np.clip((t-a)/(b-a),0,1)
    return x*x*(3-2*x)

def normalized(x,y,z):
    k=1/np.sqrt(x*x+y*y+z*z)
    return x*k,y*k,z*k

def environment(x,y,z):
    """Broad cool softboxes in a dark studio; radiance, not a baked texture."""
    base=.10+.13*smooth(-.2,.95,z)
    broad=np.exp(-((x+.35)/.8)**2-((y-.8)/.65)**2-((z-.6)/.65)**2)
    # Large diffused panels produce long fine reflections across curved crests.
    pearl=4.0*np.exp(-((z-.39)/.055)**2-((x+.18)/.92)**4)*smooth(.25,.65,y)
    lilac=2.0*np.exp(-((x-.6)/.07)**2-((z-.62)/.6)**4)*smooth(.05,.5,y)
    rim=2.5*np.exp(-((z-.87)/.11)**2-((x+.65)/.14)**2)
    r=base*.34+broad*.07+pearl*.76+lilac*.42+rim*.74
    g=base*.47+broad*.1+pearl*.85+lilac*.38+rim*.82
    b=base*.75+broad*.18+pearl+ lilac*.74+rim
    return r,g,b

def wave(r,t,derivative=True):
    s=max(0,t-.72)
    if s<=0:
        return np.zeros_like(r),np.zeros_like(r)
    k=2*PI/.56
    front=.92*s
    width=.33+.20*s
    q=r-front
    root=np.sqrt(1+r)
    amp=.069*np.exp(-.12*s)*smooth(0,.09,s)
    env=np.exp(-(q/width)**2)/root
    h=amp*env*np.cos(k*q)
    dr=amp*env*((-2*q/(width*width)-.5/(1+r))*np.cos(k*q)-k*np.sin(k*q))
    # A weak slower wake lets successive ripples recede rather than vanish.
    k2=2*PI/.82
    w2=.36+.2*s;q2=r-front*.68
    e2=np.exp(-(q2/w2)**2)/root
    a2=.017*np.exp(-.21*s)*smooth(0,.1,s)
    h+=a2*e2*np.cos(k2*(r-front))
    dr+=a2*e2*((-2*q2/(w2*w2)-.5/(1+r))*np.cos(k2*(r-front))-k2*np.sin(k2*(r-front)))
    # The small impact cavity and rebound are both part of the water surface.
    jet=.22*np.exp(-((s-.20)/.12)**2)
    bowl=-.14*np.exp(-((s-.045)/.075)**2)
    c=(jet+bowl)*np.exp(-(r/.13)**2)
    h+=c;dr+=c*(-2*r/.13**2)
    crown=.05*np.exp(-((s-.1)/.10)**2)*np.exp(-((r-.22)/.09)**2)
    h+=crown;dr+=crown*(-2*(r-.22)/.09**2)
    return h,dr

class Renderer:
    def __init__(self,size):
        self.size=size
        xy=(np.arange(size,dtype=DTYPE)+.5)/size*2-1
        self.sx,self.sy=np.meshgrid(xy,-xy)
        self.vignette=np.clip(1-.17*(self.sx**2+self.sy**2),.58,1)

    def render(self,t):
        pull=float(smooth(.55,7.6,t))
        distance=1+.85*pull
        cx=.20*pull;cy=-5.3*distance;cz=5.6*distance
        tx=0;ty=.14;tz=.26-.08*pull
        fx,fy,fz=normalized(tx-cx,ty-cy,tz-cz)
        rx,ry,rz=normalized(fy,-fx,0)
        ux=ry*fz-rz*fy;uy=rz*fx-rx*fz;uz=rx*fy-ry*fx
        dx,dy,dz=normalized(fx+(rx*self.sx+ux*self.sy)*.375,
            fy+(ry*self.sx+uy*self.sy)*.375,
            fz+(rz*self.sx+uz*self.sy)*.375)
        # Perspective intersection with the animated height field, solved by
        # fixed-point refinement. The waves are low enough for this to converge.
        length=-cz/dz
        for _ in range(4):
            px=cx+dx*length;py=cy+dy*length
            radius=np.sqrt(px*px+py*py)
            height,slope=wave(radius,t)
            derivative=dz-slope*(px*dx+py*dy)/np.maximum(radius,.0001)
            step=(cz+dz*length-height)/np.minimum(derivative,-.12)
            length-=np.clip(step,-.35,.35)
        px=cx+dx*length;py=cy+dy*length
        radius=np.sqrt(px*px+py*py)
        height,slope=wave(radius,t)
        radial=1/np.maximum(radius,.0001)
        nx,ny,nz=normalized(-slope*px*radial,-slope*py*radial,np.ones_like(px))
        nd=dx*nx+dy*ny+dz*nz
        ex,ey,ez=dx-2*nd*nx,dy-2*nd*ny,dz-2*nd*nz
        er,eg,eb=environment(ex,ey,ez)
        # A studio flag shades the distant flat surface without dimming the
        # changing crest normals. This keeps the upper field midnight blue.
        flag=1-.90*smooth(.35,1,self.sy)*(1-smooth(.012,.11,np.abs(slope)))
        er*=flag;eg*=flag;eb*=flag
        fresnel=.0204+.9796*(1-np.clip(-nd,0,1))**5
        # Subsurface colour represents a deep, still blue pool. Normal-based
        # transmission variation is smooth and preserves the clear-water feel.
        depth=.88+.12*nz
        horizon=.62+.38*smooth(-.9,.9,self.sy)
        cr=.0075*depth*horizon+er*fresnel
        cg=.013*depth*horizon+eg*fresnel
        cb=.028*depth*horizon+eb*fresnel
        # Extremely soft refraction caustics under the capillary packet.
        caustic=np.maximum(0,slope)*.006*np.exp(-.12*radius)
        cr+=caustic*.58;cg+=caustic*.72;cb+=caustic

        if t<.72:
            center_z=1.75-1.62*(t/.72)**2
            ax=.105;ay=.105;az=.13
            ox=cx/ax;oy=cy/ay;oz=(cz-center_z)/az
            qx=dx/ax;qy=dy/ay;qz=dz/az
            a=qx*qx+qy*qy+qz*qz
            b=2*(ox*qx+oy*qy+oz*qz)
            c=ox*ox+oy*oy+oz*oz-1
            disc=b*b-4*a*c
            mask=disc>0
            if mask.any():
                ray=(-b[mask]-np.sqrt(disc[mask]))/(2*a[mask])
                hx=cx+dx[mask]*ray;hy=cy+dy[mask]*ray;hz=cz+dz[mask]*ray
                snx,sny,snz=normalized(hx/ax**2,hy/ay**2,(hz-center_z)/az**2)
                dn=dx[mask]*snx+dy[mask]*sny+dz[mask]*snz
                vx=dx[mask]-2*dn*snx;vy=dy[mask]-2*dn*sny;vz=dz[mask]-2*dn*snz
                sr,sg,sb=environment(vx,vy,vz)
                f=.0204+.9796*(1-np.clip(-dn,0,1))**5
                # Refraction compresses and inverts the softbox, with a darker
                # transparent centre and a bright curved rim.
                tr,tg,tb=environment(-snx,-sny,-snz)
                glass=.16*np.maximum(0,1+dn)
                glint=.50*np.exp(-((snx+.20)/.19)**2-((sny+.53)/.23)**2-((snz-.78)/.22)**2)
                cr[mask]=sr*f+tr*glass+.010+glint*.80
                cg[mask]=sg*f+tg*glass+.022+glint*.90
                cb[mask]=sb*f+tb*glass+.049+glint

        color=np.stack((cr,cg,cb),axis=-1)
        color*=self.vignette[...,None]
        color*=2.15
        # ACES-inspired display mapping with smooth highlights and deep blacks.
        color=np.clip((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0,1)
        color=np.where(color<=.0031308,12.92*color,1.055*np.power(color,1/2.4)-.055)
        return np.ascontiguousarray(np.clip(color*255+.5,0,255).astype(np.uint8))

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def validate_video(path,size,fps,duration,codec):
    """Decode the completed stream before reusing or publishing an output."""
    if not path.is_file() or not path.stat().st_size:
        raise ValueError(f'Missing completed video: {path}')
    result=subprocess.run(['ffprobe','-v','error','-count_frames',
        '-show_entries','format=duration:stream=codec_name,codec_type,width,height,pix_fmt,r_frame_rate,nb_read_frames',
        '-of','json',str(path)],check=True,capture_output=True,text=True)
    info=json.loads(result.stdout)
    streams=info.get('streams',[])
    videos=[row for row in streams if row.get('codec_type')=='video']
    if len(videos)!=1 or any(row.get('codec_type')=='audio' for row in streams):
        raise ValueError(f'Expected one silent video stream: {path}')
    stream=videos[0]
    valid=(stream.get('codec_name')==codec and stream.get('width')==size
        and stream.get('height')==size and stream.get('pix_fmt')=='yuv420p'
        and Fraction(stream.get('r_frame_rate','0/1'))==fps
        and int(stream.get('nb_read_frames',0))==fps*duration
        and abs(float(info.get('format',{}).get('duration',0))-duration)<.05)
    if not valid:
        raise ValueError(f'Unexpected video format or incomplete frames: {path}')

def finalize(renderer,args,started,render_seconds=None):
    video=args.out/'entrance-ripple.mp4'
    validate_video(video,args.size,args.fps,args.duration,'h264')
    webm=args.out/'entrance-ripple.webm'
    temporary=args.out/'entrance-ripple.tmp.webm'
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',
        '-i',str(video),'-map','0:v:0','-an','-c:v','libvpx-vp9',
        '-deadline','good','-cpu-used','4','-row-mt','1','-threads','2',
        '-crf','24','-b:v','0','-pix_fmt','yuv420p',str(temporary)],check=True)
    validate_video(temporary,args.size,args.fps,args.duration,'vp9')
    os.replace(temporary,webm)
    poster=args.out/'entrance-ripple-poster.webp'
    temporary_poster=args.out/'entrance-ripple-poster.tmp.webp'
    Image.fromarray(renderer.render(2.5)).save(temporary_poster,quality=91,method=6)
    os.replace(temporary_poster,poster)
    elapsed=round(time.monotonic()-started,2)
    meta={'version':2,'width':args.size,'height':args.size,'fps':args.fps,
        'duration':args.duration,'audio':False,'source_sha256':sha(__file__),
        'render_seconds':elapsed if render_seconds is None else render_seconds,
        'files':{path.name:{'bytes':path.stat().st_size,'sha256':sha(path)}
            for path in (video,webm,poster)}}
    if args.finalize:meta['finalize_seconds']=elapsed
    temporary_manifest=args.out/'render.tmp.json'
    temporary_manifest.write_text(json.dumps(meta,indent=2)+'\n')
    os.replace(temporary_manifest,args.out/'render.json')
    print(json.dumps(meta),flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('output_dir',type=Path)
    parser.add_argument('--out',type=Path,help=argparse.SUPPRESS)
    parser.add_argument('--size',type=int,default=1080)
    parser.add_argument('--fps',type=int,default=24)
    parser.add_argument('--duration',type=int,default=8)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--preview',action='store_true')
    mode.add_argument('--finalize',action='store_true',
        help='Validate and reuse the completed MP4, then make WebM, poster and manifest.')
    args=parser.parse_args()
    args.out=args.out or args.output_dir
    args.out.mkdir(parents=True,exist_ok=True)
    renderer=Renderer(args.size)
    if args.preview:
        frames=[]
        for t in (.4,1.1,2.5,5.5):
            started=time.monotonic();rgb=renderer.render(t)
            path=args.out/f'preview-{t:.1f}.png';Image.fromarray(rgb).save(path)
            print(f'{path}: {time.monotonic()-started:.2f}s',flush=True)
            frames.append(Image.fromarray(rgb).resize((400,400)))
        sheet=Image.new('RGB',(800,800))
        for i,frame in enumerate(frames):sheet.paste(frame,((i%2)*400,(i//2)*400))
        sheet.save(args.out/'contact-sheet.jpg',quality=95)
        return
    manifest=args.out/'render.json'
    previous=json.loads(manifest.read_text()) if manifest.is_file() else {}
    manifest.unlink(missing_ok=True)
    started=time.monotonic()
    if args.finalize:
        finalize(renderer,args,started,previous.get('render_seconds'))
        return
    video=args.out/'entrance-ripple.mp4'
    command=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo',
        '-pixel_format','rgb24','-video_size',f'{args.size}x{args.size}',
        '-framerate',str(args.fps),'-i','pipe:0','-an','-c:v','libx264',
        '-preset','slow','-crf','18','-profile:v','high','-level','4.1',
        '-pix_fmt','yuv420p','-movflags','+faststart','-color_primaries','bt709',
        '-color_trc','bt709','-colorspace','bt709',str(video)]
    process=subprocess.Popen(command,stdin=subprocess.PIPE)
    try:
        for frame in range(args.fps*args.duration):
            process.stdin.write(renderer.render(frame/args.fps).tobytes())
            if frame%args.fps==0:print(f'FRAME {frame}/{args.fps*args.duration} elapsed={time.monotonic()-started:.1f}s',flush=True)
        process.stdin.close()
        if process.wait():raise RuntimeError('ffmpeg encoding failed')
    except BaseException:
        process.kill();process.wait();raise
    finalize(renderer,args,started)

if __name__=='__main__':main()
