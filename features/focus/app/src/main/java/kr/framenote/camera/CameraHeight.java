package kr.framenote.camera;

enum CameraHeight {
    HIGH("머리 위",R.drawable.height_high), EYE("얼굴 높이",R.drawable.height_eye),
    CHEST("가슴 높이",R.drawable.height_chest), WAIST("허리 높이",R.drawable.height_waist),
    KNEE("무릎 높이",R.drawable.height_knee), GROUND("바닥 높이",R.drawable.height_ground);
    final String label;
    final int icon;
    CameraHeight(String label,int icon){this.label=label;this.icon=icon;}

    static CameraHeight recommend(Vision.Result r,boolean selfie){
        if(r.tracking&&r.target==null)return null;
        if(r.food!=null){
            int pitch=Food.target(r.food.angle);
            return pitch>=75?HIGH:pitch<=20?WAIST:CHEST;
        }
        if(r.group!=null)return r.group.faces.isEmpty()?null:EYE;
        int id=r.advice.id;
        if(selfie)return r.p.person||r.target!=null?id==5?HIGH:EYE:null;
        if(r.p.person||r.target!=null){
            if(id==5)return HIGH;
            if(id==8||r.p.seated())return KNEE;
            if(id==4||id==2||id==6||r.p.full&&id==Holiday.MODE)return WAIST;
            if(id==0||id==1||id==7||id==13||id==15)return EYE;
            return CHEST;
        }
        if(r.light!=null&&r.light.subjectFrame!=null)return r.light.subjectFrame.style.height;
        if(r.light!=null&&r.light.holiday)return CHEST;
        if(r.subject==1)return GROUND;  // Low-angle flower photograph.
        if(r.subject==3)return KNEE;    // Reflection.
        if(r.subject>=0||r.light.holiday)return CHEST;
        return null;
    }
}
