package kr.framenote.camera;

import org.junit.Test;
import java.nio.ByteBuffer;
import java.util.Arrays;
import static org.junit.Assert.*;

public class VideoExposureRampTest {
    private final int[] window = window();
    private final int[] indoor = new int[32*18];

    private static int[] window(){
        int[] frame = new int[32*18];
        Arrays.fill(frame,0x797979);
        for(int y=3;y<15;y++)for(int x=8;x<24;x++)frame[32*y+x]=0xfafafa;
        return frame;
    }

    private static ByteBuffer rgba(int[] image){
        ByteBuffer bytes=ByteBuffer.allocate(4*image.length);
        for(int pixel:image)bytes.put((byte)(pixel>>16)).put((byte)(pixel>>8)).put((byte)pixel).put((byte)255);
        return bytes;
    }

    @Test public void nativeDarkeningAvoidsExtraStepsInBothPathsAndPersistentClippingStillRecovers(){
        VideoExposure direct=new VideoExposure(-6,1f/3), gpu=new VideoExposure(-6,1f/3);
        VideoExposure withoutSensorReadings=new VideoExposure(-6,1f/3);
        ByteBuffer texture=rgba(window);
        long nanos=32_000_000L;
        for(int t=0;t<=3000;t+=250){
            if(t<=1500)nanos=Math.round(nanos*.83);
            for(VideoExposure exposure:new VideoExposure[]{direct,gpu}){
                exposure.sensorResult(exposure.value());
                exposure.sensorExposure(nanos,100,2f,100,t);
            }
            int requested=direct.sampleArgb(window,t);
            assertEquals(requested,gpu.sampleRgba(texture,window.length,t));
            if(t<=2000)assertEquals("double darkening during camera ramp",0,requested);
            withoutSensorReadings.sensorResult(withoutSensorReadings.value());
            withoutSensorReadings.sampleArgb(window,t);
            if(t==1500)assertEquals("pixel-only control must exercise the overshoot",-2,withoutSensorReadings.value());
            if(t==2250)assertEquals("meter must recover a persistent bright window",-1,requested);
        }
    }

    @Test public void returningIndoorsLetsNativeBrighteningSettleThenReleasesTheBias(){
        VideoExposure exposure=new VideoExposure(-6,1f/3);
        for(int t=0;t<=500;t+=250){
            exposure.sensorResult(exposure.value());
            exposure.sensorExposure(4_000_000L,100,null,null,t);
            exposure.sampleArgb(window,t);
        }
        assertEquals(-1,exposure.value());
        int iso=100;
        for(int t=750;t<=4000;t+=250){
            if(t<=2250)iso=Math.round(iso*1.25f);
            exposure.sensorResult(exposure.value());
            exposure.sensorExposure(4_000_000L,iso,null,null,t);
            int requested=exposure.sampleArgb(indoor,t);
            if(t<=3250)assertEquals("double brightening during camera ramp",-1,requested);
        }
        assertEquals(0,exposure.value());
    }

    @Test public void equivalentShutterIsoApertureAndDigitalGainKeepMeterResponsive(){
        VideoExposure exposure=new VideoExposure(-6,1f/3);
        for(int t=0;t<=1000;t+=250){
            boolean other=t%500!=0;
            exposure.sensorResult(exposure.value());
            exposure.sensorExposure(other?8_000_000L:4_000_000L,other?400:100,other?4f:2f,other?100:200,t);
            exposure.sampleArgb(window,t);
            if(t==500)assertEquals(-1,exposure.value());
        }
    }

    @Test public void alternatingSensorReadingsUnderPulsedLightCannotSuppressHighlightRecovery(){
        VideoExposure exposure=new VideoExposure(-6,1f/3);
        for(int t=0;t<=1000;t+=250){
            exposure.sensorResult(exposure.value());
            exposure.sensorExposure(4_000_000L,t%500==0?112:88,null,null,t);
            exposure.sampleArgb(window,t);
            if(t==500)assertEquals(-1,exposure.value());
        }
    }

    @Test public void droppedMetadataAndNewSessionsDoNotLeaveAStaleExposureRamp(){
        VideoExposure exposure=new VideoExposure(-6,1f/3);
        exposure.sensorExposure(20_000_000L,800,2f,100,0);
        exposure.sampleArgb(window,0);
        exposure.sensorExposure(10_000_000L,800,2f,100,250);
        exposure.sampleArgb(window,250);
        exposure.newSession();
        for(int t=500;t<=1000;t+=250){
            exposure.sensorExposure(null,null,null,null,t);
            exposure.sampleArgb(window,t);
        }
        assertEquals(-1,exposure.value());
        assertEquals(-1,exposure.sampleRgba(ByteBuffer.allocate(4),32*18,1250));
        assertEquals(-1,exposure.sampleRgba(null,32*18,1500));
    }
}
