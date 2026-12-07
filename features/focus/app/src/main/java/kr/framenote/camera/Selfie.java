package kr.framenote.camera;

final class Selfie {
    static final int HEAD_TILT=17, FLOWER=18, SIDE_BY_SIDE=19, STAGGERED=20;
    enum Preset {
        AUTO(-1,"자동 추천","얼굴 수와 지금 자세에 맞춰 안내해요."),
        LEVEL(0,"정면 눈높이","렌즈를 눈높이에 두고 어깨 힘을 빼요."),
        TURN(1,"사선 옆얼굴","한쪽 어깨를 살짝 뒤로 빼고 고개만 조금 돌려요."),
        ABOVE(5,"살짝 위에서","폰을 눈보다 조금 높이 들고 얼굴 쪽으로 기울여요."),
        TILT(HEAD_TILT,"고개 기울이기","폰을 세운 채 고개만 한쪽 어깨 쪽으로 가볍게 기울여요."),
        CHEEK(13,"한 손 볼 옆에","빈손의 손끝을 볼 옆에 두고 눈가는 비워요."),
        CHIN(FLOWER,"두 손 꽃받침","폰을 받치고 자동 셔터를 켠 뒤 두 손을 턱 양옆에 펴요."),
        GROUP(GroupSelfie.MODE,"단체 자유","모든 얼굴에 테두리가 보이도록 모여요."),
        TOGETHER(SIDE_BY_SIDE,"가까이 나란히","옆 사람과 어깨를 가까이 하고 얼굴 높이를 맞춰요."),
        LEVELS(STAGGERED,"높낮이 포즈","한 사람이 살짝 낮춰 얼굴이 서로 다른 높이에 오게 해요.");
        final int id;final String title,instruction;
        Preset(int id,String title,String instruction){this.id=id;this.title=title;this.instruction=instruction;}
    }
    static Preset preset(int id){
        for(Preset p:PRESETS)if(p.id==id)return p;
        return Preset.AUTO;
    }
    static final Preset[] PRESETS=Preset.values();
    static boolean groupPose(int id){
        return id==GroupSelfie.MODE||id==SIDE_BY_SIDE||id==STAGGERED;
    }
    static String name(int id){return preset(id).title;}
    static boolean closePortrait(int id){return id==0||id==1||id==5||id==7||id==13||id==HEAD_TILT||id==FLOWER;}
    static float eyeAngle(Guide.Pose p,float aspect){
        if(!(p.has(1)&&p.has(2))||Math.min(p.p[1][2],p.p[2][2])<.45f)return Float.NaN;
        float span=Math.abs(p.p[1][1]-p.p[2][1]);
        if(span<.035f)return Float.NaN;
        return (float)Math.toDegrees(Math.atan2(Math.abs(p.p[1][0]-p.p[2][0]),span*aspect));
    }
    static boolean bothHands(Guide.Pose p){
        if(!(p.has(9)&&p.has(10)&&(p.has(1)||p.has(2))))return false;
        float span=Portrait.eyeSpan(p);
        if(span<.035f)return false;
        float a=p.p[9][1]-p.faceX,b=p.p[10][1]-p.faceX;
        if(a*b>=0)return false;
        for(int wrist=9;wrist<=10;wrist++){
            float down=p.p[wrist][0]-p.eyeY,side=Math.abs(p.p[wrist][1]-p.faceX);
            if(down<.02f||down>Math.max(.11f,span*1.9f)||side>span*1.95f)return false;
        }
        return true;
    }
    static int choose(Guide.Pose p,float downward){
        if(bothHands(p))return FLOWER;
        if(p.hand)return 13;
        if(downward>=10)return 5;
        if(p.side)return 1;
        return 0;
    }
    static boolean turned(Guide.Pose p){
        if(p.side)return true;
        float gap=Portrait.eyeSpan(p);
        return p.has(0)&&gap>.035f&&Math.abs(p.p[0][1]-p.mean(1,1,2))>.14f*gap;
    }
    static Guide.Advice frame(int id,Guide.Pose p,float downward){
        return frame(id,p,downward,.75f);
    }
    static Guide.Advice frame(int id,Guide.Pose p,float downward,float aspect){
        Guide.Advice a=new Guide.Advice();a.id=id;
        if(!p.person||!(p.has(0)||p.has(1)||p.has(2))){
            a.id=-1;a.message="얼굴을 화면에 담아주세요";return a;
        }
        if(id==1){
            float offset=p.has(0)&&p.has(1)&&p.has(2)?p.p[0][1]-p.mean(1,1,2):p.faceX-p.x;
            a.aimX=offset>.005f?.39f:offset<-.005f?.61f:p.faceX<.5f?.39f:.61f;
        }
        float eyes=Portrait.eyeSpan(p),headAngle=eyeAngle(p,aspect);
        if(!a.sizeFits(eyes-.25f)||!a.marginFits(.025f-p.top)){
            a.scale=.88f;a.move=MotionCoach.Move.BACK;a.message="폰을 조금 멀리 들어 머리 위를 비워요";
        }else if(!a.positionFits(Math.abs(p.faceX-a.aimX)-.13f)){
            a.message=p.faceX>a.aimX?"얼굴을 화면 왼쪽으로 조금 옮겨요":"얼굴을 화면 오른쪽으로 조금 옮겨요";
        }else if(!a.positionFits(Math.max(.25f-p.eyeY,p.eyeY-.48f))){
            a.move=p.eyeY<.25f?MotionCoach.Move.TILT_UP:MotionCoach.Move.TILT_DOWN;a.message="눈을 화면 위쪽 삼분할선에 맞춰요";
        }else if(id==FLOWER&&!bothHands(p)){
            a.message="두 손목이 보이게 턱 양옆에 손을 펴요";
        }else if(id==13&&!p.hand){
            a.message="한 손을 볼 가까이에 두세요";
        }else if(id==5&&Float.isFinite(downward)&&!a.angleFits(Math.max(7-downward,downward-27))){
            a.move=downward<7?MotionCoach.Move.RAISE:MotionCoach.Move.LOWER;a.message=downward<7?"폰을 눈보다 조금 높여 얼굴 쪽으로 기울여요":"너무 위에서 보고 있어요 · 폰을 조금 내려요";
        }else if(id==0&&Float.isFinite(downward)&&!a.angleFits(Math.max(-10-downward,downward-16))){
            a.move=downward>16?MotionCoach.Move.TILT_UP:MotionCoach.Move.TILT_DOWN;a.message="폰을 눈높이에 두고 렌즈가 앞을 보게 해요";
        }else if(id==1&&!turned(p)){
            a.message="렌즈가 양쪽 눈을 볼 만큼만 고개를 돌려요";
        }else if(id==HEAD_TILT&&!a.angleFits(Math.max(6-headAngle,headAngle-21))){
            a.message=!Float.isFinite(headAngle)?"두 눈이 보이게 렌즈를 봐요":headAngle<6?"폰은 세우고 고개만 살짝 기울여요":"고개를 조금만 다시 세워요";
        }else{
            if(eyes>.035f&&eyes<.085f)a.scale=1.13f;
            a.ready=true;a.message="좋아요 · 렌즈를 바라봐요";
        }
        return a;
    }
    static void groupDirection(GroupSelfie.Frame group,int preset,Guide.Advice advice){
        if(!advice.ready||(preset!=SIDE_BY_SIDE&&preset!=STAGGERED))return;
        float minY=1,maxY=0,width=0,height=0,minX=1,maxX=0;
        for(GroupSelfie.Face f:group.faces){
            android.graphics.RectF b=f.bounds;
            minY=Math.min(minY,b.centerY());maxY=Math.max(maxY,b.centerY());
            minX=Math.min(minX,b.centerX());maxX=Math.max(maxX,b.centerX());
            width+=b.width();height+=b.height();
        }
        int count=group.faces.size();float level=(maxY-minY)/(height/count);
        if(preset==STAGGERED&&!advice.sizeFits(.28f-level)){
            advice.ready=false;advice.message="한 사람만 살짝 낮춰 얼굴 높이를 달리해요";
        }else if(preset==SIDE_BY_SIDE&&!advice.sizeFits(level-.70f)){
            advice.ready=false;advice.message="얼굴 높이를 서로 조금 더 맞춰요";
        }else if(preset==SIDE_BY_SIDE&&!advice.positionFits((maxX-minX)/(count-1)-2.1f*width/count)){
            advice.ready=false;advice.message="옆 사람과 어깨가 가까워지게 모여요";
        }
    }
}
