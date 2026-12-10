package kr.framenote.camera;

import android.app.Activity;
import android.app.NotificationManager;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CaptureFailure;
import android.hardware.camera2.CaptureRequest;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.ImageReader;
import android.media.SoundPool;
import android.os.Handler;
import android.os.SystemClock;
import android.view.TextureView;
import com.google.common.collect.ImmutableList;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.AudioDeviceInfoBuilder;
import org.robolectric.shadows.ShadowAudioManager;
import org.robolectric.shadows.ShadowCameraCaptureSessionImpl;
import org.robolectric.util.ReflectionHelpers.ClassParameter;
import org.robolectric.shadows.ShadowMediaActionSound;
import org.robolectric.shadows.ShadowSoundPool;
import org.robolectric.util.ReflectionHelpers;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,shadows=ShutterSoundTest.Session.class)
public class ShutterSoundTest {
    @Implements(className="android.hardware.camera2.impl.CameraCaptureSessionImpl",isInAndroidSdk=false)
    public static class Session extends ShadowCameraCaptureSessionImpl {
        static int stills,aborts;static boolean rejectNext;
        static CaptureRequest lastStill,preview;
        @Implementation protected int setRepeatingRequest(CaptureRequest q,CameraCaptureSession.CaptureCallback cb,Handler h){
            preview=q;return 1;
        }
        @Implementation protected int capture(CaptureRequest q,CameraCaptureSession.CaptureCallback cb,Handler h){
            if(rejectNext){rejectNext=false;throw new IllegalArgumentException("Optional ISP mode rejected");}
            lastStill=q;stills++;return stills;
        }
        @Implementation protected void abortCaptures(){aborts++;}
        @Implementation protected void close(){}
    }
    @Implements(SoundPool.class)
    public static class RefusingPool extends ShadowSoundPool {
        @Implementation protected int play(int sample,float left,float right,int priority,int loop,float rate){
            return 0;
        }
    }
    Activity activity;
    AudioManager audio;
    Lens lens;
    ShutterSound sound;
    ShadowSoundPool player;
    AudioDeviceInfo speaker,headphones;

    @Before public void setup() throws Exception {
        activity=Robolectric.buildActivity(Activity.class).setup().get();
        audio=activity.getSystemService(AudioManager.class);
        speaker=AudioDeviceInfoBuilder.newBuilder().setType(AudioDeviceInfo.TYPE_BUILTIN_SPEAKER).build();
        headphones=AudioDeviceInfoBuilder.newBuilder().setType(AudioDeviceInfo.TYPE_WIRED_HEADPHONES).build();
        lens=new Lens(activity,new TextureView(activity),new LensRecoveryTest.Events());
        lens.camera=(CameraDevice)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
        ReflectionHelpers.setField(lens.camera,"mCameraId","0");
        lens.session=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
        lens.reader=ImageReader.newInstance(64,64,ImageFormat.JPEG,2);
        lens.sensor=new Rect(0,0,64,64);
        sound=ReflectionHelpers.getField(lens,"shutterSound");
        sound.open("0");
        player=Shadow.extract((SoundPool)ReflectionHelpers.getField(sound,"pool"));
        Session.stills=Session.aborts=0;Session.rejectNext=false;Session.preview=Session.lastStill=null;
    }
    @After public void cleanup(){
        // The camera object has no native service in these tests.
        lens.camera=null;lens.session=null;lens.close();
    }
    private void route(AudioDeviceInfo device) {
        ((ShadowAudioManager)Shadow.extract(audio)).setAudioDevicesForAttributes(ShutterSound.ATTRIBUTES,ImmutableList.of(device));
    }
    private void loaded(){
        player.notifyResourceLoaded(R.raw.shutter_click,true);
    }
    @Implements(className="android.hardware.camera2.impl.CameraDeviceImpl",isInAndroidSdk=false)
    public static class RecordingDevice extends org.robolectric.shadows.ShadowCameraDeviceImpl {
        static CaptureRequest.Builder preview,still;
        @Implementation protected CaptureRequest.Builder createCaptureRequest(int template){
            CaptureRequest.Builder builder=super.createCaptureRequest(template);
            if(template==CameraDevice.TEMPLATE_PREVIEW)preview=builder;
            if(template==CameraDevice.TEMPLATE_STILL_CAPTURE)still=builder;
            return builder;
        }
    }
    @Test @Config(shadows=RecordingDevice.class) public void nearlyBlackRoomUpdatesBothPreviewAndManualShutter(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        lens.preview=new android.util.Size(640,480);lens.surface=lens.reader.getSurface();
        ReflectionHelpers.setField(lens,"evRange",new android.util.Range<>(-6,6));
        ReflectionHelpers.setField(lens,"step",1f/3);ReflectionHelpers.setField(lens,"aeRegions",1);
        ReflectionHelpers.setField(lens,"darkFps",new android.util.Range<>(5,30));
        Vision.Result r=new Vision.Result();r.p=new Guide.Pose(new float[17][3]);
        r.advice=new Guide.Advice();r.advice.id=-1;r.frameZoom=1;r.frameTime=SystemClock.elapsedRealtime();
        r.light=new Guide.Light();r.light.samplesAvailable=true;r.light.mean=.02f;r.light.nearBlack=.99f;
        lens.update(r);assertNotNull(Session.preview);
        assertEquals(Integer.valueOf(2),RecordingDevice.preview.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION));
        assertEquals(new android.util.Range<>(5,30),RecordingDevice.preview.get(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE));
        assertTrue(RecordingDevice.preview.get(CaptureRequest.CONTROL_AE_REGIONS)[0].getWidth()>30);
        assertTrue(lens.shoot(0,0,0));assertNotNull(Session.lastStill);
        assertEquals(Integer.valueOf(2),RecordingDevice.still.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION));
        assertNull(RecordingDevice.still.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        lens.surface=null;
    }

    @Test @Config(shadows={RecordingDevice.class,StillQualityTest.Characteristics.class})
    public void unsupportedQualityCombinationRetriesOneStillWithOneClick(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        ReflectionHelpers.setField(lens,"stillQuality",StillQualityTest.supported());
        Session.rejectNext=true;
        assertTrue(lens.shoot(0,0,0));assertEquals(1,Session.stills);
        assertEquals(1,player.getResourcePlaybacks(R.raw.shutter_click).size());
        assertNull(RecordingDevice.still.get(CaptureRequest.NOISE_REDUCTION_MODE));
    }
    @Test public void forcedPolicyEmitsOneFullGainClickBeforeEachFrontAndRearStill(){
        route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        loaded();audio.setRingerMode(AudioManager.RINGER_MODE_VIBRATE);
        assertTrue(lens.shoot(1,0,0));assertEquals(1,Session.stills);
        // Pending JPEG blocks another press and produces no extra click.
        assertFalse(lens.shoot(1,0,0));
        ReflectionHelpers.callInstanceMethod(lens,"finishPending");
        SystemClock.sleep(500);
        lens.front=true;audio.setRingerMode(AudioManager.RINGER_MODE_SILENT);
        assertTrue(lens.shoot(1,0,0));assertEquals(2,Session.stills);
        List<ShadowSoundPool.Playback> plays=player.getResourcePlaybacks(R.raw.shutter_click);
        assertEquals(2,plays.size());
        assertTrue(ShutterSound.lastPlayback(activity).contains("기기 지정"));
        assertEquals(AudioAttributes.FLAG_AUDIBILITY_ENFORCED,ShutterSound.ATTRIBUTES.getFlags() & AudioAttributes.FLAG_AUDIBILITY_ENFORCED);
        for(ShadowSoundPool.Playback playback:plays){
            assertEquals(1f,playback.leftVolume,0);assertEquals(1f,playback.rightVolume,0);
        }
    }
    @Test public void zeroVolumeSilentModesAndHeadphonesStillPreventUnforcedCapture(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(false);
        NotificationManager manager=activity.getSystemService(NotificationManager.class);
        shadowOf(manager).setNotificationPolicyAccessGranted(true);
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
        audio.setRingerMode(AudioManager.RINGER_MODE_NORMAL);
        audio.setStreamVolume(AudioManager.STREAM_SYSTEM,0,0);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        audio.setStreamVolume(AudioManager.STREAM_SYSTEM,1,0);
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
        audio.setRingerMode(AudioManager.RINGER_MODE_VIBRATE);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        audio.setRingerMode(AudioManager.RINGER_MODE_NORMAL);
        route(headphones);assertFalse(lens.shoot(0,0,0));
        ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        assertFalse(player.wasResourcePlayed(R.raw.shutter_click));
        route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(false);
        assertTrue(lens.shoot(0,0,0));assertEquals(1,Session.stills);
    }
    @Test public void unforcedDevicePlaysAtOneThirdOfPreviousGainAtLowAndFullSystemVolume(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(false);
        NotificationManager manager=activity.getSystemService(NotificationManager.class);
        shadowOf(manager).setNotificationPolicyAccessGranted(true);
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
        audio.setRingerMode(AudioManager.RINGER_MODE_NORMAL);
        audio.setStreamVolume(AudioManager.STREAM_RING,1,0);
        for(int level:new int[]{1,audio.getStreamMaxVolume(AudioManager.STREAM_SYSTEM)}){
            audio.setStreamVolume(AudioManager.STREAM_SYSTEM,level,0);
            assertTrue(lens.shoot(0,0,0));
            ReflectionHelpers.callInstanceMethod(lens,"finishPending");
        }
        List<ShadowSoundPool.Playback> plays=player.getResourcePlaybacks(R.raw.shutter_click);
        assertEquals(2,Session.stills);assertEquals(2,plays.size());
        assertTrue(ShutterSound.lastPlayback(activity).contains("앱에서 낮춘"));
        for(ShadowSoundPool.Playback playback:plays){
            assertEquals((1f / 6f) / 3f,playback.leftVolume,0);
            assertEquals((1f / 6f) / 3f,playback.rightVolume,0);
        }
    }
    @Test public void immediateDriverRetryRechecksTheRouteWithoutADuplicateClick(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertTrue(lens.shoot(1,0,0));
        long id=ReflectionHelpers.getField(lens,"shotId");
        assertTrue(retry(id));assertEquals(2,Session.stills);
        assertEquals(1,player.getResourcePlaybacks(R.raw.shutter_click).size());
        route(headphones);assertFalse(retry(id));assertEquals(2,Session.stills);
    }
    @Test public void coveringPreviewWhileDriverReportsFailureCannotIssueAnotherExposure(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertTrue(lens.shoot(1,0,0));
        assertEquals(1,Session.stills);
        CaptureRequest original=Session.lastStill;
        long id=ReflectionHelpers.getField(lens,"shotId");
        CameraCaptureSession.CaptureCallback callback=lens.stillCallback(original,id,60,true);
        lens.previewCovered(true);
        CaptureFailure failure=Shadow.newInstanceOf(CaptureFailure.class);
        assertFalse(failure.wasImageCaptured());
        callback.onCaptureFailed(lens.session,original,failure);
        assertEquals("Driver retries must not call session.capture while hidden",1,Session.stills);
        assertEquals(1,player.getResourcePlaybacks(R.raw.shutter_click).size());
        assertFalse(lens.pending);
    }
    @Test public void closingBeforeSensorStartsAbortsAlreadySoundedCameraRequest(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertTrue(lens.shoot(1,0,0));
        assertEquals(1,Session.stills);
        assertEquals(1,player.getResourcePlaybacks(R.raw.shutter_click).size());
        assertFalse(lens.exposureStarted());
        lens.camera=null;
        lens.close();
        assertEquals(1,Session.aborts);
        assertFalse(lens.pending);
    }
    private boolean retry(long id){
        return ReflectionHelpers.callInstanceMethod(lens,"submitShot",ClassParameter.from(long.class,id),
                ClassParameter.from(int.class,60),ClassParameter.from(boolean.class,false));
    }
    @Test @Config(sdk=30) public void olderAndroidBlocksHeadphoneRoutingAndKeepsForcedSpeakerInSilent(){
        loaded();ReflectionHelpers.setField(sound,"legacyForced",true);
        ShadowAudioManager policy=shadowOf(audio);
        policy.setOutputDevices(ImmutableList.of(speaker,headphones));
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        policy.setOutputDevices(ImmutableList.of(speaker));audio.setRingerMode(AudioManager.RINGER_MODE_SILENT);
        assertTrue(lens.shoot(0,0,0));assertEquals(1,Session.stills);
    }
    @Test @Config(shadows=RefusingPool.class) public void audioServerRefusalPreventsCameraSubmission(){
        loaded();route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);assertNotNull(lens.shutterSoundIssue);
        assertTrue(ShutterSound.lastPlayback(activity).contains("사진을 찍으면"));
    }
    @Test public void failedLoadOrClosedOutputCannotStartAStill(){
        route(speaker);ShadowMediaActionSound.setMustPlayShutterSound(true);
        player.notifyResourceLoaded(R.raw.shutter_click,false);
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
        sound.close();
        assertFalse(lens.shoot(0,0,0));assertEquals(0,Session.stills);
    }
}
