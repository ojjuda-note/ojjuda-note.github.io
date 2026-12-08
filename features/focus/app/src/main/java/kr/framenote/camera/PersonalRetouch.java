package kr.framenote.camera;

import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** Explicit device-local choices. Photo coordinates and review submissions never enter this setting. */
final class PersonalRetouch {
    private static final String KEY = "portrait.personalStrength";

    final int[] values;
    final float light, warmth;

    PersonalRetouch(int[] values, float light, float warmth) {
        this.values=values;
        this.light=light;
        this.warmth=warmth;
    }

    static boolean remember(SharedPreferences prefs, DetailedRetouch.Target target, int[] applied, android.graphics.Bitmap source) {
        if (target == null) return false;
        JSONObject recipe = new JSONObject();
        try {
            for (DetailControl control : DetailControl.ALL) {
                int i = control.ordinal();
                if (applied[i] != 0 && target.anchor(i) != null)
                    recipe.put(control.key, Math.max(-100, Math.min(100, applied[i])));
            }
            if (recipe.length() == 0) return false;
            if (source != null && (recipe.has(DetailControl.SKIN_TONE.key) || recipe.has(DetailControl.SKIN_WARMTH.key))) {
                ReferenceLook.Stats scene=ReferenceLook.Stats.measure(ReferenceLook.sample(source),64,64);
                recipe.put("light", scene.light);
                recipe.put("warmth", scene.warm);
            }
        } catch (JSONException invalid) {
            return false;
        }
        prefs.edit().putString(KEY, recipe.toString()).apply();
        return true;
    }

    static boolean remembered(SharedPreferences prefs) { return prefs.contains(KEY); }

    static void reset(SharedPreferences prefs) { prefs.edit().remove(KEY).apply(); }

    static PersonalRetouch snapshot(SharedPreferences prefs) {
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
            if (!DetailLook.any(values)) return null;
            return new PersonalRetouch(values, (float)recipe.optDouble("light",Double.NaN),
                    (float)recipe.optDouble("warmth",Double.NaN));
        } catch (JSONException | ClassCastException invalid) {
            return null;
        }
    }

    static int[] forScene(int[] automatic, PersonalRetouch personal, int style, int scene, int[] samples) {
        if (personal == null || style != 0 || Food.mode(scene) || scene == 14) return automatic;
        boolean sameLight=true;
        if (Float.isFinite(personal.light) && Float.isFinite(personal.warmth)) {
            if (samples == null) sameLight=false;
            else {
                ReferenceLook.Stats current=ReferenceLook.Stats.measure(samples,64,64);
                sameLight=Math.abs(current.light-personal.light)<=.14f
                        && Math.abs(current.warm-personal.warmth)<=.09f;
            }
        }
        int[] result=automatic;
        for (DetailControl control : DetailControl.ALL) {
            int i=control.ordinal();
            if (personal.values[i]==0 || !sameLight && (control==DetailControl.SKIN_TONE || control==DetailControl.SKIN_WARMTH)) continue;
            if (result==automatic) result=automatic==null?new int[DetailControl.ALL.length]:automatic.clone();
            result[i]=personal.values[i];
        }
        return result;
    }
}
