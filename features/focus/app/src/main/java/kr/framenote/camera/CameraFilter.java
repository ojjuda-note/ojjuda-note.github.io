package kr.framenote.camera;

import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;

/** Fixed sRGB looks. Each key is also a saved user preference, independent of the scene meter. */
enum CameraFilter {
    ORIGINAL(100,"원본",1,1,1,1,1,0),
    DAYLIGHT(101,"자연광",1.045f,1.02f,1.005f,1,.997f,0),
    WARM_FILM(102,"따뜻한 필름",.92f,1.05f,1.04f,1,.95f,3),
    QUIET(103,"차분한 톤",.87f,.96f,.986f,1,1.035f,1),
    CREAM(104,"크림",.82f,.89f,1.035f,1.017f,.97f,7),
    PEACH(105,"피치",.94f,.97f,1.058f,.994f,.982f,4),
    GOLDEN(106,"골든아워",1.07f,1.04f,1.067f,1.009f,.895f,2),
    FRESH(107,"선명",1.20f,1.07f,1,1.004f,1,0),
    CINEMA(108,"시네마",.78f,1.12f,.975f,1.012f,1.045f,-2),
    FADED(109,"빈티지",.68f,.86f,1.035f,1,.93f,5),
    MONO(110,"흑백",0,1.09f,1,1,1,0),
    COCOA(111,"코코아",Family.FILM,OpenFilterPresets.COCOA),
    PAPER(112,"바랜 인화지",Family.FILM,OpenFilterPresets.PAPER),
    SLIDE(113,"슬라이드 필름",Family.FILM,OpenFilterPresets.SLIDE),
    COLOR_CINEMA(114,"컬러 시네마",Family.FILM,OpenFilterPresets.COLOR_CINEMA),
    INSTANT(115,"즉석사진",Family.FILM,OpenFilterPresets.INSTANT),
    SEPIA(116,"세피아",Family.FILM,OpenFilterPresets.SEPIA),
    RETRO77(117,"레트로 77",Family.MOOD,OpenFilterPresets.RETRO77),
    BRANNAN(118,"브래넌",Family.MOOD,OpenFilterPresets.BRANNAN),
    URBAN(119,"어반 대비",Family.MOOD,OpenFilterPresets.URBAN),
    INK(120,"잉크 흑백",Family.MOOD,OpenFilterPresets.INK),
    LARK(121,"맑은 아침",Family.MOOD,OpenFilterPresets.LARK),
    LOFI(122,"로파이",Family.MOOD,OpenFilterPresets.LOFI),
    MOON(123,"문라이트",Family.MOOD,OpenFilterPresets.MOON),
    REYES(124,"소프트 베이지",Family.MOOD,OpenFilterPresets.REYES),
    SKYLINE(125,"스카이라인",Family.MOOD,OpenFilterPresets.SKYLINE),
    WILLOW(126,"실버톤",Family.MOOD,OpenFilterPresets.WILLOW);

    enum Family {
        BASIC("기본"), FILM("필름"), MOOD("무드");
        final String label;
        Family(String label){this.label=label;}
    }

    final Family family;
    final int key;
    final String title;
    private final float[] profile;
    private ColorMatrixColorFilter cachedColor;
    private static final CameraFilter[] choices=values();
    CameraFilter(int key,String title,float... adjustments){
        this(key,title,Family.BASIC,adjustments);
    }
    CameraFilter(int key,String title,Family family,float[] profile){
        this.key=key;this.title=title;this.family=family;this.profile=profile;
    }
    synchronized ColorMatrixColorFilter color(){
        if(this==ORIGINAL||cachedColor!=null)return cachedColor;
        if(profile.length==20){
            cachedColor=new ColorMatrixColorFilter(profile);
            return cachedColor;
        }
        float saturation=profile[0],contrast=profile[1],red=profile[2],green=profile[3],blue=profile[4];
        float lift=(1-contrast)*115+profile[5];
        ColorMatrix matrix=new ColorMatrix();
        matrix.setSaturation(saturation);
        matrix.postConcat(new ColorMatrix(new float[]{
                contrast*red,0,0,0,lift, 0,contrast*green,0,0,lift, 0,0,contrast*blue,0,lift, 0,0,0,1,0}));
        cachedColor=new ColorMatrixColorFilter(matrix);
        return cachedColor;
    }
    static CameraFilter fromKey(int key){
        int index=key-ORIGINAL.key;
        return index>=0&&index<choices.length&&choices[index].key==key?choices[index]:null;
    }
}
