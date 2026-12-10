package kr.framenote.camera;

import android.util.Size;
import android.graphics.Bitmap;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33)
public class NightExposureTest {
    @Test public void manufacturerNightAdviceExpiresAndUnknownUsesTheLightMeter() {
        Lens lens = new Lens(org.robolectric.Robolectric.buildActivity(android.app.Activity.class).get(), null, null);
        org.robolectric.util.ReflectionHelpers.setField(lens, "hasPreviewReading", true);
        org.robolectric.util.ReflectionHelpers.setField(lens, "observedAt", 1000L);
        org.robolectric.util.ReflectionHelpers.setField(lens, "nightIndicator", android.hardware.camera2.CameraMetadata.EXTENSION_NIGHT_MODE_INDICATOR_ON);
        assertTrue(lens.wantsNight(1250));
        assertFalse(lens.wantsNight(1950));
        lens.observeLight(1200, 40_000_000L, 1900);
        org.robolectric.util.ReflectionHelpers.setField(lens, "nightIndicator", android.hardware.camera2.CameraMetadata.EXTENSION_NIGHT_MODE_INDICATOR_OFF);
        assertFalse(lens.wantsNight(1800));
        assertTrue(lens.wantsNight(1950));
        org.robolectric.util.ReflectionHelpers.setField(lens, "nightIndicator", null);
        assertTrue(lens.wantsNight(1800));
    }
    private Guide.Light room(float mean,float dark){
        Guide.Light light=new Guide.Light();
        light.samplesAvailable=true;light.mean=mean;light.nearBlack=dark;
        return light;
    }
    @Test public void texturedRoomTriggersRecoveryAndSettlesBeforeAuto(){
        Guide.Light dark=room(.083f,.749f);
        assertFalse(dark.almostBlack());
        assertTrue(Lens.recoverRoom(dark,false,false));
        Vision.Result r=new Vision.Result();
        r.p=new Guide.Pose(new float[17][3]);r.advice=new Guide.Advice();r.light=dark;
        Lens lens=new Lens(org.robolectric.Robolectric.buildActivity(android.app.Activity.class).get(),null,null);
        assertTrue(lens.waitingForRoomLight(r));
        r.light=room(.204f,.221f);r.frameTime=1300;
        assertFalse(r.light.needsRoomLift(true));assertFalse(lens.waitingForRoomLight(r));
        assertTrue(Lens.recoverRoom(r.light,true,false));
        org.robolectric.util.ReflectionHelpers.setField(lens,"roomRecovery",true);
        org.robolectric.util.ReflectionHelpers.setField(lens,"lastRoomExposureAt",1300L);
        assertTrue(lens.waitingForRoomLight(r));r.frameTime=1301;
        assertFalse(lens.waitingForRoomLight(r));
    }
    @Test public void protectsCityLightsSilhouetteAndWellExposedFace(){
        Guide.Light l=room(.09f,.7f);l.peaks=.08f;
        assertFalse(Lens.recoverRoom(l,false,false));
        l.peaks=0;l.hot=.03f;assertFalse(l.needsRoomLift(true));
        l.hot=0;
        Vision.Result r=new Vision.Result();r.light=l;r.advice=new Guide.Advice();
        r.p=new Guide.Pose(new float[17][3]);r.advice.id=14;
        assertTrue(r.preserveDarkExposure());assertFalse(Lens.recoverRoom(l,false,r.preserveDarkExposure()));
        r.advice.id=0;r.tracking=true;l.face=.4f;assertTrue(r.preserveDarkExposure());
        r.tracking=false;l.holiday=true;l.peaks=.02f;assertTrue(r.preserveDarkExposure());
        assertFalse(new Guide.Light().needsRoomLift(false));
    }
    @Test public void distinguishesFaintRoomStructureFromCoveredLensAndFlagsFailedResult(){
        int w=96,h=128;int[] pixels=new int[w*h];Guide.Pose pose=new Guide.Pose(new float[17][3]);
        java.util.Arrays.fill(pixels,android.graphics.Color.rgb(3,3,3));
        assertFalse(Vision.light(pixels,w,h,pose).darkRoomDetail());
        for(int y=h/4;y<h*3/4;y++)for(int x=w/4;x<w*3/4;x++)pixels[y*w+x]=android.graphics.Color.rgb(2,2,2);
        assertTrue(Vision.light(pixels,w,h,pose).darkRoomDetail());
        Bitmap original=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
        assertTrue(AutoCapture.collapsed(original,.012f));original.recycle();
    }
    @Test public void flagsLostJpegShadowsOnlyRelativeToBrighterPreview(){
        Bitmap bmp=Bitmap.createBitmap(48,48,Bitmap.Config.ARGB_8888);
        for(int y=0;y<48;y++)for(int x=0;x<48;x++){
            int gray=y<36?18:35;
            bmp.setPixel(x,y,android.graphics.Color.rgb(gray,gray,gray));
        }
        assertTrue(AutoCapture.collapsed(bmp,.21f));assertFalse(AutoCapture.collapsed(bmp,.10f));
        bmp.recycle();
    }
    @Test public void nightUsesAFullResolutionStillAndCompatibleFraming(){
        Size normal=new Size(4000,3000),near=new Size(3840,2880),tiny=new Size(1280,960),wide=new Size(3840,2160);
        assertEquals(near,VendorCapture.matchingJpeg(Arrays.asList(tiny,wide,near),normal));
        assertEquals(normal,VendorCapture.matchingJpeg(Arrays.asList(near,normal),normal));
        assertNull(VendorCapture.matchingJpeg(Arrays.asList(tiny,wide),normal));
        Size sameAspect=new Size(1440,1080);
        assertEquals(sameAspect,VendorCapture.matchingPreview(Arrays.asList(wide,sameAspect),tiny));
        assertNull(VendorCapture.matchingPreview(Arrays.asList(wide,normal),tiny));
    }
}
