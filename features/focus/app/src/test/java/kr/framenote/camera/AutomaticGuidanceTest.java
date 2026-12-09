package kr.framenote.camera;

import android.hardware.SensorEvent;
import android.os.SystemClock;
import android.view.View;
import java.time.Duration;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class AutomaticGuidanceTest {
    private static Vision.Result frame(long time, boolean person){
        Vision.Result r=new Vision.Result();
        r.p=person?FramingThresholdTest.portrait(.65f,.35f):new Guide.Pose(new float[17][3]);
        r.frameTime=r.subjectAt=time;r.frameZoom=1;r.still=true;
        r.light=new Guide.Light();r.light.mean=r.light.face=.55f;r.scenic=!person;
        r.advice=Guide.frame(0,r.p,0,0);r.advice.ready=true;
        return r;
    }
    private static void advance(long ms){ShadowSystemClock.advanceBy(Duration.ofMillis(ms));}

    @Test public void oneChartInstructionClearsWhenAlignedAndReturnsOnlyForPersistentMismatch(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity app=owner.get();app.autoOn=false;
            Vision.Result r=frame(SystemClock.elapsedRealtime(),true);r.portraitMode=6;
            app.apply(r);
            assertEquals("걸어갈 쪽에 여백을 남겨요",app.hint.getText().toString());
            r.portraitAligned=true;r.advice.ready=false;app.apply(r);
            assertEquals("",app.hint.getText().toString());assertEquals(0f,app.hint.getAlpha(),0f);
            assertEquals(View.GONE,app.coach.getVisibility());
            assertEquals(View.INVISIBLE,app.heightBadge.getVisibility());
            r.portraitAligned=false;app.apply(r);advance(200);app.apply(r);
            assertEquals("",app.hint.getText().toString());
            r.portraitAligned=r.advice.ready=true;app.apply(r);
            r.portraitAligned=false;app.apply(r);advance(350);app.apply(r);
            assertEquals(PortraitComposition.TIPS[6],app.hint.getText().toString());
            assertEquals(1f,app.hint.getAlpha(),0f);
        }
    }

    @Test public void aFixedFilterStillAdjustsZoomUntilThePhotographerSelectsAManualRatio(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity app=owner.get();
            Lens lens=new Lens(app,app.view,app){
                @Override boolean captureAvailable(){return true;}
                @Override boolean setZoom(float wanted,boolean manual){zoom=wanted;manualZoom=manual;return true;}
            };
            ReflectionHelpers.setField(lens,"hardwareZoom",3f);
            ReflectionHelpers.setField(lens,"photo",new android.util.Size(6000,4000));
            lens.setFilterCapture(true);
            advance(1000);
            Vision.Result r=frame(SystemClock.elapsedRealtime(),true);r.advice.scale=1.5f;
            lens.update(r);
            assertTrue(lens.zoom>1f);
            lens.setZoom(2,true);advance(1000);
            r.frameZoom=2;r.advice.scale=.6f;lens.update(r);
            assertEquals(2,lens.zoom,0f);
        }
    }

    @Test public void repeatedStepsDisarmAndCachedSubjectsCannotRestartTheShutter(){
        AutoShutterMotion motion=new AutoShutterMotion();
        motion.acceleration(11.9f,100);motion.acceleration(9.8f,220);
        assertFalse(motion.paused());assertTrue(motion.blocksRelease(300));
        motion.acceleration(11.7f,580);assertTrue(motion.paused());
        Vision.Result stale=frame(1450,true);stale.subjectAt=300;
        motion.frame(stale,true,1450);assertTrue(motion.paused());
        motion.frame(frame(1650,true),true,1650);
        motion.frame(frame(1850,true),true,1850);
        assertTrue(motion.paused());
        motion.frame(frame(2050,true),true,2050);assertFalse(motion.paused());
    }

    @Test public void pointingAtGroundStaysPausedAndDeliberateOverheadFoodCanRearm(){
        AutoShutterMotion motion=new AutoShutterMotion();
        motion.pitch(73f,100);
        for(long time=500;time<=2500;time+=200)motion.frame(frame(time,false),true,time);
        assertTrue(motion.paused());
        for(long time=2700;time<=3100;time+=200){
            Vision.Result r=frame(time,false);r.food=new Food.Frame(Food.OVERHEAD);r.recognizedFood=true;r.sceneEvidenceAt=time;
            motion.frame(r,true,time);
        }
        assertFalse(motion.paused());
        motion.frame(frame(3300,false),true,3300);assertTrue(motion.paused());
        motion.pitch(30,3400);
        motion.frame(frame(3500,false),true,3500);motion.frame(frame(3700,false),true,3700);
        motion.frame(frame(3900,false),true,3900);assertTrue(motion.paused());
        for(long time=4100;time<=4500;time+=200){
            Vision.Result scenery=frame(time,false);scenery.landscapeVerified=true;
            motion.frame(scenery,true,time);
        }
        assertFalse(motion.paused());
    }

    @Test public void repeatedWideSceneChangesPauseWithoutAnAccelerometer(){
        AutoShutterMotion motion=new AutoShutterMotion();
        for(long time=100;time<=500;time+=200){
            Vision.Result r=frame(time,true);r.sceneCut=true;motion.frame(r,false,time);
        }
        assertTrue(motion.paused());
        for(long time=1100;time<=1500;time+=200)motion.frame(frame(time,true),true,time);
        assertFalse(motion.paused());
    }

    @Test public void loweringPhoneCancelsQueuedAutoButTapStillWorks(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity app=owner.get();int[] shots={0};
            app.lens=new Lens(app,app.view,app){
                @Override boolean readyForAuto(Vision.Result r,float shake){return true;}
                @Override boolean captureAvailable(){return true;}
                @Override boolean shoot(int count,float movement,float shake,boolean night){shots[0]++;return true;}
            };
            app.resumed=app.connected=app.autoOn=app.sensing=true;
            advance(1000);app.apply(frame(SystemClock.elapsedRealtime(),true));
            advance(220);app.apply(frame(SystemClock.elapsedRealtime(),true));
            advance(220);app.apply(frame(SystemClock.elapsedRealtime(),true));
            assertTrue(app.readySince>0);
            SensorEvent e=ReflectionHelpers.callConstructor(SensorEvent.class,ReflectionHelpers.ClassParameter.from(int.class,3));
            e.timestamp=SystemClock.elapsedRealtimeNanos();e.sensor=app.gravity;e.values[2]=9.81f;
            app.onSensorChanged(e);assertTrue(app.shutterMotion.paused());assertEquals(0,app.readySince);
            advance(30);Runnable tick=ReflectionHelpers.getField(app,"burstTick");tick.run();assertEquals(0,shots[0]);
            app.capture();assertEquals(1,shots[0]);
        }
    }
}
