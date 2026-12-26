package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import android.graphics.PointF;
import android.graphics.Matrix;
import java.util.ArrayList;
import java.util.List;

/** Portrait decisions use normalized coordinates from the visible viewfinder. */
final class Portrait {
    final float x, y, radius, aspect;
    final boolean nightLights;
    Portrait(float x,float y,float radius,float aspect,boolean nightLights) {
        this.x=x;this.y=y;this.radius=radius;this.aspect=aspect;this.nightLights=nightLights;
    }

    static float eyeSpan(Guide.Pose p) {
        if(!p.has(1)||!p.has(2))return 0;
        return Math.abs(p.p[1][1]-p.p[2][1]);
    }

    static int focusEye(Guide.Pose p) {
        boolean left=p.has(1)&&p.p[1][2]>=.48f;
        boolean right=p.has(2)&&p.p[2][2]>=.48f;
        if(!left&&!right)return -1;
        if(!right)return 1;
        if(!left)return 2;
        // Avoid hopping between eyes for near-equal confidence.
        return p.p[2][2]>p.p[1][2]+.14f?2:1;
    }

    static int luminance(int rgb) {
        return luminance(Color.red(rgb),Color.green(rgb),Color.blue(rgb));
    }

    private static int luminance(int r,int g,int b) {
        return (54*r+183*g+19*b)>>8;
    }

    // Sample cheeks inside the eye landmarks, then the background beside each temple.
    // The two axes follow the head tilt so sky, hair and clothing do not drive face metering.
    static void assessLight(int[] pixels,int w,int h,Guide.Pose p,Guide.Light light) {
        if(!p.person||!p.has(1)||!p.has(2)||Math.min(p.p[1][2],p.p[2][2])<.36f)return;
        float dx=(p.p[2][1]-p.p[1][1])*w,dy=(p.p[2][0]-p.p[1][0])*h;
        if(dx<0){dx=-dx;dy=-dy;}
        if(dx<7||dx>w*.33f||Math.abs(dy)>dx*.72f)return;
        float cx=(p.p[1][1]+p.p[2][1])*w*.5f,cy=(p.p[1][0]+p.p[2][0])*h*.5f;
        int[] cheek=new int[28];
        int n=0,blown=0,lit=0,dark=0;
        for(int j=0;j<4;j++)for(int i=-3;i<=3;i++){
            float across=i*.18f,down=.24f+j*.19f;
            int x=Math.round(cx+dx*across-dy*down),y=Math.round(cy+dy*across+dx*down);
            if(x<0||x>=w||y<0||y>=h)continue;
            int l=luminance(pixels[y*w+x]);cheek[n++]=l;
            if(l>240)blown++;
            if(l>191)lit++;
            if(l<49)dark++;
        }
        if(n<20)return;
        java.util.Arrays.sort(cheek,0,n);
        int trim=n/6,sum=0;
        for(int i=trim;i<n-trim;i++)sum+=cheek[i];
        light.cheeksMeasured=true;
        light.face=sum/(255f*(n-2*trim));
        light.faceBlown=blown/(float)n;light.faceLit=lit/(float)n;light.faceDark=dark/(float)n;
        int edgeRadius=Math.max(2,Math.min(6,Math.round(dx*.075f)));
        int brightLimit=Math.max(188,Math.round(255*light.face)+48);
        float leftBright=0,rightBright=0,maxEdges=0;
        for(int sign=-1;sign<=1;sign+=2){
            int count=0,edges=0,bright=0;
            for(int row=0;row<8;row++)for(int col=0;col<6;col++){
                float across=sign*(1.43f+.22f*col),down=-1.32f+.25f*row;
                int x=Math.round(cx+dx*across-dy*down),y=Math.round(cy+dy*across+dx*down);
                if(x<edgeRadius||x>=w-edgeRadius||y<edgeRadius||y>=h-edgeRadius)continue;
                int at=y*w+x;
                int ex=Math.abs(luminance(pixels[at-edgeRadius])-luminance(pixels[at+edgeRadius]));
                int ey=Math.abs(luminance(pixels[at-w*edgeRadius])-luminance(pixels[at+w*edgeRadius]));
                if(Math.max(ex,ey)>46)edges++;
                if(luminance(pixels[at])>brightLimit)bright++;
                count++;
            }
            if(count<16)return; // Not enough visible background to judge its balance.
            maxEdges=Math.max(maxEdges,edges/(float)count);
            if(sign<0)leftBright=bright/(float)count;else rightBright=bright/(float)count;
        }
        float edges=ramp(.13f,.41f,maxEdges);
        float patch=ramp(.13f,.50f,Math.max(leftBright,rightBright))
                *Math.max(edges,ramp(.12f,.45f,Math.abs(leftBright-rightBright)));
        light.backdropRisk=Math.max(.8f*edges,patch);
        light.busyBackdrop=maxEdges>.27f;
    }

    static void frameBackground(Guide.Advice advice,Guide.Light light,boolean selfie) {
        if(!advice.ready||light.holiday||light.backdropRisk<.25f||!Selfie.closePortrait(advice.id))return;
        if(!advice.backdropFits(light.backdropRisk)){
            advice.ready=false;advice.move=MotionCoach.Move.SIDE_STEP;
            advice.message=selfie?"얼굴 뒤가 단순해지게 몸을 살짝 돌려요":"얼굴 뒤가 단순해지게 옆으로 한 걸음";
        }
    }

    static boolean backlit(Guide.Light l) {
        return l!=null&&l.face>0&&l.face<.48f&&l.faceBlown<.10f
            &&Math.max(l.mean,l.sky)-l.face>.21f;
    }

    static float exposure(Guide.Light l,int id,float current,float step) {
        if(id==14)return -.7f;
        if(l.faceBlown>.14f||l.face>.64f)return Math.max(-.9f,current-step);
        if(l.clipped>.09f&&l.face>.48f)return Math.min(current,Math.max(-.45f,current-step));
        boolean againstLight=backlit(l);
        // Meter the face before capture. Give it headroom only when the background can spare it.
        if(current>0&&(l.clipped>.04f||l.face>.56f))return Math.max(0,current-step);
        if(againstLight&&l.clipped>.04f)return Math.min(current,.33f);
        if(l.face<.36f){
            float limit=againstLight&&l.clipped<.015f?.67f:.33f;
            return Math.min(limit,current+step);
        }
        if(againstLight&&l.face<.46f&&l.clipped<.015f)return Math.min(.33f,current+step);
        return current;
    }

    static Portrait fillRegion(Guide.Pose p,Guide.Light l,int composition,int style,
                               boolean reverse,float aspect) {
        // The captured JPEG decides whether fill is needed. Preview brightness is only a veto.
        if(style!=0||composition==14||!p.person||l==null||l.face<=0||l.faceBlown>=.18f||aspect<=0)return null;
        float gap=eyeSpan(p);
        if(gap<.025f||gap>.33f||focusEye(p)<0)return null;
        float center=p.mean(1,1,2);
        return new Portrait(reverse?1-center:center,p.mean(0,1,2)+gap*aspect*.53f,
            Guide.clamp(gap*1.46f,.035f,.32f),aspect,l.holiday);
    }

    static Portrait[] groupFill(GroupSelfie.Frame group,Guide.Light l,boolean reverse,float aspect){
        return regions(group.faces,reverse,aspect,l.holiday);
    }

    static Portrait[] stillFills(NaturalFaceFinish.Plan plan,Bitmap review){
        List<GroupSelfie.Face> faces=new ArrayList<>();
        int w=review.getWidth(),h=review.getHeight();
        for(NaturalFaceFinish.Features f:plan.faces){
            // An obscured face is still a boundary for its neighbor's fill.
            boolean measured=hasFillMarks(f);
            RectF b=new RectF(f.bounds.left/w,f.bounds.top/h,f.bounds.right/w,f.bounds.bottom/h);
            if(!b.intersect(0,0,1,1)||b.width()*w<20||b.height()*h<24)continue;
            GroupSelfie.Face face=new GroupSelfie.Face(b,1f);
            face.light=measured?sample(review,b.centerX(),b.centerY())/255f:0;
            faces.add(face);
        }
        return regions(faces,false,w/(float)h,false);
    }

    // Cache records retain centers and radii, but not the detected rectangles.
    // Bound each pair by their original radius ratio in upright coordinates.
    // Never shrink in place: a new preview size or iteration order must not
    // affect a later export from the same record.
    static Portrait[] separateFills(Portrait[] faces,float aspect){
        if(faces==null||faces.length<2)return faces;
        Portrait[] result=faces;
        for(int i=0;i<faces.length;i++){
            Portrait f=faces[i];
            float radius=f.radius;
            for(int j=0;j<faces.length;j++){
                if(i==j)continue;
                Portrait other=faces[j];
                float sum=f.radius+other.radius;
                float dx=f.x-other.x,dy=(f.y-other.y)/(1.25f*aspect);
                if(Math.abs(dx)>=sum||Math.abs(dy)>=sum)continue;
                float distance=(float)Math.hypot(dx,dy);
                if(distance<sum)radius=Math.min(radius,f.radius*(distance/sum));
            }
            if(radius<f.radius){
                if(result==faces)result=faces.clone();
                result[i]=new Portrait(f.x,f.y,radius,f.aspect,f.nightLights);
            }
        }
        return result;
    }

    static boolean hasFillMarks(NaturalFaceFinish.Features f){
        boolean eyesAndNose=f.leftEye.length>0&&f.rightEye.length>0&&f.nose.length>0
                &&pairedMarks(f.bounds,f.leftEye[0],f.rightEye[0])&&f.bounds.contains(f.nose[0].x,f.nose[0].y);
        return eyesAndNose||pairedMarks(f.bounds,f.leftCheek,f.rightCheek);
    }

    private static boolean pairedMarks(RectF bounds,PointF a,PointF b){
        return a!=null&&b!=null&&bounds.contains(a.x,a.y)&&bounds.contains(b.x,b.y)
                &&Math.hypot(a.x-b.x,a.y-b.y)>.12f*bounds.width();
    }

    private static Portrait[] regions(List<GroupSelfie.Face> faces,boolean reverse,float aspect,boolean nightLights){
        List<Portrait> fills=new ArrayList<>();
        if(!(aspect>0))return new Portrait[0];
        for(GroupSelfie.Face face:faces){
            RectF b=face.bounds;
            if(face.light<=0||face.light>=.72f)continue;
            float radius=Math.min(b.width()*.54f,b.height()/(2.5f*aspect));
            // Keep the feathered ellipse on this face even in a crowded portrait.
            for(GroupSelfie.Face other:faces){
                if(other==face)continue;
                RectF next=other.bounds;
                float spacing=(float)Math.hypot(b.centerX()-next.centerX(),(b.centerY()-next.centerY())/(1.25f*aspect));
                radius=Math.min(radius,spacing*b.width()/(b.width()+next.width()));
                // Center spacing separates the ellipses, but either can still
                // brighten the other person's face. Stop at the nearest point
                // of the other box in the same elliptical distance units.
                float dx=Math.max(0,Math.max(next.left-b.centerX(),b.centerX()-next.right));
                float dy=Math.max(0,Math.max(next.top-b.centerY(),b.centerY()-next.bottom));
                radius=Math.min(radius,(float)Math.hypot(dx,dy/(1.25f*aspect)));
            }
            if(radius>=.012f)fills.add(new Portrait(reverse?1-b.centerX():b.centerX(),b.centerY(),radius,aspect,nightLights));
        }
        return fills.toArray(new Portrait[0]);
    }

    private static float ramp(float lo,float hi,float v){
        float t=Guide.clamp((v-lo)/(hi-lo),0,1);
        return t*t*(3-2*t);
    }
    private static int sample(Bitmap im,float nx,float ny) {
        int px=Math.min(im.getWidth()-1,(int)(nx*im.getWidth()));
        int py=Math.min(im.getHeight()-1,(int)(ny*im.getHeight()));
        return luminance(im.getPixel(px,py));
    }

    float measureGain(Bitmap image){ return measureGain(image,false); }

    float measureGain(Bitmap image,boolean naturalPortrait){
        if(Math.abs((image.getWidth()/(float)image.getHeight())/aspect-1)>.06f)return 0;
        float ry=radius*aspect*1.25f;
        int[] face=new int[49],surround=new int[18*18];
        int nf=0,nb=0,bright=0;
        for(int j=-3;j<=3;j++)for(int i=-3;i<=3;i++){
            float nx=x+i*.15f*radius, ny=y+j*.14f*ry;
            if(nx<0||nx>=1||ny<0||ny>=1)continue;
            int l=sample(image,nx,ny);
            face[nf++]=l;
            if(l>212)bright++;
        }
        if(nf<30||bright>nf/5)return 0;
        // Sample sky, windows and other ambient light well outside the face.
        for(int j=0;j<18;j++)for(int i=0;i<18;i++){
            float nx=(i+.5f)/18,ny=(j+.5f)/18;
            float dx=(nx-x)/radius,dy=(ny-y)/ry;
            if(dx*dx+dy*dy>1.8f)surround[nb++]=sample(image,nx,ny);
        }
        if(nb<24)return 0;
        java.util.Arrays.sort(face,0,nf);
        java.util.Arrays.sort(surround,0,nb);
        int mid=face[(nf-1)*55/100];
        int ambient=surround[(nb-1)*82/100];
        float gap=ramp(26,90,ambient-mid)*ramp(125,193,ambient);
        if(nightLights)gap=Math.max(gap,.55f*(1-ramp(68,108,mid)));
        float backlight=.20f*gap*ramp(14,46,mid)*(1-ramp(110,163,mid));
        if(!naturalPortrait)return backlight;
        // For a low-exposure scene require recoverable facial contrast as well as
        // dim surroundings. An unlit silhouette or flat region gets no added lift.
        int faceRange=face[(nf-1)*85/100]-face[(nf-1)*15/100];
        int surroundingHighlights=surround[(nb-1)*94/100];
        // A side window can cover too little of the frame to move the ambient percentile.
        // Require detail on the face and a bright upper tenth so isolated reflections stay untouched.
        int window=surround[(nb-1)*90/100];
        float windowFill=.34f*ramp(166,215,window)*ramp(58,116,window-mid)
                *ramp(6,19,faceRange)*ramp(19,46,mid)*(1-ramp(108,154,mid));
        float dimScene=(1-ramp(85,146,ambient))*(1-ramp(154,216,surroundingHighlights));
        float detail=ramp(10,34,faceRange)*ramp(19,46,mid);
        float softFill=.14f*dimScene*detail*(1-ramp(85,126,mid));
        return Math.max(backlight,Math.max(windowFill,softFill));
    }

    static float[] gainByLuma(float gain){
        float[] table=new float[256];
        float limit=12f+8f*ramp(.20f,.34f,gain);
        for(int l=1;l<table.length;l++)
            table[l]=Math.min(limit/l,gain)*ramp(9,48,l)*(1-ramp(115,214,l));
        return table;
    }
    static float feather(float squaredDistance){
        return 1-ramp(.12f,1,squaredDistance);
    }

    boolean fillShadows(Bitmap image,float gain){
        float rx=radius*image.getWidth();
        return fillShadows(image,gain,x*image.getWidth(),y*image.getHeight(),rx,rx*1.25f);
    }

    boolean fillShadows(Bitmap image,float gain,SubjectStyle.Frame framing){
        if(framing==null)return fillShadows(image,gain);
        int w=image.getWidth(),h=image.getHeight();
        Matrix transform=framing.compositionMatrix(w,h);
        float[] center={x*w,y*h},radiusVector={radius*w,0};
        transform.mapPoints(center);
        transform.mapVectors(radiusVector);
        float rx=(float)Math.hypot(radiusVector[0],radiusVector[1]);
        if(!(rx>0))return false;
        return fillShadows(image,gain,center[0],center[1],rx,rx*1.25f,radiusVector[0]/rx,radiusVector[1]/rx);
    }

    static boolean fillShadows(Bitmap image,float gain,float cx,float cy,float rx,float ry){
        return fillShadows(image,gain,cx,cy,rx,ry,1,0);
    }

    private static boolean fillShadows(Bitmap image,float gain,float cx,float cy,float rx,float ry,float cos,float sin){
        if(gain<.014f||rx<=0||ry<=0)return false;
        int w=image.getWidth(),h=image.getHeight();
        float extentX=(float)Math.hypot(rx*cos,ry*sin),extentY=(float)Math.hypot(rx*sin,ry*cos);
        int left=Math.max(0,(int)Math.floor(cx-extentX)),right=Math.min(w,(int)Math.ceil(cx+extentX));
        int top=Math.max(0,(int)Math.floor(cy-extentY)),bottom=Math.min(h,(int)Math.ceil(cy+extentY));
        if(left>=right||top>=bottom)return false;
        float[] perLuma=gainByLuma(gain);
        int width=right-left;
        // Bound the temporary buffer on wide photos. An unchanged strip
        // needs no write back, including the clipped edges of the ellipse.
        int rows=Math.min(bottom-top,Math.min(16,Math.max(1,16384/width)));
        int[] strip=new int[width*rows];
        boolean changed=false;
        for(int start=top;start<bottom;start+=rows){
            int end=Math.min(bottom,start+rows);
            image.getPixels(strip,0,width,left,start,width,end-start);
            boolean dirty=false;
            for(int py=start;py<end;py++){
                float dy=py+.5f-cy;
                int offset=(py-start)*width;
                for(int i=0;i<width;i++){
                    float dx=left+i+.5f-cx;
                    float along=(cos*dx+sin*dy)/rx,across=(cos*dy-sin*dx)/ry;
                    float distance=along*along+across*across;
                    if(distance>=1)continue;
                    int c=strip[offset+i];
                    int r=Color.red(c),g=Color.green(c),b=Color.blue(c);
                    float gainAtPixel=perLuma[luminance(r,g,b)];
                    if(gainAtPixel==0)continue;
                    float local=gainAtPixel*feather(distance);
                    if(local==0)continue;
                    // Apply the same gain to every channel. Do not brighten clipped colours.
                    float allowed=255f/Math.max(1,Math.max(r,Math.max(g,b)))-1;
                    float factor=1+Math.min(local,allowed);
                    strip[offset+i]=Color.rgb(Math.round(r*factor),Math.round(g*factor),Math.round(b*factor));
                    dirty|=c!=strip[offset+i];
                }
            }
            if(dirty){
                image.setPixels(strip,0,width,left,start,width,end-start);
                changed=true;
            }
        }
        return changed;
    }
}
