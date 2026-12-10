package kr.framenote.camera;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.os.SystemClock;
import android.provider.MediaStore;
import java.time.Duration;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity;
import org.robolectric.shadows.ShadowPackageManager;
import org.robolectric.shadows.ShadowSystemClock;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class NightCameraSuggestionTest {
    private static Guide.Light dark() {
        Guide.Light light=new Guide.Light();
        light.samplesAvailable=true;
        light.mean=.10f;
        light.nearBlack=.62f;
        return light;
    }

    @Test public void requiresSustainedDarknessAndFreshMeasuredShakeTogether() {
        NightCameraSuggestion offer=new NightCameraSuggestion();
        Guide.Light light=dark();
        assertFalse(offer.update(light,1,100,100));
        assertFalse(offer.update(light,1,100,1050));
        assertFalse(offer.update(light,1,999,999));
        assertTrue(offer.update(light,1,1000,1000));
        assertTrue(offer.update(light,.51f,1050,1050));
        assertFalse(offer.update(light,.05f,1060,1060));
        assertFalse(offer.update(light,1,1100,1100));
        assertFalse(offer.update(light,-1,2000,2000));
        assertFalse(offer.update(light,1,2100,2100));
        assertFalse(offer.update(light,1,3000,5200));
        assertFalse(offer.update(light,1,5300,5300));
        light.mean=.7f;
        assertFalse(offer.update(light,1,6500,6500));
    }

    @Test public void coveredLensAndMissingImageSamplesDoNotTriggerTheSuggestion() {
        NightCameraSuggestion offer=new NightCameraSuggestion();
        Guide.Light light=dark();
        light.mean=0;light.nearBlack=1;
        assertFalse(offer.update(light,1,100,100));
        assertFalse(offer.update(light,1,1100,1100));
        light=dark();light.samplesAvailable=false;
        assertFalse(offer.update(light,1,2100,2100));
        assertFalse(offer.update(light,1,3100,3100));
    }

    private void installSystemCamera() {
        ShadowPackageManager pm=shadowOf(RuntimeEnvironment.getApplication().getPackageManager());
        String name="kr.example.stockcamera";
        ApplicationInfo app=new ApplicationInfo();
        app.packageName=name;app.flags=ApplicationInfo.FLAG_SYSTEM;app.enabled=true;
        PackageInfo pkg=new PackageInfo();pkg.packageName=name;pkg.applicationInfo=app;
        ActivityInfo activity=new ActivityInfo();activity.packageName=name;activity.name=name+".Photo";
        activity.applicationInfo=app;activity.enabled=true;activity.exported=true;
        pm.installPackage(pkg);pm.addOrUpdateActivity(activity);
        IntentFilter filter=new IntentFilter(MediaStore.ACTION_IMAGE_CAPTURE);
        filter.addCategory(Intent.CATEGORY_DEFAULT);
        pm.addIntentFilterForActivity(new ComponentName(name,activity.name),filter);
    }

    private static void frame(MainActivity host) {
        Vision.Result r=new Vision.Result();
        r.p=FramingThresholdTest.portrait(.65f,.35f);
        r.frameTime=r.subjectAt=SystemClock.elapsedRealtime();
        r.frameZoom=1;r.light=dark();r.advice=Guide.frame(0,r.p,0,0);
        host.sensing=true;host.lastSensorAt=SystemClock.elapsedRealtimeNanos();host.jitter=1;
        host.apply(r);
    }

    private static void qualify(MainActivity host) {
        host.connected=true;host.autoOn=false;
        frame(host);
        assertEquals("기본카메라",host.stockCameraButton.getText());
        ShadowSystemClock.advanceBy(Duration.ofMillis(980));
        frame(host);
    }

    @Test public void aSingleTapOpensOneShotCameraAndCancellationReturnsToFocus() {
        installSystemCamera();
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity host=screen.get();
            qualify(host);
            assertEquals("기본카메라로 찍기",host.stockCameraButton.getText());
            assertNull(shadowOf(host).getNextStartedActivity());
            host.stockCameraButton.setPressed(true);
            host.sensing=false;
            org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMillis(1650));
            assertEquals("기본카메라로 찍기",host.stockCameraButton.getText());
            host.stockCameraButton.setPressed(false);
            host.stockCameraButton.performClick();
            ShadowActivity.IntentForResult sent=shadowOf(host).getNextStartedActivityForResult();
            assertNotNull(sent);assertEquals(StockPhoto.REQUEST,sent.requestCode);
            assertEquals(MediaStore.ACTION_IMAGE_CAPTURE,sent.intent.getAction());
            assertNotNull(sent.intent.getParcelableExtra(MediaStore.EXTRA_OUTPUT));
            host.onActivityResult(StockPhoto.REQUEST,Activity.RESULT_CANCELED,null);
            assertFalse(StockPhoto.awaiting(host));assertFalse(host.isFinishing());
            screen.pause().resume();
            assertEquals("기본카메라",host.stockCameraButton.getText());
        }
    }

    @Test public void focusLossImmediatelyHidesOfferAndReturningRequiresNewEvidence() {
        installSystemCamera();
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity host=screen.get();
            qualify(host);
            assertEquals("기본카메라로 찍기",host.stockCameraButton.getText());
            screen.windowFocusChanged(false);
            assertEquals("기본카메라",host.stockCameraButton.getText());
            screen.windowFocusChanged(true);
            host.connected=true;frame(host);
            assertEquals("기본카메라",host.stockCameraButton.getText());
        }
    }

    @Test public void noCaptureHandlerLeavesTheOrdinaryCameraButton() {
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity host=screen.get();
            assertNull(new Intent(MediaStore.ACTION_IMAGE_CAPTURE).resolveActivity(host.getPackageManager()));
            qualify(host);
            assertEquals("기본카메라",host.stockCameraButton.getText());
            assertNull(shadowOf(host).getNextStartedActivity());
        }
    }
}
