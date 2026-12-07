package kr.framenote.camera;

import android.graphics.SurfaceTexture;
import android.hardware.camera2.*;
import android.hardware.camera2.params.ExtensionSessionConfiguration;
import android.hardware.camera2.params.MeteringRectangle;
import java.util.*;
import org.robolectric.shadows.ShadowTotalCaptureResult;
import org.robolectric.util.ReflectionHelpers;
import android.os.Handler;
import android.os.Looper;
import android.util.Size;
import java.time.Duration;
import java.util.concurrent.Executor;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowCameraDeviceImpl;
import org.robolectric.shadows.ShadowSystemClock;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33,shadows={VendorCaptureTest.Device.class,VendorCaptureTest.Extension.class,VendorCaptureTest.Source.class})
public class VendorCaptureTest {
    @Implements(CaptureRequest.class)
    public static class Source {
        final Map<CaptureRequest.Key<?>,Object> values=new HashMap<>();
        @SuppressWarnings("unchecked") @Implementation protected <T>T get(CaptureRequest.Key<T> key){return (T)values.get(key);}
    }
    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class Device extends ShadowCameraDeviceImpl {
        static ExtensionSessionConfiguration config;
        static CaptureRequest.Builder preview,still;
        @Implementation protected CaptureRequest.Builder createCaptureRequest(int template){
            CaptureRequest.Builder b=super.createCaptureRequest(template);
            if(template==CameraDevice.TEMPLATE_PREVIEW)preview=b;else still=b;
            return b;
        }
        @Implementation protected void createExtensionSession(ExtensionSessionConfiguration configuration){config=configuration;}
    }
    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class DisconnectedDevice extends Device {
        boolean disconnected;
        @Override @Implementation protected void createExtensionSession(ExtensionSessionConfiguration configuration){
            if(disconnected)throw new IllegalStateException("camera disconnected");
            super.createExtensionSession(configuration);
        }
        @Implementation protected void createCaptureSession(List<android.view.Surface> outputs,
                CameraCaptureSession.StateCallback callback,Handler handler){
            if(disconnected)throw new IllegalStateException("camera disconnected");
        }
        @Implementation protected void close(){}
    }
    @Implements(className="android.hardware.camera2.impl.CameraAdvancedExtensionSessionImpl",isInAndroidSdk=false)
    public static class Extension {
        static CameraExtensionSession.ExtensionCaptureCallback preview,still;
        static int captures;
        @Implementation protected int setRepeatingRequest(CaptureRequest q,Executor e,CameraExtensionSession.ExtensionCaptureCallback cb){preview=cb;return 1;}
        @Implementation protected int capture(CaptureRequest q,Executor e,CameraExtensionSession.ExtensionCaptureCallback cb){still=cb;return ++captures;}
        @Implementation protected void close(){}
    }
    private VendorCapture night;
    private CameraDevice camera;
    private CameraExtensionSession session;
    private SurfaceTexture texture;
    private int sounds,completed;
    private boolean retry;
    @Before public void setup() throws Exception {
        Size size=new Size(640,480);texture=new SurfaceTexture(false);Handler main=new Handler(Looper.getMainLooper());
        camera=(CameraDevice)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
        org.robolectric.util.ReflectionHelpers.setField(camera,"mCameraId","0");
        session=(CameraExtensionSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraAdvancedExtensionSessionImpl"));
        night=new VendorCapture(new VendorCapture.Options(VendorCapture.NIGHT,size,size,18000,java.util.Collections.emptySet(),false,false),camera,texture,main,main);
        Device.config=null;Extension.preview=Extension.still=null;Extension.captures=0;
        night.start(90,null,()->{sounds++;return true;},(bytes,mayRetry)->{completed++;retry=mayRetry;});
        assertNotNull(Device.config);
    }
    @After public void tearDown(){if(night!=null)night.cancel();if(texture!=null)texture.release();}
    @Test @Config(shadows={DisconnectedDevice.class,CameraStreamRecoveryTest.Session.class})
    public void synchronousDeviceLossCannotReportThatPhotoCaptureIsPending()throws Exception{
        android.app.Activity owner=org.robolectric.Robolectric.buildActivity(android.app.Activity.class).setup().get();
        android.view.TextureView view=new android.view.TextureView(owner){
            @Override public SurfaceTexture getSurfaceTexture(){return texture;}
        };
        Size size=new Size(640,480);
        VendorCapture.Options option=new VendorCapture.Options(VendorCapture.AUTO,size,size,8000,Collections.emptySet(),false,false);
        LensRecoveryTest.Events events=new LensRecoveryTest.Events();
        Lens lens=new Lens(owner,view,events){
            @Override VendorCapture.Options dayMode(int people,float movement,float shake,long now){return option;}
        };
        lens.camera=camera;
        lens.session=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
        lens.reader=android.media.ImageReader.newInstance(640,480,android.graphics.ImageFormat.JPEG,2);
        lens.surface=new android.view.Surface(texture);
        android.os.HandlerThread jpegThread=new android.os.HandlerThread("VendorFailureTest");
        jpegThread.start();ReflectionHelpers.setField(lens,"jpegHandler",new Handler(jpegThread.getLooper()));
        DisconnectedDevice device=Shadow.extract(camera);
        device.disconnected=true;
        try{
            boolean accepted=lens.shoot(0,0,0);
            assertNull(lens.camera);
            assertFalse(lens.pending);
            // MainActivity sets its saving flag whenever the request is accepted.
            assertFalse(accepted);
        }finally{lens.close();}
    }

    @Implements(android.media.ImageReader.class)
    public static class ExhaustedReader extends org.robolectric.shadows.ShadowImageReader {
        @Implementation protected android.media.Image acquireNextImage(){throw new OutOfMemoryError("camera buffers unavailable");}
    }

    @Test @Config(shadows=ExhaustedReader.class)
    public void jpegAllocationFailureReportsLostPhotoWithoutTakingAnother(){
        android.media.ImageReader source=ReflectionHelpers.getField(night,"reader");
        android.media.ImageReader.OnImageAvailableListener callback=ReflectionHelpers.getField(source,"mListener");
        callback.onImageAvailable(source);
        org.robolectric.Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertEquals(1,completed);
        assertFalse(retry);
    }

    @Test public void configurationFailureCanRetryBeforeAnyShutter(){
        Device.config.getStateCallback().onConfigureFailed(session);
        Device.config.getStateCallback().onClosed(session);
        assertEquals(0,sounds);assertEquals(1,completed);assertTrue(retry);
    }
    @Test public void cancelledCaptureIgnoresLateConfiguration(){
        night.cancel();Device.config.getStateCallback().onConfigured(session);
        assertNull(Extension.preview);assertEquals(0,sounds);assertEquals(0,completed);
    }
    @Test public void startsOnlyOneExposureAfterPreviewAndNeverDuplicatesFailedExposure(){
        Device.config.getStateCallback().onConfigured(session);assertNotNull(org.robolectric.shadows.ShadowLog.getLogsForTag("OjjudaFocus").toString(),Extension.preview);
        Extension.preview.onCaptureStarted(session,null,0);assertEquals(0,sounds);
        ShadowSystemClock.advanceBy(Duration.ofMillis(410));
        Extension.preview.onCaptureStarted(session,null,0);Extension.preview.onCaptureStarted(session,null,0);
        assertEquals(1,sounds);assertEquals(1,Extension.captures);
        Extension.still.onCaptureFailed(session,null);Extension.still.onCaptureSequenceAborted(session,2);
        assertEquals(1,completed);assertFalse(retry);
    }
    @Test public void veryDarkNightCanStartWithSearchingFocusAndStillPlaysOneClick(){
        night.cancel(); Size size=new Size(640,480);
        VendorCapture.Options nightMode=new VendorCapture.Options(VendorCapture.NIGHT,size,size,18000,Collections.emptySet(),true,true);
        Handler main=new Handler(Looper.getMainLooper());night=new VendorCapture(nightMode,camera,texture,main,main);
        night.allowDarkFocusSearch=true;
        night.start(90,null,()->{sounds++;return true;},(jpeg,retry)->completed++);
        Device.config.getStateCallback().onConfigured(session);
        ShadowSystemClock.advanceBy(Duration.ofMillis(800));Extension.preview.onCaptureStarted(session,null,0);
        assertEquals(0,Extension.captures);
        ShadowSystemClock.advanceBy(Duration.ofMillis(750));Extension.preview.onCaptureStarted(session,null,0);
        Extension.preview.onCaptureStarted(session,null,0);
        assertEquals(1,sounds);assertEquals(1,Extension.captures);
    }
    @Test public void daylightHdrKeepsFocusZoomAndExposureInBothRequestsAndWaitsForFocus(){
        night.cancel();
        Size size=new Size(640,480);
        MeteringRectangle[] target={new MeteringRectangle(180,90,50,50,850)};
        CaptureRequest source=Shadow.newInstanceOf(CaptureRequest.class);
        Source metadata=Shadow.extract(source);
        metadata.values.put(CaptureRequest.CONTROL_AF_MODE,CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
        metadata.values.put(CaptureRequest.CONTROL_AF_REGIONS,target);
        metadata.values.put(CaptureRequest.CONTROL_AE_REGIONS,target);
        metadata.values.put(CaptureRequest.CONTROL_ZOOM_RATIO,2f);
        metadata.values.put(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION,-2);
        Set<CaptureRequest.Key<?>> supported=new HashSet<>(metadata.values.keySet());
        VendorCapture.Options hdr=new VendorCapture.Options(VendorCapture.HDR,size,size,8000,supported,true,true);
        assertTrue(hdr.keepsFraming(source,2f,-2,false,false));
        for(CaptureRequest.Key<?> key:metadata.values.keySet()){
            supported.remove(key);assertFalse(key.toString(),hdr.keepsFraming(source,2f,-2,false,false));supported.add(key);
        }
        assertFalse(hdr.keepsFraming(source,2f,-2,true,false));
        Handler main=new Handler(Looper.getMainLooper());night=new VendorCapture(hdr,camera,texture,main,main);
        night.start(90,source,()->{sounds++;return true;},(jpeg,fallback)->completed++);
        assertEquals(VendorCapture.HDR,Device.config.getExtension());
        Device.config.getStateCallback().onConfigured(session);
        assertArrayEquals(target,Device.preview.get(CaptureRequest.CONTROL_AF_REGIONS));
        assertEquals(Float.valueOf(2f),Device.preview.get(CaptureRequest.CONTROL_ZOOM_RATIO));
        assertEquals(Integer.valueOf(-2),Device.preview.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION));
        ShadowSystemClock.advanceBy(Duration.ofMillis(210));
        TotalCaptureResult feedback=ShadowTotalCaptureResult.newTotalCaptureResult();
        ShadowTotalCaptureResult state=Shadow.extract(feedback);
        state.set(CaptureResult.CONTROL_AF_STATE,CameraMetadata.CONTROL_AF_STATE_PASSIVE_SCAN);
        state.set(CaptureResult.CONTROL_AE_STATE,CameraMetadata.CONTROL_AE_STATE_CONVERGED);
        Extension.preview.onCaptureStarted(session,null,0);
        Extension.preview.onCaptureResultAvailable(session,null,feedback);assertEquals(0,sounds);
        feedback=ShadowTotalCaptureResult.newTotalCaptureResult();state=Shadow.extract(feedback);
        state.set(CaptureResult.CONTROL_AE_STATE,CameraMetadata.CONTROL_AE_STATE_CONVERGED);
        state.set(CaptureResult.CONTROL_AF_STATE,CameraMetadata.CONTROL_AF_STATE_PASSIVE_FOCUSED);
        Extension.preview.onCaptureResultAvailable(session,null,feedback);
        assertEquals(1,sounds);assertEquals(1,Extension.captures);
        assertArrayEquals(target,Device.still.get(CaptureRequest.CONTROL_AF_REGIONS));
        assertArrayEquals(target,Device.still.get(CaptureRequest.CONTROL_AE_REGIONS));
        assertEquals(Float.valueOf(2f),Device.still.get(CaptureRequest.CONTROL_ZOOM_RATIO));
        assertEquals(Integer.valueOf(-2),Device.still.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION));
    }
    @Test public void realCropZoomSurvivesDefaultRatioAndZeroWeightIsNotASubject(){
        Size size=new Size(640,480);
        CaptureRequest source=Shadow.newInstanceOf(CaptureRequest.class);
        Source metadata=Shadow.extract(source);
        android.graphics.Rect crop=new android.graphics.Rect(80,60,560,420);
        metadata.values.put(CaptureRequest.SCALER_CROP_REGION,crop);
        metadata.values.put(CaptureRequest.CONTROL_ZOOM_RATIO,1f);
        metadata.values.put(CaptureRequest.CONTROL_AF_REGIONS,new MeteringRectangle[]{new MeteringRectangle(0,0,0,0,0)});
        VendorCapture.Options day=new VendorCapture.Options(VendorCapture.AUTO,size,size,8000,
                Collections.singleton(CaptureRequest.SCALER_CROP_REGION),false,false);
        assertTrue(day.keepsFraming(source,1.33f,0,false,false));
        CaptureRequest.Builder b=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        day.apply(source,b);assertEquals(crop,b.get(CaptureRequest.SCALER_CROP_REGION));
        metadata.values.remove(CaptureRequest.SCALER_CROP_REGION);
        assertFalse(day.keepsFraming(source,1.33f,0,false,false));
    }
    @Test public void ordinarySceneSelectsAutoBacklightSelectsHdrAndMotionUsesStandardCamera(){
        android.app.Activity owner=org.robolectric.Robolectric.buildActivity(android.app.Activity.class).setup().get();
        Lens lens=new Lens(owner,new android.view.TextureView(owner),new LensRecoveryTest.Events());
        Size size=new Size(640,480);long now=4000;
        VendorCapture.Options day=new VendorCapture.Options(VendorCapture.AUTO,size,size,8000,Collections.emptySet(),false,false);
        VendorCapture.Options hdr=new VendorCapture.Options(VendorCapture.HDR,size,size,8000,Collections.emptySet(),false,false);
        ReflectionHelpers.setField(lens,"dayOptions",day);ReflectionHelpers.setField(lens,"hdrOptions",hdr);
        Vision.Result scene=new Vision.Result();
        scene.frameTime=now;scene.still=true;scene.light=new Guide.Light();scene.light.samplesAvailable=true;
        scene.light.mean=.42f;scene.advice=new Guide.Advice();scene.advice.id=-1;scene.p=new Guide.Pose(new float[17][3]);
        lens.update(scene);
        ReflectionHelpers.setField(lens,"latestPreview",Shadow.newInstanceOf(CaptureRequest.class));
        assertSame(day,lens.dayMode(0,0,.06f,now));
        assertNull(lens.dayMode(1,0,.06f,now));
        scene.tracking=true;scene.target=new android.graphics.RectF(.1f,.2f,.3f,.5f);
        scene.light.face=.34f;scene.light.clipped=.035f;scene.light.nearBlack=.18f;
        lens.update(scene);assertSame(hdr,lens.dayMode(1,0,.06f,now));
        assertNull(lens.dayMode(1,.11f,.06f,now));assertNull(lens.dayMode(1,0,.5f,now));
        ReflectionHelpers.setField(lens,"lastPhotoCompleted",now-500);assertNull(lens.dayMode(0,0,.06f,now));
    }

}
