package kr.framenote.camera;

/** Framing targets for the landscape, general, portrait and travel chart photographs. */
final class LandscapeComposition {
    static final int HORIZON=0;
    private static final LandscapeComposition[] SCENERY={
        new LandscapeComposition("삼분할 수평선", "수평선을 가까운 삼분할선에 맞춰요",
            "M5,33.3 H95", false),
        new LandscapeComposition("중앙 반영", "수면 경계를 화면 가운데에 맞춰요",
            "M6,50 H94 M44,22 L50,16 L56,22 M44,78 L50,84 L56,78", false),
        new LandscapeComposition("S자 물길", "물길의 두 굽이를 함께 담아요",
            "M28,94 C12,76 90,74 66,59 S24,45 51,35 S79,27 68,23", true),
        new LandscapeComposition("오솔길 유도선", "오솔길 끝을 화면 안쪽에 둬요",
            "M8,91 Q32,62 51,49 Q67,61 93,91", true),
        new LandscapeComposition("전경·중경·배경", "앞뒤 풍경이 겹치지 않게 높이를 바꿔요",
            "M6,34 H94 M6,68 H94", false),
        new LandscapeComposition("전경 바위", "가까운 바위를 아래 한쪽에 둬요",
            "M3,68 Q18,58 31,65 Q42,74 50,92 M9,38 H90", true),
        new LandscapeComposition("나뭇가지 프레임", "나뭇가지를 화면 가장자리에 걸쳐요",
            "M6,93 Q4,44 19,23 T88,15 M18,25 Q23,14 27,8 M44,15 Q61,15 70,23", true),
        new LandscapeComposition("삼각형 산봉우리", "산봉우리를 삼각형 꼭짓점에 맞춰요",
            "M8,75 L51,36 L91,75", false),
        new LandscapeComposition("능선 대각선", "능선을 화면 대각선에 맞춰요",
            "M6,86 L94,32", true),
        new LandscapeComposition("곡선 해안선", "굽은 해안선을 화면에 담아요",
            "M12,93 Q119,58 77,38 Q66,31 40,28", true),
        new LandscapeComposition("반복되는 나무", "나무줄기가 겹치지 않게 옆으로 가요",
            "M15,13 V84 M36,13 V84 M61,13 V84 M85,13 V84", false),
        new LandscapeComposition("외딴 나무 여백", "나무 옆에 넓은 여백을 남겨요",
            "M66,76 Q67,68 75,69 Q85,68 85,76 Q81,80 75,78 Q68,79 66,76 M75,78 V84", true),
        new LandscapeComposition("따뜻함과 차가움", "노을과 푸른 풍경을 함께 담아요",
            "M8,51 H92", false),
        new LandscapeComposition("능선 겹침", "먼 능선이 겹겹이 보이게 높이를 바꿔요",
            "M5,41 Q23,36 47,41 T95,39 M5,54 Q21,45 51,54 T95,52 M5,71 Q28,56 56,69 T95,68", true),
        new LandscapeComposition("구름의 방사선", "구름이 모이는 곳을 아래쪽에 둬요",
            "M10,22 L50,80 L89,22 M28,11 L50,80 L72,11", false),
        new LandscapeComposition("폭포 세로 흐름", "물줄기를 위에서 아래까지 담아요",
            "M44,22 Q47,43 46,70 M58,22 Q55,45 56,70 M39,76 Q50,80 63,75", false)
    };
    static final LandscapeComposition[] MODES;
    static {
        LandscapeComposition[] extra=AdditionalCompositions.create();
        MODES=java.util.Arrays.copyOf(SCENERY,SCENERY.length+extra.length);
        System.arraycopy(extra,0,MODES,SCENERY.length,extra.length);
    }
    final String label,tip;
    private final String path;
    final boolean asymmetric;

    LandscapeComposition(String label,String tip,String path,boolean asymmetric){
        this.label=label;this.tip=tip;this.path=path;this.asymmetric=asymmetric;
    }
    String path(boolean lowerHorizon){
        return this==SCENERY[HORIZON]&&lowerHorizon?"M5,66.7 H95":path;
    }

    /** Two independently measured frames confirm a guide or its handedness. */
    static final class Tracker {
        int active=-1;
        boolean flipped;
        private int previous=-1;
        private long measured,confirmed,lastSupport;

        void reset(){active=previous=-1;flipped=false;measured=confirmed=lastSupport=0;}
        void observe(int id,boolean mirror,long now){
            if(now<=measured&&measured!=0)return;
            if(measured!=0&&now-measured>2500)reset();
            measured=now;
            boolean flip=id>=0&&id<MODES.length&&MODES[id].asymmetric&&mirror;
            int vote=id>=0&&id<MODES.length?2*id+(flip?1:0):-1;
            if(vote==previous){
                active=vote<0?-1:id;flipped=flip;
            }
            confirmed=vote>=0&&active==id&&flipped==flip?now:0;
            if(confirmed!=0)lastSupport=confirmed;
            else if(active>=0&&now-lastSupport>1700){active=-1;flipped=false;}
            previous=vote;
        }
        boolean verified(long now){return confirmed!=0&&now>=confirmed&&now-confirmed<=1250;}
    }
}
