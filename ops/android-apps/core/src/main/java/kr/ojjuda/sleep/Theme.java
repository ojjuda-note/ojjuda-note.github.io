package kr.ojjuda.sleep;

import java.util.*;
import org.json.*;

public final class Theme {
    public final String id, title, category, motion, color, voice, audio, video;
    public final int seed, root, cutoff, pulse;
    public final String texture;
    public final double eventsPerSec;
    public final boolean narration;

    private Theme(JSONObject item) throws JSONException {
        id = item.getString("id");
        title = item.getString("title");
        category = item.getString("category");
        narration = item.getString("kind").equals("narration");
        JSONObject visual = item.getJSONObject("visual");
        seed = visual.getInt("seed");
        color = visual.getJSONArray("palette").getString(1);
        motion = visual.getString("motion");
        JSONObject sound = item.getJSONObject("sound");
        voice = sound.getString("voice");
        root = sound.getInt("root");
        cutoff = sound.getInt("lowpassHz");
        pulse = sound.getInt("pulse");
        texture = sound.optString("texture", "");
        eventsPerSec = sound.optDouble("eventsPerSec", 0);
        JSONObject media = item.getJSONObject("media");
        audio = media.optString("audio", "");
        video = media.optString("video", "");
        for (String url : new String[]{audio, video})
            if (!url.isEmpty() && !url.startsWith("https://")) throw new JSONException("HTTPS required");
        if (!item.getString("source").equals(audio.isEmpty() ? "synth" : "media"))
            throw new JSONException("Wrong source " + id);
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
