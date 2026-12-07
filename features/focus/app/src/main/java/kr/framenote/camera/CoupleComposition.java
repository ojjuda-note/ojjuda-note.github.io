package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.RectF;

/** Compares coarse scene structure and the two subjects' positions with fitted framing examples. */
final class CoupleComposition {
    static final String[] NAMES = {
        "나란히 중앙", "삼분할 배치", "앞뒤 배치", "높낮이 배치",
        "마주 보는 시선", "같은 방향 보기", "손잡고 걷기", "뒷모습 여백",
        "문틀 프레임", "길의 유도선", "계단 대각선", "수면 반영",
        "전경 활용", "역광 실루엣", "거울 속 두 사람", "얼굴 가까이"
    };
    static final String[] TIPS = {
        "두 사람을 가운데에 나란히 세워요",
        "두 사람을 삼분할선에 맞춰요",
        "한 사람을 반걸음 뒤에 세워요",
        "두 얼굴을 대각선에 놓아요",
        "서로 마주 봐요",
        "시선이 향한 쪽을 비워요",
        "마주 잡은 손을 화면에 담아요",
        "두 사람의 뒷모습을 아래쪽에 둬요",
        "두 사람을 문틀 안에 담아요",
        "길 끝에 두 사람을 세워요",
        "서로 다른 계단에 서요",
        "두 사람과 물에 비친 모습을 담아요",
        "가까운 잎을 화면 가장자리에 둬요",
        "밝은 하늘에 두 옆선을 담아요",
        "두 사람을 거울 안에 담아요",
        "두 얼굴을 조금 가까이 맞대요"
    };
    private final FramingSamples samples;
    // Normalized (center x, center y, width, height) of the left and right heads in each example.
    private static final float[][] HEADS = {
        {0.350f,0.280f,0.130f,0.085f,0.630f,0.210f,0.150f,0.085f},
        {0.570f,0.500f,0.100f,0.061f,0.770f,0.460f,0.110f,0.062f},
        {0.280f,0.370f,0.250f,0.140f,0.710f,0.250f,0.190f,0.100f},
        {0.220f,0.360f,0.150f,0.083f,0.680f,0.180f,0.180f,0.095f},
        {0.320f,0.350f,0.280f,0.160f,0.740f,0.250f,0.280f,0.160f},
        {0.200f,0.350f,0.190f,0.110f,0.510f,0.230f,0.220f,0.120f},
        {0.340f,0.290f,0.120f,0.075f,0.710f,0.240f,0.120f,0.079f},
        {0.400f,0.600f,0.100f,0.066f,0.620f,0.570f,0.120f,0.067f},
        {0.360f,0.390f,0.120f,0.073f,0.610f,0.320f,0.130f,0.076f},
        {0.450f,0.360f,0.082f,0.047f,0.570f,0.330f,0.087f,0.052f},
        {0.380f,0.250f,0.120f,0.072f,0.630f,0.160f,0.120f,0.069f},
        {0.410f,0.160f,0.097f,0.062f,0.610f,0.090f,0.110f,0.067f},
        {0.390f,0.290f,0.130f,0.078f,0.620f,0.190f,0.140f,0.081f},
        {0.440f,0.320f,0.130f,0.089f,0.660f,0.230f,0.160f,0.092f},
        {0.370f,0.430f,0.150f,0.088f,0.580f,0.360f,0.160f,0.093f},
        {0.260f,0.420f,0.370f,0.230f,0.670f,0.260f,0.390f,0.230f}
    };

    private CoupleComposition(FramingSamples samples){this.samples=samples;}
    static CoupleComposition load(AssetManager assets){
        return new CoupleComposition(FramingSamples.load(assets,"couple_compositions.tsv","couple-composition-v1",NAMES.length));
    }

    static RectF anchor(int index,int person){return anchor(index,person,false);}
    static RectF anchor(int index,int person,boolean mirror){
        float[] heads=HEADS[index];
        int offset=person*4;
        float x=mirror?1-heads[offset]:heads[offset],y=heads[offset+1];
        float halfWidth=heads[offset+2]*.5f,halfHeight=heads[offset+3]*.5f;
        return new RectF(x-halfWidth,y-halfHeight,x+halfWidth,y+halfHeight);
    }

    static float[] describe(Bitmap image){return FramingSamples.describe(image);}

    int choose(float[] descriptor){return choose(descriptor,null,null);}
    int choose(float[] descriptor,RectF headA,RectF headB){
        if(!FramingSamples.valid(descriptor))return -1;
        boolean measured=headA!=null&&headB!=null&&!headA.isEmpty()&&!headB.isEmpty();
        float closest=Float.POSITIVE_INFINITY,second=Float.POSITIVE_INFINITY;
        int best=-1;
        for(int i=0;i<NAMES.length;i++){
            float score=Math.min(score(i,descriptor,headA,headB,false),score(i,descriptor,headA,headB,true));
            if(score<closest){second=closest;closest=score;best=i;}
            else if(score<second)second=score;
        }
        // Appearance alone requests a two-body check. Never treat a similar background as two people.
        float threshold=measured?.41f:.22f;
        return closest<threshold && (closest<.105f||second-closest>(measured?.009f:.018f))?best:-1;
    }

    boolean flipped(int index,float[] descriptor,RectF headA,RectF headB){
        return descriptor!=null&&descriptor.length==FramingSamples.FEATURE_COUNT&&index>=0&&index<NAMES.length
                &&score(index,descriptor,headA,headB,true)<score(index,descriptor,headA,headB,false);
    }

    private float score(int index,float[] descriptor,RectF a,RectF b,boolean mirror){
        float best=samples.appearance(index,descriptor,mirror);
        if(a==null||b==null||a.isEmpty()||b.isEmpty())return best;
        RectF first=anchor(index,mirror?1:0,mirror),second=anchor(index,mirror?0:1,mirror);
        RectF left=a.centerX()<=b.centerX()?a:b,right=left==a?b:a;
        float shape=(FramingSamples.headDistance(left,first)+FramingSamples.headDistance(right,second))*.5f;
        return .63f*best+.37f*shape;
    }
}
