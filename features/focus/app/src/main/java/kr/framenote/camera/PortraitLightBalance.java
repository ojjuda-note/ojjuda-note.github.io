package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.PointF;
import java.util.Arrays;

/** Choose small colour and shadow corrections from this photograph's own light and paired facial measurements. */
final class PortraitLightBalance {
    private PortraitLightBalance() {}

    static int[] apply(Bitmap upright, NaturalFaceFinish.Plan plan, int[] meter, int[] approved) {
        if (plan == null || plan.faces.size() != 1 || plan.style != NaturalFaceFinish.AUTO) return approved;
        NaturalFaceFinish.Features face = plan.faces.get(0);
        if (Math.abs(face.yaw) > 28 || Math.abs(face.pitch) > 25 || face.bounds.width() < 48
                || face.leftCheek == null || face.rightCheek == null) return approved;
        int left = cheekRelativeShadow(upright, face, face.leftEye, face.leftCheek);
        int right = cheekRelativeShadow(upright, face, face.rightEye, face.rightCheek);
        // Both sides must support the correction; a one-sided shadow often describes the direction of the light.
        int shadows = Math.min(left, right);
        int warmth = coolIllumination(meter);
        if (shadows == 0 && warmth == 0) return approved;
        int[] result = approved == null ? new int[DetailControl.ALL.length] : approved.clone();
        int shadowIndex = DetailControl.UNDER_EYE_LIGHT.ordinal();
        int warmthIndex = DetailControl.SKIN_WARMTH.ordinal();
        // A reviewed setting for this control takes precedence over the local starting point.
        if (result[shadowIndex] == 0) result[shadowIndex] = shadows;
        if (result[warmthIndex] == 0) result[warmthIndex] = warmth;
        return result;
    }

    private static int cheekRelativeShadow(Bitmap image, NaturalFaceFinish.Features face, PointF[] eye, PointF cheek) {
        if (eye.length == 0 || !face.bounds.contains(cheek.x,cheek.y)) return 0;
        float x = 0, y = 0;
        for (PointF p : eye) { x += p.x; y += p.y; }
        float drop = face.bounds.height() * (eye.length > 2 ? .09f : .12f);
        float radius = Math.max(1, face.bounds.width() * .026f);
        int under = medianLuma(image, x/eye.length + face.downX*drop, y/eye.length + face.downY*drop, radius);
        int reference = medianLuma(image, cheek.x, cheek.y, radius);
        if (under < 35 || under > 195 || reference < 48 || reference > 220) return 0;
        int gap = reference - under;
        // Strong discontinuities can be spectacle rims, hair or hard directional light.
        if (gap <= 7 || gap >= 56) return 0;
        return Math.min(20, Math.min(gap - 7, 56 - gap));
    }

    private static int medianLuma(Bitmap image, float x, float y, float radius) {
        if (x-radius < 0 || y-radius < 0 || x+radius >= image.getWidth() || y+radius >= image.getHeight()) return -1;
        int[] values = new int[9];
        int index = 0;
        for (int dy=-1; dy<=1; dy++) for (int dx=-1; dx<=1; dx++) {
            int px = Math.min(image.getWidth()-1, Math.round(x + dx*radius));
            int py = Math.min(image.getHeight()-1, Math.round(y + dy*radius));
            values[index++] = Portrait.luminance(image.getPixel(px,py));
        }
        Arrays.sort(values);
        return values[4];
    }

    static int coolIllumination(int[] meter) {
        int neutral = 0, cool = 0, cast = 0;
        for (int pixel : meter) {
            int r = (pixel >>> 16) & 255, g = (pixel >>> 8) & 255, b = pixel & 255;
            int y = Portrait.luminance(pixel);
            if (y < 60 || y > 220 || Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b)) > 32) continue;
            neutral++;
            if (b-r >= 7 && b >= g && g >= r-2) { cool++; cast += b-r; }
        }
        if (cool == 0 || neutral * 8 < meter.length || cool * 4 < neutral * 3) return 0;
        return Math.min(16, Math.max(0, cast / cool - 4));
    }
}
