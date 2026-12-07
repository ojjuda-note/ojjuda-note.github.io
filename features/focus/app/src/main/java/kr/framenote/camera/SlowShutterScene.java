package kr.framenote.camera;

/** Still-photo techniques offered only when the live rear camera has an unambiguous subject. */
enum SlowShutterScene {
    RAIN("빗줄기","rain_streaks"),
    FIREWORKS("불꽃놀이","firework_trails");

    final String label, tip;
    SlowShutterScene(String label,String tip){
        this.label=label;this.tip=tip;
    }

    static SlowShutterScene detect(Vision.Result r,boolean automaticGuide,boolean front,long now){
        if(!automaticGuide||front||r.frameTime>now||now-r.frameTime>1500
                ||r.tracking||r.p.person||r.food!=null||r.group!=null||r.referencePeople>0
                ||r.measuredFaces!=null&&!r.measuredFaces.isEmpty())return null;
        if(r.fireworks)return FIREWORKS;
        return r.rainStreaks?RAIN:null;
    }

    String instruction(boolean steady,boolean automatic,float teleRatio,float currentZoom){
        if(!steady)return "폰을 벽에 기대거나 받침대에 고정해요";
        if(this==FIREWORKS)return automatic?"불꽃이 펼쳐질 하늘을 여유 있게 담아요":"불꽃이 터지기 직전에 셔터를 눌러요";
        if(teleRatio>1.25f&&currentZoom<teleRatio-.2f)return "망원으로 빗줄기를 더 크게 담아보세요";
        return "어두운 배경 앞의 빗줄기를 담아요";
    }
}
