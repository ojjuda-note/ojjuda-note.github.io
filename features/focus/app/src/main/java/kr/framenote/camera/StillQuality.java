package kr.framenote.camera;

import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;
import android.util.Size;
import java.util.List;

/** Optional controls for the still JPEG only. Preview keeps its normal low-latency pipeline. */
final class StillQuality {
    final boolean night, denoise, edges, color, tone, shading, hotPixels;

    StillQuality(CameraCharacteristics camera) {
        List<CaptureRequest.Key<?>> keys=camera.getAvailableCaptureRequestKeys();
        night=keys.contains(CaptureRequest.CONTROL_SCENE_MODE)
                && has(camera.get(CameraCharacteristics.CONTROL_AVAILABLE_MODES),CameraMetadata.CONTROL_MODE_USE_SCENE_MODE)
                && has(camera.get(CameraCharacteristics.CONTROL_AVAILABLE_SCENE_MODES),CameraMetadata.CONTROL_SCENE_MODE_NIGHT);
        tone=keys.contains(CaptureRequest.TONEMAP_MODE)
                &&has(camera.get(CameraCharacteristics.TONEMAP_AVAILABLE_TONE_MAP_MODES),CameraMetadata.TONEMAP_MODE_HIGH_QUALITY);
        shading=keys.contains(CaptureRequest.SHADING_MODE)
                &&has(camera.get(CameraCharacteristics.SHADING_AVAILABLE_MODES),CameraMetadata.SHADING_MODE_HIGH_QUALITY);
        hotPixels=keys.contains(CaptureRequest.HOT_PIXEL_MODE)
                &&has(camera.get(CameraCharacteristics.HOT_PIXEL_AVAILABLE_HOT_PIXEL_MODES),CameraMetadata.HOT_PIXEL_MODE_HIGH_QUALITY);
        denoise=keys.contains(CaptureRequest.NOISE_REDUCTION_MODE)
                && has(camera.get(CameraCharacteristics.NOISE_REDUCTION_AVAILABLE_NOISE_REDUCTION_MODES),CameraMetadata.NOISE_REDUCTION_MODE_HIGH_QUALITY);
        edges=keys.contains(CaptureRequest.EDGE_MODE)
                && has(camera.get(CameraCharacteristics.EDGE_AVAILABLE_EDGE_MODES),CameraMetadata.EDGE_MODE_HIGH_QUALITY);
        color=keys.contains(CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE)
                && has(camera.get(CameraCharacteristics.COLOR_CORRECTION_AVAILABLE_ABERRATION_MODES),CameraMetadata.COLOR_CORRECTION_ABERRATION_MODE_HIGH_QUALITY);
    }
    private static boolean has(int[] modes,int wanted){
        if(modes!=null)for(int mode:modes)if(mode==wanted)return true;
        return false;
    }
    boolean apply(CaptureRequest.Builder builder,boolean nightScene){
        if(nightScene&&night){
            builder.set(CaptureRequest.CONTROL_MODE,CameraMetadata.CONTROL_MODE_USE_SCENE_MODE);
            builder.set(CaptureRequest.CONTROL_SCENE_MODE,CameraMetadata.CONTROL_SCENE_MODE_NIGHT);
        }
        if(denoise)builder.set(CaptureRequest.NOISE_REDUCTION_MODE,CameraMetadata.NOISE_REDUCTION_MODE_HIGH_QUALITY);
        if(edges)builder.set(CaptureRequest.EDGE_MODE,CameraMetadata.EDGE_MODE_HIGH_QUALITY);
        if(color)builder.set(CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE,CameraMetadata.COLOR_CORRECTION_ABERRATION_MODE_HIGH_QUALITY);
        if(tone)builder.set(CaptureRequest.TONEMAP_MODE,CameraMetadata.TONEMAP_MODE_HIGH_QUALITY);
        if(shading)builder.set(CaptureRequest.SHADING_MODE,CameraMetadata.SHADING_MODE_HIGH_QUALITY);
        if(hotPixels)builder.set(CaptureRequest.HOT_PIXEL_MODE,CameraMetadata.HOT_PIXEL_MODE_HIGH_QUALITY);
        return nightScene&&night||denoise||edges||color||tone||shading||hotPixels;
    }

    // The camera key describes the original 4:3 still, independently of preview screen size.
    static Size prefer(Size current,Size candidate){
        return current==null||score(candidate)>score(current)?candidate:current;
    }
    private static double score(Size size){
        double pixels=(double)size.getWidth()*size.getHeight();
        double aspect=Math.max(size.getHeight(),size.getWidth())/(double)Math.min(size.getHeight(),size.getWidth());
        // Prefer full-detail 4:3 sources at normal capture speeds. Avoid selecting a 50 MP mode
        // in place of a regular 12–20 MP JPEG unless the regular options have very little detail.
        double quality=pixels<=20_000_000?pixels:7_500_000+500_000*(20_000_000/pixels);
        return Math.log(quality)-3*Math.abs(Math.log(aspect/(4d/3)));
    }

    // Camera IDs have no guaranteed preference ordering. A tiny macro or a separate
    // monochrome sensor is a poor default when a full-resolution colour camera exists.
    static double lensScore(long pixels,float focalRatio,boolean logical,boolean mono,boolean stabilized){
        if(pixels<=0)return Double.NEGATIVE_INFINITY;
        double score=Math.min(16,pixels/1_000_000d)*.10;
        if(pixels>=7_000_000)score+=4;
        if(focalRatio>=.46f&&focalRatio<=1.05f)score+=3;
        else if(focalRatio>0&&(focalRatio<.38f||focalRatio>1.2f))score-=2;
        if(logical)score+=2;
        if(stabilized)score+=.75;
        return mono?score-25:score;
    }

    static float detailZoom(float wanted,float max,float[] optical,float mainLimit){
        float target=Math.max(1,Math.min(wanted,max));
        float best=Math.min(mainLimit,target);
        for(float stop:optical){
            if(stop<=1.05f||stop>max||target<stop*.93f)continue;
            // Prefer the actual lens change to a deep crop just below its native field of view.
            best=Math.max(best,Math.min(Math.max(stop,target),stop*mainLimit));
        }
        return Math.min(max,best);
    }
}
