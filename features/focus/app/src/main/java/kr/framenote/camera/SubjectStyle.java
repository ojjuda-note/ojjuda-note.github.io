package kr.framenote.camera;

import android.graphics.Canvas;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.RectF;
import android.graphics.Matrix;

/** Profiles share the rear camera's scene embedding. The ordinal order matches subject_styles.bin. */
enum SubjectStyle {
    CITY("도시", "건물 모서리를 수직으로 맞춰요", CameraHeight.CHEST, .50f, 1.00f, 1.025f),
    MOUNTAIN("산", "앞쪽 나무와 먼 능선을 함께 담아요", CameraHeight.CHEST, .44f, 1.035f, 1.035f),
    SEA("바다", "수평선을 두고 파도나 하늘에 여백을 줘요", CameraHeight.WAIST, .59f, 1.035f, 1.01f),
    FIELD("들판", "들길이 화면 안쪽으로 이어지게 담아요", CameraHeight.KNEE, .60f, 1.035f, 1.015f),
    WOODS("나무·숲", "빛이 닿는 나무 한 그루를 골라요", CameraHeight.CHEST, .52f, .985f, .99f),
    RIVER("강가·호숫가", "강의 굽이가 화면 안쪽으로 이어지게 담아요", CameraHeight.WAIST, .56f, 1.025f, 1.015f),
    CREEK("냇가", "앞쪽 돌에서 물길로 시선이 이어지게 담아요", CameraHeight.KNEE, .66f, 1.015f, .99f),
    BAG("가방", "손잡이와 밑면까지 여백을 남겨요", CameraHeight.WAIST, .55f, 1f, 1.01f),
    OBJECT("물건", "보여주고 싶은 면이 빛을 향하게 놓아요", CameraHeight.CHEST, .5f, 1f, 1.005f),
    FLATLAY("소품 배치", "물건이 놓인 면과 폰을 평행하게 들어요", CameraHeight.HIGH, .5f, 1f, 1f),
    GLOSS("반사되는 물건", "밝은 반사가 재질을 가리지 않게 해요", CameraHeight.CHEST, .50f, .99f, .975f);

    static final SubjectStyle[] STYLES=values();
    static final int OFFSET=6, TONE_BASE=600;
    final String name,cue,tipKey;
    final CameraHeight height;
    final float focusY,saturation,contrast;
    SubjectStyle(String name,String cue,CameraHeight height,float focusY,float saturation,float contrast){
        this.name=name;this.cue=cue;this.tipKey="subject_"+name().toLowerCase(java.util.Locale.ROOT);this.height=height;this.focusY=focusY;this.saturation=saturation;this.contrast=contrast;
    }
    String key(){return tipKey;}
    boolean product(){return ordinal()>=BAG.ordinal();}
    static SubjectStyle fromSubject(int subject){
        int i=subject-OFFSET;
        return i>=0&&i<STYLES.length?STYLES[i]:null;
    }
    static int choose(float[] scores,int general,float generalScore){
        if(general==0||general==1)return general;
        int best=-1;float first=-1,second=-1;
        for(int i=0;i<scores.length;i++){
            float score=scores[i];
            if(score>first){second=first;first=score;best=i;}
            else second=Math.max(second,score);
        }
        if(best<0||best>=STYLES.length||first<.23f||first-second<.012f)return general;
        // A confidently recognized broad outdoor category can be refined even when its
        // broad prompt scores slightly higher. Indoor/unknown scenes require stronger evidence.
        if(general==2&&best!=CITY.ordinal()&&first<generalScore-.012f)return general;
        if(first<generalScore-(general>=2?.055f:.018f))return general;
        return OFFSET+best;
    }
    int toneKey(){return TONE_BASE+ordinal();}
    ColorMatrixColorFilter color(){
        ColorMatrix m=new ColorMatrix();m.setSaturation(1+(saturation-1)*.45f);
        float sceneContrast=1+(contrast-1)*.60f,lift=(1-sceneContrast)*115;
        m.postConcat(new ColorMatrix(new float[]{sceneContrast,0,0,0,lift,0,sceneContrast,0,0,lift,0,0,sceneContrast,0,lift,0,0,0,1,0}));
        return new ColorMatrixColorFilter(m);
    }
    float exposure(Guide.Light l,float current,float step){
        float limit=this==GLOSS||this==SEA||this==CREEK?.025f:.045f;
        float delta=Math.max(.20f,step);
        if(l.clipped>limit||l.hot>.11f&&l.mean>.40f)return Math.max(-1f,current-delta);
        if(l.mean<.26f&&l.clipped<.008f&&l.hot<.035f)return Math.min(.67f,current+delta);
        // White product backdrops and night skylines keep their character once metered.
        return current;
    }
    static final class Frame {
        final SubjectStyle style;
        float x=.5f,y,extent,horizon=Float.NaN,slopeDegrees;
        Frame(SubjectStyle style){this.style=style;y=style.focusY;}
        float targetZoom(float sampledZoom){
            if(extent<=0)return 1f;
            return Guide.clamp(sampledZoom*.80f/extent,1f,1.4f);
        }
        void compose(Canvas canvas,int w,int h){
            canvas.concat(compositionMatrix(w,h));
        }
        Matrix compositionMatrix(int w,int h){
            Matrix transform=new Matrix();
            if(!Float.isFinite(horizon))return transform;
            float target=horizon<.49f?1f/3:2f/3;
            float shift=Guide.clamp(target-horizon,-.032f,.032f);
            double a=Math.toRadians(slopeDegrees);
            float rotationScale=(float)(Math.cos(a)+Math.abs(Math.sin(a))*Math.max(w/(float)h,h/(float)w));
            float scale=rotationScale+Math.abs(shift)*2;
            transform.setTranslate(0,shift*h);
            transform.preScale(scale,scale,w*.5f,h*.5f);
            transform.preRotate(-slopeDegrees,w*.5f,h*.5f);
            return transform;
        }
    }
    void composePhoto(Canvas canvas,android.graphics.Bitmap photo,int degrees,int w,int h){
        if(this!=SEA&&this!=FIELD)return;
        float ratio=120f/Math.max(w,h);int sw=Math.max(1,Math.round(w*ratio)),sh=Math.max(1,Math.round(h*ratio));
        android.graphics.Bitmap small=android.graphics.Bitmap.createBitmap(sw,sh,android.graphics.Bitmap.Config.ARGB_8888);
        Canvas probe=new Canvas(small);probe.scale(sw/(float)w,sh/(float)h);
        if(degrees==90)probe.translate(w,0);else if(degrees==270)probe.translate(0,h);else if(degrees==180)probe.translate(w,h);
        probe.rotate(degrees);probe.drawBitmap(photo,null,new android.graphics.Rect(0,0,photo.getWidth(),photo.getHeight()),
                new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG));
        int[] pixels=new int[sw*sh];small.getPixels(pixels,0,sw,0,0,sw,sh);small.recycle();
        sample(pixels,sw,sh).compose(canvas,w,h);
    }
    Frame sample(int[] pixels,int w,int h){
        Frame f=new Frame(this);
        if(product())locateObject(f,pixels,w,h);
        if(this==SEA||this==FIELD)locateHorizon(f,pixels,w,h);
        return f;
    }
    private static int difference(int a,int b){
        return Math.max(Math.abs((a>>16&255)-(b>>16&255)),Math.max(Math.abs((a>>8&255)-(b>>8&255)),Math.abs((a&255)-(b&255))));
    }
    private void locateObject(Frame f,int[] pixels,int w,int h){
        if(w<32||h<32)return;
        int midTop=pixels[w/2+w*(h/24)],midLeft=pixels[w/24+w*(h/2)],midRight=pixels[w-1-w/24+w*(h/2)];
        if(difference(midLeft,midRight)>35||difference(midTop,midLeft)>35)return;
        RectF bounds=new RectF(1,1,0,0);
        int count=0,edgeProbeX=Math.max(1,w/68),edgeProbeY=Math.max(1,h/68);float detail=-1;
        for(int j=1;j<32;j++)for(int i=1;i<32;i++){
            int x=i*(w-1)/32,y=j*(h-1)/32,c=pixels[y*w+x];
            int separation=Math.min(difference(c,midLeft),difference(c,midRight));
            if(separation<44)continue;
            float nx=i/32f,ny=j/32f;
            // A pool of light on the table can reach the frame edge without the product crossing it.
            // Allow an edge warning only for a distinct silhouette or a strong colour separation.
            boolean outerX=i==1||i==31,outerY=j==1||j==31;
            if(!outerX||separation>=96||difference(pixels[w*Math.max(0,y-edgeProbeY)+x],pixels[w*Math.min(h-1,y+edgeProbeY)+x])>=24){
                bounds.left=Math.min(bounds.left,nx);bounds.right=Math.max(bounds.right,nx);
            }
            if(!outerY||separation>=96||difference(pixels[y*w+Math.max(0,x-edgeProbeX)],pixels[y*w+Math.min(w-1,x+edgeProbeX)])>=24){
                bounds.top=Math.min(bounds.top,ny);bounds.bottom=Math.max(bounds.bottom,ny);
            }
            count++;
            if(Math.abs(nx-.5f)>.30f||Math.abs(ny-focusY)>.24f)continue;
            int d=Math.min(3,Math.min(x,y));
            float score=Math.min(96,difference(c,pixels[(y-d)*w+x])+difference(c,pixels[y*w+x-d]))
                    -170*(Math.abs(nx-.5f)+Math.abs(ny-focusY));
            if(score>detail){detail=score;f.x=nx;f.y=ny;}
        }
        if(count<28||count>780||bounds.width()<.13f||bounds.height()<.13f)return;
        f.extent=2*Math.max(Math.max(.5f-bounds.left,bounds.right-.5f),Math.max(.5f-bounds.top,bounds.bottom-.5f))+.065f;
    }
    // A horizon must cross most of the frame with the same sky-to-ground transition.
    // Reject slopes too steep for a small, detail-preserving correction.
    private static void locateHorizon(Frame f,int[] px,int w,int h){
        if(w<48||h<48)return;
        int[] ys=new int[7];int bestCount=0;float bestY=0,bestSlope=0;
        int dy=Math.max(2,h/100);
        for(int i=0;i<ys.length;i++){
            int x=w*(i+1)/8,best=24,at=-1;
            for(int y=h/5;y<h*4/5;y+=dy){
                int upper=px[(y-dy)*w+x],lower=px[(y+dy)*w+x];
                int score=difference(upper,lower);
                if(score>best){best=score;at=y;}
            }
            ys[i]=at;
        }
        for(int i=0;i<6;i++)for(int j=i+2;j<7;j++){
            if(ys[i]<0||ys[j]<0)continue;
            float slope=(ys[j]-ys[i])*8f/((j-i)*w);
            if(Math.abs(slope)>.065f)continue;
            float center=ys[i]+slope*(.5f-(i+1)/8f)*w;
            int count=0;for(int n=0;n<7;n++)if(ys[n]>=0&&Math.abs(ys[n]-center-slope*((n+1)/8f-.5f)*w)<=dy*1.55f)count++;
            if(count>bestCount){bestCount=count;bestY=center;bestSlope=slope;}
        }
        if(bestCount>=6){f.horizon=bestY/h;f.slopeDegrees=(float)Math.toDegrees(Math.atan(bestSlope));}
    }
}
