package kr.framenote.camera;

final class AiEditOperation {
    static final AiEditOperation[] ALL = {
        one("suggest","추천 편집"), one("auto","자동 보정"), one("clean","자동 지우기"), one("people","배경 사람 지우기"), one("repair","정밀 지우기"), one("comic","만화풍"), one("webtoon","웹툰풍"), one("watercolor","수채화풍"),
        one("illustration","일러스트풍"), one("anime","애니풍"), one("film","감성 필름"),
        one("night","야경 선명화"), one("selfie","셀피 자연 보정"), one("hairfinish","머릿결 정돈"), one("travel","여행 색감"),
        one("cutout","인물 스티커"), new AiEditOperation("background","배경 합성",true),
        new AiEditOperation("couple","커플 사진 합성",true), new AiEditOperation("tone","색감·조명 복사",true), new AiEditOperation("face","얼굴 교체",true),
        new AiEditOperation("garment","의상 영역 교체",true), new AiEditOperation("hair","헤어 영역 교체",true),
        new AiEditOperation("pose","참고 포즈 미세 조정",true), one("profile","프로필 사진"), one("insta","인스타 4:5"), one("square","카톡 1:1"),
        one("wall","내 배경화면"), one("thumb","썸네일 16:9"), one("banner","배너 3:1")
    };
    final String id,label;
    final boolean secondImage;
    private AiEditOperation(String id,String label,boolean pair){this.id=id;this.label=label;secondImage=pair;}
    private static AiEditOperation one(String id,String label){return new AiEditOperation(id,label,false);}
    static AiEditOperation of(String id){for(AiEditOperation op:ALL)if(op.id.equals(id))return op;return null;}
    boolean crop(){return java.util.Arrays.asList("profile","insta","square","wall","thumb","banner").contains(id);}
    boolean patch(){return id.equals("garment")||id.equals("hair");}
    boolean referenceFirst(){return id.equals("tone")||id.equals("face");}
    boolean style(){return !secondImage&&!crop()&&!id.equals("cutout")&&!id.equals("repair")&&!id.equals("people")&&!id.equals("clean")&&!id.equals("suggest");}
}
