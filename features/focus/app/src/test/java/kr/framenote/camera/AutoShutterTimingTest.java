package kr.framenote.camera;

import android.os.Looper;
import android.os.SystemClock;
import java.time.Duration;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class AutoShutterTimingTest {
    private static Vision.Result portrait() {
        Vision.Result result=new Vision.Result();
        result.frameTime=result.subjectAt=SystemClock.elapsedRealtime();
        result.frameZoom=1;
        result.p=FramingThresholdTest.portrait(.65f,.35f);
        result.advice=Guide.frame(0,result.p,0,0);
        result.light=new Guide.Light();
        result.light.mean=result.light.face=.5f;
        return result;
    }

    private static final class TimingLens extends Lens {
        int attempts;
        boolean accepts=true;
        long lastRequest=-1;
        TimingLens(MainActivity app){super(app,app.view,app);}
        @Override boolean readyForAuto(Vision.Result frame,float shake){return true;}
        @Override boolean captureAvailable(){return true;}
        @Override boolean shoot(int people,float motion,float shake,boolean night){
            attempts++;lastRequest=SystemClock.elapsedRealtime();
            return accepts;
        }
    }

    private static TimingLens connect(MainActivity app){
        TimingLens lens=new TimingLens(app);app.lens=lens;
        app.resumed=app.connected=true;app.setAutoShutter(true);
        advance(2000);
        return lens;
    }
    private static void advance(long ms){ShadowSystemClock.advanceBy(Duration.ofMillis(ms));}
    private static void advanceTo(long time){
        long delay=time-SystemClock.elapsedRealtime();
        assertTrue("Test clock already passed "+time,delay>=0);
        advance(delay);
    }
    private static void checkBeforeCooldown(MainActivity app,TimingLens lens,long released){
        advanceTo(released+499);
        Runnable queued=ReflectionHelpers.getField(app,"burstTick");
        queued.run();assertEquals(1,lens.attempts);
        advanceTo(released+500);queued.run();
        assertEquals(2,lens.attempts);
        assertEquals(released+500,lens.lastRequest);
    }
    private static void drain(){Shadows.shadowOf(Looper.getMainLooper()).idle();}

    @Test public void firstReadyFramePostsImmediatelyAndRepeatWaitsForRealShutterCooldown(){
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()){
            MainActivity app=lifecycle.get();TimingLens lens=connect(app);
            app.apply(portrait());drain();assertEquals(0,lens.attempts);
            advance(220);app.apply(portrait());
            long qualified=SystemClock.elapsedRealtime();
            assertEquals(0,lens.attempts);
            drain();assertEquals(1,lens.attempts);assertEquals(qualified,lens.lastRequest);

            advance(90);app.shutterReleasing();app.saving=false;
            long released=SystemClock.elapsedRealtime();
            advanceTo(released+220);app.apply(portrait());
            advanceTo(released+440);app.apply(portrait());
            checkBeforeCooldown(app,lens,released);

            app.saving=false;
            advance(600);app.jitter=1;app.apply(portrait());drain();
            assertEquals(0,app.readySince);
            advance(10);app.jitter=0;app.apply(portrait());drain();
            assertEquals(2,lens.attempts);
            long startingSubject=app.firstReadySubject;
            advance(250);
            Vision.Result cached=portrait();cached.subjectAt=startingSubject;
            app.apply(cached);drain();assertEquals(2,lens.attempts);
            advance(1);app.apply(portrait());drain();assertEquals(3,lens.attempts);
        }
    }

    @Test public void staleOrDuplicateMeasurementsCannotReleaseTheFirstPhoto(){
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()){
            MainActivity app=lifecycle.get();TimingLens lens=connect(app);
            Vision.Result old=portrait();app.apply(old);drain();
            advance(600);app.apply(old);drain();assertEquals(0,lens.attempts);
            Vision.Result newScene=portrait();newScene.sceneCut=true;
            app.apply(newScene);drain();assertEquals(0,lens.attempts);
            advance(100);
            Vision.Result cached=portrait();cached.subjectAt=newScene.subjectAt;
            app.apply(cached);drain();assertEquals(0,lens.attempts);
            advance(100);app.apply(portrait());drain();assertEquals(1,lens.attempts);
        }
    }

    @Test public void reEnablingAutoKeepsPhysicalShutterCooldown(){
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()){
            MainActivity app=lifecycle.get();TimingLens lens=connect(app);
            app.apply(portrait());advance(200);app.apply(portrait());drain();
            assertEquals(1,lens.attempts);
            advance(25);app.shutterReleasing();app.saving=false;
            long released=SystemClock.elapsedRealtime();
            app.setAutoShutter(false);app.setAutoShutter(true);
            advanceTo(released+210);app.apply(portrait());
            advanceTo(released+410);app.apply(portrait());
            checkBeforeCooldown(app,lens,released);
        }
    }

    @Test public void aRejectedFirstRequestCanTryAgainWhenReady(){
        try(ActivityController<MainActivity> lifecycle=CameraWindowFixture.open()){
            MainActivity app=lifecycle.get();TimingLens lens=connect(app);
            app.apply(portrait());drain();
            lens.accepts=false;
            advance(180);app.apply(portrait());drain();assertEquals(1,lens.attempts);
            lens.accepts=true;
            advance(180);app.apply(portrait());drain();assertEquals(2,lens.attempts);
            assertTrue(app.saving);
        }
    }
}
