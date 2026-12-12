package kr.framenote.camera;

/** Central ranges measured on licensed reference photographs. Units are 8-bit sRGB. */
enum EditorialTone {
    LANDSCAPE(112,140,29,59), FOOD(81,165,34,63), OUTFIT(59,127,15,46),
    CAFE(92,121,21,37), ROOM(94,140,19,51), LODGE(101,142,21,42);

    final int lightLow,lightHigh,chromaLow,chromaHigh;
    EditorialTone(int lightLow,int lightHigh,int chromaLow,int chromaHigh){
        this.lightLow=lightLow;this.lightHigh=lightHigh;
        this.chromaLow=chromaLow;this.chromaHigh=chromaHigh;
    }
    static EditorialTone forScene(Guide.Light light,int pose){
        if(light==null||light.holiday||pose==14)return null;
        if(Food.mode(pose))return FOOD;
        if(light.faceBlown<=.08f&&(light.outfit||pose==4))return OUTFIT;
        if(light.venue!=null)return light.venue.tone;
        SubjectStyle.Frame frame=light.subjectFrame;
        return frame!=null&&!frame.style.product()?LANDSCAPE:null;
    }
    private static int distance(int value,int low,int high){
        return value<low?low-value:value>high?high-value:0;
    }
    int lightAdjustment(int mean){
        return Math.max(-6,Math.min(6,Math.round(distance(mean,lightLow,lightHigh)*.32f)));
    }
    int lightAdjustment(int mean, int chroma){
        int base = lightAdjustment(mean);
        if (this != FOOD || mean >= 160 || chroma >= chromaLow) return base;
        // December video: median output 160, median lift 36, maximum input chroma 27.
        // Fade into the regular food profile and keep the meter's six-step limit.
        float weight = Math.min(1f, (chromaLow - chroma) / (float)(chromaLow - 27));
        int lift = Math.round(weight * Math.min(36, 160 - mean) / 6f);
        return Math.max(base, lift);
    }
    int chromaAdjustment(int mean){
        if(mean<12)return 0;
        int max=this==OUTFIT?0:3;
        return Math.max(-4,Math.min(max,Math.round(distance(mean,chromaLow,chromaHigh)*.25f)));
    }
}
