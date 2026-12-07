package kr.framenote.camera;

import java.util.Locale;

/** Keep existing ordinals stable for saved editor state; the wire format uses named keys. */
enum DetailControl {
    EYE_SIZE("눈 크기", false, .32f,.32f,.13f,.60f),
    EYE_SPACING("눈 사이 거리", false, 0,0,.13f,.60f),
    NOSE_WIDTH("코 너비", false, .28f,0,.06f,1.15f),
    LIP_SIZE("입술 크기", false, .22f,.34f,.065f,.72f),
    JAW_WIDTH("턱선 너비", false, .18f,0,.14f,.58f),
    SKIN_TONE("피부톤 밝기", false, 0,0,.13f,1.20f),
    FACE_SIZE("얼굴 크기", false, .17f,.17f,.15f,1.35f),
    SHOULDER_WIDTH("어깨 너비", true, .21f,0,.28f,.46f),
    CHEST_SIZE("가슴 볼륨", true, .20f,.16f,.19f,.68f),
    WAIST_WIDTH("허리 너비", true, .22f,0,.18f,.56f),
    HIP_WIDTH("골반 너비", true, .19f,0,.22f,.62f),
    LEG_WIDTH("다리 굵기", true, .24f,0,.16f,2.25f),
    LEG_LENGTH("다리 길이", true, 0,.16f,.19f,2.60f),
    EYE_TILT("눈꼬리 각도", false, 0,0,.12f,.46f),
    NOSE_LENGTH("코 길이", false, 0,0,.065f,1.30f),
    MOUTH_WIDTH("입 너비", false, 0,0,.075f,.60f),
    MOUTH_CORNERS("입꼬리", false, 0,0,.075f,.48f),
    CHIN_LENGTH("턱 길이", false, 0,0,.14f,.86f),
    SKIN_WARMTH("피부 온기", false, 0,0,.15f,1.15f),
    LIP_VIBRANCE("입술 생기", false, 0,0,.07f,.43f),
    UNDER_EYE_LIGHT("눈 밑 음영", false, 0,0,.13f,.33f),
    UPPER_ARM_WIDTH("위팔 굵기", true, .23f,0,.105f,1.85f),
    FOREARM_WIDTH("아래팔 굵기", true, .21f,0,.085f,2f),
    THIGH_WIDTH("허벅지 굵기", true, .21f,0,.14f,2.05f),
    CALF_WIDTH("종아리 굵기", true, .22f,0,.115f,2.15f),
    SHOULDER_SLOPE("어깨 기울기", true, 0,0,.13f,.75f);

    static final DetailControl[] ALL = values();
    final String key;
    final String label;
    final boolean body;
    final float scaleX, scaleY, manualRadius, manualHeight;

    DetailControl(String label, boolean body, float scaleX, float scaleY, float radius, float height) {
        this.key = name().toLowerCase(Locale.ROOT);
        this.label = label;
        this.body = body;
        this.scaleX = scaleX;
        this.scaleY = scaleY;
        manualRadius = radius;
        manualHeight = height;
    }
}
