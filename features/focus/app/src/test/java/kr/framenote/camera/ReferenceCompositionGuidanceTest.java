package kr.framenote.camera;

import android.graphics.Path;
import androidx.core.graphics.PathParser;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30)
public class ReferenceCompositionGuidanceTest {
    private static Vision.Result scene(int type) {
        Vision.Result result = new Vision.Result();
        result.light = new Guide.Light();
        result.light.mean = result.light.face = .55f;
        boolean portrait = type >= 36 && type < 56;
        result.p = portrait ? FramingThresholdTest.portrait(.5f, .4f)
                : new Guide.Pose(new float[17][3]);
        result.advice = Guide.frame(0, result.p, 0, 0);
        result.landscapeMode = type;
        result.scenic = !portrait;
        result.frameZoom = 1;
        result.still = true;
        return result;
    }

    @Test public void allFourChartsReachTheCameraOverlayAndTipsInAutomaticMode() {
        assertEquals(72, LandscapeComposition.MODES.length);
        try (ActivityController<MainActivity> activity = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity camera = activity.get();
            for (int id = 0; id < LandscapeComposition.MODES.length; id++) {
                LandscapeComposition guide = LandscapeComposition.MODES[id];
                Vision.Result frame = scene(id);
                frame.landscapeFlipped = id % 2 == 1;
                camera.apply(frame);
                assertEquals("Guide " + id, id, camera.grid.landscapeMode);
                assertEquals(guide.tip, camera.hint.getText().toString());
                assertTrue(camera.mode.getText().toString().contains(guide.label));
                assertFalse("Unconfirmed guide must not trigger shutter",frame.advice.ready);
                Path path = PathParser.createPathFromPathData(guide.path(false));
                assertNotNull(path);
                assertFalse("Empty guide " + id, path.isEmpty());
            }
            Vision.Result unknown = scene(-1);
            camera.apply(unknown);
            assertEquals(-1,camera.grid.landscapeMode);
            camera.chooseLook(CameraFilter.DAYLIGHT.key);
            camera.apply(scene(0));
            assertEquals(-1,camera.grid.landscapeMode);
        }
    }

    @Test public void aSingleFrameCannotSwitchTheGuideOrPreserveShutterReadiness() {
        LandscapeComposition.Tracker tracker = new LandscapeComposition.Tracker();
        tracker.observe(2, false, 1000); 
        tracker.observe(2, false, 1000);
        assertEquals(-1,tracker.active);
        tracker.observe(2, false, 1500);
        assertEquals(2,tracker.active);
        assertTrue(tracker.verified(1500));
        tracker.observe(56, false, 2000);
        assertEquals(2,tracker.active);
        assertFalse(tracker.verified(2000));
        tracker.observe(56, false, 2500);
        assertEquals(56,tracker.active);
        assertFalse(tracker.verified(5000));
        tracker.observe(-1, false, 5600);
        assertEquals(-1,tracker.active);
        tracker.observe(71, false, 6100);
        tracker.reset();
        tracker.observe(71, false, 6600);
        assertEquals(-1,tracker.active);
    }
}
