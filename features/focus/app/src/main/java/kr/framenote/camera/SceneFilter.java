package kr.framenote.camera;

import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;

/** Low-strength color choices for the existing metered preview; no additional inference. */
enum SceneFilter {
    PORTRAIT(CameraFilter.PEACH,.52f),
    SOFT_DAY(CameraFilter.LARK,.25f),
    WARM_FOOD(CameraFilter.GOLDEN,.42f),
    FRESH_COLOR(CameraFilter.FRESH,.48f),
    CITY(CameraFilter.SKYLINE,.27f),
    NIGHT(CameraFilter.CINEMA,.23f),
    OVERCAST_CITY(CameraFilter.WARM_FILM,.76f),
    SUNLIT_PORTRAIT(PortraitTone.SUNLIGHT), WINDOW_PORTRAIT(PortraitTone.WINDOW),
    STREET_PORTRAIT(PortraitTone.STREET), EVENING_PORTRAIT(PortraitTone.EVENING);

    final String title;
    private final CameraFilter preset;
    final PortraitTone portrait;
    private final float strength;
    private ColorMatrixColorFilter color;
    SceneFilter(CameraFilter preset,float strength){
        this.preset=preset;this.strength=strength;this.title=preset.title;this.portrait=null;
    }
    SceneFilter(PortraitTone portrait){
        this.portrait=portrait;this.title=portrait.title;this.preset=null;this.strength=1;
    }
    static SceneFilter fromPortrait(PortraitTone portrait){
        if(portrait==null)return null;
        switch(portrait){
            case SUNLIGHT:return SUNLIT_PORTRAIT;
            case WINDOW:return WINDOW_PORTRAIT;
            case STREET:return STREET_PORTRAIT;
            case EVENING:return EVENING_PORTRAIT;
            default:throw new AssertionError(portrait);
        }
    }
    synchronized ColorMatrixColorFilter color(){
        if(color==null && portrait!=null)color=new ColorMatrixColorFilter(portrait.matrix);
        if(color==null){
            ColorMatrix matrix=new ColorMatrix();
            preset.color().getColorMatrix(matrix);
            float[] values=matrix.getArray();
            for(int i=0;i<values.length;i++){
                float identity=(i==0||i==6||i==12||i==18)?1f:0f;
                values[i]=identity+strength*(values[i]-identity);
            }
            color=new ColorMatrixColorFilter(matrix);
        }
        return color;
    }

    static SceneFilter recommend(Vision.Result r){
        Guide.Light l=r.light;
        if(l==null||!l.samplesAvailable||l.almostBlack()||l.fireworkSky||l.mean<.12f||l.mean>.8f
                ||l.clipped>.045f||l.hot>.19f||l.chroma>.33f||l.faceBlown>.08f
                ||l.meter!=null&&l.meter.clippedColor>.035f
                ||r.advice!=null&&r.advice.id==14)return null;
        boolean person=r.p!=null&&r.p.person||r.target!=null||r.group!=null&&!r.group.faces.isEmpty();
        if(l.venue!=null)return null;
        if(l.holiday||l.mean<.25f){
            // Preserve faces, light decorations, and the camera's recovery in very dark scenes.
            return !person&&!l.holiday&&r.scenic&&l.peaks>.035f&&l.nearBlack<.52f?NIGHT:null;
        }
        if(person && l.portraitTone!=null && l.face>=.24f && l.face<=.80f)
            return fromPortrait(l.portraitTone);
        if(l.mean>.40f&&l.mean<.67f&&l.chroma>=.16f&&l.chroma<=.29f&&l.warm<.14f)return null;
        if(person){
            if(l.face<.24f||l.face>.78f||l.warm>.20f)return null;
            return l.face<.48f?SOFT_DAY:PORTRAIT;
        }
        if(r.food!=null){
            if(r.food.cast||r.food.angle==Food.SASHIMI||r.food.angle==Food.SAUCY)return null;
            if(r.food.angle==Food.GRILL||r.food.angle==Food.FRIED||r.food.angle==Food.STEW)
                return l.warm<.15f?WARM_FOOD:null;
            return l.chroma<.19f?FRESH_COLOR:null;
        }
        if(l.subjectFrame==null)return null;
        switch(l.subjectFrame.style){
            case CITY:
                if(l.meter!=null && l.meter.ordinaryLight && l.meter.meanChroma>=8
                        && l.meter.meanChroma<=34 && l.warm<.10f && l.hot<.08f)
                    return OVERCAST_CITY;
                return CITY;
            case SEA:case RIVER:case CREEK:return FRESH_COLOR;
            case MOUNTAIN:case WOODS:case FIELD:return SOFT_DAY;
            default:return null;
        }
    }

    static final class Choice {
        SceneFilter active;
        private SceneFilter candidate;
        private long since=-1,lastFrame=-1;
        void reset(){active=candidate=null;since=lastFrame=-1;}
        void update(Vision.Result frame){
            if(lastFrame>=0&&(frame.frameTime<lastFrame||frame.frameTime-lastFrame>1600))reset();
            lastFrame=frame.frameTime;
            SceneFilter next=recommend(frame);
            if(next==null){reset();return;}
            if(next!=candidate){candidate=next;since=lastFrame;active=null;return;}
            if(lastFrame-since>=300)active=next;
        }
    }
}
