package kr.framenote.camera;

import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** Explicit device-local choices. Photo coordinates and review submissions never enter this setting. */
final class PersonalRetouch {
    private static final String KEY = "portrait.personalStrength";

    static boolean remember(SharedPreferences prefs, DetailedRetouch.Target target, int[] applied) {
        if (target == null) return false;
        JSONObject recipe = new JSONObject();
        try {
            for (DetailControl control : DetailControl.ALL) {
                int i = control.ordinal();
                if (applied[i] != 0 && target.anchor(i) != null)
                    recipe.put(control.key, Math.max(-100, Math.min(100, applied[i])));
            }
        } catch (JSONException invalid) {
            return false;
        }
        if (recipe.length() == 0) return false;
        prefs.edit().putString(KEY, recipe.toString()).apply();
        return true;
    }

    static boolean remembered(SharedPreferences prefs) { return prefs.contains(KEY); }

    static void reset(SharedPreferences prefs) { prefs.edit().remove(KEY).apply(); }

    static int[] snapshot(SharedPreferences prefs) {
        if (!remembered(prefs)) return null;
        try {
            JSONObject recipe = new JSONObject(prefs.getString(KEY, ""));
            boolean face = prefs.getBoolean("naturalFace", true);
            boolean body = prefs.getBoolean("naturalProportions", true);
            int[] values = new int[DetailControl.ALL.length];
            for (DetailControl control : DetailControl.ALL) {
                if (!(control.body ? body : face)) continue;
                int value = recipe.optInt(control.key, 0);
                if (value >= -100 && value <= 100) values[control.ordinal()] = value;
            }
            return DetailLook.any(values) ? values : null;
        } catch (JSONException | ClassCastException invalid) {
            return null;
        }
    }

    static int[] forScene(int[] automatic, int[] personal, int style, int scene) {
        if (personal == null || style != 0 || Food.mode(scene) || scene == 14)
            return automatic;
        if (automatic == null) return personal.clone();
        int[] result = automatic.clone();
        for (int i = 0; i < result.length; i++)
            if (personal[i] != 0) result[i] = personal[i];
        return result;
    }

    private PersonalRetouch() {}
}
