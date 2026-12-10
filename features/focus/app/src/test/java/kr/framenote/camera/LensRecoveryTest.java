package kr.framenote.camera;

import android.app.Activity;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CameraMetadata;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.TextureView;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowImageReader;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class LensRecoveryTest {
    static final class Events implements Lens.Events {
        int failures;
        public void aspect(int w,int h){}
        public void opened(){}
        public void failed(String text){}
        public void jpeg(byte[] data,int rotation){}
        public void shotFailed(){failures++;}
    }

    private static Lens lens(Events events){
        Activity a=Robolectric.buildActivity(Activity.class).setup().get();
        return new Lens(a,new TextureView(a),events);
    }
    @Test public void zoomBudgetUsesResolutionAvailableOpticsAndLight(){
        assertEquals(1.225f,Lens.zoomLimit(3,1,12_000_000,false),.01f);
        assertEquals(3,Lens.zoomLimit(3,3,12_000_000,false),0);
        assertEquals(1,Lens.zoomLimit(3,3,12_000_000,true),0);
        assertEquals(1,Lens.zoomLimit(3,1,5_000_000,false),0);
        assertEquals(1.2f,Lens.zoomLimit(1.2f,1.8f,20_000_000,false),0);
        Lens lens=lens(new Events());
        lens.observeLight(800,33_000_000L,100);
        assertEquals(Boolean.TRUE,ReflectionHelpers.getField(lens,"dimCapture"));
        lens.observeLight(100,8_000_000L,200);lens.observeLight(100,8_000_000L,1200);
        assertEquals(Boolean.TRUE,ReflectionHelpers.getField(lens,"dimCapture"));
        lens.observeLight(100,8_000_000L,2100);
        assertEquals(Boolean.FALSE,ReflectionHelpers.getField(lens,"dimCapture"));
    }
    @Test public void supportedFocusWhiteBalanceAndIndoorFlickerAreRequested(){
        Lens lens=lens(new Events());
        CaptureRequest.Builder b=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        lens.applyFocusAndColor(b);assertNull(b.get(CaptureRequest.CONTROL_AF_MODE));
        assertNull(b.get(CaptureRequest.CONTROL_AWB_MODE));assertNull(b.get(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE));
        ReflectionHelpers.setField(lens,"singleAf",true);ReflectionHelpers.setField(lens,"autoWb",true);
        ReflectionHelpers.setField(lens,"autoAntibanding",true);lens.applyFocusAndColor(b);
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AF_MODE_AUTO),b.get(CaptureRequest.CONTROL_AF_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AWB_MODE_AUTO),b.get(CaptureRequest.CONTROL_AWB_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_ANTIBANDING_MODE_AUTO),b.get(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE));
        ReflectionHelpers.setField(lens,"continuousAf",true);lens.applyFocusAndColor(b);
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE),b.get(CaptureRequest.CONTROL_AF_MODE));
        ReflectionHelpers.setField(lens,"wbSearchingSince",100L);
        assertFalse(lens.stableColor(250));assertTrue(lens.stableColor(1150));
    }

    @Test public void lostAndAbortedCallbacksAffectOnlyTheirOwnPendingStill(){
        Events events=new Events();Lens lens=lens(events);
        CaptureRequest first=ReflectionHelpers.callConstructor(CaptureRequest.class);
        CaptureRequest second=ReflectionHelpers.callConstructor(CaptureRequest.class);
        CameraCaptureSession.CaptureCallback old=lens.stillCallback(first,1,60,false);
        CameraCaptureSession.CaptureCallback current=lens.stillCallback(second,2,60,false);
        // A previous request can deliver more callbacks after its fallback or the next shot.
        lens.pending=true;ReflectionHelpers.setField(lens,"activeStill",second);
        old.onCaptureSequenceAborted(null,1);old.onCaptureBufferLost(null,first,null,3);
        assertTrue(lens.pending);assertEquals(0,events.failures);
        current.onCaptureBufferLost(null,second,null,4);current.onCaptureSequenceAborted(null,2);
        assertFalse(lens.pending);assertEquals(1,events.failures);
        lens.pending=true;ReflectionHelpers.setField(lens,"activeStill",first);
        old.onCaptureSequenceAborted(null,3);
        assertFalse(lens.pending);assertEquals(2,events.failures);
        lens.close();old.onCaptureBufferLost(null,first,null,5);assertEquals(2,events.failures);
    }

    @Implements(ImageReader.class)
    public static class ReaderShadow extends ShadowImageReader {
        static volatile Thread closedOn;
        @Implementation @Override protected void close(){
            closedOn=Thread.currentThread();super.close();
        }
    }

    @Test @Config(shadows=ReaderShadow.class)
    public void switchingWaitsForTheCurrentJpegCopyOffTheMainThread() throws Exception {
        Lens lens=lens(new Events());
        HandlerThread copier=new HandlerThread("jpeg-copy-test");copier.start();
        Handler callbacks=new Handler(copier.getLooper());
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        ReaderShadow.closedOn=null;
        lens.reader=ImageReader.newInstance(64,64,ImageFormat.JPEG,2);
        ReflectionHelpers.setField(lens,"jpegHandler",callbacks);
        callbacks.post(()->{
            entered.countDown();
            try{release.await(8,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}
        });
        try{
            assertTrue(entered.await(5,TimeUnit.SECONDS));
            lens.close();lens.close();
            assertNull(lens.reader);assertNull(ReaderShadow.closedOn);
        }finally{
            release.countDown();copier.join(5000);
        }
        assertFalse(copier.isAlive());assertSame(copier,ReaderShadow.closedOn);
    }
}
