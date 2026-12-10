package kr.framenote.camera;

import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CaptureRequest;
import android.os.Handler;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.List;
import static android.hardware.camera2.CameraMetadata.*;

/** Prefer hardware tracking. Only AUTO-only lenses need scene detection and single-capture triggers. */
final class CameraAutofocus {
    static final int TEMPLATE_DEFAULT = -1;
    static final int SAMPLE_WIDTH = 32, SAMPLE_HEIGHT = 18;
    private int mode = TEMPLATE_DEFAULT;
    private long lastScan = -1;
    private float scanZoom = 1;
    private boolean retryUsed, hasScene, sceneChanged;
    private int changedSamples, baselineDetail, latestDetail;
    private final int[] previousRow = new int[24];
    private final int[] baseline = new int[12], latest = new int[12];

    static int choose(boolean video, boolean hasModeKey, boolean hasTriggerKey, int[] modes) {
        if (!hasModeKey || modes == null) return TEMPLATE_DEFAULT;
        int preferred = video ? CONTROL_AF_MODE_CONTINUOUS_VIDEO : CONTROL_AF_MODE_CONTINUOUS_PICTURE;
        int alternate = video ? CONTROL_AF_MODE_CONTINUOUS_PICTURE : CONTROL_AF_MODE_CONTINUOUS_VIDEO;
        boolean other = false, auto = false;
        for (int value : modes) {
            if (value == preferred) return preferred;
            other |= value == alternate;
            auto |= value == CONTROL_AF_MODE_AUTO;
        }
        if (other) return alternate;
        return auto && hasTriggerKey ? CONTROL_AF_MODE_AUTO : TEMPLATE_DEFAULT;
    }

    void readVideo(CameraCharacteristics info) {
        try {
            List<CaptureRequest.Key<?>> keys = info.getAvailableCaptureRequestKeys();
            reset(choose(true, keys != null && keys.contains(CaptureRequest.CONTROL_AF_MODE),
                    keys != null && keys.contains(CaptureRequest.CONTROL_AF_TRIGGER),
                    info.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES)));
        } catch (RuntimeException unavailable) {
            reset(TEMPLATE_DEFAULT);
        }
    }

    void reset(int newMode) {
        mode = newMode;
        newSession();
    }

    void newSession() {
        lastScan = -1;
        hasScene = sceneChanged = retryUsed = false;
        changedSamples = 0;
    }

    int mode() { return mode; }

    static CaptureRequest repeat(CameraCaptureSession session, CaptureRequest.Builder builder, int desired,
                                 CameraCaptureSession.CaptureCallback callback, Handler handler, Runnable useDefault)
            throws CameraAccessException {
        Integer template = null;
        boolean changed = false;
        if (desired != TEMPLATE_DEFAULT) {
            try {
                template = builder.get(CaptureRequest.CONTROL_AF_MODE);
                changed = template == null || template != desired;
                if (changed) builder.set(CaptureRequest.CONTROL_AF_MODE, desired);
            } catch (IllegalArgumentException | UnsupportedOperationException rejected) {
                useDefault.run();
                changed = false;
            }
        }
        CaptureRequest next = builder.build();
        try {
            session.setRepeatingRequest(next, callback, handler);
            return next;
        } catch (CameraAccessException | IllegalArgumentException | UnsupportedOperationException original) {
            if (!changed || (original instanceof CameraAccessException &&
                    ((CameraAccessException)original).getReason() != CameraAccessException.CAMERA_ERROR)) throw original;
            // Isolate a driver that advertises AF but rejects it in combination with the current stream.
            // A successful probe retains the full zoom, stabilization and exposure request.
            builder.set(CaptureRequest.CONTROL_AF_MODE, template);
            CaptureRequest fallback = builder.build();
            session.setRepeatingRequest(fallback, callback, handler);
            useDefault.run();
            return fallback;
        }
    }

    boolean needsScene() { return mode == CONTROL_AF_MODE_AUTO; }
    boolean previouslyTriggered() { return lastScan >= 0; }

    // Each meter is the same 32×18 image, supplied as raw RGBA by GL or ARGB from the direct preview.
    void sample(ByteBuffer rgba, int[] argb) {
        if (!needsScene()) return;
        int count = SAMPLE_WIDTH * SAMPLE_HEIGHT;
        if (argb == null ? rgba == null || rgba.limit() < count * 4 : argb.length < count) return;
        Arrays.fill(latest, 0);
        int detail = 0;
        for (int y = 3; y < 15; y++) {
            int previous = 0;
            for (int x = 4; x < 28; x++) {
                int p = y * SAMPLE_WIDTH + x;
                int r, g, b;
                if (argb != null) {
                    int rgb = argb[p];
                    r = (rgb >> 16) & 255; g = (rgb >> 8) & 255; b = rgb & 255;
                } else {
                    r = rgba.get(4*p) & 255; g = rgba.get(4*p+1) & 255; b = rgba.get(4*p+2) & 255;
                }
                int luma = (54*r + 183*g + 19*b) >> 8;
                latest[((y - 3) / 4) * 4 + (x - 4) / 6] += luma;
                if (x > 4) detail += Math.abs(luma - previous);
                if (y > 3) detail += Math.abs(luma - previousRow[x - 4]);
                previousRow[x - 4] = previous = luma;
            }
        }
        int sum = 0;
        for (int i = 0; i < latest.length; i++) { latest[i] /= 24; sum += latest[i]; }
        int mean = sum / latest.length, change = 0;
        // Compare relative contrast so a dimmer but equally sharp frame does not prompt a sweep.
        latestDetail = (detail * 128) / (540 * Math.max(32, mean));
        for (int i = 0; i < latest.length; i++) {
            latest[i] -= mean;
            change += Math.abs(latest[i] - baseline[i]);
        }
        // A uniform exposure adjustment or a one-frame flash must not restart a locked focus sweep.
        if (!hasScene) {
            rememberScene();
            hasScene = true;
        } else {
            // The first reference can be soft while the lens is travelling. Learn recovered detail
            // gradually while the subject stays in the same position.
            if (change < 10 * latest.length && latestDetail > baselineDetail)
                baselineDetail += (latestDetail - baselineDetail + 3) / 4;
            boolean detailLost = baselineDetail >= 16 && latestDetail * 2 < baselineDetail;
            changedSamples = (change >= 20 * latest.length || detailLost) ? Math.min(2, changedSamples + 1) : 0;
            sceneChanged = changedSamples >= 2;
        }
    }

    private void rememberScene() {
        System.arraycopy(latest, 0, baseline, 0, latest.length);
        baselineDetail = latestDetail;
        changedSamples = 0;
        sceneChanged = false;
    }

    boolean shouldScan(long now, float zoom, Integer state) {
        if (!needsScene()) return false;
        if (!previouslyTriggered()) return true;
        long elapsed = now - lastScan;
        boolean active = state != null && state == CONTROL_AF_STATE_ACTIVE_SCAN;
        if (elapsed < 1000 || (active && elapsed < 3000)) return false;
        if (sceneChanged || Math.abs(zoom - scanZoom) >= .08f * scanZoom) return true;
        return !retryUsed && elapsed >= 1800 && state != null
                && (state == CONTROL_AF_STATE_INACTIVE || state == CONTROL_AF_STATE_NOT_FOCUSED_LOCKED);
    }

    void scanned(long now, float zoom) {
        retryUsed = previouslyTriggered() && !sceneChanged && Math.abs(zoom - scanZoom) < .08f * scanZoom;
        lastScan = now;
        scanZoom = zoom;
        rememberScene();
    }
}
