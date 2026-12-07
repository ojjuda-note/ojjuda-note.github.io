package kr.framenote.camera;

import android.graphics.RectF;
import android.hardware.camera2.*;
import android.util.Range;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.*;
import org.robolectric.util.ReflectionHelpers;
import java.util.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30, shadows=ShutterTest.Characteristics.class)
public class ShutterTest {
    @Implements(CameraCharacteristics.class)
    public static class Characteristics extends ShadowCameraCharacteristics {
        @Implementation protected List<CaptureRequest.Key<?>> getAvailableCaptureRequestKeys(){
            return Arrays.asList(CaptureRequest.SENSOR_EXPOSURE_TIME,CaptureRequest.SENSOR_SENSITIVITY,
                    CaptureRequest.SENSOR_FRAME_DURATION,CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST);
        }
    }
    private static Shutter choose(int rate,long time,int iso,int maxIso,int analog,int hz){
        return Shutter.choose(rate,time,iso,100_000,1_000_000_000L,50,maxIso,analog,hz);
    }
    @Test public void speedTracksPeopleHandsAndZoom(){
        assertEquals(40,Shutter.targetRate(0,0,0,1,true));
        assertEquals(60,Shutter.targetRate(0,0,0,1,false));
        assertEquals(125,Shutter.targetRate(1,0,0,1,true));
        assertEquals(160,Shutter.targetRate(3,0,0,1,true));
        assertEquals(250,Shutter.targetRate(1,.11f,0,1,true));
        assertEquals(500,Shutter.targetRate(1,.30f,0,1,true));
        assertEquals(500,Shutter.targetRate(0,0,1.25f,1,false));
        assertTrue(Shutter.targetRate(1,0,0,3,true)>125);
    }
    @Test public void exposureProductAndDarkRoomNoiseLimit(){
        Shutter sunny=choose(500,20_000_000,100,6400,1600,0);
        assertEquals(2_000_000,sunny.exposureNs);assertEquals(1000,sunny.iso);
        Shutter dark=choose(500,40_000_000,1600,6400,1600,0);
        assertEquals(20_000_000,dark.exposureNs);assertEquals(3200,dark.iso);
        assertNull(choose(500,40_000_000,3200,6400,1600,0));
        assertNull(choose(125,4_000_000,100,6400,1600,0));
        Shutter lowRange=choose(250,40_000_000,200,400,400,0);
        assertEquals(20_000_000,lowRange.exposureNs);assertEquals(400,lowRange.iso);
        assertNull(choose(250,40_000_000,800,400,400,0));
    }
    @Test public void stableDimSubjectsCanTradeShutterTimeForLowerNoise() {
        Shutter still=choose(30,16_000_000,900,6400,1600,60);
        assertNotNull(still);assertEquals(33_333_332,still.exposureNs,2);
        assertTrue(still.iso<500);
        assertEquals(16_000_000d*900,still.exposureNs*(double)still.iso,25_000_000);
        assertNull(choose(30,16_000_000,100,6400,1600,0));
        Shutter moving=choose(250,16_000_000,900,6400,1600,60);
        assertNotNull(moving);assertTrue(moving.exposureNs<16_000_000);
    }

    @Test public void indoorFlickerUsesWholeCycles(){
        assertEquals(10_000_000,choose(500,32_000_000,100,6400,1600,50).exposureNs);
        assertEquals(8_333_333,choose(500,32_000_000,100,6400,1600,60).exposureNs);
        assertNull(choose(500,7_000_000,100,6400,1600,50));
        Shutter dim=choose(500,42_000_000,900,2000,1600,60);
        assertEquals(25_000_000,dim.exposureNs);assertTrue(dim.iso<=2000);
    }
    private Vision.Result pose(long when,float y){
        Vision.Result r=new Vision.Result();r.frameZoom=1;r.subjectAt=r.frameTime=when;
        float[][] p=new float[17][3];for(int i:new int[]{0,5,6,9})p[i]=new float[]{.5f,.5f,.95f};
        p[9][0]=y;r.p=new Guide.Pose(p);return r;
    }
    private Vision.Result group(long when,float y){
        Vision.Result r=pose(when,.5f);
        List<GroupSelfie.Face> faces=Arrays.asList(new GroupSelfie.Face(new RectF(.1f,.2f,.3f,.4f),1),
                new GroupSelfie.Face(new RectF(.6f,y,.8f,y+.2f),1));
        r.group=new GroupSelfie.Frame(faces,Collections.emptyList());return r;
    }
    @Test public void movementIncludesVerticalGesturesAndIndividualGroupMembers(){
        Shutter.Movement m=new Shutter.Movement();Vision.Result first=pose(1000,.4f), second=pose(1400,.55f);
        m.update(first,second);assertTrue(m.speed(1410)>.26f);
        m.update(second,second);assertTrue(m.speed(1500)>.26f);assertEquals(0,m.speed(3000),0);
        m.update(group(2100,.2f),group(2500,.32f));assertTrue(m.speed(2510)>.25f);
        second.frameZoom=1.2f;m.update(first,second);assertEquals(0,m.speed(1410),0);
    }
    private CaptureExposure lens(boolean manual){
        CameraCharacteristics c=ShadowCameraCharacteristics.newCameraCharacteristics();
        Characteristics props=Shadow.extract(c);
        props.set(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES,manual?new int[]{1}:new int[]{0});
        props.set(CameraCharacteristics.CONTROL_AE_AVAILABLE_MODES,new int[]{0,1});
        props.set(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE,new Range<Long>(100_000L,1_000_000_000L));
        props.set(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE,new Range<Integer>(50,6400));
        props.set(CameraCharacteristics.SENSOR_MAX_ANALOG_SENSITIVITY,1600);
        props.set(CameraCharacteristics.SENSOR_INFO_MAX_FRAME_DURATION,1_000_000_000L);
        props.set(CameraCharacteristics.CONTROL_POST_RAW_SENSITIVITY_BOOST_RANGE,new Range<Integer>(100,400));
        return new CaptureExposure(c);
    }
    private TotalCaptureResult result(int state){ return result(state,100,20_000_000L); }
    private TotalCaptureResult result(int state,int iso,long time){
        TotalCaptureResult r=ShadowTotalCaptureResult.newTotalCaptureResult();ShadowTotalCaptureResult attrs=Shadow.extract(r);
        attrs.set(CaptureResult.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON);
        attrs.set(CaptureResult.CONTROL_AE_STATE,state);attrs.set(CaptureResult.SENSOR_EXPOSURE_TIME,time);
        attrs.set(CaptureResult.SENSOR_SENSITIVITY,iso);attrs.set(CaptureResult.SENSOR_FRAME_DURATION,33_333_333L);
        attrs.set(CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST,150);
        return r;
    }
    private CaptureRequest.Builder still(){
        CaptureRequest.Builder b=ReflectionHelpers.callConstructor(CaptureRequest.Builder.class);
        b.set(CaptureRequest.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON);return b;
    }
    @Test public void deepRoomCollectsMoreLightWithoutExceedingQuarterSecondOrChangingPreview(){
        CaptureExposure manual=lens(true);CaptureRequest.Builder b=still();
        manual.meter(result(CameraMetadata.CONTROL_AE_STATE_SEARCHING,1600,50_000_000L),1000);
        assertTrue(manual.applyDeepRoom(b,1180));
        assertEquals(Long.valueOf(250_000_000L),b.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(1600),b.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertEquals(Long.valueOf(250_000_000L),b.get(CaptureRequest.SENSOR_FRAME_DURATION));
        assertEquals(Integer.valueOf(150),b.get(CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST));
        assertFalse(manual.applyDeepRoom(still(),2500));assertFalse(lens(false).applyDeepRoom(still(),1100));
    }
    @Test public void stillRequestAppliesTimeSensitivityFrameAndBoost(){
        CaptureExposure program=lens(true);CaptureRequest.Builder b=still();
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED),1000);
        assertTrue(program.apply(b,500,1200));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_OFF),b.get(CaptureRequest.CONTROL_AE_MODE));
        assertEquals(Long.valueOf(2_000_000),b.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(1000),b.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertEquals(Long.valueOf(33_333_333),b.get(CaptureRequest.SENSOR_FRAME_DURATION));
        assertEquals(Integer.valueOf(150),b.get(CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST));
    }
    @Test public void staleSearchingFlashUnsupportedOrRejectedKeepsDefaultRequest(){
        CaptureRequest.Builder b=still();CaptureExposure p=lens(true);
        assertFalse(p.apply(b,500,1000));
        p.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED),1000);
        assertFalse(p.apply(b,500,1700));p.resetMeter();assertFalse(p.apply(b,500,1100));
        p.meter(result(CameraMetadata.CONTROL_AE_STATE_SEARCHING),1000);assertFalse(p.apply(b,500,1200));
        p.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED),1000);
        b.set(CaptureRequest.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON_AUTO_FLASH);
        assertFalse(p.apply(b,500,1200));b=still();p.rejected();assertFalse(p.apply(b,500,1200));
        p=lens(false);p.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED),1000);
        assertFalse(p.apply(b,500,1200));assertNull(b.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON),b.get(CaptureRequest.CONTROL_AE_MODE));
    }
    @Test public void flashRequiredLightStaysInDeviceAutoExposure(){
        CaptureExposure exposure=lens(true);
        exposure.meter(result(CameraMetadata.CONTROL_AE_STATE_FLASH_REQUIRED),1000);
        CaptureRequest.Builder request=still();
        assertFalse(exposure.apply(request,500,1100));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON),request.get(CaptureRequest.CONTROL_AE_MODE));
        assertNull(request.get(CaptureRequest.SENSOR_SENSITIVITY));
        TotalCaptureResult highIso=result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,1600,40_000_000L);
        exposure.meter(highIso,2000);
        assertFalse(exposure.apply(request,250,2150));assertNull(request.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
    }
    @Test public void roomRecoveryWaitsForVisibleDetailAndProtectsIntentionalSilhouettes(){
        Guide.Light light=new Guide.Light();light.samplesAvailable=true;light.mean=.03f;light.nearBlack=.97f;
        assertTrue(Lens.recoverRoom(light,false,false));
        assertFalse(Lens.recoverRoom(light,false,true));
        light.mean=.22f;light.nearBlack=.15f;
        assertFalse(Lens.recoverRoom(light,false,false));assertTrue(Lens.recoverRoom(light,true,false));
        light.clipped=.05f;assertFalse(Lens.recoverRoom(light,true,false));
        assertEquals(new Range<>(5,30),Lens.lowLightFps(new Range[]{new Range<>(30,30),new Range<>(15,30),new Range<>(5,30)}));
        assertNull(Lens.lowLightFps(new Range[]{new Range<>(30,60)}));
    }
    @Test public void darkDeliveryRetriesOnceOnNativeMeterThenWaitsForNewLight(){
        AutoCapture.ExposureCheck check=new AutoCapture.ExposureCheck();
        check.observe(true,.28f,1000,1050);assertFalse(check.mayRelease(1800));assertTrue(check.preferAe(1800));
        check.observe(true,.28f,1300,2450);assertFalse(check.hold());
        assertTrue(check.mayRelease(2450));
        check.observe(true,.28f,2460,2700);assertTrue(check.hold());assertFalse(check.mayRelease(12000));
        Guide.Light similar=new Guide.Light();similar.mean=.30f;check.scene(similar,.01f);assertTrue(check.hold());
        similar.mean=.60f;check.scene(similar,.01f);assertTrue(check.mayRelease(12000));
        check.reset();assertFalse(check.preferAe(100));
    }
    @Test public void rainUsesASettledMeterForLongerLinesAndTheLowestFeasibleGain(){
        CaptureExposure program=lens(true);
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,400,16_000_000L),1000);
        CaptureRequest.Builder rain=still();
        rain.set(CaptureRequest.CONTROL_AF_MODE,CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
        assertTrue(program.applyTrail(rain,Shutter.Trail.RAIN,100_000_000L,1250));
        assertEquals(Long.valueOf(100_000_000L),rain.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(64),rain.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertEquals(Integer.valueOf(CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE),rain.get(CaptureRequest.CONTROL_AF_MODE));
        assertEquals(Integer.valueOf(150),rain.get(CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST));
        CaptureRequest.Builder shorter=still();
        assertTrue(program.applyTrail(shorter,Shutter.Trail.RAIN,50_000_000L,1250));
        assertEquals(Long.valueOf(50_000_000L),shorter.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(128),shorter.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertFalse(program.applyTrail(still(),Shutter.Trail.RAIN,100_000_000L,1700));
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,50,5_000_000L),2000);
        CaptureRequest.Builder bright=still();
        assertFalse(program.applyTrail(bright,Shutter.Trail.RAIN,100_000_000L,2100));
        assertNull(bright.get(CaptureRequest.SENSOR_EXPOSURE_TIME));assertNull(bright.get(CaptureRequest.SENSOR_SENSITIVITY));
    }

    @Test public void fireworksUsesRealLowIsoWithinMeasuredRangeAndRefusesUnsafeOverrides(){
        CaptureExposure program=lens(true);
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,1000,50_000_000L),1000);
        CaptureRequest.Builder shot=still();
        assertTrue(program.applyTrail(shot,Shutter.Trail.FIREWORKS,4_000_000_000L,1100));
        assertEquals(Long.valueOf(1_000_000_000L),shot.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        assertEquals(Integer.valueOf(50),shot.get(CaptureRequest.SENSOR_SENSITIVITY));
        assertEquals(Long.valueOf(1_000_000_000L),shot.get(CaptureRequest.SENSOR_FRAME_DURATION));
        for(int state:new int[]{CameraMetadata.CONTROL_AE_STATE_FLASH_REQUIRED,CameraMetadata.CONTROL_AE_STATE_SEARCHING}){
            program.meter(result(state,1000,50_000_000L),1000);
            assertFalse(program.applyTrail(still(),Shutter.Trail.FIREWORKS,4_000_000_000L,1100));
        }
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,1000,50_000_000L),1000);
        CaptureRequest.Builder torch=still();torch.set(CaptureRequest.FLASH_MODE,CameraMetadata.FLASH_MODE_TORCH);
        assertFalse(program.applyTrail(torch,Shutter.Trail.FIREWORKS,4_000_000_000L,1100));
        assertNull(torch.get(CaptureRequest.SENSOR_EXPOSURE_TIME));
        CaptureExposure basic=lens(false);basic.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,1000,50_000_000L),1000);
        assertFalse(basic.applyTrail(still(),Shutter.Trail.FIREWORKS,4_000_000_000L,1100));
    }

    @Test public void trailsRespectMotionSensorMeterBrightnessFlickerAndHardwareLimits(){
        Shutter night=Shutter.trail(Shutter.Trail.FIREWORKS,4_000_000_000L,100_000_000L,2000,
                100_000,5_000_000_000L,50,6400,60);
        assertNotNull(night);assertEquals(4_000_000_000L,night.exposureNs);assertEquals(50,night.iso);
        Shutter floor=Shutter.trail(Shutter.Trail.FIREWORKS,4_000_000_000L,100_000_000L,1600,
                100_000,3_000_000_000L,100,1600,50);
        assertEquals(1_600_000_000L,floor.exposureNs);assertEquals(100,floor.iso);
        assertNull(Shutter.trail(Shutter.Trail.FIREWORKS,4_000_000_000L,100_000_000L,1600,
                100_000,450_000_000,50,1600,0));
        assertNull(Shutter.trail(Shutter.Trail.RAIN,50_000_000,12_000_000L,100,
                100_000,450_000_000,50,1600,0));
        Shutter flicker=Shutter.trail(Shutter.Trail.RAIN,100_000_000,13_000_000L,240,
                100_000,450_000_000,50,1600,60);
        assertNotNull(flicker);assertEquals(58_333_333L,flicker.exposureNs);assertEquals(53,flicker.iso);
    }

    @Test @Config(shadows={Characteristics.class,VendorCaptureTest.Source.class})
    public void automaticFireworksPlanningConsumesPreviewMetadataWithoutCreatingARequest(){
        android.app.Activity context=org.robolectric.Robolectric.buildActivity(android.app.Activity.class).get();
        Lens camera=new Lens(context,null,new LensRecoveryTest.Events()){
            @Override boolean captureAvailable(){return true;}
        };
        CaptureRequest preview=Shadow.newInstanceOf(CaptureRequest.class);
        VendorCaptureTest.Source keys=Shadow.extract(preview);
        keys.values.put(CaptureRequest.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON);
        CaptureExposure program=lens(true);
        program.meter(result(CameraMetadata.CONTROL_AE_STATE_CONVERGED,1000,50_000_000L),2600);
        ReflectionHelpers.setField(camera,"latestPreview",preview);
        ReflectionHelpers.setField(camera,"observedAt",2600L);
        ReflectionHelpers.setField(camera,"hasPreviewReading",true);
        ReflectionHelpers.setField(camera,"exposure",program);
        ReflectionHelpers.setField(camera,"fireworkHighlightsSafe",true);
        for(long time=1000;time<=2600;time+=400)camera.setFireworksScene(true,time,.04f);
        // No CameraDevice or ImageReader was supplied. Preflight uses only the live reading.
        assertTrue(camera.fireworksExposureReady(2650,.04f));
        assertFalse(camera.fireworksExposureReady(2650,.3f));
        assertFalse(camera.fireworksExposureReady(3300,.04f));
        camera.clearTrailScenes();
        assertFalse(camera.fireworksExposureReady(2650,.04f));
    }

    @Test public void onlyMeteredDarkSkyWithLimitedClippingCanTakeLongExposures(){
        Guide.Light light=new Guide.Light();
        assertFalse(Lens.fireworksLightFits(light));
        light.samplesAvailable=true;light.mean=.15f;light.clipped=.008f;light.hot=.025f;
        assertTrue(Lens.fireworksLightFits(light));
        light.clipped=.04f;assertFalse(Lens.fireworksLightFits(light));
        light.clipped=.02f;light.hot=.2f;assertFalse(Lens.fireworksLightFits(light));
        light.hot=.01f;light.mean=.65f;assertFalse(Lens.fireworksLightFits(light));
    }

    @Test public void trailSceneExpiresAndFireworksRequiresContinuousSupportAndPriorityOverRain(){
        Lens lens=new Lens(org.robolectric.Robolectric.buildActivity(android.app.Activity.class).get(),null,null);
        lens.setRainScene(true,1000);
        assertEquals(100_000_000L,lens.trailLimit(Shutter.Trail.RAIN,.06f,0,1150));
        assertEquals(50_000_000L,lens.trailLimit(Shutter.Trail.RAIN,.2f,0,1150));
        assertEquals(0,lens.trailLimit(Shutter.Trail.RAIN,-1,0,1150));
        assertEquals(0,lens.trailLimit(Shutter.Trail.RAIN,.28f,0,1150));
        assertEquals(0,lens.trailLimit(Shutter.Trail.RAIN,0,0,2500));
        for(long time=1000;time<=2600;time+=400)lens.setFireworksScene(true,time,.04f);
        lens.setRainScene(true,2600);
        assertEquals(0,lens.trailLimit(Shutter.Trail.RAIN,.04f,0,2650));
        assertEquals(4_000_000_000L,lens.trailLimit(Shutter.Trail.FIREWORKS,.04f,0,2650));
        assertEquals(0,lens.trailLimit(Shutter.Trail.FIREWORKS,.12f,0,2650));
        lens.setFireworksScene(true,2700,.25f);lens.setFireworksScene(true,2800,.02f);
        assertEquals(0,lens.trailLimit(Shutter.Trail.FIREWORKS,.03f,0,2800));
        lens.clearTrailScenes();assertEquals(0,lens.trailLimit(Shutter.Trail.RAIN,.02f,0,2800));
        assertEquals(1,lens.rainTeleRatio(),0);
        org.robolectric.util.ReflectionHelpers.setField(lens,"ratioZoom",true);
        org.robolectric.util.ReflectionHelpers.setField(lens,"opticalSteps",new float[]{1,2.9f,7});
        lens.zoomRange=new ZoomRange(1,8,true);
        assertEquals(2.9f,lens.rainTeleRatio(),.001f);assertEquals(1,lens.zoom,0);
        lens.front=true;assertEquals(1,lens.rainTeleRatio(),0);
    }

    @Test public void actualShutterTextOmitsMissingExif(){
        assertEquals("1/250초",Photo.shutterText(.004));assertNull(Photo.shutterText(0));
        assertNull(Photo.shutterText(Double.NaN));
    }
}
