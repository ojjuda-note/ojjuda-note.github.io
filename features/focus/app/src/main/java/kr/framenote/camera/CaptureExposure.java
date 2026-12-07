package kr.framenote.camera;

import android.hardware.camera2.*;
import android.os.Build;
import android.util.Range;
import java.util.List;

// The preview stays in AE. Only a still capture can borrow the last settled meter reading.
final class CaptureExposure {
    private final boolean manual, copyBoost, variableAperture;
    private final Range<Long> times;
    private final Range<Integer> sensitivities, boosts;
    private final Integer analogIso;
    private final Long maxFrame;
    private CaptureRequest.Key<Integer> priorityKey;
    private int timePriority;
    private boolean disabled;
    private final boolean lockWhiteBalance;
    private TotalCaptureResult reading;
    private long readAt;

    CaptureExposure(CameraCharacteristics c) {
        List<CaptureRequest.Key<?>> keys = c.getAvailableCaptureRequestKeys();
        lockWhiteBalance=keys.contains(CaptureRequest.CONTROL_AWB_LOCK)
                && Boolean.TRUE.equals(c.get(CameraCharacteristics.CONTROL_AWB_LOCK_AVAILABLE));
        times = c.get(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE);
        sensitivities = c.get(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE);
        analogIso = c.get(CameraCharacteristics.SENSOR_MAX_ANALOG_SENSITIVITY);
        maxFrame = c.get(CameraCharacteristics.SENSOR_INFO_MAX_FRAME_DURATION);
        boosts = c.get(CameraCharacteristics.CONTROL_POST_RAW_SENSITIVITY_BOOST_RANGE);
        copyBoost = keys.contains(CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST);
        float[] apertures = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES);
        variableAperture = apertures != null && apertures.length > 1 && keys.contains(CaptureRequest.LENS_APERTURE);
        manual = contains(c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES),
                CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR)
                && contains(c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_MODES), CameraMetadata.CONTROL_AE_MODE_OFF)
                && keys.contains(CaptureRequest.SENSOR_EXPOSURE_TIME) && keys.contains(CaptureRequest.SENSOR_SENSITIVITY)
                && keys.contains(CaptureRequest.SENSOR_FRAME_DURATION) && maxFrame != null;
        if (Build.VERSION.SDK_INT >= 36 && keys.contains(CaptureRequest.SENSOR_EXPOSURE_TIME)) loadPriority(c, keys);
    }

    // Look up the public API 36 fields only on releases that provide them.
    @SuppressWarnings("unchecked")
    private void loadPriority(CameraCharacteristics c, List<CaptureRequest.Key<?>> keys) {
        try {
            CameraCharacteristics.Key<int[]> modes = (CameraCharacteristics.Key<int[]>)
                    CameraCharacteristics.class.getField("CONTROL_AE_AVAILABLE_PRIORITY_MODES").get(null);
            CaptureRequest.Key<Integer> key = (CaptureRequest.Key<Integer>)
                    CaptureRequest.class.getField("CONTROL_AE_PRIORITY_MODE").get(null);
            timePriority = CameraMetadata.class.getField("CONTROL_AE_PRIORITY_MODE_SENSOR_EXPOSURE_TIME_PRIORITY").getInt(null);
            if (keys.contains(key) && c.getKeys().contains(modes) && contains(c.get(modes), timePriority)) priorityKey = key;
        } catch (ReflectiveOperationException | RuntimeException ignored) { }
    }

    private static boolean contains(int[] modes, int value) {
        if (modes != null) for (int mode : modes) if (mode == value) return true;
        return false;
    }

    void meter(TotalCaptureResult result, long now) { reading = result; readAt = now; }
    void resetMeter() { reading = null; }
    void rejected() { disabled = true; reading = null; }

    boolean apply(CaptureRequest.Builder b, int rate, long now) {
        return apply(b, rate, now, AdaptiveStillExposure.Mode.STANDARD);
    }

    boolean apply(CaptureRequest.Builder b, int rate, long now, AdaptiveStillExposure.Mode mode) {
        if (mode == AdaptiveStillExposure.Mode.NATIVE || disabled || (priorityKey == null && !manual)
                || reading == null || now < readAt || now - readAt > 600
                || times == null || sensitivities == null) return false;
        Integer ae = reading.get(CaptureResult.CONTROL_AE_MODE);
        Integer state = reading.get(CaptureResult.CONTROL_AE_STATE);
        if (!Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON).equals(ae) || !ae.equals(b.get(CaptureRequest.CONTROL_AE_MODE))
                || state == null || (state != CameraMetadata.CONTROL_AE_STATE_CONVERGED
                && state != CameraMetadata.CONTROL_AE_STATE_LOCKED)) return false;
        Long time = reading.get(CaptureResult.SENSOR_EXPOSURE_TIME);
        Integer iso = reading.get(CaptureResult.SENSOR_SENSITIVITY);
        Float actual = variableAperture ? reading.get(CaptureResult.LENS_APERTURE) : null;
        if (time == null || iso == null) return false;
        Integer flash = b.get(CaptureRequest.FLASH_MODE);
        Integer previewFlash = reading.get(CaptureResult.FLASH_MODE);
        if (flash != null && flash != CameraMetadata.FLASH_MODE_OFF
                || previewFlash != null && previewFlash != CameraMetadata.FLASH_MODE_OFF) return false;
        if (variableAperture) {
            Float requested = b.get(CaptureRequest.LENS_APERTURE);
            if (actual == null || requested == null || Math.abs(requested - actual) > .05f) return false;
        }
        Integer flicker = reading.get(CaptureResult.STATISTICS_SCENE_FLICKER);
        int hz = Integer.valueOf(CameraMetadata.STATISTICS_SCENE_FLICKER_50HZ).equals(flicker) ? 50
                : Integer.valueOf(CameraMetadata.STATISTICS_SCENE_FLICKER_60HZ).equals(flicker) ? 60 : 0;
        long maxTime = maxFrame == null ? times.getUpper() : Math.min(maxFrame, times.getUpper());
        int analog = analogIso == null ? 0 : analogIso;
        long duration;
        int gain;
        if (mode == AdaptiveStillExposure.Mode.STANDARD) {
            if (iso >= 2000 || iso >= 800 && time >= 32_000_000L) return false;
            Shutter plan = Shutter.choose(rate, time, iso, times.getLower(), maxTime,
                    sensitivities.getLower(), sensitivities.getUpper(), analog, hz);
            if (plan == null) return false;
            duration = plan.exposureNs;
            gain = plan.iso;
        } else {
            AdaptiveStillExposure.Plan plan = AdaptiveStillExposure.choose(mode, rate, time, iso,
                    times.getLower(), maxTime, sensitivities.getLower(), sensitivities.getUpper(), analog, hz);
            if (plan == null) return false;
            duration = plan.exposureNs;
            gain = plan.iso;
        }
        if (priorityKey != null) {
            b.set(priorityKey, timePriority);
        } else if (!manualSettings(b, duration, gain, actual)) return false;
        b.set(CaptureRequest.SENSOR_EXPOSURE_TIME, duration);
        return true;
    }
    boolean trailAvailable(CaptureRequest preview,Shutter.Trail trail,long motionLimit,long now){
        if(preview==null)return false;
        return trailPlan(trail,motionLimit,now,preview.get(CaptureRequest.CONTROL_AE_MODE),
                preview.get(CaptureRequest.FLASH_MODE),variableAperture?preview.get(CaptureRequest.LENS_APERTURE):null)!=null;
    }

    boolean applyTrail(CaptureRequest.Builder b,Shutter.Trail trail,long motionLimit,long now){
        Shutter plan=trailPlan(trail,motionLimit,now,b.get(CaptureRequest.CONTROL_AE_MODE),b.get(CaptureRequest.FLASH_MODE),
                variableAperture?b.get(CaptureRequest.LENS_APERTURE):null);
        if(plan==null)return false;
        if(manual){
            Float aperture=variableAperture?reading.get(CaptureResult.LENS_APERTURE):null;
            if(!manualSettings(b,plan.exposureNs,plan.iso,aperture))return false;
        }else b.set(priorityKey,timePriority);
        b.set(CaptureRequest.SENSOR_EXPOSURE_TIME,plan.exposureNs);
        return true;
    }

    private Shutter trailPlan(Shutter.Trail trail,long motionLimit,long now,Integer requestedAe,Integer flash,Float requestedAperture){
        if(disabled||reading==null||now<readAt||now-readAt>600||times==null||sensitivities==null
                ||motionLimit<trail.shortest||!manual&&(trail==Shutter.Trail.FIREWORKS||priorityKey==null))return null;
        Integer ae=reading.get(CaptureResult.CONTROL_AE_MODE),state=reading.get(CaptureResult.CONTROL_AE_STATE);
        if(!Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON).equals(ae)||!ae.equals(requestedAe)
                ||state==null||state!=CameraMetadata.CONTROL_AE_STATE_CONVERGED&&state!=CameraMetadata.CONTROL_AE_STATE_LOCKED)return null;
        Integer previewFlash=reading.get(CaptureResult.FLASH_MODE);
        if(flash!=null&&flash!=CameraMetadata.FLASH_MODE_OFF||previewFlash!=null&&previewFlash!=CameraMetadata.FLASH_MODE_OFF)return null;
        Float aperture=variableAperture?reading.get(CaptureResult.LENS_APERTURE):null;
        if(variableAperture&&(aperture==null||requestedAperture==null||Math.abs(aperture-requestedAperture)>.05f))return null;
        Long metered=reading.get(CaptureResult.SENSOR_EXPOSURE_TIME);
        Integer iso=reading.get(CaptureResult.SENSOR_SENSITIVITY),flicker=reading.get(CaptureResult.STATISTICS_SCENE_FLICKER);
        if(metered==null||iso==null)return null;
        int hz=Integer.valueOf(CameraMetadata.STATISTICS_SCENE_FLICKER_50HZ).equals(flicker)?50:
                Integer.valueOf(CameraMetadata.STATISTICS_SCENE_FLICKER_60HZ).equals(flicker)?60:0;
        long limit=maxFrame==null?times.getUpper():Math.min(maxFrame,times.getUpper());
        Shutter plan=Shutter.trail(trail,motionLimit,metered,iso,times.getLower(),limit,sensitivities.getLower(),sensitivities.getUpper(),hz);
        return plan!=null&&(!manual||manualAvailable(plan.exposureNs))?plan:null;
    }

    // For a steady, very dark room, spend the extra exposure on light collection first.
    boolean applyDeepRoom(CaptureRequest.Builder b,long now){
        if(disabled||!manual||reading==null||now-readAt>900||times==null||sensitivities==null)return false;
        if(!Integer.valueOf(CameraMetadata.CONTROL_AE_MODE_ON).equals(reading.get(CaptureResult.CONTROL_AE_MODE)))return false;
        Long time=reading.get(CaptureResult.SENSOR_EXPOSURE_TIME);Integer iso=reading.get(CaptureResult.SENSOR_SENSITIVITY);
        if(time==null||iso==null||!times.contains(time)||!sensitivities.contains(iso))return false;
        Float actual=variableAperture?reading.get(CaptureResult.LENS_APERTURE):null;
        if(variableAperture&&(actual==null||b.get(CaptureRequest.LENS_APERTURE)==null||Math.abs(actual-b.get(CaptureRequest.LENS_APERTURE))>.05f))return false;
        long limit=Math.min(maxFrame,Math.min(times.getUpper(),250_000_000L));
        long duration=(long)Math.min(limit,time*6.0);
        if(duration<time||duration<times.getLower())return false;
        int isoLimit=Math.min(sensitivities.getUpper(),Math.max(iso,Math.min(3200,analogIso==null?3200:analogIso)));
        int gain=(int)Math.min(isoLimit,Math.round(iso*(time/(double)duration)*6.0));
        if(duration*(double)gain<time*(double)iso*1.4||!manualSettings(b,duration,gain,actual))return false;
        b.set(CaptureRequest.SENSOR_EXPOSURE_TIME,duration);
        return true;
    }
    private boolean manualAvailable(long duration){
        Long frame=reading.get(CaptureResult.SENSOR_FRAME_DURATION);
        if(frame==null||frame<=0||duration>maxFrame)return false;
        Integer boost=reading.get(CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST);
        return boosts==null||boosts.getLower().equals(boosts.getUpper())||copyBoost&&boost!=null&&boosts.contains(boost);
    }
    private boolean manualSettings(CaptureRequest.Builder b,long duration,int iso,Float actual){
        if(!manualAvailable(duration))return false;
        Long frame=reading.get(CaptureResult.SENSOR_FRAME_DURATION);
        Integer boost=reading.get(CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST);
        // Carry a settled white balance across the single AE-off still request.
        if(lockWhiteBalance && Integer.valueOf(CameraMetadata.CONTROL_AWB_MODE_AUTO).equals(b.get(CaptureRequest.CONTROL_AWB_MODE))
                && Integer.valueOf(CameraMetadata.CONTROL_AWB_STATE_CONVERGED).equals(reading.get(CaptureResult.CONTROL_AWB_STATE)))
            b.set(CaptureRequest.CONTROL_AWB_LOCK,true);
        b.set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_OFF);
        b.set(CaptureRequest.SENSOR_SENSITIVITY, iso);
        b.set(CaptureRequest.SENSOR_FRAME_DURATION, Math.min(maxFrame, Math.max(duration, frame)));
        if (copyBoost && boost != null) b.set(CaptureRequest.CONTROL_POST_RAW_SENSITIVITY_BOOST, boost);
        if (actual != null) b.set(CaptureRequest.LENS_APERTURE, actual);
        return true;
    }
}
