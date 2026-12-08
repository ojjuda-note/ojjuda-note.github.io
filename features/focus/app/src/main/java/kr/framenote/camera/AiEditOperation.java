package kr.framenote.camera;

final class AiEditOperation {
    static final AiEditOperation[] ALL = {
        new AiEditOperation("suggest", "추천 편집"),
        new AiEditOperation("auto", "자동 보정"),
        new AiEditOperation("clean", "자동 지우기"),
        new AiEditOperation("people", "배경 사람 지우기"),
        new AiEditOperation("repair", "정밀 지우기"),
        new AiEditOperation("selfie", "셀피 자연 보정"),
        new AiEditOperation("tone", "색감·조명 복사")
    };

    final String id, label;
    final boolean secondImage;

    private AiEditOperation(String id, String label) {
        this.id = id;
        this.label = label;
        secondImage = id.equals("tone");
    }

    static AiEditOperation of(String id) {
        for (AiEditOperation tool : ALL) if (tool.id.equals(id)) return tool;
        return null;
    }

    boolean supportsScope() {
        return id.equals("auto") || id.equals("selfie");
    }
}
