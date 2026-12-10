package kr.framenote.camera;

import android.graphics.SurfaceTexture;
import android.hardware.camera2.*;
import android.os.Handler;
import android.os.Looper;
import android.util.Size;
import android.view.Surface;
import android.view.TextureView;
import java.util.*;
import java.time.Duration;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.*;
import org.robolectric.util.ReflectionHelpers;
import static android.hardware.camera2.CameraMetadata.*;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import static org.robolectric.util.ReflectionHelpers.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,shadows={CameraAutofocusSessionTest.Device.class,CameraAutofocusSessionTest.Session.class})
public class CameraAutofocusSessionTest {
    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class Device extends ShadowCameraDeviceImpl {
        static CaptureRequest.Builder builder;
        @Implementation @Override protected CaptureRequest.Builder createCaptureRequest(int template){
            builder=super.createCaptureRequest(template);
            return builder;
        }
    }
    @Implements(className="android.hardware.camera2.impl.CameraCaptureSessionImpl",isInAndroidSdk=false)
    public static class Session {
        static final List<Integer> triggers=new ArrayList<>();
        static final List<Integer> modes=new ArrayList<>();
        static final List<Collection<Surface>> targets=new ArrayList<>();
        static CameraCaptureSession.CaptureCallback observer;
        static CaptureRequest repeat;
        static boolean rejectVideoMode, rejectExposureOverride, busyOnce;
        static Integer acceptedExposure;
        @Implementation protected int setRepeatingRequest(CaptureRequest next,CameraCaptureSession.CaptureCallback cb,Handler h){
            if(busyOnce){busyOnce=false;throw new IllegalStateException("simulated busy camera");}
            Integer mode=Device.builder.get(CaptureRequest.CONTROL_AF_MODE);modes.add(mode);
            if(rejectVideoMode&&Objects.equals(mode,CONTROL_AF_MODE_CONTINUOUS_VIDEO))throw new IllegalArgumentException("simulated failing AF mode");
            Integer exposure=Device.builder.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION);
            if(rejectExposureOverride&&exposure!=null)throw new IllegalArgumentException("simulated refusing explicit AE");
            acceptedExposure=exposure;
            repeat=next;observer=cb;return modes.size();
        }
        @Implementation protected int capture(CaptureRequest shot,CameraCaptureSession.CaptureCallback cb,Handler h){
            triggers.add(Device.builder.get(CaptureRequest.CONTROL_AF_TRIGGER));
            targets.add(callInstanceMethod(shot,"getTargets"));return triggers.size();
        }
    }

    private CameraDevice camera;
    private CameraCaptureSession session;
    private Surface preview,recorder;
    private SurfaceTexture input1,input2;
    private final Size size=new Size(640,480);
    private final Handler main=new Handler(Looper.getMainLooper());

    @Before public void setUp() throws Exception {
        camera=(CameraDevice)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
        session=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
        setField(camera,"mCameraId","0");
        input1=new SurfaceTexture(false);input2=new SurfaceTexture(false);
        preview=new Surface(input1);recorder=new Surface(input2);
        Session.triggers.clear();Session.targets.clear();Session.modes.clear();Session.rejectVideoMode=false;Session.rejectExposureOverride=false;Session.busyOnce=false;Session.acceptedExposure=null;
    }
    @After public void tearDown(){preview.release();recorder.release();input1.release();input2.release();}

    private VideoCapture video(int mode,boolean directRecorder,boolean graded){
        VideoCapture capture=new VideoCapture(org.robolectric.RuntimeEnvironment.getApplication(),main,new VideoCapture.Events(){
            public void state(VideoCapture.State state,long started,boolean audio){}
            public void framing(Size preview,int orientation,ZoomRange range,float zoom,boolean graded){}
            public void zoom(float value){} public void saved(android.net.Uri uri,String warning){} public void message(String text){}
        });
        setField(capture,"session",session);setField(capture,"camera",camera);
        setField(capture,"recordingSession",directRecorder);setField(capture,"previewSurface",preview);setField(capture,"recordSurface",recorder);
        setField(capture,"previewSize",size);setField(capture,"videoSize",size);setField(capture,"colorSource",size);
        setField(capture,"range",new ZoomRange(1,4,true));setField(capture,"state",VideoCapture.State.RECORDING);
        if(graded) {
            VideoColorRenderer renderer=ReflectionHelpers.callConstructor(VideoColorRenderer.class,from(Size.class,size),from(Size.class,size),
                    from(VideoColorRenderer.Meter.class,(rgba,pixels,at)->false),from(Runnable.class,()->{}));
            renderer.input=preview;setField(capture,"renderer",renderer);
        }
        CameraAutofocus focus=getField(capture,"videoFocus");focus.reset(mode);
        callInstanceMethod(capture,"resetStabilization");
        callInstanceMethod(capture,"submit",from(float.class,1f));
        return capture;
    }
    private void frame(int af) {
        TotalCaptureResult result=ShadowTotalCaptureResult.newTotalCaptureResult();
        ((ShadowTotalCaptureResult)Shadow.extract(result)).set(CaptureResult.CONTROL_AF_STATE,af);
        Session.observer.onCaptureCompleted(session,Session.repeat,result);
    }

    @Test public void previewAndBothRecordingPathsKeepRealTargetsAndDoNotCancelDuringZoomChanges(){
        for(int path=0;path<3;path++) {
            Session.triggers.clear();Session.targets.clear();
            boolean directRecorder=path==1,graded=path==2;
            VideoCapture capture=video(CONTROL_AF_MODE_AUTO,directRecorder,graded);
            frame(CONTROL_AF_STATE_INACTIVE);
            assertEquals(Arrays.asList(CONTROL_AF_TRIGGER_START),Session.triggers);
            capture.zoomBy(1.75f);frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
            assertEquals(1,Session.triggers.size());
            ShadowSystemClock.advanceBy(Duration.ofMillis(1200));frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
            assertEquals(Arrays.asList(CONTROL_AF_TRIGGER_START,CONTROL_AF_TRIGGER_CANCEL,CONTROL_AF_TRIGGER_START),Session.triggers);
            for(Collection<Surface> targets:Session.targets) {
                assertTrue(targets.contains(preview));assertEquals(directRecorder,targets.contains(recorder));
            }
            assertEquals((Integer)CONTROL_AF_TRIGGER_IDLE,Device.builder.get(CaptureRequest.CONTROL_AF_TRIGGER));
            assertEquals((Float)1.75f,Device.builder.get(CaptureRequest.CONTROL_ZOOM_RATIO));
            ShadowSystemClock.advanceBy(Duration.ofMillis(9000));frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
            assertEquals(3,Session.triggers.size());
        }
    }
    @Test public void continuousHardwareGetsNoTriggersAndWronglyAdvertisedModeKeepsMovieAlive(){
        video(CONTROL_AF_MODE_CONTINUOUS_VIDEO,true,false);
        frame(CONTROL_AF_STATE_PASSIVE_SCAN);assertTrue(Session.triggers.isEmpty());
        Session.rejectVideoMode=true;Session.modes.clear();
        VideoCapture capture=video(CONTROL_AF_MODE_CONTINUOUS_VIDEO,true,false);
        CameraAutofocus focus=getField(capture,"videoFocus");
        assertEquals(Arrays.asList(CONTROL_AF_MODE_CONTINUOUS_VIDEO,null),Session.modes);
        assertEquals(CameraAutofocus.TEMPLATE_DEFAULT,focus.mode());
        assertEquals(2,ReflectionHelpers.<Collection<Surface>>callInstanceMethod(Session.repeat,"getTargets").size());frame(CONTROL_AF_STATE_INACTIVE);
        assertTrue(Session.triggers.isEmpty());
    }
    @Test public void queuedDirectPreviewUsesFreshCameraFeedbackForNightFocus() throws Exception {
        VideoCapture capture=video(CONTROL_AF_MODE_CONTINUOUS_VIDEO,true,false);
        callInstanceMethod(capture,"updateDirectMetering");
        NightVideoControls controls=getField(capture,"nightControls");
        setField(controls,"focusSupported",true);
        setField(controls,"closest",4f);
        int[] facade=NightShowLookTest.facade();
        TotalCaptureResult result=ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult focus=Shadow.extract(result);
        focus.set(CaptureResult.CONTROL_AF_STATE,CONTROL_AF_STATE_PASSIVE_FOCUSED);
        focus.set(CaptureResult.LENS_FOCUS_DISTANCE,.43f);
        for(int i=0;i<6;i++){
            long captured=android.os.SystemClock.elapsedRealtime();
            ShadowSystemClock.advanceBy(Duration.ofMillis(40));
            Session.observer.onCaptureCompleted(session,Session.repeat,result);
            capture.meterDirectPreview(facade,captured);
            ShadowSystemClock.advanceBy(Duration.ofMillis(210));
        }
        assertTrue((boolean)getField(capture,"nightActive"));
        assertTrue(controls.fixedFocus());
        assertEquals((Integer)CONTROL_AF_MODE_OFF,Device.builder.get(CaptureRequest.CONTROL_AF_MODE));
        callInstanceMethod(capture,"resetNightScene");
    }

    @Test public void stalledReadbackRestoresWhiteBalanceEvenAfterSceneHasExited(){
        VideoCapture capture=video(CONTROL_AF_MODE_CONTINUOUS_VIDEO,true,false);
        NightVideoControls controls=getField(capture,"nightControls");
        long now=android.os.SystemClock.elapsedRealtime();
        callInstanceMethod(capture,"updateNightScene",from(boolean.class,true),from(long.class,now));
        setField(controls,"cct",5000);
        setField(controls,"originalCct",4500);
        callInstanceMethod(capture,"updateNightScene",from(boolean.class,false),from(long.class,now));
        callInstanceMethod(capture,"updateMeterRequest",from(long.class,now),from(boolean.class,false));
        assertTrue(controls.engaged());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertFalse(controls.engaged());
    }

    @Test public void rejectedExposureOverrideReleasesOldDarkBiasWithCleanTemplate(){
        VideoCapture capture=video(CONTROL_AF_MODE_CONTINUOUS_VIDEO,true,false);
        VideoExposure exposure=new VideoExposure(-6,1f/3);
        setField(capture,"exposure",exposure);
        setField(exposure,"requested",-1);
        callInstanceMethod(capture,"updateExposureRequest");
        assertEquals(Integer.valueOf(-1),Session.acceptedExposure);
        Session.rejectExposureOverride=true;
        setField(exposure,"requested",-2);
        callInstanceMethod(capture,"updateExposureRequest");
        assertFalse(exposure.available());
        assertNull(Session.acceptedExposure);
        assertEquals(2,ReflectionHelpers.<Collection<Surface>>callInstanceMethod(Session.repeat,"getTargets").size());
    }

    @Test public void previousRecordingStillReceivesFocusFeedbackAfterRequestIsRejected(){
        VideoCapture capture=video(CONTROL_AF_MODE_AUTO,true,false);
        Session.busyOnce=true;
        callInstanceMethod(capture,"retryRepeating");
        frame(CONTROL_AF_STATE_INACTIVE);
        assertEquals(1,Session.triggers.size());
        assertTrue(Session.targets.get(0).contains(recorder));
    }

    @Test public void photoFallbackTracksSceneChangeButLeavesManualTapPriorityInControl(){
        android.app.Activity owner=Robolectric.buildActivity(android.app.Activity.class).setup().get();
        Lens lens=new Lens(owner,new TextureView(owner),new LensRecoveryTest.Events());
        lens.camera=camera;lens.session=session;lens.surface=preview;lens.preview=size;lens.sensor=new android.graphics.Rect(0,0,4000,3000);
        setField(lens,"singleAf",true);setField(lens,"afRegions",1);setField(lens,"filterCapture",true);
        callInstanceMethod(lens,"repeat");frame(CONTROL_AF_STATE_INACTIVE);
        assertEquals(Arrays.asList(CONTROL_AF_TRIGGER_START),Session.triggers);
        assertTrue(lens.touchMeter(.3f,.4f));
        ShadowSystemClock.advanceBy(Duration.ofMillis(700));frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
        assertEquals(3,Session.triggers.size());
        Vision.Result scene=new Vision.Result();scene.light=new Guide.Light();scene.light.samplesAvailable=true;
        scene.still=false;lens.update(scene);scene.still=true;lens.update(scene);
        ShadowSystemClock.advanceBy(Duration.ofMillis(1000));frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
        assertEquals(3,Session.triggers.size());
        ShadowSystemClock.advanceBy(Duration.ofMillis(2000));frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
        scene.frameTime=android.os.SystemClock.elapsedRealtime();scene.still=false;lens.update(scene);scene.still=true;lens.update(scene);
        frame(CONTROL_AF_STATE_FOCUSED_LOCKED);
        assertEquals(5,Session.triggers.size());
    }
}
