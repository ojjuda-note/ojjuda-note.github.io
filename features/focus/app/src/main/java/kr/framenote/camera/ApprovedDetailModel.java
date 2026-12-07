package kr.framenote.camera;

import android.content.SharedPreferences;
import android.graphics.Bitmap;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/** Public model contains only numerical averages from edits already approved by an administrator. */
final class ApprovedDetailModel {
    private static final String MODEL = "detailModel.approved", UPDATED = "detailModel.fetched", TRIED = "detailModel.checked";
    private static final long HOUR = 3_600_000L;

    static boolean enabled(SharedPreferences prefs) {
        return prefs.getBoolean(CommunityLearning.USE, true) && prefs.getBoolean(ReferenceAlbum.AUTO, true);
    }

    private static boolean fresh(long timestamp, long now, long age) {
        return timestamp > 0 && now >= timestamp && now - timestamp < age;
    }

    static void sync(SharedPreferences prefs, CommunityLearning.Transport transport, long now) {
        if (!enabled(prefs) || fresh(prefs.getLong(UPDATED, 0), now, HOUR)
                || fresh(prefs.getLong(TRIED, 0), now, 5 * 60_000L)) return;
        prefs.edit().putLong(TRIED, now).apply();
        try {
            JSONObject reply = transport.call("focus_detail_model", new JSONObject());
            decode(reply, -1);
            if (reply.has("lighting")) for (int light : new int[]{0, 128, 255}) decode(reply, light);
            if (enabled(prefs)) prefs.edit().putString(MODEL, reply.toString()).putLong(UPDATED, now).apply();
        } catch (IOException | JSONException unavailable) { /* Keep the last validated model during a short outage. */ }
    }

    static int[] decode(JSONObject model, int light) throws JSONException {
        if (model.getInt("version") != 1) throw new JSONException("Unknown model");
        int[] values = new int[DetailedRetouch.KEYS.length];
        JSONObject groups = model.getJSONObject("groups");
        JSONObject lighting = model.optJSONObject("lighting");
        String bucket = light < 80 ? "low" : light > 175 ? "bright" : "normal";
        JSONObject sameLight = lighting == null || light < 0 ? null : lighting.getJSONObject(bucket);
        for (String category : new String[]{"face", "body"}) {
            boolean body = "body".equals(category);
            JSONObject global = groups.getJSONObject(category);
            JSONObject local = sameLight == null ? null : sameLight.getJSONObject(category);
            for (DetailControl control : DetailControl.ALL) {
                if (control.body != body) continue;
                int localCount = local == null ? 0 : observations(local, control);
                JSONObject group = localCount > 0 ? local : global;
                int count = localCount > 0 ? localCount : observations(global, control);
                if (count == 0) continue;
                double mean = group.getJSONObject("settings").getDouble(control.key);
                if (!Double.isFinite(mean) || Math.abs(mean) > 100) throw new JSONException("Invalid learned adjustment");
                values[control.ordinal()] = (int)Math.round(mean * Math.min(.36, count / (count + 5.0)));
            }
        }
        return values;
    }

    private static int observations(JSONObject group, DetailControl control) throws JSONException {
        int total = group.getInt("count");
        if (total < 0) throw new JSONException("Invalid sample count");
        JSONObject settings = group.getJSONObject("settings");
        if (!settings.has(control.key)) {
            if (control.ordinal() < 13) throw new JSONException("Missing original control");
            return 0; // A cached model from an earlier app version.
        }
        JSONObject observed = group.optJSONObject("observations");
        int count = observed == null ? total : observed.getInt(control.key);
        if (count < 0 || count > total) throw new JSONException("Invalid observation count");
        return count;
    }

    static int light(int[] samples) {
        long sum = 0;
        for (int pixel : samples) sum += Portrait.luminance(pixel);
        return (int)(sum / samples.length);
    }

    static int[] cached(SharedPreferences prefs, long now, int[] samples) {
        if (!enabled(prefs) || !fresh(prefs.getLong(UPDATED, 0), now, 7 * CommunityLearning.DAY)) return null;
        try {
            int[] values = decode(new JSONObject(prefs.getString(MODEL, "")), light(samples));
            for (int i = 0; i < values.length; i++) {
                String setting = DetailedRetouch.isBody(i) ? "naturalProportions" : "naturalFace";
                if (!prefs.getBoolean(setting, true)) values[i] = 0;
            }
            for (int value : values) if (value != 0) return values;
        } catch (JSONException invalid) { /* Unavailable or outdated model. */ }
        return null;
    }

    final DetailedRetouch.Target target;
    final int[] values;
    ApprovedDetailModel(DetailedRetouch.Target target, int[] values) { this.target = target; this.values = values; }

    static ApprovedDetailModel forPhoto(int[] values, NaturalFaceFinish.Plan face, Bitmap upright, Vision vision) {
        if (values == null) return null;
        Guide.Pose pose = null;
        boolean needsPose = false;
        for (int i = 0; i < values.length; i++) needsPose |= DetailedRetouch.isBody(i) && values[i] != 0;
        if ((needsPose || face == null) && vision != null && (face == null || face.faces.size() <= 1)) {
            try { pose = vision.detailPose(upright); }
            catch (Exception | LinkageError | OutOfMemoryError unavailable) { /* Measured facial edits are still possible. */ }
        }
        if (face == null && (pose == null || !pose.person)) return null;
        if (face == null) face = new NaturalFaceFinish.Plan(upright.getWidth(), upright.getHeight(), java.util.Collections.emptyList());
        DetailedRetouch.Target target = DetailedRetouch.Target.from(face, pose);
        boolean adjustBody = needsPose && pose != null && pose.person;
        boolean outline = DetailedRetouch.adjustsFaceOutline(values);
        if (adjustBody || outline) {
            Bitmap mask = null;
            boolean protectedBody = false;
            try {
                if (adjustBody) mask = vision.detailMask(upright);
            } catch (Exception | LinkageError | OutOfMemoryError unavailable) { /* The face can still be protected separately. */ }
            try {
                target = target.withMask(mask, upright);
                protectedBody = mask != null;
            } catch (RuntimeException | OutOfMemoryError unavailable) {
                // Keep the earlier local finish if we cannot protect boundaries at this resolution.
                return null;
            } finally {
                if (mask != null) mask.recycle();
            }
            if (adjustBody && !protectedBody) {
                values = values.clone();
                for (int i = 0; i < values.length; i++) if (DetailedRetouch.isBody(i)) values[i] = 0;
            }
        }
        for(int i=0; i<values.length; i++)
            if(values[i]!=0 && target.anchor(i)!=null) return new ApprovedDetailModel(target, values);
        return null;
    }
}
