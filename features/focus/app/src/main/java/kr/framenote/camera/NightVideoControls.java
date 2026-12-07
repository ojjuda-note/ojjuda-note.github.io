package kr.framenote.camera;

import android.annotation.TargetApi;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CaptureResult;
import android.os.Build;
import android.util.Range;
import java.util.List;
import static android.hardware.camera2.CameraMetadata.*;

/** Optional camera controls for the confirmed, distant illuminated subject. Ordinary AE keeps metering. */
final class NightVideoControls {
    static final long SHUTTER=16_666_667L;
    private boolean focusSupported,disabled;
    private float closest;
    private Modern modern;
    private long observedAt=-1, settledSince=-1;
    private Float candidate,focus;
    private Long time, appliedTime;
    private Integer iso, automaticCct, automaticTint, cct,tint, originalCct;

    static NightVideoControls read(CameraCharacteristics info) {
        NightVideoControls controls=new NightVideoControls();
        try{
            List<CaptureRequest.Key<?>> keys=info.getAvailableCaptureRequestKeys();
            if(keys==null)return controls;
            Float nearest=info.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE);
            controls.closest=nearest==null?0:nearest;
            controls.focusSupported=controls.closest>0 && keys.contains(CaptureRequest.CONTROL_AF_MODE)
                    && keys.contains(CaptureRequest.LENS_FOCUS_DISTANCE)
                    && contains(info.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES),CONTROL_AF_MODE_OFF);
            if(Build.VERSION.SDK_INT>=36)controls.modern=new Modern(info,keys);
        }catch(RuntimeException missing){/* Normal camera requests remain available. */}
        return controls;
    }

    private static boolean contains(int[] modes,int wanted){
        if(modes!=null)for(int mode:modes)if(mode==wanted)return true;
        return false;
    }

    void reset(){
        observedAt=settledSince=-1;
        candidate=focus=null;time=appliedTime=null;
        iso=automaticCct=automaticTint=cct=tint=originalCct=null;
    }
    void reject(){reset();disabled=true;}
    boolean engaged(){return focus!=null||appliedTime!=null||cct!=null;}
    boolean fixedFocus(){return focus!=null;}

    void observe(CaptureResult result,long now){
        if(disabled)return;
        try{
            time=result.get(CaptureResult.SENSOR_EXPOSURE_TIME);
            iso=result.get(CaptureResult.SENSOR_SENSITIVITY);
            if(observedAt<0||now<observedAt||now-observedAt>650){candidate=null;settledSince=-1;}
            observedAt=now;
            if(focusSupported && focus==null){
                Integer af=result.get(CaptureResult.CONTROL_AF_STATE);
                Float distance=result.get(CaptureResult.LENS_FOCUS_DISTANCE);
                Integer lens=result.get(CaptureResult.LENS_STATE);
                boolean settled=!Integer.valueOf(LENS_STATE_MOVING).equals(lens)&&af!=null && (af==CONTROL_AF_STATE_PASSIVE_FOCUSED||af==CONTROL_AF_STATE_FOCUSED_LOCKED)
                        && distance!=null&&Float.isFinite(distance)&&distance>=0&&distance<=closest;
                if(!settled){candidate=null;settledSince=-1;}
                else if(candidate==null || Math.abs(candidate-distance)>.06f*Math.max(1,candidate)){
                    candidate=distance;settledSince=now;
                }
            }
            if(modern!=null && modern.white && cct==null && Build.VERSION.SDK_INT>=36){
                automaticCct=modern.daylight(result);
                automaticTint=result.get(CaptureResult.COLOR_CORRECTION_COLOR_TINT);
            }
        }catch(RuntimeException unavailable){observedAt=-1;}
    }

    /** Called only at scene-meter cadence, never for every recorded frame. */
    boolean update(boolean active,long now,int fps){
        Float oldFocus=focus;Long oldTime=appliedTime;Integer oldCct=cct;
        boolean scene=active && !disabled && observedAt>=0 && now>=observedAt && now-observedAt<=650;
        if(!scene){
            if(focus!=null){candidate=null;settledSince=-1;}
            focus=null;appliedTime=null;
            if(cct!=null && originalCct!=null && !cct.equals(originalCct))cct=step(cct,originalCct);
            else if(cct!=null){
                cct=originalCct=tint=null;
                automaticCct=automaticTint=null;
            }
        }else{
            if(focus==null&&candidate!=null&&settledSince>=0&&now-settledSince>=300)focus=candidate;
            if(modern!=null){
                appliedTime=modern.shutter&&fps==30?meteredShutter(time,iso,modern.iso,appliedTime):null;
                if(modern.white&&cct==null&&automaticCct!=null&&automaticTint!=null&&Math.abs(automaticCct-5000)<=1200){
                    cct=originalCct=automaticCct;tint=automaticTint;
                }
                if(cct!=null)cct=step(cct,5000);
            }
        }
        return !java.util.Objects.equals(oldFocus,focus)||!java.util.Objects.equals(oldTime,appliedTime)
                ||!java.util.Objects.equals(oldCct,cct);
    }

    static int step(int from,int to){return from+Math.max(-125,Math.min(125,to-from));}

    static Long meteredShutter(Long reading,Integer gain,Range<Integer> range,Long previous){
        // A dark preview can deliver long exposures even when the recorder requests 30 fps.
        // Keep metering until the camera is already operating within one frame of that rate.
        if(reading==null||reading<=0||reading>33_666_666L||gain==null||range==null||!range.contains(gain))return null;
        double needed=gain*(reading/(double)SHUTTER);
        if(needed<range.getLower()*.97||needed>Math.min(2400,range.getUpper()))return null;
        long origin=previous==null?reading:previous;
        return Math.max(Math.round(origin/1.25),Math.min(SHUTTER,Math.round(origin*1.25)));
    }

    void apply(CaptureRequest.Builder b){
        if(focus!=null){
            b.set(CaptureRequest.CONTROL_AF_MODE,CONTROL_AF_MODE_OFF);
            b.set(CaptureRequest.LENS_FOCUS_DISTANCE,focus);
        }
        if(modern!=null&&Build.VERSION.SDK_INT>=36)modern.apply(b,appliedTime,cct,tint);
    }

    @TargetApi(36)
    private static final class Modern {
        final boolean shutter,white;
        final Range<Integer> iso;
        Modern(CameraCharacteristics info,List<CaptureRequest.Key<?>> keys){
            Range<Long> times=info.get(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE);
            iso=info.get(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE);
            shutter=times!=null&&times.contains(SHUTTER)&&iso!=null
                    &&contains(info.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_PRIORITY_MODES),
                        CONTROL_AE_PRIORITY_MODE_SENSOR_EXPOSURE_TIME_PRIORITY)
                    &&keys.contains(CaptureRequest.CONTROL_AE_PRIORITY_MODE)&&keys.contains(CaptureRequest.SENSOR_EXPOSURE_TIME);
            Range<Integer> cct=info.get(CameraCharacteristics.COLOR_CORRECTION_COLOR_TEMPERATURE_RANGE);
            white=cct!=null&&cct.contains(5000)&&contains(info.get(CameraCharacteristics.COLOR_CORRECTION_AVAILABLE_MODES),COLOR_CORRECTION_MODE_CCT)
                    &&contains(info.get(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES),CONTROL_AWB_MODE_OFF)
                    &&keys.contains(CaptureRequest.CONTROL_AWB_MODE)&&keys.contains(CaptureRequest.COLOR_CORRECTION_MODE)
                    &&keys.contains(CaptureRequest.COLOR_CORRECTION_COLOR_TEMPERATURE)&&keys.contains(CaptureRequest.COLOR_CORRECTION_COLOR_TINT);
        }
        Integer daylight(CaptureResult result){
            Integer awb=result.get(CaptureResult.CONTROL_AWB_MODE);
            return Integer.valueOf(CONTROL_AWB_MODE_AUTO).equals(awb)?result.get(CaptureResult.COLOR_CORRECTION_COLOR_TEMPERATURE):null;
        }
        void apply(CaptureRequest.Builder b,Long exposure,Integer cct,Integer tint){
            if(exposure!=null&&Integer.valueOf(CONTROL_AE_MODE_ON).equals(b.get(CaptureRequest.CONTROL_AE_MODE))){
                b.set(CaptureRequest.CONTROL_AE_PRIORITY_MODE,CONTROL_AE_PRIORITY_MODE_SENSOR_EXPOSURE_TIME_PRIORITY);
                b.set(CaptureRequest.SENSOR_EXPOSURE_TIME,exposure);
            }
            if(cct!=null&&tint!=null){
                b.set(CaptureRequest.CONTROL_AWB_MODE,CONTROL_AWB_MODE_OFF);
                b.set(CaptureRequest.COLOR_CORRECTION_MODE,COLOR_CORRECTION_MODE_CCT);
                b.set(CaptureRequest.COLOR_CORRECTION_COLOR_TEMPERATURE,cct);
                b.set(CaptureRequest.COLOR_CORRECTION_COLOR_TINT,tint);
            }
        }
    }
}
