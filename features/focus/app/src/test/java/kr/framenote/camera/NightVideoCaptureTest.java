package kr.framenote.camera;

import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CaptureResult;
import android.hardware.camera2.TotalCaptureResult;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Range;
import android.util.Size;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowTotalCaptureResult;
import org.robolectric.shadows.ShadowCameraCharacteristics;
import static android.hardware.camera2.CameraMetadata.*;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import static org.robolectric.util.ReflectionHelpers.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,shadows=NightVideoCaptureTest.RequestBuilder.class)
public class NightVideoCaptureTest {
    @Implements(CaptureRequest.Builder.class)
    public static class RequestBuilder {
        private final java.util.Map<CaptureRequest.Key<?>,Object> values=new java.util.HashMap<>();
        @Implementation protected <T> void set(CaptureRequest.Key<T> key,T value){values.put(key,value);}
        @Implementation @SuppressWarnings("unchecked")
        protected <T> T get(CaptureRequest.Key<T> key){return (T)values.get(key);}
    }

    @Test public void shutterMovesTowardsOneSixtiethOnlyAtUsableIso(){
        Range<Integer> sensor=new Range<>(100,6400);
        long target=NightVideoControls.SHUTTER;
        for(long start:new long[]{8_333_333L,33_333_333L}){
            Long previous=null;
            for(int i=0;i<7;i++){
                long from=previous==null?start:previous;
                previous=NightVideoControls.meteredShutter(start,400,sensor,previous);
                assertNotNull(previous);
                assertTrue(Math.abs(previous-target)<=Math.abs(from-target));
                assertTrue(previous>=from*.79&&previous<=from*1.26);
            }
            assertEquals(Long.valueOf(target),previous);
        }
        assertNull(NightVideoControls.meteredShutter(1_000_000L,100,sensor,null));
        assertNull(NightVideoControls.meteredShutter(33_333_333L,3200,sensor,null));
        assertNull(NightVideoControls.meteredShutter(20_000_000L,null,sensor,null));
        assertNull(NightVideoControls.meteredShutter(80_000_000L,100,sensor,null));
        assertEquals(4875,NightVideoControls.step(4750,5000));
        assertEquals(5000,NightVideoControls.step(5070,5000));
    }

    @Test public void manualFocusNeedsFreshSettledDistanceAndReleasesForNextScene(){
        NightVideoControls c=new NightVideoControls();
        setField(c,"focusSupported",true);setField(c,"closest",4f);
        TotalCaptureResult r=ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult meta=Shadow.extract(r);
        meta.set(CaptureResult.CONTROL_AF_STATE,CONTROL_AF_STATE_PASSIVE_FOCUSED);
        meta.set(CaptureResult.LENS_FOCUS_DISTANCE,.43f);
        meta.set(CaptureResult.LENS_STATE,LENS_STATE_MOVING);
        c.observe(r,1000);c.observe(r,1350);c.update(true,1350,30);
        assertFalse(c.fixedFocus());
        r=ShadowTotalCaptureResult.newTotalCaptureResult();meta=Shadow.extract(r);
        meta.set(CaptureResult.CONTROL_AF_STATE,CONTROL_AF_STATE_PASSIVE_FOCUSED);
        meta.set(CaptureResult.LENS_FOCUS_DISTANCE,.43f);
        meta.set(CaptureResult.LENS_STATE,LENS_STATE_STATIONARY);
        c.observe(r,1500);c.observe(r,1700);assertFalse(c.update(true,1700,30));
        c.observe(r,1820);assertTrue(c.update(true,1820,30));
        CaptureRequest.Builder request=callConstructor(CaptureRequest.Builder.class);
        c.apply(request);
        assertEquals(Integer.valueOf(CONTROL_AF_MODE_OFF),request.get(CaptureRequest.CONTROL_AF_MODE));
        assertEquals(Float.valueOf(.43f),request.get(CaptureRequest.LENS_FOCUS_DISTANCE));
        assertTrue(c.update(false,1900,30));assertFalse(c.fixedFocus());
        assertFalse(c.update(true,1910,30)); // No settled AF reading since releasing the old subject.
        c.observe(r,3000);assertFalse(c.update(true,3010,30));
        c.observe(r,3340);assertTrue(c.update(true,3340,30));
        assertTrue(c.update(true,4050,30));assertFalse(c.fixedFocus());
        c.reject();c.observe(r,4200);assertFalse(c.update(true,4600,30));
    }

    @Implements(CameraCharacteristics.class)
    public static class ModernCharacteristics extends ShadowCameraCharacteristics {
        @Implementation protected List<CaptureRequest.Key<?>> getAvailableCaptureRequestKeys(){
            return java.util.Arrays.asList(CaptureRequest.CONTROL_AE_PRIORITY_MODE,CaptureRequest.SENSOR_EXPOSURE_TIME,
                    CaptureRequest.CONTROL_AWB_MODE,CaptureRequest.COLOR_CORRECTION_MODE,
                    CaptureRequest.COLOR_CORRECTION_COLOR_TEMPERATURE,CaptureRequest.COLOR_CORRECTION_COLOR_TINT);
        }
    }

    @Test @Config(shadows={ModernCharacteristics.class,RequestBuilder.class})
    public void modernCameraKeepsAutoIsoAndMeasuredTintWhileRampingToReference(){
        if(Build.VERSION.SDK_INT<36){
            NightVideoControls controls=new NightVideoControls();
            assertFalse(controls.update(true,600,30));return;
        }
        CameraCharacteristics device=ShadowCameraCharacteristics.newCameraCharacteristics();
        ModernCharacteristics caps=Shadow.extract(device);
        caps.set(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE,new Range<>(100_000L,100_000_000L));
        caps.set(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE,new Range<>(100,6400));
        caps.set(CameraCharacteristics.CONTROL_AE_AVAILABLE_PRIORITY_MODES,new int[]{CONTROL_AE_PRIORITY_MODE_SENSOR_EXPOSURE_TIME_PRIORITY});
        caps.set(CameraCharacteristics.COLOR_CORRECTION_COLOR_TEMPERATURE_RANGE,new Range<>(2000,10000));
        caps.set(CameraCharacteristics.COLOR_CORRECTION_AVAILABLE_MODES,new int[]{COLOR_CORRECTION_MODE_CCT});
        caps.set(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES,new int[]{CONTROL_AWB_MODE_AUTO,CONTROL_AWB_MODE_OFF});
        NightVideoControls controls=NightVideoControls.read(device);
        TotalCaptureResult reading=ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult measurement=Shadow.extract(reading);
        measurement.set(CaptureResult.SENSOR_EXPOSURE_TIME,25_000_000L);
        measurement.set(CaptureResult.SENSOR_SENSITIVITY,400);
        measurement.set(CaptureResult.CONTROL_AWB_MODE,CONTROL_AWB_MODE_AUTO);
        measurement.set(CaptureResult.COLOR_CORRECTION_COLOR_TEMPERATURE,4600);
        measurement.set(CaptureResult.COLOR_CORRECTION_COLOR_TINT,7);
        for(int i=0;i<4;i++){
            long now=1000+i*250;controls.observe(reading,now);controls.update(true,now,30);
            CaptureRequest.Builder request=callConstructor(CaptureRequest.Builder.class);
            request.set(CaptureRequest.CONTROL_AE_MODE,CONTROL_AE_MODE_ON);controls.apply(request);
            assertEquals(Integer.valueOf(CONTROL_AE_MODE_ON),request.get(CaptureRequest.CONTROL_AE_MODE));
            assertEquals(Integer.valueOf(CONTROL_AE_PRIORITY_MODE_SENSOR_EXPOSURE_TIME_PRIORITY),request.get(CaptureRequest.CONTROL_AE_PRIORITY_MODE));
            assertNull(request.get(CaptureRequest.SENSOR_SENSITIVITY));
            assertEquals(Integer.valueOf(Math.min(5000,4725+i*125)),request.get(CaptureRequest.COLOR_CORRECTION_COLOR_TEMPERATURE));
            assertEquals(Integer.valueOf(7),request.get(CaptureRequest.COLOR_CORRECTION_COLOR_TINT));
            assertEquals(Long.valueOf(i==0?20_000_000L:NightVideoControls.SHUTTER),request.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        }
        for(int i=0;i<5;i++)controls.update(false,2000+i*250,30);
        CaptureRequest.Builder released=callConstructor(CaptureRequest.Builder.class);
        controls.apply(released);
        assertNull(released.get(CaptureRequest.CONTROL_AE_PRIORITY_MODE));
        assertNull(released.get(CaptureRequest.CONTROL_AWB_MODE));
    }

    @Test public void nativeUhdNeedsMatchingTextureTimingRecorderAndFormat(){
        assertTrue(NightVideoUhd.nativeThirty(33_333_333L,33_333_333L));
        assertFalse(NightVideoUhd.nativeThirty(33_333_333L,0));
        assertFalse(NightVideoUhd.nativeThirty(40_000_000L,33_333_333L));
        assertTrue(NightVideoUhd.valid(3840,2160,30,MediaRecorder.VideoEncoder.H264,36_000_000));
        assertFalse(NightVideoUhd.valid(3840,2160,24,MediaRecorder.VideoEncoder.H264,36_000_000));
        assertFalse(NightVideoUhd.valid(1920,1080,30,MediaRecorder.VideoEncoder.H264,36_000_000));
        assertFalse(NightVideoUhd.valid(3840,2160,30,MediaRecorder.VideoEncoder.HEVC,36_000_000));
    }

    @Test public void onlyConfirmedLightShowMetersSaturatedColouredLamps(){
        int[] image=new int[32*18];
        java.util.Arrays.fill(image,0xff06080a);
        for(int y=4;y<14;y++)for(int x=8;x<24;x++)image[y*32+x]=0xfff928da;
        VideoExposure show=new VideoExposure(-6,1f/3),ordinary=new VideoExposure(-6,1f/3);
        show.nightScene(true);
        for(int time=0;time<=5000;time+=250){
            int last=show.value();
            show.sensorResult(last);ordinary.sensorResult(ordinary.value());
            show.sampleArgb(image,time);ordinary.sampleArgb(image,time);
            assertTrue(last-show.value()<=1);
        }
        assertEquals(0,ordinary.value());assertEquals(-3,show.value());
        show.nightScene(false);
        for(int time=5250;time<=10500;time+=250){show.sensorResult(show.value());show.sampleArgb(image,time);}
        assertEquals(0,show.value());
    }

    private static final class Listener implements VideoCapture.Events {
        final List<Boolean> scenes=new ArrayList<>();
        VideoCapture.State latest;
        public void state(VideoCapture.State state,long time,boolean microphone){latest=state;}
        public void framing(Size size,int degrees,ZoomRange range,float zoom,boolean graded){}
        public void zoom(float ratio){}
        public void saved(Uri uri,String warning){fail("No clip should have been published");}
        public void message(String message){}
        public void nightShow(boolean detected){scenes.add(detected);}
    }
    @Test public void sceneSurvivesSameLensSessionChangeAndExpiresWhenStreamStops(){
        Listener events=new Listener();
        VideoCapture capture=new VideoCapture(null,new Handler(Looper.getMainLooper()),events);
        long now=SystemClock.elapsedRealtime();
        callInstanceMethod(capture,"updateNightScene",from(boolean.class,true),from(long.class,now));
        callInstanceMethod(capture,"endSession");
        assertTrue((boolean)getField(capture,"nightActive"));
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertFalse((boolean)getField(capture,"nightActive"));
        assertEquals(java.util.Arrays.asList(true,false),events.scenes);
    }
    @Test public void uhdRetryAfterLeavingDoesNotPrepareAnotherMovie(){
        Listener events=new Listener();
        VideoCapture capture=new VideoCapture(null,new Handler(Looper.getMainLooper()),events);
        setField(capture,"usingNightUhd",true);setField(capture,"state",VideoCapture.State.PREPARING);
        setField(capture,"startStillWanted",(BooleanSupplier)()->false);
        assertTrue((boolean)callInstanceMethod(capture,"retryOrdinaryFormat"));
        assertEquals(VideoCapture.State.CLOSED,events.latest);
        assertNull(getField(capture,"output"));
        assertFalse((boolean)callInstanceMethod(capture,"retryOrdinaryFormat"));
    }
}
