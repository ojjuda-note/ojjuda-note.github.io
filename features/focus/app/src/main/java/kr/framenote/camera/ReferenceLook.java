package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;

/** A small non-identifying description of light, colour and framing in display coordinates. */
final class ReferenceLook {
    static final String KEY="referenceLook.v1";
    static final int COLOR=0, PORTRAIT=1, FULL=2, HORIZON=3, LAYOUT=4;
    final Stats stats;
    final ReferenceOutline outline;
    final int kind;
    final float x,y,size;
    final int shutterRate;
    final float fNumber;
    ReferenceLook(Stats stats,int kind,float x,float y,float size){
        this(stats,kind,x,y,size,0,0,null);
    }
    private ReferenceLook(Stats stats,int kind,float x,float y,float size,int shutterRate,float fNumber,ReferenceOutline outline){
        this.outline=outline;this.stats=stats;this.kind=kind;this.x=x;this.y=y;this.size=size;
        this.shutterRate=shutterRate;this.fNumber=fNumber;
    }
    ReferenceLook withOptics(double seconds,double aperture){
        int rate=Double.isFinite(seconds)&&seconds>=1.0/32000&&seconds<=1?Math.max(1,(int)Math.round(1/seconds)):0;
        float f=Double.isFinite(aperture)&&aperture>=.7&&aperture<=64?(float)aperture:0;
        return new ReferenceLook(stats,kind,x,y,size,rate,f,outline);
    }
    ReferenceLook withOutline(ReferenceOutline guide){
        return new ReferenceLook(stats,kind,x,y,size,shutterRate,fNumber,guide);
    }
    ReferenceLook withPersonalStyle(Stats tone,float cx,float cy,float scale){
        return new ReferenceLook(tone,kind,cx,cy,scale,shutterRate,fNumber,outline);
    }
    boolean hasGuide(){return kind!=COLOR||(outline!=null&&outline.hasFaces());}
    float targetX(boolean flip,float ratio){
        float px=outline==null?x:ReferenceOutline.position(x,outline.spanX(ratio));
        return flip?1-px:px;
    }
    float targetY(float ratio){return outline==null?y:ReferenceOutline.position(y,outline.spanY(ratio));}
    float targetSize(float ratio){
        if(outline==null)return size;
        return size*(kind==FULL?outline.spanY(ratio):outline.spanX(ratio));
    }
    int targetRate(int localRate){
        // Retain the motion-safe minimum. Metered light and the sensor ISO budget govern the final exposure.
        return Math.max(localRate,Math.min(500,shutterRate));
    }
    float nearestAperture(float[] available,float fallback){
        if(fNumber==0||available==null||available.length<2)return fallback;
        float nearest=fallback;
        for(float aperture:available)if(Math.abs(aperture-fNumber)<Math.abs(nearest-fNumber))nearest=aperture;
        return nearest;
    }
    static final class Stats {
        final float light,range,warm,tint,saturation;
        Stats(float light,float range,float warm,float tint,float saturation){
            this.light=light;this.range=range;this.warm=warm;this.tint=tint;this.saturation=saturation;
        }
        static Stats measure(int[] pixels,int w,int h){
            int[] histogram=new int[64];
            float ySum=0,warmSum=0,tintSum=0,satSum=0;
            int count=0,chromatic=0;
            int sx=Math.max(1,w/40),sy=Math.max(1,h/40);
            for(int y=sy/2;y<h;y+=sy)for(int x=sx/2;x<w;x+=sx){
                int c=pixels[y*w+x],r=(c>>16)&255,g=(c>>8)&255,b=c&255;
                int lum=(54*r+183*g+19*b)>>8;
                histogram[lum>>2]++;count++;ySum+=lum;
                if(lum<24||lum>232)continue;
                int max=Math.max(r,Math.max(g,b)),min=Math.min(r,Math.min(g,b));
                warmSum+=(r-b)/255f;tintSum+=(g-(r+b)*.5f)/255f;
                satSum+=(max-min)/(float)Math.max(1,max);chromatic++;
            }
            int low=0,high=63,n=0;
            while(low<63&&(n+=histogram[low])<count*.12f)low++;
            n=0;while(high>0&&(n+=histogram[high])<count*.12f)high--;
            return new Stats(ySum/(255*Math.max(count,1)),(high-low)/63f,
                    warmSum/Math.max(1,chromatic),tintSum/Math.max(1,chromatic),satSum/Math.max(1,chromatic));
        }
    }
    static int[] sample(Bitmap frame){
        return PreviewPyramid.meter(frame);
    }
    static ReferenceLook analyze(Bitmap frame,Guide.Pose p,boolean single){
        int[] pixels=sample(frame);
        Stats stats=Stats.measure(pixels,64,64);
        if(single&&p!=null&&p.person&&(p.has(1)||p.has(2))&&p.has(5)&&p.has(6)){
            float span=p.full?p.extent:Math.abs(p.p[5][1]-p.p[6][1]);
            if(span>.075f&&p.eyeY>.025f&&p.eyeY<.92f&&p.faceX>.035f&&p.faceX<.965f)
                return new ReferenceLook(stats,p.full?FULL:PORTRAIT,p.faceX,p.eyeY,span);
        }
        if(p!=null&&!p.person){
            SubjectStyle.Frame scene=SubjectStyle.SEA.sample(pixels,64,64);
            if(Float.isFinite(scene.horizon)&&Math.abs(scene.slopeDegrees)<9)
                return new ReferenceLook(stats,HORIZON,.5f,scene.horizon,0);
        }
        return new ReferenceLook(stats,COLOR,.5f,.5f,0);
    }
    String encode(){
        String base=kind+","+x+","+y+","+size+","+stats.light+","+stats.range+","+stats.warm+","+stats.tint+","+stats.saturation;
        if(shutterRate!=0||fNumber!=0)base+=","+shutterRate+","+fNumber;
        return outline==null?base:base+"|"+outline.encode();
    }
    static ReferenceLook parse(String text){
        if(text==null||text.length()>300)return null;
        int split=text.indexOf('|');
        ReferenceOutline outline=split<0?null:ReferenceOutline.decode(text.substring(split+1));
        if(split>=0)text=text.substring(0,split);
        String[] fields=text.split(",",-1);
        if(fields.length!=9&&fields.length!=11)return null;
        try{
            int kind=Integer.parseInt(fields[0]);
            if(kind<0||kind>LAYOUT)return null;
            float[] v=new float[8];
            for(int i=0;i<v.length;i++){
                v[i]=Float.parseFloat(fields[i+1]);
                if(!Float.isFinite(v[i])||v[i]<(i==5||i==6?-1:0)||v[i]>1)return null;
            }
            if((kind==FULL||kind==PORTRAIT)&&v[2]<.075f)return null;
            int rate=fields.length==11?Integer.parseInt(fields[9]):0;
            float f=fields.length==11?Float.parseFloat(fields[10]):0;
            if(rate<0||rate>32000||!Float.isFinite(f)||f<0||f>64||f>0&&f<.7f)return null;
            return new ReferenceLook(new Stats(v[3],v[4],v[5],v[6],v[7]),kind,v[0],v[1],v[2],rate,f,outline);
        }catch(NumberFormatException ignored){return null;}
    }
    private static float bound(float v,float cap){return Guide.clamp(v,-cap,cap);}
    // Quantization suppresses preview flicker. Keep black anchored and protect white highlights.
    long adjustment(Stats from,boolean skin){
        float warmth=bound((stats.warm-from.warm)*.13f,skin?.019f:.037f);
        float tint=bound((stats.tint-from.tint)*.08f,skin?.011f:.021f);
        float chromaGap=stats.saturation-from.saturation;
        float chroma=skin?bound(chromaGap*.30f,.045f):bound(chromaGap*.48f,.16f);
        float contrast=bound((stats.range-from.range)*.24f,.06f);
        float brightness=bound((stats.light-from.light)*32,skin?5:8);
        if(from.light<.09f)brightness=Math.min(2,brightness);
        if(from.light>.83f)brightness=Math.max(-4,Math.min(0,brightness));
        return (long)(Math.round(warmth*400)+32)
                |(long)(Math.round(tint*400)+32)<<6
                |(long)(Math.round(chroma*100)+32)<<12
                |(long)(Math.round(contrast*100)+32)<<18
                |(long)(Math.round(brightness)+32)<<24;
    }
    ColorMatrixColorFilter filter(Stats from,boolean skin){return filter(adjustment(from,skin));}
    ColorMatrixColorFilter filter(long adjustment){
        float warmth=((int)(adjustment&63)-32)/400f,tint=((int)(adjustment>>6&63)-32)/400f;
        float chroma=((int)(adjustment>>12&63)-32)/100f,contrast=((int)(adjustment>>18&63)-32)/100f;
        float brightness=(int)(adjustment>>24&63)-32;
        if(warmth==0&&tint==0&&chroma==0&&contrast==0&&brightness==0)return null;
        float slope=1+contrast-Math.max(0,brightness)/255f;
        float lift=brightness-contrast*104;
        ColorMatrix m=new ColorMatrix();m.setSaturation(1+chroma);
        m.postConcat(new ColorMatrix(new float[]{slope+warmth,0,0,0,lift,0,slope+tint,0,0,lift,0,0,slope-warmth,0,lift,0,0,0,1,0}));
        return new ColorMatrixColorFilter(m);
    }
    float exposure(Guide.Light light,float current){
        float difference=stats.light-light.mean;
        if(Math.abs(difference)<.055f)return current;
        return bound(current+bound(difference*1.7f,.38f),.5f);
    }
    Guide.Advice framing(Vision.Result r,boolean flip){
        return framing(r,flip,outline==null?1:outline.width/(float)outline.height);
    }
    Guide.Advice framing(Vision.Result r,boolean flip,float ratio){
        if(r.tracking||r.group!=null||r.food!=null||r.advice.id==14)return null;
        Guide.Pose p=r.p;
        Guide.Advice a=new Guide.Advice();a.id=r.advice.id;a.aimX=targetX(flip,ratio);a.aimY=targetY(ratio);
        if(kind==HORIZON&&!p.person&&r.scenic&&r.light.subjectFrame!=null&&Float.isFinite(r.light.subjectFrame.horizon)){
            float dy=r.light.subjectFrame.horizon-a.aimY;
            if(!a.positionFits(Math.abs(dy)-.04f)){
                a.move=dy>0?MotionCoach.Move.TILT_DOWN:MotionCoach.Move.TILT_UP;
                a.message="참고 사진의 지평선 높이에 맞춰요";
            }else{a.ready=r.still;a.message="참고 사진의 지평선에 맞았어요";}
            return a;
        }
        if((kind!=FULL&&kind!=PORTRAIT)||!p.person||!(p.has(1)||p.has(2))||!p.has(5)||!p.has(6))return null;
        if(kind==FULL&&!p.full){a.scale=.85f;a.move=MotionCoach.Move.BACK;a.message="발끝이 보이게 한 걸음 뒤로 가세요";return a;}
        float span=kind==FULL?p.extent:Math.abs(p.p[5][1]-p.p[6][1]);
        if(span<.05f)return null;
        a.scale=targetSize(ratio)/span;
        if(kind==FULL&&(p.top<.018f||p.bottom>.978f)){a.scale=Math.min(a.scale,.88f);a.move=MotionCoach.Move.BACK;a.message="머리와 발끝에 여백을 남겨요";return a;}
        float dx=p.faceX-a.aimX,dy=p.eyeY-a.aimY;
        if(!a.positionFits(Math.abs(dx)-.045f)){a.move=(dx>0)^flip?MotionCoach.Move.RIGHT:MotionCoach.Move.LEFT;a.message="참고 사진의 눈 위치에 맞춰요";}
        else if(!a.positionFits(Math.abs(dy)-.04f)){a.move=dy>0?MotionCoach.Move.TILT_DOWN:MotionCoach.Move.TILT_UP;a.message="참고 사진의 눈 위치에 맞춰요";}
        else if(!a.sizeFits(Math.abs(a.scale-1)-.06f)){a.move=a.scale>1?MotionCoach.Move.CLOSER:MotionCoach.Move.BACK;a.message=a.scale>1?"조금 가까이 가세요":"조금 멀어지세요";}
        else{a.ready=true;a.message="참고 사진의 인물 구도에 맞았어요";}
        return a;
    }
}
