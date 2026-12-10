package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;
import java.util.ArrayList;
import java.util.List;

/** Local edits in an upright photograph. Detected landmarks and masks stay on this device. */
final class DetailedRetouch {
    static final String[] KEYS = new String[DetailControl.ALL.length], LABELS = new String[KEYS.length];
    static {
        for (DetailControl control : DetailControl.ALL) {
            KEYS[control.ordinal()] = control.key;
            LABELS[control.ordinal()] = control.label;
        }
    }
    static final int BODY_START = 7;
    private static final int EYE=0, SPACING=1, NOSE=2, LIPS=3, JAW=4, TONE=5, FACE=6;
    private static final int SHOULDER=7, CHEST=8, WAIST=9, HIP=10, LEG=11, LENGTH=12;
    static boolean isBody(int index){return DetailControl.ALL[index].body;}
    private static final Zone[] NONE = new Zone[0];

    /** Normalized center, radii measured as fractions of upright width, angle measured in pixel space. */
    static final class Zone {
        final float x,y,rx,ry,angle,shift;
        Zone(float x,float y,float rx,float ry,float angle,float shift){
            this.x=x;this.y=y;this.rx=rx;this.ry=ry;this.angle=angle;this.shift=shift;
        }
    }

    /** A small, local silhouette with a feathered border for moving the outline without bending distant scenery. */
    private static final class Silhouette {
        private static final int SIDE=128;
        final byte[] alpha=new byte[SIDE*SIDE];
        final byte[] allowed;
        Silhouette(Bitmap mask,Bitmap upright,Guide.Pose pose){
            allowed=upright==null?null:Proportions.detailProtection(upright,mask,pose);
            if(mask==null){java.util.Arrays.fill(alpha,(byte)255);return;}
            Bitmap small=Bitmap.createScaledBitmap(mask,SIDE,SIDE,true);
            int[] rgb=new int[alpha.length];
            small.getPixels(rgb,0,SIDE,0,0,SIDE,SIDE);
            if(small!=mask)small.recycle();
            for(int y=0;y<SIDE;y++)for(int x=0;x<SIDE;x++){
                int peak=0;
                for(int j=Math.max(0,y-3);j<=Math.min(SIDE-1,y+3);j++){
                    for(int i=Math.max(0,x-3);i<=Math.min(SIDE-1,x+3);i++){
                        float distance=(float)Math.hypot(x-i,y-j);
                        float feather=Guide.clamp((4-distance)/3,0,1);
                        peak=Math.max(peak,Math.round((rgb[j*SIDE+i]>>>24)*feather));
                    }
                }
                int at=y*SIDE+x;
                alpha[at]=(byte)peak;
            }
        }
        float weight(float x,float y,boolean body){
            float material=allowed==null?1:sample(allowed,x,y);
            return body?material*sample(alpha,x,y):material;
        }
        private float sample(byte[] grid,float x,float y){
            float px=Guide.clamp(x*(SIDE-1),0,SIDE-1),py=Guide.clamp(y*(SIDE-1),0,SIDE-1);
            int l=(int)px,t=(int)py,r=Math.min(l+1,SIDE-1),b=Math.min(t+1,SIDE-1);
            float fx=px-l,fy=py-t;
            return (((grid[t*SIDE+l]&255)*(1-fx)+(grid[t*SIDE+r]&255)*fx)*(1-fy)
                    +((grid[b*SIDE+l]&255)*(1-fx)+(grid[b*SIDE+r]&255)*fx)*fy)/255;
        }
    }

    static final class Target {
        private final Zone[][] regions;
        private final float aspect;
        private final boolean[] manual;
        private Silhouette silhouette;
        private Guide.Pose measuredPose;
        private Target(float aspect){
            this.aspect=aspect;manual=new boolean[KEYS.length];
            regions=new Zone[KEYS.length][];
            java.util.Arrays.fill(regions,NONE);
        }
        private Target(Target base){
            aspect=base.aspect;
            regions=base.regions.clone();manual=base.manual.clone();silhouette=base.silhouette;measuredPose=base.measuredPose;
        }
        static Target empty(){return empty(1);}
        static Target empty(float aspect){return new Target(Float.isFinite(aspect)&&aspect>0?aspect:1);}

        static Target detect(Context context,Bitmap upright){
            NaturalFaceFinish.Plan face;
            try{face=NaturalFaceFinish.detect(upright,NaturalFaceFinish.AUTO,true);}
            catch(RuntimeException|LinkageError|OutOfMemoryError unavailable){
                face=new NaturalFaceFinish.Plan(upright.getWidth(),upright.getHeight(),java.util.Collections.emptyList());
            }
            Guide.Pose pose=null;
            Bitmap mask=null;
            if(face.faces.size()<=1){
                try(Vision vision=new Vision(context)){
                    // Independent pose evidence lets a person with a turned or cropped head edit visible body parts.
                    pose=vision.detailPose(upright);
                    if(pose.person)mask=vision.detailMask(upright);
                }catch(Exception|LinkageError|OutOfMemoryError ignored){/* Manually placed controls remain available. */}
            }
            Target measured=from(face,pose);
            try{return measured.withMask(mask,upright);}
            catch(OutOfMemoryError unavailable){return measured;}
            finally{if(mask!=null)mask.recycle();}
        }

        static Target from(NaturalFaceFinish.Plan plan,Guide.Pose pose){
            if(plan==null||plan.width<=0||plan.height<=0)return empty();
            Target t=empty(plan.width/(float)plan.height);
            NaturalFaceFinish.Features f=plan.hasFaces()?plan.faces.get(0):null;
            if(f!=null)t.placeFace(f,plan.width,plan.height);
            if(pose!=null&&pose.person&&plan.faces.size()<=1){
                // Do not attach a different person's body to the detected face.
                if(f==null)t.placePoseEyesAndNose(pose);
                if(f==null||f.bounds.contains(pose.faceX*plan.width,pose.eyeY*plan.height)){
                    t.placeBody(pose);
                    if(t.anchor(SHOULDER)!=null)t.measuredPose=pose;
                }
            }
            return t;
        }

        Target withMask(Bitmap mask){return withMask(mask,null);}
        Target withMask(Bitmap mask,Bitmap upright){
            if(mask==null&&upright==null)return this;
            Target out=new Target(this);out.silhouette=new Silhouette(mask,upright,measuredPose);
            return out;
        }

        PointF anchor(int control){
            Zone[] zones=regions[control];
            if(zones.length==0)return null;
            float x=0,y=0;
            for(Zone z:zones){x+=z.x;y+=z.y;}
            return new PointF(x/zones.length,y/zones.length);
        }
        float radius(int control){
            PointF center=anchor(control);
            if(center==null)return DetailControl.ALL[control].manualRadius;
            float radius=0;
            for(Zone z:regions[control])
                radius=Math.max(radius,z.rx+(float)Math.hypot(z.x-center.x,(z.y-center.y)/aspect));
            return radius;
        }
        Target at(int control,float x,float y,float radius){
            if(control<0||control>=KEYS.length||!Float.isFinite(x)||!Float.isFinite(y)||!Float.isFinite(radius))return this;
            x=Guide.clamp(x,0,1);y=Guide.clamp(y,0,1);radius=Guide.clamp(radius,.008f,.8f);
            Target out=new Target(this);
            out.manual[control]=true;
            PointF center=anchor(control);
            if(center!=null){
                float scale=radius/radius(control);
                Zone[] old=regions[control],fresh=new Zone[old.length];
                for(int i=0;i<old.length;i++){
                    Zone z=old[i];
                    fresh[i]=new Zone(x+(z.x-center.x)*scale,y+(z.y-center.y)*scale,z.rx*scale,z.ry*scale,z.angle,z.shift);
                }
                out.regions[control]=fresh;
            }else if(control==EYE||control==SPACING||control==LEG||FaceDetailExtras.isPaired(control)){
                float spread=radius*.42f,rx=radius-spread,ry=radius*DetailControl.ALL[control].manualHeight;
                out.regions[control]=new Zone[]{new Zone(x-spread,y,rx,ry,0,-1),new Zone(x+spread,y,rx,ry,0,1)};
            }else{
                out.one(control,x,y,radius,radius*DetailControl.ALL[control].manualHeight,0);
            }
            return out;
        }

        private void one(int control,float x,float y,float rx,float ry,float angle){
            if(rx>0&&ry>0)
                regions[control]=new Zone[]{new Zone(x,y,rx,ry,angle,0)};
        }
        private void placeFace(NaturalFaceFinish.Features f,int w,int h){
            RectF box=f.bounds;
            float width=box.width()/w,height=box.height()/w;
            if(!f.hasMeasurements()||!Float.isFinite(f.downX)||!Float.isFinite(f.downY)
                    ||!Float.isFinite(width)||!Float.isFinite(height)||width<=0||height<=0)return;
            float x=box.centerX()/w,y=box.centerY()/h;
            float angle=(float)Math.atan2(-f.downX,f.downY);
            PointF left=center(f.leftEye,w,h),right=center(f.rightEye,w,h);
            List<Zone> eyes=new ArrayList<>();
            for(PointF p:new PointF[]{left,right}){
                if(p!=null)eyes.add(new Zone(p.x,p.y,width*.255f,height*.175f,angle,
                        (p.x-x)*(float)Math.cos(angle)+(p.y-y)/aspect*(float)Math.sin(angle)<0?-1:1));
            }
            regions[EYE]=eyes.toArray(NONE);
            if(eyes.size()==2)regions[SPACING]=regions[EYE];
            PointF nose=center(f.nose,w,h),lips=center(f.lips,w,h);
            if(nose!=null)one(NOSE,nose.x,nose.y,width*.28f,height*.22f,angle);
            if(lips!=null)one(LIPS,lips.x,lips.y,width*.36f,height*.17f,angle);
            one(JAW,x+f.downX*height*.25f,y+f.downY*height*.25f*aspect,width*.66f,height*.28f,angle);
            one(FACE,x,y,width*.75f,height*.70f,angle);
            one(TONE,x,y,width*.49f,height*.52f,angle);
            FaceDetailExtras.place(regions,f,w,h);
        }
        private static PointF center(PointF[] points,int width,int height){
            if(points.length==0)return null;
            float x=0,y=0;
            for(PointF p:points){x+=p.x;y+=p.y;}
            return new PointF(x/(width*(float)points.length),y/(height*(float)points.length));
        }
        private boolean strong(Guide.Pose p,int joint){return p.has(joint)&&p.p[joint][2]>=.48f;}
        private float span(Guide.Pose p,int a,int b){
            return (float)Math.hypot(p.p[a][1]-p.p[b][1],(p.p[a][0]-p.p[b][0])/aspect);
        }
        private void placePoseEyesAndNose(Guide.Pose p){
            if(!strong(p,0)||!strong(p,1)||!strong(p,2))return;
            float gap=span(p,1,2),x=p.mean(1,1,2),y=p.mean(0,1,2);
            if(gap<.018f||gap>.45f||Math.abs(p.p[1][0]-p.p[2][0])/aspect>gap*.7f)return;
            if(Math.abs(p.p[0][1]-x)>gap*.8f||(p.p[0][0]-y)/aspect>gap)return;
            int left=p.p[1][1]<p.p[2][1]?1:2,right=3-left;
            float angle=(float)Math.atan2((p.p[right][0]-p.p[left][0])/aspect,p.p[right][1]-p.p[left][1]);
            regions[EYE]=new Zone[]{new Zone(p.p[left][1],p.p[left][0],gap*.46f,gap*.30f,angle,-1),
                    new Zone(p.p[right][1],p.p[right][0],gap*.46f,gap*.30f,angle,1)};
            regions[SPACING]=regions[EYE];
            one(NOSE,p.p[0][1],p.p[0][0],gap*.55f,gap*.42f,angle);
        }
        private void placeBody(Guide.Pose p){
            Zone[][] newParts=BodyDetailExtras.regions(p,aspect);
            System.arraycopy(newParts,0,regions,DetailControl.UPPER_ARM_WIDTH.ordinal(),newParts.length);
            if(!strong(p,5)||!strong(p,6))return;
            float sx=p.mean(1,5,6),sy=p.mean(0,5,6),sw=span(p,5,6);
            if(sw<.045f||sw>.91f)return;
            float angle=(float)Math.atan2((p.p[6][0]-p.p[5][0])/aspect,p.p[6][1]-p.p[5][1]);
            // A shoulder line is undirected; align its perpendicular with the lower body.
            if(Math.cos(angle)<0)angle+=(float)Math.PI;
            one(SHOULDER,sx,sy,.83f*sw,.32f*sw,angle);
            if(!strong(p,11)||!strong(p,12))return;
            float hx=p.mean(1,11,12),hy=p.mean(0,11,12),hw=span(p,11,12);
            float torso=(float)Math.hypot(hx-sx,(hy-sy)/aspect);
            if(torso<sw*.48f||hy<=sy||hw<sw*.30f)return;
            float torsoAngle=(float)Math.atan2(sx-hx,(hy-sy)/aspect);
            one(CHEST,sx+.29f*(hx-sx),sy+.29f*(hy-sy),sw*.67f,torso*.37f,torsoAngle);
            one(WAIST,sx+.68f*(hx-sx),sy+.68f*(hy-sy),sw*.68f,torso*.30f,torsoAngle);
            one(HIP,hx,hy,Math.max(hw*.90f,sw*.62f),torso*.37f,torsoAngle);
            List<Zone> thickness=new ArrayList<>(),length=new ArrayList<>();
            for(int side=0;side<2;side++){
                int hip=11+side,knee=13+side,foot=15+side;
                if(!strong(p,knee))continue;
                segment(p,hip,knee,sw*.32f,thickness);
                if(!strong(p,foot))continue;
                segment(p,knee,foot,sw*.24f,thickness);
                // Pin bent or cropped limbs for learned length changes. They can still be placed by hand.
                if(p.p[foot][0]>p.p[knee][0]&&p.p[knee][0]>p.p[hip][0]&&
                        span(p,hip,foot)>.9f*(span(p,hip,knee)+span(p,knee,foot)))
                    segment(p,hip,foot,sw*.49f,length);
            }
            regions[LEG]=thickness.toArray(NONE);
            regions[LENGTH]=length.toArray(NONE);
        }
        private void segment(Guide.Pose p,int a,int b,float radius,List<Zone> dest){
            float height=span(p,a,b);
            if(height<.03f)return;
            float angle=(float)Math.atan2(p.p[a][1]-p.p[b][1],(p.p[b][0]-p.p[a][0])/aspect);
            dest.add(new Zone(p.mean(1,a,b),p.mean(0,a,b),radius,height*.82f,angle,0));
        }
    }

    /** Pixel-space elliptical support with separate horizontal and vertical displacement. */
    static final class Brush {
        final float x,y,rx,ry,ux,uy,vx,vy,amount,shift;
        final Rect area;
        final int control;
        final Silhouette silhouette;
        final int degrees,width,height;
        final boolean mirrored;
        private Brush(Zone z,int control,float amount,int w,int h,int angle,boolean mirror,Silhouette silhouette){
            this.silhouette=silhouette;degrees=angle;width=w;height=h;mirrored=mirror;
            this.control=control;this.amount=amount;shift=z.shift;
            int upWidth=angle==90||angle==270?h:w;
            float mx=mirror?1-z.x:z.x;
            float cos=(float)Math.cos(z.angle),sin=(float)Math.sin(z.angle),sign=mirror?-1:1;
            float ax=sign*cos,ay=sin,bx=-sign*sin,by=cos;
            switch(angle){
                case 90:x=z.y*w;y=(1-mx)*h;ux=ay;uy=-ax;vx=by;vy=-bx;break;
                case 180:x=(1-mx)*w;y=(1-z.y)*h;ux=-ax;uy=-ay;vx=-bx;vy=-by;break;
                case 270:x=(1-z.y)*w;y=mx*h;ux=-ay;uy=ax;vx=-by;vy=bx;break;
                default:x=mx*w;y=z.y*h;ux=ax;uy=ay;vx=bx;vy=by;break;
            }
            rx=Math.max(1,z.rx*upWidth);ry=Math.max(1,z.ry*upWidth);
            float px=(float)Math.hypot(ux*rx,vx*ry),py=(float)Math.hypot(uy*rx,vy*ry);
            area=new Rect(Math.max(0,(int)Math.floor(x-px)),Math.max(0,(int)Math.floor(y-py)),
                    Math.min(w,(int)Math.ceil(x+px)+1),Math.min(h,(int)Math.ceil(y+py)+1));
        }
        private float weight(float a,float b){
            float u=a/rx,v=b/ry;
            float s=Math.max(0,1-u*u-v*v);
            return s*s;
        }
        void displace(float px,float py,float[] delta){
            if(px<area.left||py<area.top||px>=area.right||py>=area.bottom)return;
            float dx=px-x,dy=py-y;
            float a=ux*dx+uy*dy,b=vx*dx+vy*dy;
            float power=amount*weight(a,b);
            if(power==0)return;
            if(silhouette!=null){
                float nx=px/width,ny=py/height;
                float ox=degrees==90?1-ny:degrees==180?1-nx:degrees==270?ny:nx;
                float oy=degrees==90?nx:degrees==180?1-ny:degrees==270?1-nx:ny;
                power*=silhouette.weight(mirrored?1-ox:ox,oy,isBody(control));
            }
            if(control>=FaceDetailExtras.EYE_TILT && control<=FaceDetailExtras.CHIN_LENGTH){
                FaceDetailExtras.displace(this,a,power,delta);return;
            }
            float da=power*(DetailControl.ALL[control].scaleX*a+shift*(control==SPACING?.115f:0)*rx);
            float db=power*DetailControl.ALL[control].scaleY*b;
            if(control==DetailControl.SHOULDER_SLOPE.ordinal())db-=power*.18f*ry;
            delta[0]+=da*ux+db*vx;delta[1]+=da*uy+db*vy;
        }
    }

    static boolean adjustsFaceOutline(int[] values){
        return values!=null && (values.length>JAW&&values[JAW]!=0 || values.length>FACE&&values[FACE]!=0
                || values.length>DetailControl.CHIN_LENGTH.ordinal()&&values[DetailControl.CHIN_LENGTH.ordinal()]!=0);
    }

    static Bitmap render(Bitmap upright,Target target,int[] values){
        return renderEncoded(upright,target,values,0,false);
    }

    static Bitmap renderEncoded(Bitmap source,Target target,int[] values,int degrees,boolean reflect){
        if(target==null||values==null)return source;
        int w=source.getWidth(),h=source.getHeight();
        List<Brush> geometry=new ArrayList<>();
        List<Brush> color=new ArrayList<>();
        int angle=(degrees%360+360)%360;
        if(angle%90!=0)throw new IllegalArgumentException("Expected a quarter turn");
        for(int i=0;i<Math.min(values.length,KEYS.length);i++){
            if(values[i]==0)continue;
            float amount=Math.max(-100,Math.min(100,values[i]))*.01f;
            for(Zone zone:target.regions[i]){
                Brush b=new Brush(zone,i,amount,w,h,angle,reflect,
                        (isBody(i)||i==FACE||i==JAW||i==DetailControl.CHIN_LENGTH.ordinal())&&!target.manual[i]?target.silhouette:null);
                if(b.area.isEmpty())continue;
                if(i==TONE||FaceDetailExtras.isColor(i))color.add(b);else geometry.add(b);
            }
        }
        if(geometry.isEmpty()&&color.isEmpty())return source;
        Bitmap out=source.copy(Bitmap.Config.ARGB_8888,true);
        if(out==null)throw new OutOfMemoryError("Full-resolution detail copy");
        try{
            if(!geometry.isEmpty())warp(source,out,geometry);
            for(Brush b:color)FaceDetailExtras.color(out,b);
            if(source.getConfig()==Bitmap.Config.ARGB_8888 && out.sameAs(source)){
                out.recycle();return source;
            }
            return out;
        }catch(RuntimeException|Error failed){
            out.recycle();throw failed;
        }
    }

    private static void warp(Bitmap source,Bitmap out,List<Brush> brushes){
        int w=source.getWidth(),h=source.getHeight();
        Rect area=new Rect();
        float step=48;
        for(Brush b:brushes){
            area.union(b.area);
            step=Math.min(step,Math.max(1,Math.min(b.rx,b.ry)/7));
        }
        int cols=Math.max(2,Math.min(420,(int)Math.ceil(w/step)));
        int rows=Math.max(2,Math.min(420,(int)Math.ceil(h/step)));
        float[] vertices=new float[(cols+1)*(rows+1)*2];
        float[] delta=new float[2];int index=0;
        for(int j=0;j<=rows;j++){
            float y=j*(h/(float)rows);
            for(int i=0;i<=cols;i++){
                float x=i*(w/(float)cols);
                delta[0]=0;delta[1]=0;
                if(i>0&&j>0&&i<cols&&j<rows){
                    for(Brush brush:brushes)brush.displace(x,y,delta);
                }
                vertices[index++]=x+delta[0];vertices[index++]=y+delta[1];
            }
        }
        // The source is sampled only once even when several controls overlap. Pixels outside
        // the union keep the exact original copy, including photo borders and transparent pixels.
        DetailMeshSampler.limitStretch(vertices,cols,rows,w,h);
        DetailMeshSampler.draw(source,out,cols,rows,vertices,area);
    }


}
