package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;

/** On-device look suggestions; the learning service receives only further manual adjustments. */
enum DetailLook {
    NONE("직접 조절"), CLEAR("맑은 얼굴"), WARM("은은한 생기"), FIGURE("자연스러운 비율");

    final String label;
    DetailLook(String label) { this.label = label; }

    int[] recipe(DetailedRetouch.Target target, Bitmap image) {
        int[] values = new int[DetailControl.values().length];
        if (this == NONE || target == null || image == null) return values;
        if (this == FIGURE) {
            set(target, values, DetailControl.SHOULDER_SLOPE, 8);
            set(target, values, DetailControl.WAIST_WIDTH, -10);
            set(target, values, DetailControl.UPPER_ARM_WIDTH, -7);
            set(target, values, DetailControl.THIGH_WIDTH, -6);
            set(target, values, DetailControl.CALF_WIDTH, -5);
            set(target, values, DetailControl.LEG_LENGTH, 10);
            return values;
        }
        PointF face = target.anchor(DetailControl.SKIN_TONE.ordinal());
        if (face == null) return values;
        int rgb = cheekSample(image, face, target.radius(DetailControl.SKIN_TONE.ordinal()));
        int light = (54 * Color.red(rgb) + 183 * Color.green(rgb) + 19 * Color.blue(rgb)) >> 8;
        int lift = Math.round(Guide.clamp((192 - light) / 118f, 0f, 1f) * (this == CLEAR ? 24 : 15));
        set(target, values, DetailControl.SKIN_TONE, lift);
        set(target, values, DetailControl.UNDER_EYE_LIGHT, this == CLEAR ? 24 : 14);
        set(target, values, DetailControl.LIP_VIBRANCE, this == WARM ? 24 : 9);
        if (this == WARM) {
            int cast = Color.red(rgb) - Color.blue(rgb);
            int warmth = Math.round(Guide.clamp((85 - cast) / 80f, 0f, 1f) * 24);
            set(target, values, DetailControl.SKIN_WARMTH, warmth);
            set(target, values, DetailControl.MOUTH_CORNERS, 8);
        }
        return values;
    }

    private static int cheekSample(Bitmap image, PointF center, float radius) {
        int red = 0, green = 0, blue = 0;
        // Positions on either cheek avoid nose highlights, lips and eye makeup.
        int w = image.getWidth(), h = image.getHeight();
        for (float side : new float[]{-.52f, -.34f, .34f, .52f}) {
            for (float below : new float[]{.09f, .17f, .25f}) {
                int x = Math.round(center.x * (w - 1) + side * radius * w);
                int y = Math.round(center.y * (h - 1) + below * radius * w);
                int pixel = image.getPixel(Math.max(0, Math.min(w - 1, x)), Math.max(0, Math.min(h - 1, y)));
                red += Color.red(pixel); green += Color.green(pixel); blue += Color.blue(pixel);
            }
        }
        return Color.rgb(red / 12, green / 12, blue / 12);
    }

    private static void set(DetailedRetouch.Target target, int[] values, DetailControl control, int amount) {
        int i = control.ordinal();
        if (target.anchor(i) != null) values[i] = amount;
    }

    static int[] scaled(int[] recipe, int strength) {
        int[] baseline = new int[recipe.length];
        for (int i=0; i<recipe.length; i++) baseline[i] = Math.round(recipe[i] * strength / 100f);
        return baseline;
    }

    static int[] combine(int[] baseline, int[] manual) {
        int[] result = new int[manual.length];
        for (int i=0; i<result.length; i++) result[i] = Math.max(-100, Math.min(100, baseline[i] + manual[i]));
        return result;
    }

    static int[] delta(int[] result, int[] baseline) {
        int[] input = new int[result.length];
        for (int i=0; i<input.length; i++) input[i] = result[i] - baseline[i];
        return input;
    }

    static boolean any(int[] values) {
        for (int value : values) if (value != 0) return true;
        return false;
    }
}
