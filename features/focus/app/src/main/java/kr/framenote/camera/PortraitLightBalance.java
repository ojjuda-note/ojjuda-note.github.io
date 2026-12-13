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
        int warmth = illumination(meter);
        if (warmth < 0 && !(amberCheek(upright, face, face.leftCheek)
                && amberCheek(upright, face, face.rightCheek))) warmth = 0;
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

    private static boolean amberCheek(Bitmap image, NaturalFaceFinish.Features face, PointF cheek) {
        if (!face.bounds.contains(cheek.x, cheek.y)) return false;
        int radius = Math.max(1, Math.round(face.bounds.width() * .026f));
        int cx = Math.round(cheek.x), cy = Math.round(cheek.y), amber = 0;
        if (cx-radius < 0 || cy-radius < 0 || cx+radius >= image.getWidth() || cy+radius >= image.getHeight()) return false;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            int pixel = image.getPixel(cx+x*radius, cy+y*radius);
            int r = (pixel >>> 16) & 255, g = (pixel >>> 8) & 255, b = pixel & 255;
            if (r < 244 && b > 26 && r-g >= 6 && g-b >= 6 && r-b <= 96) amber++;
        }
        return amber >= 6;
    }

    static int illumination(int[] meter) {
        if (meter == null || meter.length < 8) return 0;
        int neutral = 0, cool = 0, warm = 0;
        int[] blue = new int[33], amber = new int[33];
        for (int pixel : meter) {
            int r = (pixel >>> 16) & 255, g = (pixel >>> 8) & 255, b = pixel & 255;
            int y = Portrait.luminance(pixel);
            if (y < 60 || y > 220 || Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b)) > 32) continue;
            neutral++;
            if (b-r >= 7 && b >= g && g >= r-2) { cool++; blue[b-r]++; }
            if (r-b >= 10 && r >= g && g >= b) { warm++; amber[r-b]++; }
        }
        if (neutral == 0 || neutral * 8 < meter.length) return 0;
        if (cool * 4 >= neutral * 3) return Math.min(16, medianCast(blue, cool) - 4);
        if (warm * 4 >= neutral * 3) return -Math.min(16, medianCast(amber, warm) - 6);
        return 0;
    }

    // A small patch of strongly tinted light should not dictate the entire face.
    private static int medianCast(int[] counts, int samples) {
        int target = (samples + 1) / 2;
        for (int i = 0; i < counts.length; i++) {
            target -= counts[i];
            if (target <= 0) return i;
        }
        return 0;
    }
}
