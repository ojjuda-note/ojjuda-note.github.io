package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import java.io.File;
import java.io.FileOutputStream;
import org.robolectric.RuntimeEnvironment;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;
import android.util.Size;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowCameraCharacteristics;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30, shadows=StillQualityTest.Characteristics.class)
public class StillQualityTest {
    @Implements(CameraCharacteristics.class)
    public static class Characteristics extends ShadowCameraCharacteristics {
        @Implementation protected List<CaptureRequest.Key<?>> getAvailableCaptureRequestKeys(){
            return Arrays.asList(CaptureRequest.CONTROL_SCENE_MODE,CaptureRequest.NOISE_REDUCTION_MODE,
                    CaptureRequest.EDGE_MODE,CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE,CaptureRequest.TONEMAP_MODE,
                    CaptureRequest.SHADING_MODE,CaptureRequest.HOT_PIXEL_MODE);
        }
    }
    static StillQuality supported(){
        CameraCharacteristics camera=ShadowCameraCharacteristics.newCameraCharacteristics();
        Characteristics c=Shadow.extract(camera);
        c.set(CameraCharacteristics.CONTROL_AVAILABLE_MODES,new int[]{1,2});
        c.set(CameraCharacteristics.CONTROL_AVAILABLE_SCENE_MODES,new int[]{0,CameraMetadata.CONTROL_SCENE_MODE_NIGHT});
        c.set(CameraCharacteristics.NOISE_REDUCTION_AVAILABLE_NOISE_REDUCTION_MODES,new int[]{0,1,2});
        c.set(CameraCharacteristics.EDGE_AVAILABLE_EDGE_MODES,new int[]{0,1,2});
        c.set(CameraCharacteristics.COLOR_CORRECTION_AVAILABLE_ABERRATION_MODES,new int[]{0,1,2});
        c.set(CameraCharacteristics.TONEMAP_AVAILABLE_TONE_MAP_MODES,new int[]{CameraMetadata.TONEMAP_MODE_HIGH_QUALITY});
        c.set(CameraCharacteristics.SHADING_AVAILABLE_MODES,new int[]{CameraMetadata.SHADING_MODE_HIGH_QUALITY});
        c.set(CameraCharacteristics.HOT_PIXEL_AVAILABLE_HOT_PIXEL_MODES,new int[]{CameraMetadata.HOT_PIXEL_MODE_HIGH_QUALITY});
        return new StillQuality(camera);
    }
    @Test public void onlyAStationaryNightShotRequestsTheAdvertisedNightScene(){
        StillQuality quality=supported();
        CaptureRequest.Builder night=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        assertTrue(quality.apply(night,true));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_SCENE_MODE_NIGHT),night.get(CaptureRequest.CONTROL_SCENE_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_MODE_USE_SCENE_MODE),night.get(CaptureRequest.CONTROL_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.NOISE_REDUCTION_MODE_HIGH_QUALITY),night.get(CaptureRequest.NOISE_REDUCTION_MODE));
        CaptureRequest.Builder day=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        assertTrue(quality.apply(day,false));assertNull(day.get(CaptureRequest.CONTROL_SCENE_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.EDGE_MODE_HIGH_QUALITY),day.get(CaptureRequest.EDGE_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.TONEMAP_MODE_HIGH_QUALITY),day.get(CaptureRequest.TONEMAP_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.SHADING_MODE_HIGH_QUALITY),day.get(CaptureRequest.SHADING_MODE));
        assertEquals(Integer.valueOf(CameraMetadata.HOT_PIXEL_MODE_HIGH_QUALITY),day.get(CaptureRequest.HOT_PIXEL_MODE));
        CaptureRequest.Builder basic=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        assertFalse(new StillQuality(ShadowCameraCharacteristics.newCameraCharacteristics()).apply(basic,true));
        assertNull(basic.get(CaptureRequest.NOISE_REDUCTION_MODE));assertNull(basic.get(CaptureRequest.CONTROL_MODE));
    }
    @Test public void captureSelectsDetailedRegularJpegAndSkipsDeepInBetweenCrops(){
        Size normal=new Size(4000,3000),wider=new Size(3840,2160),higher=new Size(4608,3456),large=new Size(8192,6144);
        assertEquals(higher,StillQuality.prefer(normal,higher));
        assertEquals(normal,StillQuality.prefer(normal,large));
        assertEquals(normal,StillQuality.prefer(wider,normal));
        assertEquals(large,StillQuality.prefer(new Size(1920,1080),large));
        float[] optics={1,3};
        assertEquals(1.225f,StillQuality.detailZoom(2,3,optics,1.225f),.001f);
        assertEquals(3,StillQuality.detailZoom(2.9f,3,optics,1.225f),0);
        assertEquals(1,StillQuality.detailZoom(3,1,optics,1.225f),0);
        assertEquals(2,StillQuality.detailZoom(1.95f,3,new float[]{1,2,3},1.225f),0);
        assertTrue(StillQuality.lensScore(12_000_000,.7f,true,false,true)>StillQuality.lensScore(2_000_000,.7f,false,false,false));
    }
    @Test @GraphicsMode(GraphicsMode.Mode.NATIVE)
    public void reopeningLoadsDetailFromTheSavedFile() throws Exception {
        File image=new File(RuntimeEnvironment.getApplication().getCacheDir(),"gallery-review.png");
        Bitmap source=Bitmap.createBitmap(2048,1536,Bitmap.Config.ARGB_8888);
        try(FileOutputStream bytes=new FileOutputStream(image)){assertTrue(source.compress(Bitmap.CompressFormat.PNG,100,bytes));}
        source.recycle();
        Bitmap review=Photo.readReview(RuntimeEnvironment.getApplication(),Uri.fromFile(image));
        assertEquals(1280,review.getWidth());assertEquals(960,review.getHeight());review.recycle();
    }
    @Test @GraphicsMode(GraphicsMode.Mode.NATIVE)
    public void storedReviewResolvesTwoPixelBarsWithoutEnlargingSmallSources(){
        Bitmap source=Bitmap.createBitmap(2560,1440,Bitmap.Config.ARGB_8888);
        int[] stripe=new int[source.getWidth()];
        for(int x=0;x<stripe.length;x++)stripe[x]=((x/2)&1)==0?Color.BLACK:Color.WHITE;
        for(int y=0;y<source.getHeight();y++)source.setPixels(stripe,0,stripe.length,0,y,stripe.length,1);
        Bitmap review=Photo.reviewBitmap(source,0,false);
        assertEquals(1280,review.getWidth());assertEquals(720,review.getHeight());
        assertTrue(Math.abs(Color.red(review.getPixel(600,250))-Color.red(review.getPixel(601,250)))>180);
        Bitmap small=Bitmap.createBitmap(320,240,Bitmap.Config.ARGB_8888);
        Bitmap upright=Photo.reviewBitmap(small,90,false);
        assertEquals(240,upright.getWidth());assertEquals(320,upright.getHeight());
        upright.recycle();small.recycle();review.recycle();source.recycle();
    }
}
