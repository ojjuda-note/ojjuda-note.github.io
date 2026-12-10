package kr.framenote.camera;

import android.annotation.TargetApi;
import android.graphics.ImageFormat;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.*;
import android.hardware.camera2.params.ExtensionSessionConfiguration;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.MeteringRectangle;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.SystemClock;
import android.util.Log;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.function.BooleanSupplier;

/** One OEM-processed JPEG. Focus chooses the subject and controls before requesting the manufacturer’s processing. */
@TargetApi(31)
final class VendorCapture {
    static final int NIGHT=CameraExtensionCharacteristics.EXTENSION_NIGHT,
            HDR=CameraExtensionCharacteristics.EXTENSION_HDR, AUTO=CameraExtensionCharacteristics.EXTENSION_AUTOMATIC;
    static final class Options {
        final int mode;
        final Size preview,jpeg;
        final long timeoutMs;
        final Set<?> keys;
        final boolean afFeedback,aeFeedback;
        Options(int mode,Size preview,Size jpeg,long timeoutMs,Set<?> keys,boolean af,boolean ae){
            this.mode=mode;this.preview=preview;this.jpeg=jpeg;this.timeoutMs=timeoutMs;this.keys=keys;
            afFeedback=af;aeFeedback=ae;
        }
        // Never discard the active composition or a subject selected by touch to get an effect.
        boolean keepsFraming(CaptureRequest source,float zoom,int ev,boolean aperture,boolean singleAf){
            if(source==null||singleAf)return false;
            if(Math.abs(zoom-1f)>.001f){
                Float ratio=source.get(CaptureRequest.CONTROL_ZOOM_RATIO);
                if(ratio!=null&&Math.abs(ratio-zoom)<.001f){
                    if(!keys.contains(CaptureRequest.CONTROL_ZOOM_RATIO))return false;
                }else if(source.get(CaptureRequest.SCALER_CROP_REGION)==null||!keys.contains(CaptureRequest.SCALER_CROP_REGION))return false;
            }
            if(ev!=0&&(!Integer.valueOf(ev).equals(source.get(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION))||!keys.contains(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION)))return false;
            if(aperture&&(source.get(CaptureRequest.LENS_APERTURE)==null||!keys.contains(CaptureRequest.LENS_APERTURE)))return false;
            if(hasTarget(source.get(CaptureRequest.CONTROL_AF_REGIONS))&&
                    !(keys.contains(CaptureRequest.CONTROL_AF_REGIONS)&&keys.contains(CaptureRequest.CONTROL_AF_MODE)&&afFeedback))return false;
            return !hasTarget(source.get(CaptureRequest.CONTROL_AE_REGIONS))||keys.contains(CaptureRequest.CONTROL_AE_REGIONS);
        }
        private <T> void copy(CaptureRequest from,CaptureRequest.Builder to,CaptureRequest.Key<T> key){
            if(keys.contains(key)&&from.get(key)!=null)to.set(key,from.get(key));
        }
        void apply(CaptureRequest source,CaptureRequest.Builder to){
            if(source==null)return;
            Float ratio=source.get(CaptureRequest.CONTROL_ZOOM_RATIO);
            if(ratio!=null&&Math.abs(ratio-1f)>.001f)copy(source,to,CaptureRequest.CONTROL_ZOOM_RATIO);
            else if(source.get(CaptureRequest.SCALER_CROP_REGION)!=null)copy(source,to,CaptureRequest.SCALER_CROP_REGION);
            else copy(source,to,CaptureRequest.CONTROL_ZOOM_RATIO);
            copy(source,to,CaptureRequest.CONTROL_AF_MODE);copy(source,to,CaptureRequest.CONTROL_AF_REGIONS);
            copy(source,to,CaptureRequest.CONTROL_AE_REGIONS);copy(source,to,CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION);
            copy(source,to,CaptureRequest.LENS_APERTURE);copy(source,to,CaptureRequest.CONTROL_AWB_MODE);
            copy(source,to,CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE);copy(source,to,CaptureRequest.CONTROL_AE_ANTIBANDING_MODE);
        }
    }
    private static boolean hasTarget(MeteringRectangle[] regions){
        if(regions!=null)for(MeteringRectangle region:regions)
            if(region!=null&&region.getMeteringWeight()>0&&region.getWidth()>0&&region.getHeight()>0)return true;
        return false;
    }
    static Size matchingJpeg(List<Size> sizes,Size normal){
        double aspect=normal.getWidth()/(double)normal.getHeight();
        long normalArea=(long)normal.getWidth()*normal.getHeight();
        long minimum=Math.min(normalArea,4_000_000);
        Size best=null;
        for(Size size:sizes){
            long area=(long)size.getWidth()*size.getHeight();
            if(size.equals(normal))return size;
            if(area<minimum||area>Math.max(normalArea,20_000_000)
                    ||Math.abs(size.getWidth()/(double)size.getHeight()-aspect)>.025)continue;
            best=StillQuality.prefer(best,size);
        }
        return best;
    }
    static Size matchingPreview(List<Size> sizes,Size regular){
        if(sizes.contains(regular))return regular;
        double aspect=regular.getWidth()/(double)regular.getHeight();
        long pixels=(long)regular.getWidth()*regular.getHeight();
        Size best=null;long distance=Long.MAX_VALUE;
        for(Size size:sizes){
            long area=(long)size.getWidth()*size.getHeight();
            if(area>2_500_000||area<300_000
                    ||Math.abs(size.getWidth()/(double)size.getHeight()-aspect)>.025)continue;
            long delta=Math.abs(area-pixels);
            if(delta<distance){best=size;distance=delta;}
        }
        return best;
    }
    static Options options(CameraManager manager,String id,Size preview,Size normal,int mode){
        try{
            CameraExtensionCharacteristics c=manager.getCameraExtensionCharacteristics(id);
            if(!c.getSupportedExtensions().contains(mode))return null;
            Size view=matchingPreview(c.getExtensionSupportedSizes(mode,SurfaceTexture.class),preview);
            if(view==null)return null;
            List<Size> sizes=c.getExtensionSupportedSizes(mode,ImageFormat.JPEG);
            Size jpeg=mode==NIGHT?matchingJpeg(sizes,normal):sizes.contains(normal)?normal:null;
            if(jpeg==null)return null;
            long timeout=mode==NIGHT?18000:8000;
            try{
                Range<Long> latency=c.getEstimatedCaptureLatencyRangeMillis(mode,jpeg,ImageFormat.JPEG);
                if(latency!=null)timeout=Math.max(timeout,Math.min(60000L,latency.getUpper()+6500L));
            }catch(RuntimeException ignored){/* The latency estimate is optional. */}
            Set<?> keys=Collections.emptySet();
            boolean af=false,ae=false;
            if(Build.VERSION.SDK_INT>=33){
                keys=c.getAvailableCaptureRequestKeys(mode);
                Set<?> results=c.getAvailableCaptureResultKeys(mode);
                af=results.contains(CaptureResult.CONTROL_AF_STATE);
                ae=results.contains(CaptureResult.CONTROL_AE_STATE);
            }
            return new Options(mode,view,jpeg,timeout,keys,af,ae);
        }catch(CameraAccessException|RuntimeException e){
            Log.i("OjjudaFocus","Camera extension unavailable: "+mode,e);return null;
        }
    }

    interface Result { void done(byte[] image,boolean retryStandard); }
    private final CameraDevice camera;
    private final SurfaceTexture texture;
    private Surface preview;
    final Options options;
    private CaptureRequest controls;
    private final Handler main,jpegThread;
    private final Executor executor;
    private ImageReader reader;
    private CameraExtensionSession session;
    private Result result;
    private boolean submitted,finished;
    boolean vetoed,allowDarkFocusSearch,exposureStarted;
    private final Runnable timeout=()->finish(null,!submitted);

    VendorCapture(Options options,CameraDevice camera,SurfaceTexture texture,Handler jpegThread,Handler main){
        this.options=options;this.camera=camera;this.texture=texture;
        this.jpegThread=jpegThread;this.main=main;executor=main::post;
    }

    void start(int orientation,CaptureRequest controls,BooleanSupplier beforeShutter,Result result){
        this.result=result;this.controls=controls;
        main.postDelayed(timeout,options.mode==NIGHT?options.timeoutMs:3000);
        try{
            texture.setDefaultBufferSize(options.preview.getWidth(),options.preview.getHeight());
            preview=new Surface(texture);
            reader=ImageReader.newInstance(options.jpeg.getWidth(),options.jpeg.getHeight(),ImageFormat.JPEG,1);
            reader.setOnImageAvailableListener(source->{
                try(Image image=source.acquireNextImage()){
                    if(image==null)return;
                    ByteBuffer pixels=image.getPlanes()[0].getBuffer();
                    byte[] bytes=new byte[pixels.remaining()];
                    pixels.get(bytes);main.post(()->finish(bytes,false));
                }catch(RuntimeException|OutOfMemoryError failure){main.post(()->finish(null,false));}
            },jpegThread);
            ExtensionSessionConfiguration config=new ExtensionSessionConfiguration(options.mode,
                    Arrays.asList(new OutputConfiguration(preview),new OutputConfiguration(reader.getSurface())),
                    executor,new CameraExtensionSession.StateCallback(){
                @Override public void onConfigured(CameraExtensionSession s){
                    if(finished){closeSession(s);return;}
                    session=s;
                    try{
                        CaptureRequest.Builder request=camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                        request.addTarget(preview);options.apply(controls,request);
                        long started=SystemClock.elapsedRealtime();
                        s.setRepeatingRequest(request.build(),executor,new CameraExtensionSession.ExtensionCaptureCallback(){
                            private boolean ready(CameraExtensionSession current){
                                long elapsed=SystemClock.elapsedRealtime()-started;
                                return !finished&&!submitted&&current==session&&elapsed>=(options.mode==NIGHT?400:180);
                            }
                            @Override public void onCaptureStarted(CameraExtensionSession current,CaptureRequest q,long timestamp){
                                boolean darkTimeout=allowDarkFocusSearch&&options.mode==NIGHT&&SystemClock.elapsedRealtime()-started>=1500;
                                if((darkTimeout||!options.afFeedback&&!options.aeFeedback)&&ready(current))capture(orientation,beforeShutter);
                            }
                            @Override public void onCaptureResultAvailable(CameraExtensionSession current,CaptureRequest q,TotalCaptureResult frame){
                                if((options.afFeedback||options.aeFeedback)&&ready(current)&&settled(frame,options.afFeedback,options.aeFeedback,controls!=null&&hasTarget(controls.get(CaptureRequest.CONTROL_AF_REGIONS))))
                                    capture(orientation,beforeShutter);
                            }
                        });
                    }catch(CameraAccessException|RuntimeException e){Log.w("OjjudaFocus","Could not start manufacturer preview",e);finish(null,true);}
                }
                @Override public void onConfigureFailed(CameraExtensionSession s){finish(null,true);}
                @Override public void onClosed(CameraExtensionSession s){if(!finished)finish(null,!submitted);}
            });
            camera.createExtensionSession(config);
        }catch(CameraAccessException|RuntimeException|OutOfMemoryError failure){finish(null,true);}
    }
    private void capture(int orientation,BooleanSupplier beforeShutter){
        try{
            CaptureRequest.Builder b=camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            b.addTarget(reader.getSurface());
            options.apply(controls,b);
            b.set(CaptureRequest.JPEG_ORIENTATION,orientation);
            b.set(CaptureRequest.JPEG_QUALITY,(byte)97);
            CaptureRequest request=b.build();
            if(!beforeShutter.getAsBoolean()){vetoed=true;finish(null,false);return;}
            submitted=true;main.removeCallbacks(timeout);main.postDelayed(timeout,options.timeoutMs);
            session.capture(request,executor,new CameraExtensionSession.ExtensionCaptureCallback(){
                @Override public void onCaptureStarted(CameraExtensionSession s,CaptureRequest q,long timestamp){
                    if(!finished&&s==session)exposureStarted=true;
                }
                @Override public void onCaptureFailed(CameraExtensionSession s,CaptureRequest q){finish(null,false);}
                @Override public void onCaptureSequenceAborted(CameraExtensionSession s,int sequence){finish(null,false);}
            });
        }catch(CameraAccessException|RuntimeException e){finish(null,!submitted);}
    }
    private static boolean settled(TotalCaptureResult frame,boolean checkAf,boolean checkAe,boolean target){
        Integer af=frame.get(CaptureResult.CONTROL_AF_STATE),ae=frame.get(CaptureResult.CONTROL_AE_STATE);
        if(checkAf&&(af==null||target&&af==CameraMetadata.CONTROL_AF_STATE_INACTIVE||af==CameraMetadata.CONTROL_AF_STATE_ACTIVE_SCAN||af==CameraMetadata.CONTROL_AF_STATE_PASSIVE_SCAN
                ||af==CameraMetadata.CONTROL_AF_STATE_NOT_FOCUSED_LOCKED||af==CameraMetadata.CONTROL_AF_STATE_PASSIVE_UNFOCUSED))return false;
        return !checkAe||ae!=null&&(ae==CameraMetadata.CONTROL_AE_STATE_CONVERGED||ae==CameraMetadata.CONTROL_AE_STATE_LOCKED
                ||ae==CameraMetadata.CONTROL_AE_STATE_FLASH_REQUIRED||ae==CameraMetadata.CONTROL_AE_STATE_INACTIVE);
    }
    private static void closeSession(CameraExtensionSession session){
        try{session.close();}catch(CameraAccessException|RuntimeException ignored){}
    }
    void cancel(){result=null;finish(null,false);}
    private void finish(byte[] image,boolean retry){
        if(finished)return;
        finished=true;main.removeCallbacks(timeout);
        if(session!=null){
            closeSession(session);
            session=null;
        }
        if(reader!=null){
            ImageReader old=reader;reader=null;
            old.setOnImageAvailableListener(null,null);
            jpegThread.post(old::close);
        }
        if(preview!=null){preview.release();preview=null;}
        Result callback=result;result=null;
        if(callback!=null)callback.done(image,retry);
    }
}
