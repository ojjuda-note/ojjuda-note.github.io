package kr.framenote.camera;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.Display;
import android.view.View;

import java.time.Duration;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;

import static org.junit.Assert.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30)
public class ForegroundShutterTest {
    private static final class CountingLens extends Lens {
        int requests;

        CountingLens(MainActivity activity) { super(activity,activity.view,activity); }
        @Override boolean captureAvailable() { return true; }
        @Override boolean readyForAuto(Vision.Result frame,float shake) { return true; }
        @Override boolean shoot(int people,float motion,float shake,boolean merged) {
            requests++;
            return true;
        }
    }

    private static CountingLens connect(MainActivity app) {
        CountingLens lens=new CountingLens(app);
        app.lens=lens;
        app.connected=true;
        return lens;
    }

    private static void advance(long millis) {
        ShadowSystemClock.advanceBy(Duration.ofMillis(millis));
    }

    private static Vision.Result portrait() {
        Vision.Result frame=new Vision.Result();
        frame.frameTime=frame.subjectAt=SystemClock.elapsedRealtime();
        frame.frameZoom=1;
        frame.p=FramingThresholdTest.portrait(.65f,.35f);
        frame.advice=Guide.frame(0,frame.p,0,0);
        frame.light=new Guide.Light();
        frame.light.mean=frame.light.face=.5f;
        return frame;
    }

    private static Runnable burst(MainActivity app) {
        return ReflectionHelpers.getField(app,"burstTick");
    }

    @Test public void windowCoverCancelsQueuedBurstAndReturnNeedsFreshFrames() {
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()) {
            MainActivity app=lifecycle.get();
            CountingLens lens=connect(app);
            app.autoOn=true;
            advance(2000);
            app.apply(portrait());
            advance(220);
            app.apply(portrait());
            assertTrue("The shutter must actually be queued",app.readySince>0);
            assertEquals("The ready frame posts its shutter to the main queue",0,lens.requests);
            // The controller can drain the main queue before delivering a window focus event.
            // Deliver the application's focus-loss callback first to exercise a cover that won the race.
            app.onWindowFocusChanged(false);
            assertFalse(app.captureWindowVisible());
            lifecycle.windowFocusChanged(false);
            assertTrue("The system can take focus before pausing our activity",app.resumed);
            advance(40);
            burst(app).run();
            app.capture();
            assertFalse(app.canReleaseVendor());
            assertEquals(0,lens.requests);
            lifecycle.windowFocusChanged(true);
            app.connected=true;
            burst(app).run();
            assertEquals("A pending burst must not replay after return",0,lens.requests);
            advance(220);app.apply(portrait());
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertEquals("One observation after returning cannot establish stability",0,lens.requests);
            advance(220);app.apply(portrait());
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertEquals(1,lens.requests);
        }
    }

    @Test public void cameraConnectionBeforeFirstFocusCannotArmTheShutter() {
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class)
                .create().start().resume().visible().topActivityResumed(true)) {
            CameraWindowFixture.showWindow(lifecycle);
            MainActivity app=lifecycle.get();
            CountingLens lens=connect(app);
            assertFalse(app.hasWindowFocus());
            app.capture();
            assertEquals(0,lens.requests);
            lifecycle.windowFocusChanged(true);
            app.connected=true;
            app.capture();
            assertEquals(1,lens.requests);
        }
    }

    @Test public void nonTopResumedWindowCannotShootEvenWhileVisibleAndFocused() {
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()) {
            MainActivity app=lifecycle.get();
            CountingLens lens=connect(app);
            assertTrue(app.canReleaseVendor());
            lifecycle.topActivityResumed(false);
            assertTrue(app.resumed);
            app.capture();
            assertFalse(app.canReleaseVendor());
            assertEquals(0,lens.requests);
            lifecycle.topActivityResumed(true);
            app.connected=true;
            app.capture();
            assertEquals(1,lens.requests);
        }
    }

    private static void signal(MainActivity activity,String action) {
        activity.sendBroadcast(new Intent(action));
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    @Test public void screenOffCancelsPalmCountdownAndScreenOnAloneDoesNotUnlockCamera() {
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()) {
            MainActivity app=lifecycle.get();
            CountingLens lens=connect(app);
            PowerManager power=app.getSystemService(PowerManager.class);
            KeyguardManager keyguard=app.getSystemService(KeyguardManager.class);
            lens.front=true;
            ReflectionHelpers.setField(app,"palmEnabled",true);
            for(int i=0;i<2;i++) {
                advance(400);
                ReflectionHelpers.callInstanceMethod(app,"observePalm",
                        from(boolean.class,true),from(boolean.class,false),from(long.class,SystemClock.elapsedRealtime()));
            }
            assertTrue((long)ReflectionHelpers.getField(app,"palmDue")>0);
            Shadows.shadowOf(power).setIsInteractive(false);
            // A queued Camera2/vendor release can be delivered before SCREEN_OFF reaches our receiver.
            assertFalse(app.canReleaseVendor());
            signal(app,Intent.ACTION_SCREEN_OFF);
            assertEquals(0L,(long)ReflectionHelpers.getField(app,"palmDue"));
            Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(4));
            app.capture();
            assertEquals(0,lens.requests);
            Shadows.shadowOf(keyguard).setKeyguardLocked(true);
            Shadows.shadowOf(keyguard).setIsDeviceLocked(true);
            Shadows.shadowOf(power).setIsInteractive(true);
            signal(app,Intent.ACTION_SCREEN_ON);
            app.capture();
            assertFalse(app.canReleaseVendor());
            assertEquals(0,lens.requests);
            Shadows.shadowOf(keyguard).setIsDeviceLocked(false);
            Shadows.shadowOf(keyguard).setKeyguardLocked(false);
            signal(app,Intent.ACTION_USER_PRESENT);
            lifecycle.windowFocusChanged(true);
            app.connected=true;
            assertEquals("Unlocking cannot replay an old palm",0,lens.requests);
            app.capture();
            assertEquals(1,lens.requests);
        }
    }

    @Test public void hiddenWindowAndInactivePreviewDisplayBlockNewShots() {
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()) {
            MainActivity app=lifecycle.get();
            CountingLens lens=connect(app);
            app.getWindow().getDecorView().setVisibility(View.INVISIBLE);
            app.capture();
            assertFalse(app.canReleaseVendor());
            assertEquals(0,lens.requests);
            app.getWindow().getDecorView().setVisibility(View.VISIBLE);
            app.connected=true;
            Display display=app.view.getDisplay();
            assertNotNull(display);
            Shadows.shadowOf(display).setState(Display.STATE_OFF);
            app.capture();
            assertFalse(app.canReleaseVendor());
            assertEquals(0,lens.requests);
            Shadows.shadowOf(display).setState(Display.STATE_ON);
            lifecycle.windowFocusChanged(true);
            app.connected=true;
            app.capture();
            assertEquals(1,lens.requests);
        }
    }
}
