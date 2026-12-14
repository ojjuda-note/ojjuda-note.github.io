package kr.framenote.camera;

import java.util.LinkedHashSet;
import java.util.Set;

/** Apply the same limits to the Android picker and the document picker. */
final class GalleryImport {
    static final int CAPACITY = 300;
    static final int SELECTION_LIMIT = 24;
    final Set<String> accepted = new LinkedHashSet<>();
    final Set<String> selection = new LinkedHashSet<>();
    final String message;

    GalleryImport(Set<String> saved, Set<String> requested) {
        int remaining = CAPACITY - saved.size();
        boolean full = false;
        for (String key : requested) {
            if (!saved.contains(key)) {
                if (remaining <= 0) {
                    full = true;
                    continue;
                }
                remaining--;
            }
            accepted.add(key);
            if (selection.size() < SELECTION_LIMIT) selection.add(key);
        }
        if (requested.isEmpty()) message = "사진을 열 수 없어요. 다른 사진을 선택해 주세요.";
        else if (full) message = "가져온 사진 " + CAPACITY + "장 한도에 도달했어요. "
                + (requested.size() - accepted.size()) + "장은 추가하지 못했어요.";
        else if (selection.size() < accepted.size()) message = "사진을 가져왔어요. 편집할 수 있게 처음 "
                + SELECTION_LIMIT + "장을 선택했어요.";
        else message = null;
    }
}
