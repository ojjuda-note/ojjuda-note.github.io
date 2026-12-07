package kr.framenote.camera;

import android.Manifest;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraDevice;
import android.view.Surface;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowCameraDeviceImpl;
import org.robolectric.shadows.ShadowCameraCaptureSessionImpl;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Size;
import android.view.View;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import static org.robolectric.util.ReflectionHelpers.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class VideoStartLifecycleTest {
    private void ready(VideoActivity activity) {
        callInstanceMethod(activity,"showState",from(VideoCapture.State.class,VideoCapture.State.READY),
                from(long.class,0L),from(boolean.class,false));
    }

    @Test public void queuedStartIsCancelledWhenReturningToPhotoMode() {
        verifyQueuedStart(true);
    }

    @Test public void queuedStartIsCancelledBeforeCameraWorkerHandlesHome() {
        verifyQueuedStart(false);
    }

    private void verifyQueuedStart(boolean back) {
        try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity activity=screen.get();
            shadowOf(activity.getPackageManager()).setSystemFeature(PackageManager.FEATURE_MICROPHONE,false);
            Handler original=getField(activity,"worker");
            VideoCapture real=getField(activity,"capture");
            Handler held=new Handler(Looper.getMainLooper());
            List<VideoCapture.State> states=new ArrayList<>();
            VideoCapture capture=new VideoCapture(activity,held,new VideoCapture.Events(){
                public void state(VideoCapture.State state,long start,boolean mic){states.add(state);}
                public void framing(Size size,int degrees,ZoomRange range,float ratio,boolean color){}
                public void zoom(float ratio){}
                public void saved(Uri file,String warning){}
                public void message(String message){}
            });
            setField(activity,"worker",held);setField(activity,"capture",capture);
            try{
                setField(capture,"state",VideoCapture.State.READY);
                ready(activity);
                View record=getField(activity,"record");
                assertTrue(record.performClick());
                assertFalse(record.isEnabled());
                if(back)activity.onBackPressed();
                else screen.pause();
                shadowOf(Looper.getMainLooper()).idle();
                assertFalse("Leaving must cancel a queued recording request before it touches the camera",
                        states.contains(VideoCapture.State.PREPARING));
                assertTrue(states.contains(VideoCapture.State.CLOSED));
                assertEquals(back,activity.isFinishing());
                if(!back)screen.resume();
            }finally{
                setField(activity,"worker",original);setField(activity,"capture",real);
            }
        }
    }

    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class SlowDevice extends ShadowCameraDeviceImpl {
        static CameraCaptureSession.StateCallback configuring;
        @Implementation @Override protected void createCaptureSession(List<Surface> targets,
                CameraCaptureSession.StateCallback callback,Handler handler) { configuring=callback; }
        @Implementation @Override protected void close(){}
    }

    @Implements(className="android.hardware.camera2.impl.CameraCaptureSessionImpl",isInAndroidSdk=false)
    public static class Session extends ShadowCameraCaptureSessionImpl {
        @Implementation @Override protected void close(){}
        @Implementation protected void stopRepeating(){}
    }

    @Test @Config(shadows={SlowDevice.class,Session.class})
    public void delayedHardwareStartRequiresTheSameVisibleRecordingRequest() throws Exception {
        for(boolean leave:new boolean[]{false,true}){
            try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()){
                VideoActivity activity=screen.get();
                shadowOf(activity.getPackageManager()).setSystemFeature(PackageManager.FEATURE_MICROPHONE,false);
                Handler original=getField(activity,"worker");
                Handler held=new Handler(Looper.getMainLooper());
                VideoCapture capture=getField(activity,"capture");
                CameraDevice device=(CameraDevice)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
                CameraCaptureSession session=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
                SurfaceTexture texture=new SurfaceTexture(false);
                setField(device,"mCameraId","0");
                setField(capture,"camera",device);
                setField(capture,"state",VideoCapture.State.READY);
                Size size=new Size(640,480);
                setField(capture,"previewSize",size);setField(capture,"videoSize",size);
                setField(capture,"fps",30);setField(capture,"bitrate",1_500_000);
                setField(capture,"previewSurface",new Surface(texture));
                setField(capture,"handler",held);setField(activity,"worker",held);
                try{
                    ready(activity);SlowDevice.configuring=null;
                    View record=getField(activity,"record");
                    record.performClick();
                    shadowOf(Looper.getMainLooper()).idle();
                    assertNotNull("Recording must reach delayed configuration: "+getField(capture,"state")
                            +" UI="+getField(activity,"current")+" "+org.robolectric.shadows.ShadowToast.getTextOfLatestToast(),SlowDevice.configuring);
                    assertEquals(VideoCapture.State.PREPARING,getField(capture,"state"));
                    if(leave)activity.onBackPressed();
                    // The hardware response was queued on the camera worker before its close operation.
                    SlowDevice.configuring.onConfigured(session);
                    assertEquals(leave?VideoCapture.State.CLOSED:VideoCapture.State.RECORDING,getField(capture,"state"));
                    capture.close();
                    shadowOf(Looper.getMainLooper()).idle();
                }finally{
                    texture.release();
                    setField(activity,"worker",original);setField(capture,"handler",original);
                }
            }
        }
    }

    @Test public void interruptedMicrophonePermissionPromptsAgainOnNextExplicitTap() {
        try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity activity=screen.get();
            shadowOf(activity.getPackageManager()).setSystemFeature(PackageManager.FEATURE_MICROPHONE,true);
            ready(activity);
            View record=getField(activity,"record");
            record.performClick();
            int request=shadowOf(activity).getLastRequestedPermission().requestCode;
            activity.onRequestPermissionsResult(request,new String[0],new int[0]);
            assertFalse((boolean)getField(activity,"awaitingMicrophone"));
            assertFalse((boolean)getField(activity,"startWhenReady"));
        }
        try(ActivityController<VideoActivity> reopened=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity activity=reopened.get();
            shadowOf(activity.getPackageManager()).setSystemFeature(PackageManager.FEATURE_MICROPHONE,true);
            ready(activity);
            View record=getField(activity,"record");
            record.performClick();
            assertTrue("A dismissed permission prompt must still be available on the next tap",
                    (boolean)getField(activity,"awaitingMicrophone"));
            assertArrayEquals(new String[]{Manifest.permission.RECORD_AUDIO},
                    shadowOf(activity).getLastRequestedPermission().requestedPermissions);
        }
    }
}
