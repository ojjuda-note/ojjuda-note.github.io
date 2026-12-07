package kr.framenote.camera;

import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class HolidayTest {
    @Test public void hardwareExposureFlashFlickerAndMotionChangeWithoutUserAction() {
        CaptureRequest.Builder request=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        request.set(CaptureRequest.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON_AUTO_FLASH);
        Holiday.applyCameraModes(request,true,true,true);
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON),request.get(CaptureRequest.CONTROL_AE_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.FLASH_MODE_OFF),request.get(CaptureRequest.FLASH_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_ANTIBANDING_MODE_AUTO),request.get(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE));
        CaptureRequest.Builder limited=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        Holiday.applyCameraModes(limited,false,false,false);
        assertNull(limited.get(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE));
        assertEquals(80,Holiday.shutter(1,0,0,true));
        assertEquals(125,Holiday.shutter(3,0,0,true));
        assertTrue(Holiday.shutter(1,.10f,.1f,true)>=200);
        assertTrue(Holiday.shutter(1,0,1.2f,true)>=320);
    }

    @Test public void lightMeterProtectsBulbsAndMaintainsDarkFaceFloor(){
        Guide.Light l=new Guide.Light();l.face=.48f;l.hot=.06f;
        assertEquals(-1f/3,Holiday.exposure(l,true,0,1f/3),.001f);
        assertEquals(-2f/3,Holiday.exposure(l,true,-1f/3,1f/3),.001f);
        l.face=.18f;assertEquals(-.33f,Holiday.exposure(l,true,-.33f,.33f),.001f);
        l.hot=.005f;assertEquals(.33f,Holiday.exposure(l,true,0,.33f),.001f);
        l.hot=.015f;l.face=.42f;assertEquals(-.33f,Holiday.exposure(l,true,-.33f,.33f),.001f);
        l.holiday=true;
        assertEquals(Holiday.TONE,Photo.toneKey(0,l,0,true));
        assertNotEquals(Holiday.TONE,Photo.toneKey(2,l,Holiday.MODE,false));
    }
}
