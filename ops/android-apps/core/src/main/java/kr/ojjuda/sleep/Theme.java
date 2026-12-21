package kr.ojjuda.sleep;

import java.util.*;
import org.json.*;

public final class Theme {
    public final String id, title, category, audio, video, mood, poster, preview;
    public final List<String> layers;
    public final boolean narration, pending;

    private Theme(JSONObject item) throws JSONException {
        id = item.getString("id");
        title = item.getString("title");
        category = item.getString("category");
        String kind = item.getString("kind");
        narration = "narration".equals(kind);
        if (!id.matches("[a-z0-9]+(-[a-z0-9]+)*") || title.trim().isEmpty()
                || category.trim().isEmpty() || !(narration || "loop".equals(kind))) {
            throw new JSONException("Invalid Sleep theme");
        }
        pending = "pending".equals(item.optString("status"));
        mood = item.optString("mood", "");
        poster = item.optString("poster", "");
        preview = item.optString("preview", "");
        JSONArray sounds = item.optJSONArray("layers");
        List<String> names = new ArrayList<>();
        if (sounds != null) {
            for (int i=0; i<sounds.length(); i++) names.add(sounds.getString(i));
        }
        layers = Collections.unmodifiableList(names);
        JSONObject media = item.optJSONObject("media");
        audio = media == null ? "" : media.optString("audio", "");
        video = media == null ? "" : media.optString("video", "");
    }

    public boolean canProbe() {
        String base = "https://ojjuda.kr/sleep/media/" + id + "/";
        // 4K masters keep the same path and retire earlier copies with ?v=4k or ?v=4k2.
        return pending && (video.equals(base+"video.mp4") || video.equals(base+"video.mp4?v=4k")
                || video.equals(base+"video.mp4?v=4k2")) && audio.equals(base+"audio.m4a");
    }

    public boolean playable(boolean videoAvailable, boolean audioAvailable) {
        return canProbe() && videoAvailable && audioAvailable;
    }

    public static List<Theme> parse(String json) throws JSONException {
        List<Theme> result = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        JSONArray items = new JSONArray(json);
        for (int i = 0; i < items.length(); i++) {
            Theme theme = new Theme(items.getJSONObject(i));
            if (!ids.add(theme.id)) throw new JSONException("Duplicate " + theme.id);
            result.add(theme);
        }
        return result;
    }
}
