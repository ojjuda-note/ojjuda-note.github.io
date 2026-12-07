package kr.framenote.camera;

final class AutoCapture {
    static final long SETTLE_MS=250, INTERVAL_MS=500, MAX_FRAME_AGE_MS=450;
    static final int AUTO_SAVE_LIMIT=3, MANUAL_SAVE_LIMIT=4;

    // Compare a delivered camera JPEG with the live view, before a retouch changes either one.
    static boolean collapsed(android.graphics.Bitmap original,float previewMean){
        int black=0,deepShadow=0,sum=0;
        for(int row=0;row<12;row++)for(int col=0;col<12;col++){
            int x=(2*col+1)*original.getWidth()/24,y=(2*row+1)*original.getHeight()/24;
            int l=Portrait.luminance(original.getPixel(x,y));
            if(l<20)black++;
            if(l<26)deepShadow++;
            sum+=l;
        }
        float mean=sum/(144f*255);
        if(previewMean<.14f)return black==144&&mean<.025f;
        // Also catch a noisy, legible JPEG that lost most of a reasonably lit preview.
        return (black>=136 && mean<.065f && mean<previewMean*.30f)
                || (deepShadow>=90 && mean<.115f && mean<previewMean*.48f);
    }
    static final class ExposureCheck {
        private int misses;
        private float priorMean;
        private long retryAt,preferAeUntil;

        void reset(){misses=0;retryAt=preferAeUntil=0;}
        void observe(boolean collapsed,float liveMean,long capturedAt,long now){
            if(!collapsed){misses=0;retryAt=0;return;}
            // A queued JPEG exposed before the first result cannot confirm a second failure.
            if(capturedAt<retryAt)return;
            misses++;priorMean=liveMean;retryAt=now+1250;preferAeUntil=now+12_000;
        }
        void scene(Guide.Light light,float motion){
            if(misses>0 && (Math.abs(light.mean-priorMean)>.12f||motion>.095f)){
                misses=0;retryAt=0;
            }
        }
        boolean mayRelease(long now){return misses<2&&now>=retryAt;}
        boolean preferAe(long now){return misses>0||now<preferAeUntil;}
        boolean hold(){return misses>=2;}
    }

    static boolean lit(Vision.Result r){
        Guide.Light l=r.light;
        if(l.almostBlack())return false;
        if(r.food!=null)return r.food.mean>.10f&&r.food.mean<.93f&&r.food.clipped<.27f;
        if(r.p.person&&(r.p.has(0)||r.p.has(1)||r.p.has(2))
                &&(r.p.faceX<.045f||r.p.faceX>.955f||r.p.eyeY<.055f||r.p.eyeY>.91f))return false;
        if(r.advice.id==14&&!r.tracking)return l.mean>.08f&&l.mean<.94f;
        if(r.tracking||r.group!=null||r.p.person)return l.face>.12f&&l.face<.88f&&l.faceBlown<.26f;
        return l.mean>.07f&&l.mean<.92f&&l.clipped<.22f;
    }
}
