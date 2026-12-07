package kr.framenote.camera;

import java.nio.ByteBuffer;
import org.junit.Test;
import static android.hardware.camera2.CameraMetadata.*;
import static org.junit.Assert.*;

public class VideoExposureFocusTest {
    @Test public void directPreviewExposureDoesNotRestartLockedFocus() {
        verifyExposureAndFocus(false);
    }

    @Test public void gradedPreviewExposureDoesNotRestartLockedFocus() {
        verifyExposureAndFocus(true);
    }

    private void verifyExposureAndFocus(boolean graded) {
        VideoExposure exposure = new VideoExposure(-6, 1f / 3);
        CameraAutofocus focus = new CameraAutofocus();
        focus.reset(CONTROL_AF_MODE_AUTO);
        int applied = 0;
        int previousRequest = 0;
        for (int frame = 0; frame < 48; frame++) {
            long nowMs = 250L * frame;
            boolean panned = frame >= 44;
            int[] argb = new int[32 * 18];
            ByteBuffer rgba = ByteBuffer.allocate(argb.length * 4);
            for (int i = 0; i < argb.length; i++) {
                boolean bright = panned ? i % 32 >= 20 : i % 32 < 12;
                double light = bright ? 0.94 + 0.45 * (i % 17) / 16.0 : 0.22 + 0.08 * (i % 11) / 10.0;
                double exposed = Math.min(1.0, light * Math.pow(2.0, applied / 3.0));
                int code = (int)Math.round((1.055 * Math.pow(exposed, 1 / 2.4) - 0.055) * 255.0);
                argb[i] = 0xff000000 | code << 16 | code << 8 | code;
                rgba.put((byte)code).put((byte)code).put((byte)code).put((byte)255);
            }
            rgba.flip();
            exposure.sensorResult(applied);
            int requested = graded ? exposure.sampleRgba(rgba, argb.length, nowMs) : exposure.sampleArgb(argb, nowMs);
            focus.sample(graded ? rgba : null, graded ? null : argb);
            boolean scan = focus.shouldScan(nowMs, 1f, CONTROL_AF_STATE_FOCUSED_LOCKED);
            if (frame == 0 || frame == 45) {
                assertTrue("Scan once initially and once after a sustained pan", scan);
                focus.scanned(nowMs, 1f);
            } else {
                assertFalse("Re-exposing a stationary scene restarted focus at frame " + frame, scan);
            }
            if (frame == 40) assertEquals("Exposure must really change during the locked interval", -2, requested);
            applied = previousRequest; // Simulate two frames of camera pipeline latency.
            previousRequest = requested;
        }
    }
}
