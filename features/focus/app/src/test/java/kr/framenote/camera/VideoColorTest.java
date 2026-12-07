package kr.framenote.camera;

import java.nio.ByteBuffer;
import org.junit.Test;
import static org.junit.Assert.*;

public class VideoColorTest {
    private static ByteBuffer patch(int r, int g, int b) {
        ByteBuffer p=ByteBuffer.allocate(4);
        p.put(new byte[]{(byte)r,(byte)g,(byte)b,-1});
        return p;
    }
    private static VideoColor settle(ByteBuffer image, int fps) {
        VideoColor color=new VideoColor();
        color.measure(image,image.capacity()/4);
        for (int i=0;i<=4*fps;i++) color.advance(1_000_000_000L+i*1_000_000_000L/fps);
        return color;
    }

    @Test public void darkNeutralRetainsHueAndLiftsShadowsGently() {
        float[] c=settle(patch(55,55,55),30).current;
        assertEquals(0,c[0],0); assertEquals(0,c[1],0);
        assertTrue(c[2]>.015f && c[2]<=.024f);
    }
    @Test public void slightWarmCastReceivesSmallOpposingCorrection() {
        float[] c=settle(patch(134,128,122),30).current;
        assertTrue(c[0]<-.001 && c[1]>.001);
        assertTrue(Math.abs(c[0])<.023 && Math.abs(c[1])<.023);
    }
    @Test public void saturatedDecorAndSkinDoNotSetWhiteBalance() {
        for (int[] p : new int[][]{{240,82,15},{170,105,75},{42,123,80},{61,37,29}}) {
            float[] c=settle(patch(p[0],p[1],p[2]),30).current;
            assertEquals(0,c[0],0); assertEquals(0,c[1],0);
        }
    }
    @Test public void shadeToBrightLightChangesProgressivelyEvenAfterPause() {
        VideoColor c=settle(patch(55,55,55),30);
        float before=c.current[2];
        c.measure(patch(255,255,255),1);
        c.measure(patch(255,255,255),1);
        c.advance(15_000_000_000L);
        assertTrue(c.current[2]<before && c.current[2]>.85f*before);
        assertTrue(c.current[3]>0 && c.current[3]<.002f);
    }
    @Test public void oneFlashDoesNotMoveTheGradeAndSustainedLightDoes() {
        VideoColor color = new VideoColor();
        VideoColor control = new VideoColor();
        ByteBuffer warm = patch(134,128,122);
        for (int frame=0; frame<=90; frame++) {
            long now = 1_000_000_000L + frame*VideoColor.SAMPLE_NS/8;
            if (frame%8 == 0) {
                boolean flash = frame==32;
                boolean brightScene = frame>=56;
                color.measure(flash || brightScene ? patch(248,248,248) : warm,1);
                control.measure(warm,1);
            }
            float redBefore = color.current[0];
            color.advance(now);
            control.advance(now);
            if (frame<64) assertArrayEquals(control.current,color.current,.000001f);
            if (frame>=64) {
                assertTrue(color.current[0] >= redBefore);
                assertTrue(color.current[0] - redBefore < .001f);
            }
        }
        assertTrue(color.current[3] > .006f);
        assertTrue(Math.abs(color.current[0]) < .7f*Math.abs(control.current[0]));
    }

    @Test public void dimForegroundAndBrightWindowAreGradedIndependently() {
        ByteBuffer image = ByteBuffer.allocate(8);
        image.put(patch(58,58,58).array());
        image.put(patch(227,227,227).array());
        VideoColor color = new VideoColor();
        color.measure(image,2);
        for (int frame=0; frame<=120; frame++) color.advance(1L+frame*33_333_333L);
        assertTrue(color.current[2] > .025f);
        assertTrue(color.current[3] > .014f);
        assertEquals(0,color.current[VideoColor.SATURATION],0);
    }

    @Test public void ordinaryLightGentlyBoostsMutedColorsAndTamesVividOnes() {
        assertTrue(settle(patch(99,131,115),30).current[VideoColor.SATURATION] > .02f);
        ByteBuffer mixed = ByteBuffer.allocate(8);
        mixed.put(patch(67,188,222).array());
        mixed.put(patch(219,85,70).array());
        assertTrue(settle(mixed,30).current[VideoColor.SATURATION] < -.035f);
        assertEquals(0,settle(patch(11,26,43),30).current[VideoColor.SATURATION],0);
    }

    @Test public void coloredStageLightAndWarmSunsetKeepTheirHueAndStrength() {
        for (int[] rgb : new int[][]{{33,92,237},{228,140,61},{215,77,144}}) {
            float[] grade = settle(patch(rgb[0],rgb[1],rgb[2]),30).current;
            assertEquals(0,grade[0],0);
            assertEquals(0,grade[1],0);
            assertTrue(Math.abs(grade[VideoColor.SATURATION]) <= .012f);
        }
    }

    @Test public void skinHeavyFramesDoNotInheritAColorCastFromTheSubject() {
        ByteBuffer image = ByteBuffer.allocate(16);
        image.put(patch(188,137,106).array());
        image.put(patch(171,119,89).array());
        image.put(patch(142,93,69).array());
        image.put(patch(136,136,136).array());
        float[] grade = settle(image,30).current;
        assertEquals(0,grade[0],0);
        assertEquals(0,grade[1],0);
        assertTrue(Math.abs(grade[VideoColor.SATURATION]) <= .012f);
    }

    @Test public void sourceCroppingKeepsTheSameCenteredFrameForSamplingPreviewAndMovie() {
        float[] texture = {1,0,0,0,0,-1,0,0,0,0,1,0,0,1,0,1};
        float[] crop = new float[4];
        VideoColorRenderer.cameraCrop(texture,16f/9,16f/9,crop);
        assertArrayEquals(new float[]{0,1,1,-1},crop,.00001f);
        VideoColorRenderer.cameraCrop(texture,4f/3,16f/9,crop);
        assertArrayEquals(new float[]{0,.875f,1,-.75f},crop,.00001f);
        VideoColorRenderer.cameraCrop(texture,16f/9,4f/3,crop);
        assertArrayEquals(new float[]{.125f,1,.75f,-1},crop,.00001f);
    }

    @Test public void adaptationIsConsistentAtDifferentFrameRates() {
        assertArrayEquals(settle(patch(80,84,88),15).current,settle(patch(80,84,88),30).current,.00001f);
    }
}
