package kr.framenote.camera;

import org.junit.Test;
import static android.hardware.camera2.CameraMetadata.*;
import static org.junit.Assert.*;

public class CameraAutofocusTest {
    @Test public void selectsTheBestSupportedTrackingModeForEachCameraUse(){
        int[] all={CONTROL_AF_MODE_OFF,CONTROL_AF_MODE_AUTO,CONTROL_AF_MODE_CONTINUOUS_PICTURE,CONTROL_AF_MODE_CONTINUOUS_VIDEO};
        assertEquals(CONTROL_AF_MODE_CONTINUOUS_VIDEO, CameraAutofocus.choose(true,true,true,all));
        assertEquals(CONTROL_AF_MODE_CONTINUOUS_PICTURE, CameraAutofocus.choose(false,true,true,all));
        assertEquals(CONTROL_AF_MODE_CONTINUOUS_VIDEO,CameraAutofocus.choose(false,true,false,new int[]{CONTROL_AF_MODE_CONTINUOUS_VIDEO}));
        assertEquals(CONTROL_AF_MODE_CONTINUOUS_PICTURE,CameraAutofocus.choose(true,true,false,new int[]{CONTROL_AF_MODE_CONTINUOUS_PICTURE}));
        for (boolean video : new boolean[]{true,false}) {
            assertEquals(CONTROL_AF_MODE_AUTO, CameraAutofocus.choose(video,true,true,new int[]{CONTROL_AF_MODE_AUTO}));
            assertEquals(CameraAutofocus.TEMPLATE_DEFAULT, CameraAutofocus.choose(video,true,false,new int[]{CONTROL_AF_MODE_AUTO}));
            assertEquals(CameraAutofocus.TEMPLATE_DEFAULT, CameraAutofocus.choose(video,false,true,all));
            assertEquals(CameraAutofocus.TEMPLATE_DEFAULT, CameraAutofocus.choose(video,true,true,new int[]{CONTROL_AF_MODE_OFF}));
        }
    }

    @Test public void autoOnlyLensReacquiresAfterZoomOrLockLossAndNeverContinuouslyHunts(){
        CameraAutofocus f=new CameraAutofocus();
        for (int mode:new int[]{CONTROL_AF_MODE_CONTINUOUS_PICTURE,CONTROL_AF_MODE_CONTINUOUS_VIDEO,CameraAutofocus.TEMPLATE_DEFAULT}) {
            f.reset(mode);assertFalse(f.shouldScan(0,1,null));assertFalse(f.needsScene());
        }
        f.reset(CONTROL_AF_MODE_AUTO);
        assertTrue(f.shouldScan(0,1,null));f.scanned(0,1);
        assertFalse(f.shouldScan(5000,1,null));assertFalse(f.shouldScan(6000,1,CONTROL_AF_STATE_FOCUSED_LOCKED));
        assertTrue(f.shouldScan(6200,1.5f,CONTROL_AF_STATE_FOCUSED_LOCKED));f.scanned(6200,1.5f);
        assertFalse(f.shouldScan(7000,1.5f,CONTROL_AF_STATE_NOT_FOCUSED_LOCKED));
        assertTrue(f.shouldScan(8100,1.5f,CONTROL_AF_STATE_NOT_FOCUSED_LOCKED));f.scanned(8100,1.5f);
        assertFalse(f.shouldScan(30000,1.5f,CONTROL_AF_STATE_NOT_FOCUSED_LOCKED));
        f.newSession();assertTrue(f.shouldScan(30100,1.5f,null));
    }

    @Test public void newSoftSubjectInSameFramingNeedsTwoSamples(){
        int[] textured=new int[32*18], blurred=new int[32*18];
        for(int i=0;i<textured.length;i++) {
            int value=((i%32+i/32)%2==0)?175:75;
            textured[i]=0xff000000|value*0x010101;
            blurred[i]=0xff7d7d7d;
        }
        CameraAutofocus f=new CameraAutofocus();f.reset(CONTROL_AF_MODE_AUTO);
        f.sample(null,textured);f.scanned(0,1);
        f.sample(null,blurred);assertFalse(f.shouldScan(2000,1,CONTROL_AF_STATE_FOCUSED_LOCKED));
        f.sample(null,textured);assertFalse(f.shouldScan(2250,1,CONTROL_AF_STATE_FOCUSED_LOCKED));
        f.sample(null,blurred);f.sample(null,blurred);
        assertTrue(f.shouldScan(2750,1,CONTROL_AF_STATE_FOCUSED_LOCKED));
    }
}
