package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;

public class FramingThresholdTest {
    static Guide.Pose portrait(float x, float eyeY) {
        float[][] points = new float[17][3];
        points[0] = new float[]{eyeY + .03f, x, .95f};
        points[1] = new float[]{eyeY, x - .04f, .95f};
        points[2] = new float[]{eyeY, x + .04f, .95f};
        points[5] = new float[]{.64f, x - .18f, .95f};
        points[6] = new float[]{.64f, x + .18f, .95f};
        return new Guide.Pose(points, true);
    }

    @Test public void rearPortraitAcceptsExactlyNinetyAndRejectsEightyNine() {
        Guide.Advice good = Guide.frame(0, portrait(.65f, .35f), 0, 0);
        assertEquals(90, good.framingPercent());
        assertTrue(good.ready);
        Guide.Advice outside = Guide.frame(0, portrait(.654f, .35f), 0, 0);
        assertEquals(89, outside.framingPercent());
        assertFalse(outside.ready);
    }

    @Test public void multipleSmallOffsetsShareOneAllowanceAndRequiredPoseStillMatters() {
        Guide.Advice combined = Selfie.frame(0, portrait(.65f, .496f), 0);
        assertEquals(91, combined.framingPercent());
        assertTrue(combined.ready);
        assertFalse(Selfie.frame(0, portrait(.65f, .51f), 0).ready);
        assertFalse(Selfie.frame(Selfie.FLOWER, portrait(.5f, .35f), 0).ready);
        assertFalse(Guide.frame(2, portrait(.5f, .35f), 0, 0).ready);
    }

    @Test public void foodAnglesIncludeNinetyAndNeedAValidMeasurement() {
        Food.Frame dish = new Food.Frame(Food.DIAGONAL);
        Guide.Advice good = dish.advice(62);
        assertTrue(good.ready);
        assertEquals(90, good.framingPercent());
        assertFalse(dish.advice(62.5f).ready);
        assertFalse(dish.advice(Float.NaN).ready);
    }
}
