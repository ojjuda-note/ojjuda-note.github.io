package kr.framenote.camera;



/** Pose points use displayed photo coordinates. No camera or Android dependencies. */
final class Guide {
    static final String[] NAMES = {"눈높이 삼분할", "창가 옆모습", "여백 있는 전신", "나무길 중앙", "허리 높이 전신", "살짝 내려다보기", "걷는 쪽 여백", "뒤돌아보는 순간", "앉은 삼각형", "앞쪽의 잎사귀", "문틀 속 인물", "계단 대각선", "풍경 속 작은 인물", "얼굴과 손", "노을 실루엣", "유리창 반영"};
    static final String[] TIPS = {"눈을 위쪽 가로선에 맞춰요", "창을 보는 쪽에 여백을 남겨요", "머리와 발끝에 여백을 남겨요", "길 가운데에 인물을 맞춰요", "휴대폰을 허리 높이에서 수평으로 들어요", "살짝 위에서 얼굴을 내려다봐요", "걷는 방향을 넉넉하게 비워요", "어깨 너머 얼굴이 보일 때 찍어요", "얼굴과 두 무릎이 삼각형을 이루게 해요", "잎이 얼굴 옆을 감싸게 해요", "인물이 문틀 안에 들어오게 해요", "난간이 화면을 대각선으로 가로지르게 해요", "인물을 작게 두고 풍경을 담아요", "손이 얼굴과 함께 보이게 해요", "인물 뒤에 밝은 하늘을 담아요", "얼굴과 유리에 비친 얼굴을 함께 담아요"};
    static float clamp(float v,float lo,float hi){return Math.max(lo,Math.min(hi,v));}
    static final class Pose {
        final float[][] p;
        float x,y,top,bottom,extent,eyeY,faceX;
        boolean person,full,feet,hand,legs,side;
        Pose(float[][] points) { this(points, false); }
        Pose(float[][] points, boolean selfie) {
            p=points;
            int count=0; float ymin=1,ymax=0;
            for(int i=0;i<17;i++) if(has(i)){
                count++; ymin=Math.min(ymin,p[i][0]); ymax=Math.max(ymax,p[i][0]);
            }
            boolean face=has(0)||has(1)||has(2);
            person=count>=4 && (has(5)||has(6)) && (face||has(11)||has(12));
            if(selfie && !person && has(0) && has(1) && has(2)) {
                float gap=Math.abs(p[1][1]-p[2][1]);
                person=gap>.035f && gap<.55f && Math.abs(p[1][0]-p[2][0])<gap*.75f
                    && p[0][2]>.43f && p[1][2]>.43f && p[2][2]>.43f;
            }
            if(!person)return;
            faceX=mean(1,0,1,2); eyeY=mean(0,1,2,0);
            x=mean(1,5,6,11,12); y=mean(0,5,6,11,12);
            if(selfie && face){
                if(has(1)||has(2))eyeY=mean(0,1,2);
                if(!has(5)&&!has(6)&&!has(11)&&!has(12)){x=faceX;y=eyeY;}
            }
            if(!face){eyeY=ymin;faceX=x;}
            float shoulder=has(5)&&has(6)?Math.abs(p[5][1]-p[6][1]):.14f;
            top=clamp(ymin-Math.max(.025f,.29f*shoulder),0,1);
            feet=has(15)||has(16); legs=has(13)||has(14);
            bottom=clamp(ymax+(feet?.027f:0),0,1); extent=bottom-top;
            full=feet && legs && (has(11)||has(12));
            for(int w=9;w<=10;w++) if(face && has(w) && Math.hypot((p[w][1]-faceX)*.75,p[w][0]-eyeY)<Math.max(.11,shoulder*.7))hand=true;
            side=has(0)&&((has(3)!=has(4))||(Math.abs(faceX-x)>.065 && shoulder<.22));
        }
        boolean has(int i){return p[i][2]>=.30 && p[i][0]>=0&&p[i][0]<=1&&p[i][1]>=0&&p[i][1]<=1;}
        float mean(int axis,int... ids){float sum=0;int n=0;for(int i:ids)if(has(i)){sum+=p[i][axis];n++;}return n==0?.5f:sum/n;}
        boolean seated(){
            for(int s=0;s<2;s++)if(has(11+s)&&has(13+s)&&has(15+s)){
                float dy=Math.abs(p[13+s][0]-p[11+s][0]),dx=Math.abs(p[13+s][1]-p[11+s][1])*.75f;
                if(dx>dy*.84f && dy<extent*.25f)return true;
            }
            return false;
        }
    }
    static final class Light {
        PortraitTone portraitTone;
        int aiShadowLift;
        float mean,chroma,face,sky,warm,green,lowerGreen,faceBlown,faceLit,faceDark,clipped;
        boolean busyBackdrop,holiday,cheeksMeasured,outfit,fireworkSky;
        // Older callers provide one combined colour/framing reference.
        Boolean referenceHorizon;
        boolean keepReferenceHorizon(ReferenceLook fallback){
            return referenceHorizon!=null?referenceHorizon:fallback!=null&&fallback.kind==ReferenceLook.HORIZON;
        }
        VenueScene venue;float referenceEV=Float.NaN;
        float peaks,hot,darkArea,backdropRisk;
        float nearBlack, shadowStructure;
        boolean darkRoomDetail(){
            return almostBlack()&&mean>=.005f&&shadowStructure>=Math.max(.0016f,mean*.09f);
        }
        boolean samplesAvailable;
        SceneMeter.Reading meter;
        boolean almostBlack(){return samplesAvailable && nearBlack>=.84f && mean<.12f && clipped<.035f;}
        // Enter on broad shadows even when textured fabric stays just above black.
        // Once metering starts, allow it to lift the shadows without toggling EV between frames.
        boolean needsRoomLift(boolean recovering){
            if(!samplesAvailable)return false;
            if(almostBlack())return true;
            if(clipped>=.009f||hot>=.012f||peaks>=.045f)return false;
            if(recovering)return mean<.18f&&nearBlack>.15f;
            return mean<.14f&&nearBlack>=.48f;
        }
        int foodTone=-1;
        SubjectStyle.Frame subjectFrame;
        int landscapeGuide=-1;
        float bulbX=.5f,bulbY=.5f,bulbs;
    }
    static final class Advice {
        MotionCoach.Move move; int id; float aimX=.5f, aimY=.34f, scale=1; boolean ready; String message;
        // Surplus error beyond each preferred range shares a single ten-point allowance.
        private float framingScore = 100;
        int framingPercent() { return (int) Math.floor(framingScore + .0001f); }

        boolean positionFits(float excess) { return fits(excess, 250); }
        boolean marginFits(float excess) { return fits(excess, 1000); }
        boolean angleFits(float excessDegrees) { return fits(excessDegrees, 2); }
        boolean backdropFits(float risk) { return fits(risk, 8); }
        boolean sizeFits(float excessRatio) { return fits(excessRatio, 100); }

        private boolean fits(float excess, float pointsPerUnit) {
            if (!Float.isFinite(excess)) framingScore = 0;
            else framingScore = Math.max(0, framingScore - pointsPerUnit * Math.max(0, excess));
            return framingPercent() >= 90;
        }
    }
    static int choose(Pose p, Light l,float[] scene,float tilt,float motion,int last){
        if(!p.person)return -1;
        float[] s=new float[16];
        float peak=-1;for(int i=0;i<16;i++)peak=Math.max(peak,scene[i]);
        for(int i=0;i<16;i++)s[i]=(scene[i]-peak)*3.5f;
        s[0]+=.085f; s[2]+=p.full?.12f:-.25f;
        float hipLine=p.mean(0,11,12);
        boolean levelOutfit=p.full&&Math.abs(tilt)<7&&Math.abs(hipLine-.5f)<.09f;
        s[4]+=levelOutfit?.165f:-.25f;
        s[5]+=tilt>12?.14f:-.20f;
        boolean stride=p.has(15)&&p.has(16)&&Math.abs(p.p[15][1]-p.p[16][1])>Math.max(.10f,.27f*p.extent)
            &&p.has(5)&&p.has(6)&&Math.abs(p.p[5][1]-p.p[6][1])<.16f;
        s[6]+=(Math.abs(motion)>.018f&&p.legs)||stride?.21f:-.17f;
        s[7]+=p.side && Math.abs(motion)>.012f?.11f:-.09f;
        s[8]+=p.seated()?.19f:-.15f;
        s[13]+=p.hand?.22f:-.18f;
        s[12]+=p.full&&p.extent<.43f?.24f:-.24f;
        s[14]+=l.warm>.12f&&l.sky-l.face>.14f?.24f:-.24f;
        if(p.full && p.extent>.6f)s[0]-=.26f;
        if(l.green<.03f)s[3]-=.23f;
        if(l.lowerGreen<.035f)s[9]-=.23f;
        if(!p.side && (p.has(3)&&p.has(4)))s[1]-=.035f;
        // Special backgrounds need a positive semantic match above the generic alternatives.
        for(int id:new int[]{1,3,7,9,10,11,15}){
            float generic=Math.max(scene[0],scene[2]);
            if(id==3 && l.green>.035f && scene[3]>scene[9] && scene[3]>generic-.025f) s[id]+=.24f;
            else if(scene[id]<Math.max(scene[16]+.017f,generic+.006f))s[id]-=.45f;
            else s[id]+=.15f;
        }
        if(last>=0)s[last]+=.025f;
        int id=0;for(int i=1;i<16;i++)if(s[i]>s[id])id=i;
        return id;
    }
    static Advice frame(int id,Pose p,float tilt,float direction){
        Advice a=new Advice();a.id=id;
        if(id<0||!p.person){a.message=id<0?"장면을 비춰주세요":"한 사람을 화면에 담아주세요";return a;}
        a.message=TIPS[id];
        boolean whole=id==2||id==3||id==4||id==6||id==8||id==10||id==11||id==12;
        if(id==6||id==1) a.aimX=direction>.008f?.36f:direction<-.008f?.64f:p.faceX>p.x?.37f:.63f;
        if(id==12)a.aimX=p.x>.5f?.68f:.32f;
        if(id==14)a.aimX=p.x>.5f?.62f:.38f;
        if(id==15)a.aimX=p.faceX<.5f?.33f:.67f;
        float subjectX=whole?p.x:p.faceX;
        float dx=subjectX-a.aimX;
        float goal=id==12?.31f:id==8?.69f:.79f;
        boolean needFeet=id==2||id==3||id==4;
        if(whole && p.full && Math.abs(dx)<.13f)a.scale=goal/Math.max(.08f,p.extent);
        if(!whole && (id==0||id==13||id==1) && p.has(5)&&p.has(6)){
            float span=Math.abs(p.p[5][1]-p.p[6][1]);
            if(span>.1f && Math.abs(dx)<.12f)a.scale=(id==1?.35f:.48f)/span;
        }
        if(needFeet && !p.feet){a.scale=.86f;a.move=MotionCoach.Move.BACK;a.message="한 걸음 뒤로 · 발끝까지 담아요";return a;}
        if(!a.positionFits(Math.abs(dx)-(id==12?.16f:.11f))){a.move=dx>0?MotionCoach.Move.RIGHT:MotionCoach.Move.LEFT;a.message=dx>0?"카메라를 오른쪽으로":"카메라를 왼쪽으로";return a;}
        if(whole && (!a.marginFits(.027f-p.top) || p.feet&&!a.marginFits(p.bottom-.965f))){a.scale=Math.min(a.scale,.88f);a.move=MotionCoach.Move.BACK;a.message="조금 뒤로 · 위아래 여백을 남겨요";return a;}
        if(id==4&&!a.angleFits(Math.abs(tilt)-11)){a.move=tilt>0?MotionCoach.Move.LOWER:MotionCoach.Move.RAISE;a.message="허리 높이에서 휴대폰을 세워주세요";return a;}
        if(id==5&&!a.angleFits(9-tilt)){a.move=MotionCoach.Move.RAISE;a.message="휴대폰을 조금 높여 내려다봐요";return a;}
        if(!whole && id!=14 && !a.positionFits(.21f-p.eyeY)){a.move=MotionCoach.Move.TILT_UP;a.message="카메라를 살짝 위로";return a;}
        if(!whole && id!=14 && !a.positionFits(p.eyeY-.51f)){a.move=MotionCoach.Move.TILT_DOWN;a.message="카메라를 살짝 아래로";return a;}
        if(id==13&&!p.hand){a.message="손을 얼굴 가까이에 두세요";return a;}
        if(id==8&&!p.seated()){a.message="앉은 자세에서 무릎을 함께 담아요";return a;}
        if(id==1&&!p.side){a.message="고개를 창 쪽으로 돌려요";return a;}
        if(id==7&&!p.side){a.message="어깨 너머로 돌아봐요";return a;}
        float desiredScale=Math.abs(dx)>(id==12?.16f:.11f)?goal/Math.max(.08f,p.extent):a.scale;
        if(whole && p.full && !a.sizeFits(Math.max(desiredScale-1.30f,.78f-desiredScale))){a.move=desiredScale>1?MotionCoach.Move.CLOSER:MotionCoach.Move.BACK;a.message=desiredScale>1?"인물을 조금 더 크게":"조금 뒤로 가주세요";return a;}
        a.ready=true;a.message="좋아요, 지금 찍으세요";return a;
    }
}
