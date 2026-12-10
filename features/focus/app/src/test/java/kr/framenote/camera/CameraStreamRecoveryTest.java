package kr.framenote.camera;

import android.app.Activity;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CaptureRequest;
import android.os.Handler;
import android.os.Looper;
import android.util.Size;
import android.view.Surface;
import android.view.TextureView;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implements;
import org.robolectric.annotation.Implementation;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowCameraDeviceImpl;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,shadows={CameraStreamRecoveryTest.Camera.class,CameraStreamRecoveryTest.Session.class})
public class CameraStreamRecoveryTest {
    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class Camera extends ShadowCameraDeviceImpl {
        static CaptureRequest.Builder latestBuilder;
        @Implementation @Override protected CaptureRequest.Builder createCaptureRequest(int template) {
            latestBuilder = super.createCaptureRequest(template);
            return latestBuilder;
        }
        static final List<CameraCaptureSession.StateCallback> attempts=new ArrayList<>();
        @Implementation protected void createCaptureSession(List<Surface> outputs,CameraCaptureSession.StateCallback callback,Handler handler){
            assertEquals(2,outputs.size());attempts.add(callback);
        }
        @Implementation protected void close(){}
    }
    @Implements(className="android.hardware.camera2.impl.CameraCaptureSessionImpl",isInAndroidSdk=false)
    public static class Session {
        @Implementation protected int setRepeatingRequest(CaptureRequest q,CameraCaptureSession.CaptureCallback cb,Handler h){return 1;}
        @Implementation protected void close(){}
    }
    @Test public void rejectedPairRetriesOnceAndLateCallbacksCannotTakeOver()throws Exception{
        Activity activity=Robolectric.buildActivity(Activity.class).setup().get();
        SurfaceTexture texture=new SurfaceTexture(false);
        TextureView view=new TextureView(activity){@Override public SurfaceTexture getSurfaceTexture(){return texture;}};
        int[] counts=new int[2];Lens lens=new Lens(activity,view,new Lens.Events(){
            public void aspect(int w,int h){} public void opened(){counts[0]++;}
            public void failed(String message){counts[1]++;} public void shotFailed(){} public void jpeg(byte[] bytes,int angle){}
        });
        CameraDevice camera=(CameraDevice)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
        ReflectionHelpers.setField(camera,"mCameraId","back");
        Size jpeg=new Size(4000,3000),vga=new Size(640,480);
        CameraStreams plan=CameraStreams.plan(new Size[]{jpeg,vga},new Size[]{new Size(1280,960),vga},jpeg,null,1280L*960);
        lens.camera=camera;ReflectionHelpers.setField(lens,"streamPlan",plan);ReflectionHelpers.setField(lens,"streamKey","back");
        CameraCaptureSession rejected=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
        CameraCaptureSession good=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
        try{
            Camera.attempts.clear();ReflectionHelpers.callInstanceMethod(lens,"useStream");
            ReflectionHelpers.callInstanceMethod(lens,"configure",ReflectionHelpers.ClassParameter.from(int.class,lens.gen));
            assertEquals(1,Camera.attempts.size());CameraCaptureSession.StateCallback old=Camera.attempts.get(0);
            old.onConfigureFailed(rejected);
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertEquals(2,Camera.attempts.size());assertEquals(jpeg,lens.photo);assertEquals(vga,lens.preview);
            old.onConfigureFailed(rejected);old.onConfigured(rejected);
            // Rotation can request a wide frame before the standard session opens.
            ReflectionHelpers.setField(lens,"wideSupported",true);
            lens.wantWide=true;
            Camera.attempts.get(1).onConfigured(good);
            assertSame(good,lens.session);assertTrue(lens.captureAvailable());assertArrayEquals(new int[]{1,0},counts);
            assertTrue(lens.needsFramingRestart());

            assertFalse(lens.touchMeter(.3f, .4f));
            lens.sensor = new android.graphics.Rect(0,0,4000,3000);
            ReflectionHelpers.setField(lens, "afRegions", 1);
            ReflectionHelpers.setField(lens, "aeRegions", 1);
            assertTrue(lens.touchMeter(.3f, .4f));
            long now = android.os.SystemClock.elapsedRealtime();
            assertTrue(lens.prioritizesTap(now, false));
            assertFalse(lens.prioritizesTap(now, true));
            assertFalse(lens.prioritizesTap(now + 3000, false));
            CaptureRequest.Builder tapped = Camera.latestBuilder;
            assertNotNull(tapped.get(CaptureRequest.CONTROL_AF_REGIONS));
            assertNotNull(tapped.get(CaptureRequest.CONTROL_AE_REGIONS));
            lens.close();Camera.attempts.get(1).onConfigured(good);assertNull(lens.session);
        }finally{lens.close();texture.release();}
    }
}
