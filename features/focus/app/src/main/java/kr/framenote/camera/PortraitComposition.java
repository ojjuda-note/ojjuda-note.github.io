package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.RectF;

/** Composition examples fitted to one subject, including a separately measured reflection. */
final class PortraitComposition {
    static final int REFLECTION=15;
    static final String[] NAMES={
            "눈을 위쪽 삼분할에","창가 옆모습","전신과 위아래 여백","나무길 중앙 배치",
            "허리 높이 전신","살짝 내려다보기","걷는 쪽에 여백","뒤돌아보는 순간",
            "앉은 삼각형 구도","잎사귀를 전경에","문틀 속 인물","계단의 대각선",
            "풍경 속 작은 인물","얼굴과 손 함께","노을 실루엣","유리창 반영"
    };
    static final String[] TIPS={
            "눈을 위쪽 삼분할선에 맞춰요",
            "창가의 옆얼굴을 담아요",
            "머리 위와 발끝 아래를 조금 비워요",
            "인물을 나무길 가운데에 세워요",
            "폰을 허리 높이에 맞춰요",
            "눈높이보다 조금 위에서 찍어요",
            "걸어갈 쪽에 여백을 남겨요",
            "어깨 너머로 살짝 돌아봐요",
            "앉은 자세에서 두 무릎을 벌려요",
            "잎사귀를 얼굴 옆에 걸쳐요",
            "문틀 안에 인물을 담아요",
            "난간을 화면 대각선에 맞춰요",
            "인물이 작게 보이도록 물러나요",
            "얼굴과 손을 한 화면에 담아요",
            "인물 뒤로 밝은 하늘을 담아요",
            "유리창에 비친 얼굴도 담아요"
    };
    // Normalized head centre and dimensions, measured or annotated on the reference portraits.
    private static final float[][] HEAD={
        {.557f,.339f,.514f,.339f},{.578f,.332f,.263f,.196f},{.531f,.190f,.118f,.074f},{.500f,.331f,.100f,.072f},
        {.565f,.168f,.139f,.082f},{.547f,.265f,.324f,.226f},{.282f,.344f,.088f,.068f},{.677f,.299f,.193f,.140f},
        {.573f,.212f,.183f,.117f},{.775f,.338f,.428f,.357f},{.535f,.318f,.075f,.051f},{.565f,.238f,.110f,.078f},
        {.807f,.765f,.046f,.038f},{.442f,.238f,.425f,.294f},{.456f,.335f,.140f,.100f},{.393f,.335f,.310f,.231f}
    };
    private static final float[] REFLECTED_HEAD={.821f,.354f,.284f,.257f};
    private final FramingSamples samples;

    private PortraitComposition(FramingSamples samples){this.samples=samples;}
    static PortraitComposition load(AssetManager assets){
        return new PortraitComposition(FramingSamples.load(assets,"portrait_compositions.tsv","solo-composition-v1",NAMES.length));
    }

    static RectF anchor(int index,boolean mirror){return bounds(HEAD[index],mirror);}
    private static RectF bounds(float[] head,boolean mirror){
        float x=mirror?1-head[0]:head[0];
        return new RectF(x-head[2]/2,head[1]-head[3]/2,x+head[2]/2,head[1]+head[3]/2);
    }

    int choose(float[] descriptor,RectF head){
        if(head==null||head.isEmpty())return -1;
        return best(descriptor,head);
    }
    int visualCandidate(float[] descriptor){return best(descriptor,null);}
    private int best(float[] descriptor,RectF head){
        if(!FramingSamples.valid(descriptor))return -1;
        int choice=-1;
        float closest=Float.POSITIVE_INFINITY,second=Float.POSITIVE_INFINITY;
        for(int i=0;i<NAMES.length;i++){
            float cost=Math.min(score(i,descriptor,head,false),score(i,descriptor,head,true));
            if(cost<closest){second=closest;closest=cost;choice=i;}
            else if(cost<second)second=cost;
        }
        return closest<(head==null?.22f:.40f)&&(closest<.105f||second-closest>(head==null?.018f:.009f))?choice:-1;
    }
    private float score(int i,float[] descriptor,RectF head,boolean mirror){
        float appearance=samples.appearance(i,descriptor,mirror);
        return head==null?appearance:.64f*appearance+.36f*FramingSamples.headDistance(head,anchor(i,mirror));
    }
    boolean flipped(int i,float[] descriptor,RectF head){
        return i>=0&&i<NAMES.length&&FramingSamples.valid(descriptor)
                &&score(i,descriptor,head,true)<score(i,descriptor,head,false);
    }

    // Use the glass example only when both observed positions and the surrounding scene match.
    // No identity comparison is performed.
    RectF reflection(float[] desc,RectF a,RectF b){
        if(a==null||b==null||a.isEmpty()||b.isEmpty()||visualCandidate(desc)!=REFLECTION)return null;
        RectF primary=null;
        float best=.22f;
        for(boolean mirror:new boolean[]{false,true}){
            float appearance=samples.appearance(REFLECTION,desc,mirror);
            if(appearance>.17f)continue;
            RectF real=anchor(REFLECTION,mirror),reflected=bounds(REFLECTED_HEAD,mirror);
            float ab=(FramingSamples.headDistance(a,real)+FramingSamples.headDistance(b,reflected))*.5f;
            float ba=(FramingSamples.headDistance(b,real)+FramingSamples.headDistance(a,reflected))*.5f;
            float cost=.5f*appearance+.5f*Math.min(ab,ba);
            if(cost<best){best=cost;primary=ab<=ba?a:b;}
        }
        return primary;
    }
}
