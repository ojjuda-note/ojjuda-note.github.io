package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;
import static android.hardware.camera2.CameraMetadata.*;

public class VideoStabilizationTest {
    private final int[] eis={CONTROL_VIDEO_STABILIZATION_MODE_OFF, CONTROL_VIDEO_STABILIZATION_MODE_ON,
            CONTROL_VIDEO_STABILIZATION_MODE_PREVIEW_STABILIZATION};
    private final int[] ois={LENS_OPTICAL_STABILIZATION_MODE_OFF,LENS_OPTICAL_STABILIZATION_MODE_ON};
    private VideoStabilization policy(int api,boolean direct,boolean enabled,int width,int fps) {
        return new VideoStabilization(new VideoStabilization.Capabilities(api,true,eis,true,ois),enabled,direct,width,1080,fps);
    }
    @Test public void gpuPreviewAndMoviePreferPreviewModeThenOpticalThenStandard() {
        VideoStabilization s=policy(33,false,true,1920,30);
        assertEquals(VideoStabilization.Mode.PREVIEW,s.mode());
        assertEquals((Integer)CONTROL_VIDEO_STABILIZATION_MODE_PREVIEW_STABILIZATION,s.videoSetting());
        assertEquals((Integer)LENS_OPTICAL_STABILIZATION_MODE_OFF,s.opticalSetting());
        assertTrue(s.next());assertEquals(VideoStabilization.Mode.OPTICAL,s.mode());
        assertEquals((Integer)CONTROL_VIDEO_STABILIZATION_MODE_OFF,s.videoSetting());
        assertEquals((Integer)LENS_OPTICAL_STABILIZATION_MODE_ON,s.opticalSetting());
        assertTrue(s.next());assertEquals(VideoStabilization.Mode.ELECTRONIC,s.mode());
        assertEquals((Integer)LENS_OPTICAL_STABILIZATION_MODE_OFF,s.opticalSetting());
    }
    @Test public void directRecorderPrefersStandardWhenPreviewUnsupported() {
        for(VideoStabilization s:new VideoStabilization[]{policy(32,true,true,1920,30),
                policy(33,true,true,2560,30),policy(33,true,true,1920,60)}) {
            assertEquals(VideoStabilization.Mode.ELECTRONIC,s.mode());
            assertTrue(s.next());assertEquals(VideoStabilization.Mode.OPTICAL,s.mode());
        }
        assertEquals(VideoStabilization.Mode.OPTICAL,policy(32,false,true,1920,30).mode());
    }
    @Test public void unknownKeysAndOffAreNeverSubmittedAsUnsupportedModes() {
        VideoStabilization s=new VideoStabilization(new VideoStabilization.Capabilities(36,false,eis,false,ois),
                true,true,1920,1080,30);
        assertFalse(s.supported);assertNull(s.videoSetting());assertNull(s.opticalSetting());
        assertEquals(VideoStabilization.Status.UNAVAILABLE,s.status());
        VideoStabilization disabled=policy(33,false,false,1920,30);
        assertTrue(disabled.supported);assertEquals(VideoStabilization.Status.OFF,disabled.status());
        assertEquals((Integer)CONTROL_VIDEO_STABILIZATION_MODE_OFF,disabled.videoSetting());
        assertEquals((Integer)LENS_OPTICAL_STABILIZATION_MODE_OFF,disabled.opticalSetting());
        disabled.observe(1,0,0);assertEquals(VideoStabilization.Status.UNCONFIRMED,disabled.status());
        disabled.observe(0,0,100);assertEquals(VideoStabilization.Status.OFF,disabled.status());
    }
    @Test public void delayedAndMissingResultsDoNotShowAnActiveModeOrCycleImmediately() {
        VideoStabilization s=policy(33,true,true,1920,30);
        for(int frame=0;frame<35;frame++) assertFalse(s.observe(0,0,frame*33L));
        assertEquals(VideoStabilization.Status.CHECKING,s.status());
        assertFalse(s.observe(null,0,1180));
        assertEquals(VideoStabilization.Status.UNCONFIRMED,s.status());
        assertFalse(s.observe(2,0,1210));assertEquals(VideoStabilization.Status.ELECTRONIC,s.status());
        assertFalse(s.observe(0,0,1240));assertEquals(VideoStabilization.Status.CHECKING,s.status());
        assertFalse(s.observe(2,0,1270));assertEquals(VideoStabilization.Status.ELECTRONIC,s.status());
    }
    @Test public void sustainedOffMayFallbackAndCanOnlyConfirmActualOpticalMetadata() {
        VideoStabilization s=policy(32,false,true,1920,30);
        for(int n=0;n<12;n++) assertFalse(s.observe(1,0,n*100L));
        assertTrue(s.observe(1,0,1200));
        assertFalse(s.observe(0,1,1230));assertEquals(VideoStabilization.Status.OPTICAL,s.status());
        assertTrue(s.next());assertEquals(VideoStabilization.Mode.ELECTRONIC,s.mode());
        assertTrue(s.next());assertEquals(VideoStabilization.Status.UNAVAILABLE,s.status());
        assertTrue(s.next());assertNull(s.videoSetting());assertNull(s.opticalSetting());
        assertFalse(s.next());
    }
}
