package kr.framenote.camera;

import android.graphics.Rect;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CaptureRequest;
import android.os.Build;
import android.util.Range;

final class ZoomRange {
    static final ZoomRange FIXED = new ZoomRange(1, 1, false);
    private static final float[] STOPS = {1, 1.5f, 2, 3, 5, 10, 20, 30, 50, 100};
    final float min, max;
    final boolean ratio;

    ZoomRange(float min, float max, boolean ratio) {
        this.min = min;
        this.max = max;
        this.ratio = ratio;
    }

    static ZoomRange read(CameraCharacteristics info) {
        if (Build.VERSION.SDK_INT >= 30 && info.getAvailableCaptureRequestKeys()!=null && info.getAvailableCaptureRequestKeys().contains(CaptureRequest.CONTROL_ZOOM_RATIO)) {
            Range<Float> bounds = info.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE);
            if (bounds != null && bounds.contains(1f) && bounds.getLower() > 0)
                return new ZoomRange(bounds.getLower(), bounds.getUpper(), true);
        }
        Float max = info.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM);
        return new ZoomRange(1, max == null ? 1 : Math.max(1, max), false);
    }

    float clamp(float value) { return Math.max(min, Math.min(max, value)); }

    float step(float from, boolean inward) {
        if (inward) {
            for (float stop : STOPS) if (stop > from + .01f) return clamp(stop);
            return max;
        }
        for (int i = STOPS.length - 1; i >= 0; i--) if (STOPS[i] < from - .01f) return clamp(STOPS[i]);
        return min;
    }

    float[] presets() {
        float[] values = new float[STOPS.length + 2];
        int count = 0;
        values[count++] = min;
        for (float stop : STOPS) {
            if (stop > min + .001f && stop < max - .001f) values[count++] = stop;
        }
        if (max > min) values[count++] = max;
        return java.util.Arrays.copyOf(values, count);
    }

    static Rect crop(Rect sensor, float zoom) {
        int w = Math.max(1, Math.round(sensor.width() / zoom));
        int h = Math.max(1, Math.round(sensor.height() / zoom));
        int x = sensor.centerX() - w / 2, y = sensor.centerY() - h / 2;
        return new Rect(x, y, x + w, y + h);
    }

    void apply(CaptureRequest.Builder request, Rect sensor, float zoom) {
        if (ratio && Build.VERSION.SDK_INT >= 30) request.set(CaptureRequest.CONTROL_ZOOM_RATIO, clamp(zoom));
        else if (sensor != null) request.set(CaptureRequest.SCALER_CROP_REGION, crop(sensor, clamp(zoom)));
    }
}
