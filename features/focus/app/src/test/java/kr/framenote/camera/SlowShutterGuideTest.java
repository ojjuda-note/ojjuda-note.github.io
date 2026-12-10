package kr.framenote.camera;

import android.os.SystemClock;
import java.time.Duration;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class SlowShutterGuideTest {
    private static final class Camera extends Lens {
        boolean ready, rain;
        int ordinaryShots, longShots;
        Camera(MainActivity app){super(app,app.view,app);}
        @Override void setRainScene(boolean active,long time){super.setRainScene(active,time);rain=active;}
        @Override void clearTrailScenes(){super.clearTrailScenes();rain=false;}
        @Override float rainTeleRatio(){return 3;}
        @Override boolean captureAvailable(){return true;}
        @Override boolean readyForAuto(Vision.Result result,float shake){return true;}
        @Override boolean fireworksExposureReady(long now,float shake){return ready;}
        @Override boolean shootAutomaticFireworks(int people,float movement,float shake){longShots++;return ready;}
        @Override boolean shoot(int people,float movement,float shake,boolean night){ordinaryShots++;return true;}
    }

    private static Vision.Result frame(boolean rain,boolean fire){
        Vision.Result r=new Vision.Result();
        r.frameTime=r.subjectAt=SystemClock.elapsedRealtime();r.frameZoom=1;
        r.p=new Guide.Pose(new float[17][3]);
        r.advice=Guide.frame(-1,r.p,0,0);
        r.light=new Guide.Light();r.light.mean=r.light.face=.25f;
        r.rainStreaks=rain;r.fireworks=fire;r.still=true;
        return r;
    }
    private static Camera connect(MainActivity app){
        Camera camera=new Camera(app);app.lens=camera;app.connected=true;app.autoOn=false;
        app.sensing=true;app.jitter=.03f;return camera;
    }
    private static void analyze(MainActivity app,boolean rain,boolean fire){
        app.lastSensorAt=SystemClock.elapsedRealtimeNanos();app.apply(frame(rain,fire));
    }
    private static void advance(long ms){ShadowSystemClock.advanceBy(Duration.ofMillis(ms));}

    @Test public void guideNamesAndUsefulHintsFollowTheActualSceneAndClearOnLock(){
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity app=screen.get();Camera lens=connect(app);
            analyze(app,true,false);
            assertEquals("자동 · 빗줄기",app.mode.getText().toString());assertTrue(lens.rain);
            assertTrue(app.hint.getText().toString().contains("망원"));
            assertEquals("rain_streaks",app.activeTip);
            analyze(app,true,true);
            assertEquals("자동 · 불꽃놀이",app.mode.getText().toString());assertFalse(lens.rain);
            assertTrue(app.hint.getText().toString().contains("셔터"));
            assertEquals("firework_trails",app.activeTip);
            app.selectMode(0);analyze(app,true,false);
            assertFalse(lens.rain);assertNotEquals("rain_streaks",app.activeTip);
            app.selectMode(-1);analyze(app,true,false);
            screen.windowFocusChanged(false);assertFalse(lens.rain);
            assertNotEquals("자동 · 빗줄기",app.mode.getText().toString());
        }
    }

    @Test public void portraitsFrontCameraAndOldFramesNeverSelectSlowExposure(){
        Vision.Result r=frame(true,true);long time=r.frameTime;
        assertNull(SlowShutterScene.detect(r,true,true,time));
        assertNull(SlowShutterScene.detect(r,false,false,time));
        assertNull(SlowShutterScene.detect(r,true,false,time+1600));
        r.p=FramingThresholdTest.portrait(.65f,.35f);
        assertNull(SlowShutterScene.detect(r,true,false,time));
    }

    @Test public void automaticFireworkExposureIsGatedAtReleaseAndCannotRepeatImmediately(){
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity app=screen.get();Camera lens=connect(app);app.autoOn=true;
            Runnable release=ReflectionHelpers.getField(app,"burstTick");
            analyze(app,false,true);advance(250);analyze(app,false,true);
            assertEquals(0,app.readySince);release.run();assertEquals(0,lens.longShots);
            lens.ready=true;
            advance(200);analyze(app,false,true);advance(270);analyze(app,false,true);
            assertTrue(app.readySince>0);
            lens.ready=false;release.run();assertEquals(0,lens.longShots);
            lens.ready=true;
            advance(120);analyze(app,false,true);advance(270);analyze(app,false,true);release.run();
            assertEquals(1,lens.longShots);assertEquals(0,lens.ordinaryShots);
            app.shotFailed();advance(650);analyze(app,false,true);advance(280);analyze(app,false,true);
            release.run();assertEquals(1,lens.longShots);
            // A user can still time a manual shot while the automatic release cools down.
            app.capture();assertEquals(1,lens.ordinaryShots);
        }
    }

    @Test public void recoveredNightSkyKeepsItsToneAndOldSavedRecipesStillOpen() throws Exception {
        android.content.Context app=org.robolectric.RuntimeEnvironment.getApplication();
        MainActivity.Shot shot=new MainActivity.Shot();
        shot.takenAt=System.currentTimeMillis();shot.id=-1;shot.light=new Guide.Light();
        shot.light.mean=.12f;shot.light.holiday=true;shot.light.fireworkSky=true;
        java.io.File file=java.io.File.createTempFile("night-sky",".recipe",app.getCacheDir());
        try{
            new PendingPhotoRecipe(app,shot).write(file);
            Guide.Light restored=new PendingPhotoRecipe(file).shot.light;
            assertTrue(restored.fireworkSky);assertEquals(32,Photo.toneKey(0,restored,-1,false));
            // Version 2 appends one optional flag after the entire version 1 payload.
            try(java.io.RandomAccessFile legacy=new java.io.RandomAccessFile(file,"rw")){
                legacy.writeInt(1);legacy.setLength(legacy.length()-1);
            }
            Guide.Light previous=new PendingPhotoRecipe(file).shot.light;
            assertFalse(previous.fireworkSky);assertTrue(previous.holiday);
            assertEquals(Holiday.TONE,Photo.toneKey(0,previous,-1,false));
        }finally{file.delete();}
    }

    @Test public void bothReferencesCanBeFoundByNameAndHaveDeviceSpecificTips() throws Exception {
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).create()) {
            FieldTips book=new FieldTips(screen.get());
            FieldTips.Item rain=book.byKey.get("rain_streaks"),fire=book.byKey.get("firework_trails");
            assertTrue(rain.body.contains("1/20초"));assertTrue(rain.body.contains("1/10초"));assertTrue(rain.body.contains("1배"));
            assertTrue(fire.body.contains("ISO 50"));assertTrue(fire.body.contains("ND 16~32"));assertTrue(fire.body.contains("1~4초"));
            assertTrue(FieldTips.isContext(fire,-1,5,"firework_trails"));
            assertFalse(FieldTips.isContext(rain,-1,5,"firework_trails"));
        }
    }
}
