package kr.framenote.camera;

import java.util.ArrayList;
import java.util.List;

import static android.hardware.camera2.CameraMetadata.*;

/** Ranked hardware modes for one lens/output configuration; observations belong to its current request. */
final class VideoStabilization {
    enum Status { CHECKING, OFF, ELECTRONIC, OPTICAL, UNCONFIRMED, UNAVAILABLE }
    enum Mode { PREVIEW, ELECTRONIC, OPTICAL, OFF, DEFAULT }

    static final class Capabilities {
        final boolean setVideo, setOptical, preview, electronic, optical;
        Capabilities(int sdk, boolean videoKey, int[] videoModes, boolean opticalKey, int[] opticalModes) {
            // Only write keys for advertised controllable hardware. Fixed OFF-only devices need no override.
            electronic = videoKey && contains(videoModes,CONTROL_VIDEO_STABILIZATION_MODE_ON);
            preview = sdk>=33 && videoKey && contains(videoModes,CONTROL_VIDEO_STABILIZATION_MODE_PREVIEW_STABILIZATION);
            optical = opticalKey && contains(opticalModes,LENS_OPTICAL_STABILIZATION_MODE_ON);
            setVideo = electronic || preview;
            setOptical = optical;
        }
        private static boolean contains(int[] values, int mode) {
            if(values!=null) for(int value:values) if(value==mode) return true;
            return false;
        }
    }

    static final Capabilities NONE = new Capabilities(0,false,null,false,null);
    final boolean enabled, supported;
    private final Capabilities hardware;
    private final List<Mode> modes = new ArrayList<>(5);
    private int index, misses;
    private long firstMissMs;
    private Status status;

    VideoStabilization(Capabilities hardware, boolean enabled, boolean directRecorder,
                       int width, int height, int fps) {
        this.hardware = hardware;
        this.enabled = enabled;
        // Preview stabilization is documented for all non-RAW outputs in the Full HD / 30 fps range.
        boolean eligible = Math.max(width,height)<=1920 && Math.min(width,height)<=1080 && fps>0 && fps<=30;
        if(hardware.preview && eligible) modes.add(Mode.PREVIEW);
        // Optical stabilization works upstream of the single GPU texture. Standard EIS is guaranteed
        // for supported recorder output configurations, but can be refused on a TextureView-only session.
        if(!directRecorder && hardware.optical) modes.add(Mode.OPTICAL);
        if(hardware.electronic) modes.add(Mode.ELECTRONIC);
        if(directRecorder && hardware.optical) modes.add(Mode.OPTICAL);
        supported = !modes.isEmpty();
        if(!enabled) modes.clear();
        if(hardware.setVideo || hardware.setOptical) modes.add(Mode.OFF);
        modes.add(Mode.DEFAULT);
        resetObservation();
    }

    Mode mode() { return modes.get(index); }
    Status status() { return status; }

    Integer videoSetting() {
        if(mode()==Mode.DEFAULT || !hardware.setVideo) return null;
        if(mode()==Mode.PREVIEW) return CONTROL_VIDEO_STABILIZATION_MODE_PREVIEW_STABILIZATION;
        if(mode()==Mode.ELECTRONIC) return CONTROL_VIDEO_STABILIZATION_MODE_ON;
        return CONTROL_VIDEO_STABILIZATION_MODE_OFF;
    }
    Integer opticalSetting() {
        if(mode()==Mode.DEFAULT || !hardware.setOptical) return null;
        return mode()==Mode.OPTICAL ? LENS_OPTICAL_STABILIZATION_MODE_ON : LENS_OPTICAL_STABILIZATION_MODE_OFF;
    }

    private void resetObservation() {
        misses=0;
        if(mode()==Mode.DEFAULT || mode()==Mode.OFF) {
            status=enabled ? Status.UNAVAILABLE :
                    mode()==Mode.DEFAULT && supported ? Status.UNCONFIRMED : Status.OFF;
        } else status=Status.CHECKING;
    }

    boolean next() {
        if(index+1>=modes.size()) return false;
        index++;
        resetObservation();
        return true;
    }

    /** True means a sustained, explicit driver refusal warrants trying the next hardware mode. */
    boolean observe(Integer eis, Integer ois, long nowMs) {
        Mode mode=mode();
        if(mode==Mode.DEFAULT || mode==Mode.OFF) {
            if(!enabled && (eis!=null && eis!=CONTROL_VIDEO_STABILIZATION_MODE_OFF ||
                    ois!=null && ois!=LENS_OPTICAL_STABILIZATION_MODE_OFF)) status=Status.UNCONFIRMED;
            else if(!enabled && mode==Mode.OFF) status=Status.OFF;
            return false;
        }
        boolean optical=mode==Mode.OPTICAL;
        Integer result=optical?ois:eis;
        if(result==null) {
            misses=0;status=Status.UNCONFIRMED;
            return false;
        }
        boolean active=optical ? result==LENS_OPTICAL_STABILIZATION_MODE_ON :
                result==CONTROL_VIDEO_STABILIZATION_MODE_ON || result==CONTROL_VIDEO_STABILIZATION_MODE_PREVIEW_STABILIZATION;
        if(active) {
            misses=0;status=optical?Status.OPTICAL:Status.ELECTRONIC;
            return false;
        }
        status=Status.CHECKING;
        if(misses++==0) firstMissMs=nowMs;
        return misses>=8 && nowMs-firstMissMs>=1200;
    }
}
