package kr.framenote.camera;

import java.nio.ByteBuffer;
import org.junit.Test;
import static org.junit.Assert.*;

public class NightShowColorTest {
    private static final int PIXELS=32*18;

    // Night sky and shadow surround a building lit blue, violet and warm white.
    static ByteBuffer illumination(){
        ByteBuffer rgba=ByteBuffer.allocate(4*PIXELS);
        int[] colors={0x05070c,0x0b0d16,0x141424,0x08101a,0x384953,0x407aaf,0x927fb5,0x545da8,
                0x0d101c,0x090c11,0x227fac,0xcd83bc,0x8a92bf,0x6e5337,0xe6d7a9,0xf7f1eb};
        for(int i=0;i<PIXELS;i++){
            int c=colors[i%colors.length];
            rgba.put((byte)(c>>16)).put((byte)(c>>8)).put((byte)c).put((byte)255);
        }
        return rgba;
    }

    private static ByteBuffer monochrome(int r,int g,int b){
        ByteBuffer samples=ByteBuffer.allocate(PIXELS*4);
        for(int i=0;i<PIXELS;i++)samples.put((byte)r).put((byte)g).put((byte)b).put((byte)255);
        return samples;
    }

    private static float difference(float[] a,float[] b){
        float max=0;
        for(int i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));
        return max;
    }

    @Test public void explicitOffKeepsTheOrdinaryGradeAcrossNeutralAndColoredLighting(){
        VideoColor ordinary=new VideoColor(),disabled=new VideoColor();
        ByteBuffer[] scenes={monochrome(128,128,128),monochrome(134,128,122),illumination(),monochrome(22,22,22),monochrome(247,247,247)};
        for(int tick=0;tick<600;tick++){
            if(tick%8==0){
                ByteBuffer scene=scenes[(tick/24)%scenes.length];
                ordinary.measure(scene,PIXELS);disabled.measure(scene,PIXELS,false);
            }
            ordinary.advance(tick*33_333_333L);disabled.advance(tick*33_333_333L);
            assertArrayEquals(ordinary.current,disabled.current,0f);
        }
    }

    @Test public void onePositiveDecisionDoesNotChangeAnOrdinaryScene(){
        VideoColor ordinary=new VideoColor(),oneHit=new VideoColor();
        ByteBuffer scene=illumination();
        for(int tick=0;tick<200;tick++){
            if(tick%8==0){
                ordinary.measure(scene,PIXELS,false);
                oneHit.measure(scene,PIXELS,tick==64);
            }
            ordinary.advance(tick*33_333_333L);oneHit.advance(tick*33_333_333L);
            assertArrayEquals(ordinary.current,oneHit.current,.000001f);
        }
    }

    @Test public void aNewEncoderRendererKeepsThePreviewGradeAcrossItsTimestampReset(){
        VideoColor preview=new VideoColor();
        ByteBuffer scene=illumination();
        long step=33_333_333L,sourceTime=9_000_000_000L;
        for(int tick=0;tick<=180;tick++){
            if(tick%8==0)preview.measure(scene,PIXELS,true);
            preview.advance(sourceTime+tick*step);
        }
        sourceTime+=180*step;
        float[] previous=preview.current.clone();
        assertTrue(difference(previous,new float[previous.length])>.004f);
        // Swapping renderers can restart the SurfaceTexture clock at a much smaller timestamp.
        // A single changing meter decision on the last preview must also survive the swap.
        preview.measure(scene,PIXELS,false);
        VideoColor encoder=new VideoColor();
        encoder.inherit(preview);
        assertNotSame(preview.current,encoder.current);
        assertArrayEquals(previous,encoder.current,0f);
        encoder.advance(1L);
        assertArrayEquals("First encoded frame must match the last preview",previous,encoder.current,0f);
        for(int tick=1;tick<=120;tick++){
            if(tick%8==1){
                preview.measure(scene,PIXELS,false);encoder.measure(scene,PIXELS,false);
            }
            preview.advance(sourceTime+tick*step);
            encoder.advance(1L+tick*step);
            assertArrayEquals("History and target must continue to blend",preview.current,encoder.current,0f);
        }
        assertTrue("New timestamps must drive the grade away from its old target",difference(previous,encoder.current)>.003f);
    }

    @Test public void aConfirmedNightShowEntersAndLeavesSmoothlyAtDifferentFrameRates(){
        ByteBuffer scene=illumination();
        float[] reference=null;
        for(int fps:new int[]{24,30,60}){
            VideoColor ordinary=new VideoColor(),night=new VideoColor();
            float[] settled=null;
            long nextSample=0;
            for(int tick=0;tick<=16*fps;tick++){
                long now=tick*1_000_000_000L/fps;
                if(now>=nextSample){
                    night.measure(scene,PIXELS,now>=2_000_000_000L&&now<9_000_000_000L);
                    ordinary.measure(scene,PIXELS,false);
                    nextSample+=VideoColor.SAMPLE_NS;
                }
                float[] before=night.current.clone();
                night.advance(now);ordinary.advance(now);
                assertTrue("A single frame visibly changed grade",difference(before,night.current)<.009f);
                for(float coefficient:night.current)assertTrue(Float.isFinite(coefficient));
                if(tick==8*fps){
                    settled=night.current.clone();
                    float effect=difference(settled,ordinary.current);
                    assertTrue("The reference grade should be visible",effect>.003f);
                    assertTrue("The reference grade should be restrained",effect<.16f);
                }
            }
            assertArrayEquals("Turn-off should return to ordinary color",ordinary.current,night.current,.0015f);
            if(reference!=null)assertArrayEquals("Frame-rate independent grade",reference,settled,.0015f);
            reference=settled;
        }
    }
}
