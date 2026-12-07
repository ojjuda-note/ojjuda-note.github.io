package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.Arrays;
import java.nio.ByteBuffer;

public class VideoExposureTest {
    private int[] lamp(int level,int width,int height,int background) {
        int[] image=new int[32*18];Arrays.fill(image,background);
        int gray=level*0x010101;
        for(int y=(18-height)/2; y<(18-height)/2+height; y++)
            for(int x=(32-width)/2; x<(32-width)/2+width; x++) image[32*y+x]=gray;
        return image;
    }
    private int feed(VideoExposure e,int[] frame,int from,int to) {
        for(int t=from;t<=to;t+=250) {
            e.sensorResult(e.value());
            e.sampleArgb(frame,t);
        }
        return e.value();
    }
    @Test public void smallSpecularUniformWhiteAndOneFlashLeaveExposureAlone() {
        VideoExposure e=new VideoExposure(-6,1f/3);
        assertEquals(0,feed(e,lamp(246,3,3,0x373737),0,3000));
        assertEquals(0,e.sampleArgb(lamp(249,19,12,0x424242),3250));
        assertEquals(0,feed(e,lamp(180,9,8,0x373737),3500,4500));
        assertEquals(0,feed(e,lamp(246,32,18,0xf6f6f6),4750,8000));
    }
    @Test public void recoveredModestFixtureAgainstDarkCeilingHoldsThenReturnsWithoutPumping() {
        VideoExposure e=new VideoExposure(-6,1f/3);
        int[] fixture=lamp(246,5,4,0x282828), recovered=lamp(220,5,4,0x242424);
        assertEquals(-1,feed(e,fixture,0,500));
        for(int t=750;t<=6500;t+=250) {
            e.sensorResult(-1);
            assertEquals(-1,e.sampleArgb(recovered,t));
        }
        assertEquals(0,feed(e,lamp(244,3,3,0x7c7c7c),6750,8500));
    }
    @Test public void sustainedDominantSourceNeedsConfirmedSmallStepsAndRespectsLensRange() {
        int[] frame=lamp(250,18,10,0x454545);
        VideoExposure e=new VideoExposure(-6,1f/3);
        e.sensorResult(0);
        for(int t=0;t<=4000;t+=250) e.sampleArgb(frame,t);
        assertEquals(-1,e.value());
        assertEquals(-3,feed(e,frame,4250,8500));
        assertEquals(-1,feed(new VideoExposure(-1,1f/3),frame,0,6500));
        assertEquals(0,feed(new VideoExposure(-8,1f),frame,0,6500));
    }
    @Test public void darkWarmForegroundKeepsItsExposureEvenWithAWhiteCentralWindow() {
        VideoExposure e=new VideoExposure(-6,1f/3);
        assertEquals(0,feed(e,lamp(248,8,7,0x473025),0,4500));
        assertEquals(0,feed(e,lamp(248,8,7,0x291c17),4750,8500));
    }
    @Test public void uniformlyClippedStartCanProbeAndHoldRecoveredWhitesWithoutCycling() {
        VideoExposure e=new VideoExposure(-6,1f/3);
        assertEquals(-1,feed(e,lamp(255,32,18,0xffffff),0,500));
        for(int t=750;t<=7500;t+=250) {
            e.sensorResult(-1);
            assertEquals(-1,e.sampleArgb(lamp(228,32,18,0xe4e4e4),t));
        }
        assertEquals(0,feed(e,lamp(110,32,18,0x6e6e6e),7750,10000));
        assertEquals(0,feed(e,lamp(242,32,18,0xf2f2f2),10250,13500));
    }
    @Test public void persistingCentralFixtureCanUseDeeperBiasAtModerateZoom() {
        VideoExposure e=new VideoExposure(-6,1f/3);
        assertEquals(-3,feed(e,lamp(252,9,9,0x777777),0,6500));
        assertEquals(-3,feed(e,lamp(218,9,9,0x696969),6750,11000));
    }

    @Test public void bothCameraPathsProduceTheSameStepsWithoutChangingInputBuffers() {
        VideoExposure direct=new VideoExposure(-6,1f/3),gpu=new VideoExposure(-6,1f/3);
        int[] frame=lamp(248,14,9,0x777777);
        ByteBuffer rgba=ByteBuffer.allocate(frame.length*4);
        for(int c:frame) rgba.put((byte)(c>>16)).put((byte)(c>>8)).put((byte)c).put((byte)255);
        for(int t=0;t<=4500;t+=250) {
            direct.sensorResult(direct.value());gpu.sensorResult(gpu.value());
            assertEquals(direct.sampleArgb(frame,t),gpu.sampleRgba(rgba,frame.length,t));
        }
        assertEquals(rgba.capacity(),rgba.position());
    }
}
