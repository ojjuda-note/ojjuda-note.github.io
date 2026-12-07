package kr.framenote.camera;

import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CaptureResult;
import android.hardware.camera2.TotalCaptureResult;
import android.util.Range;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowCameraCharacteristics;
import org.robolectric.shadows.ShadowTotalCaptureResult;
import org.robolectric.util.ReflectionHelpers;
import static kr.framenote.camera.AdaptiveStillExposure.Mode.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30, shadows=ShutterTest.Characteristics.class)
public class AdaptiveStillExposureTest {
    private Vision.Result frame(long when) {
        Vision.Result r = new Vision.Result();
        r.frameTime = when;
        r.still = true;
        r.frameZoom = 1;
        r.light = new Guide.Light();
        r.light.samplesAvailable = true;
        r.p = new Guide.Pose(new float[17][3]);
        return r;
    }

    @Test public void supportedNeedsContinuousSceneAndSensorEvidence() {
        AdaptiveStillExposure motion = new AdaptiveStillExposure();
        for (int time = 100; time <= 2500; time += 600) motion.observe(frame(time), .025f);
        assertEquals(SUPPORTED, motion.mode(0, 0, .02f, 1, 2570));
        assertEquals(HANDHELD, motion.mode(1, 0, .02f, 1, 2570));
        assertEquals(HANDHELD, motion.mode(0, .1f, .02f, 1, 2570));
        assertEquals(HANDHELD, motion.mode(0, 0, .20f, 1, 2570));
        assertEquals(STANDARD, motion.mode(0, 0, -1f, 1, 2570));
        assertEquals(STANDARD, motion.mode(0, 0, .02f, 2f, 2570));
        assertEquals(STANDARD, motion.mode(0, 0, .02f, 1, 2490));
        assertEquals(STANDARD, motion.mode(0, 0, .02f, 1, 3500));
        motion.observe(frame(4000), 0);
        assertEquals(HANDHELD, motion.mode(0, 0, 0, 1, 4000));
        for (int t = 4500; t <= 6500; t += 500) motion.observe(frame(t), 0);
        assertEquals(SUPPORTED, motion.mode(0, 0, 0, 1, 6500));
        Vision.Result clipped = frame(6700);
        clipped.light.clipped = .07f;
        motion.observe(clipped, .02f);
        assertEquals(NATIVE, motion.mode(0, 0, .02f, 1, 6700));
        Vision.Result cut = frame(6900);
        cut.sceneCut = true;
        motion.observe(cut, .02f);
        assertEquals(HANDHELD, motion.mode(0, 0, .02f, 1, 7000));
        motion.clear();
        assertEquals(STANDARD, motion.mode(0, 0, .02f, 1, 7000));
    }

    @Test public void duskAndSupportedExposeEquallyWithDifferentTimeAndGain() {
        AdaptiveStillExposure.Plan walking = AdaptiveStillExposure.choose(HANDHELD, 60, 50_000_000, 100,
                100_000, 5_000_000_000L, 50, 6400, 1600, 0);
        assertEquals(12_500_000, walking.exposureNs);
        assertEquals(400, walking.iso);
        AdaptiveStillExposure.Plan steady = AdaptiveStillExposure.choose(SUPPORTED, 60, 50_000_000, 100,
                100_000, 5_000_000_000L, 50, 6400, 1600, 0);
        assertEquals(100_000_000, steady.exposureNs);
        assertEquals(50, steady.iso);
        assertNull(AdaptiveStillExposure.choose(HANDHELD, 80, 500_000, 100,
                100_000, 100_000_000, 50, 6400, 1600, 0));
        AdaptiveStillExposure.Plan dark = AdaptiveStillExposure.choose(HANDHELD, 250, 32_000_000, 2000,
                100_000, 5_000_000_000L, 50, 8000, 3200, 0);
        assertEquals(8_000_000, dark.exposureNs);
        assertEquals(8000, dark.iso);
    }

    @Test public void sensorsAndLightingMatrixPreserveExposureAndFlickerPhase() {
        int decisions = 0;
        for (AdaptiveStillExposure.Mode mode : new AdaptiveStillExposure.Mode[]{HANDHELD, SUPPORTED})
            for (int flicker : new int[]{0, 50, 60})
                for (int gain : new int[]{50, 100, 200, 400, 800, 1600, 3200, 6400})
                    for (int timeMs : new int[]{3, 8, 12, 20, 33, 50, 66, 100, 150})
                        for (int rate : new int[]{40, 125, 250}) {
                            long time = timeMs * 1_000_000L;
                            AdaptiveStillExposure.Plan plan = AdaptiveStillExposure.choose(mode, rate, time, gain,
                                    100_000, 160_000_000L, 50, 6400, 1600, flicker);
                            if (plan == null) continue;
                            decisions++;
                            assertTrue(plan.exposureNs <= 160_000_000 && plan.exposureNs >= 100_000);
                            assertTrue(plan.iso >= 50 && plan.iso <= 6400);
                            assertEquals(time * (double)gain, plan.exposureNs * (double)plan.iso, plan.exposureNs * .501);
                            if (mode == HANDHELD) assertTrue(plan.exposureNs < time && plan.iso > gain);
                            else assertTrue(plan.exposureNs > time && plan.iso < gain);
                            if (flicker > 0) {
                                double cycles = plan.exposureNs * 2d * flicker / 1_000_000_000;
                                assertEquals(Math.rint(cycles), cycles, .000001);
                            }
                        }
        assertTrue(decisions > 200);
    }

    @Test public void stillRequestCarriesMeteredGainAndKeepsNativeAeForFlashAndUnsettledReadings() {
        CameraCharacteristics c = ShadowCameraCharacteristics.newCameraCharacteristics();
        ShutterTest.Characteristics attrs = Shadow.extract(c);
        attrs.set(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES, new int[]{1});
        attrs.set(CameraCharacteristics.CONTROL_AE_AVAILABLE_MODES, new int[]{0, 1});
        attrs.set(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE, new Range<>(100_000L, 1_000_000_000L));
        attrs.set(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE, new Range<>(50, 6400));
        attrs.set(CameraCharacteristics.SENSOR_MAX_ANALOG_SENSITIVITY, 1600);
        attrs.set(CameraCharacteristics.SENSOR_INFO_MAX_FRAME_DURATION, 1_000_000_000L);
        CaptureExposure exposure = new CaptureExposure(c);
        TotalCaptureResult result = ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult data = Shadow.extract(result);
        data.set(CaptureResult.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON);
        data.set(CaptureResult.CONTROL_AE_STATE, CameraMetadata.CONTROL_AE_STATE_CONVERGED);
        data.set(CaptureResult.SENSOR_SENSITIVITY, 1600);
        data.set(CaptureResult.SENSOR_EXPOSURE_TIME, 50_000_000L);
        data.set(CaptureResult.SENSOR_FRAME_DURATION, 50_000_000L);
        exposure.meter(result, 1000);
        CaptureRequest.Builder builder = ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        builder.set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON);
        assertFalse(exposure.apply(builder, 80, 999, SUPPORTED));
        assertFalse(exposure.apply(builder, 80, 1700, SUPPORTED));
        assertFalse(exposure.apply(builder, 80, 1100, NATIVE));
        builder.set(CaptureRequest.FLASH_MODE, CameraMetadata.FLASH_MODE_TORCH);
        assertFalse(exposure.apply(builder, 80, 1100, SUPPORTED));
        builder.set(CaptureRequest.FLASH_MODE, CameraMetadata.FLASH_MODE_OFF);
        TotalCaptureResult searching = ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult searchingData = Shadow.extract(searching);
        searchingData.set(CaptureResult.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON);
        searchingData.set(CaptureResult.CONTROL_AE_STATE, CameraMetadata.CONTROL_AE_STATE_SEARCHING);
        exposure.meter(searching, 1050);
        assertFalse(exposure.apply(builder, 80, 1100, SUPPORTED));
        assertNull(builder.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        exposure.meter(result, 1080);
        assertTrue(exposure.apply(builder, 80, 1100, SUPPORTED));
        assertEquals(Long.valueOf(200_000_000), builder.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(400), builder.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_OFF), builder.get(CaptureRequest.CONTROL_AE_MODE));
    }
}
