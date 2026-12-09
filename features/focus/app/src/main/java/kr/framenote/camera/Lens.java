package kr.framenote.camera;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.*;
import android.hardware.camera2.*;
import android.hardware.camera2.params.*;
import android.media.*;
import android.os.*;
import android.util.*;
import android.view.*;
import java.nio.ByteBuffer;
import java.util.*;

class Lens {
    interface Events{
        void aspect(int width,int height);
        void opened();
        void failed(String text);
        void jpeg(byte[] data,int rotation);
        void shotFailed();
        default void captureAvailabilityChanged(){}
        default void shutterReleasing(){}
        default void lightingChanged(){}
        default boolean canReleaseVendor(){return true;}
        default boolean captureWindowVisible(){return true;}
        default boolean awaitingLastPhoto(){return false;}
    }
    final Activity owner; final Events events;final Handler handler=new Handler(Looper.getMainLooper());
    final TextureView view;
    CameraDevice camera;CameraCaptureSession session;ImageReader reader;Surface surface;
    private SurfaceTexture sessionTexture;
    CameraCharacteristics info;Size preview,photo;Rect sensor;
    boolean front,hasFront,hasBack,pending,opening;volatile int gen;int currentEV;float zoom=1,maxZoom=1,aperture,actualAperture;boolean variable;
    private MeteringRectangle meter,focusMeter;
    private boolean userMeter, nightIndicatorSupported;
    private long tapPriorityUntil, exposureChangedAt;
    private Integer nightIndicator;

    private MeteringRectangle[] groupMeters;private long adjusted;private int orientation,shotOrientation;private float step;
    private SubjectStyle subjectStyle;
    private ReferenceLook appliedReference;
    private float[] supportedApertures;
    private enum Metering { GENERAL, PORTRAIT, SILHOUETTE, GROUP, TRACKED, FOOD, SCENERY, RAIN, FIREWORKS }
    private Metering metering;
    private boolean holiday,autoAntibanding,holidayAE,flashControl;
    private float widestAperture,narrowestAperture;
    private boolean continuousAf,singleAf,autoWb,refocusRequested,sceneMoved,focusRetryUsed;
    private int continuousMode = CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE;
    private MeteringRectangle triggeredMeter;
    private float triggeredZoom,subjectSpan,focusedSpan;
    private long lastAfTrigger,wbSearchingSince;
    private boolean dimCapture,hasLightReading,roomRecovery;
    private long meteredPreviewAt=-1,lastRoomExposureAt=-1;
    private VendorCapture.Options nightOptions,dayOptions,hdrOptions;
    private boolean dayStill,highContrast,deepRoom,deepStill;
    private long dayMeteredAt,lastPhotoCompleted;
    private VendorCapture vendorCapture;
    private boolean extensionsQueried;
    private Range<Integer> darkFps;
    private long brighterSince,lightSampleAt,meteredNs;
    private int meteredIso;
    private float lastSceneMean=-1;
    private double lightBaseline;
    private long lastLightWake;
    private float hardwareZoom=1,longestOptical=1;
    private float[] opticalSteps={1};
    private StillQuality stillQuality;
    private boolean nightShot,profileInUse,manualInUse;
    private long rainAt=-1,fireworksAt=-1,fireworksSteadySince=-1,trailTimeLimit;
    private boolean requireFireworksExposure,fireworkHighlightsSafe,fireworkPlanValid;
    private long checkedFireworkMeterAt=-1;
    private CaptureRequest checkedFireworkPreview;
    private Shutter.Trail trailShot;
    private boolean ratioZoom;
    private long steadySceneSince;
    private boolean opticalStabilization;private int afRegions,aeRegions;
    private Range<Integer> evRange;private boolean focusing,focusScanning,exposureSearching;private Handler jpegHandler;
    private CaptureExposure exposure;
    private final AdaptiveStillExposure adaptiveExposure = new AdaptiveStillExposure();
    private AdaptiveStillExposure.Mode exposureMode = AdaptiveStillExposure.Mode.STANDARD;
    private CaptureRequest latestPreview,activeStill;
    private long shotId,observedAt;private boolean hasPreviewReading;
    final AutoCapture.ExposureCheck exposureCheck=new AutoCapture.ExposureCheck();
    boolean wantWide;
    private boolean wideSupported,usingWide,plannedWide;
    private CameraStreams streamPlan;
    private final Map<String,CameraStreams.Pair> workingStreams=new HashMap<>();
    private String streamKey;
    private volatile int streamAttempt;
    private final DeviceBudget budget;
    boolean needsFramingRestart(){return wideSupported && wantWide!=usingWide;}
    private final ShutterSound shutterSound;
    String shutterSoundIssue;
    private final Runnable shotTimeout=this::expireShot;
    private void expireShot(){
        if(!pending)return;
        // Isolate a late JPEG from the next shot by retiring the timed-out reader.
        if(events.awaitingLastPhoto()){finishPending();events.shotFailed();return;}
        close();events.shotFailed();open();
    }
    Lens(Activity a,TextureView v,Events e){owner=a;view=v;events=e;budget=DeviceBudget.read(a);shutterSound=new ShutterSound(a);}
    @SuppressLint("MissingPermission") void open(){
        if(opening||camera!=null||!view.isAvailable()||!events.captureWindowVisible())return;
        opening=true;int token=++gen;
        try{
            CameraManager m=owner.getSystemService(CameraManager.class);String backId=null,frontId=null;
            double backScore=Double.NEGATIVE_INFINITY,frontScore=Double.NEGATIVE_INFINITY;
            for(String key:m.getCameraIdList()){
                try{
                    CameraCharacteristics c=m.getCameraCharacteristics(key);
                    Integer facing=c.get(CameraCharacteristics.LENS_FACING);
                    if(!Objects.equals(facing,CameraCharacteristics.LENS_FACING_BACK)
                            &&!Objects.equals(facing,CameraCharacteristics.LENS_FACING_FRONT))continue;
                    StreamConfigurationMap streams=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                    if(streams==null)continue;
                    Size[] views=streams.getOutputSizes(SurfaceTexture.class);
                    if(views==null||views.length==0)continue;
                    Size[] sizes=streams.getOutputSizes(ImageFormat.JPEG);
                    if(sizes==null||sizes.length==0)continue;
                    long pixels=0;
                    for(Size size:sizes)pixels=Math.max(pixels,(long)size.getWidth()*size.getHeight());
                    int[] caps=c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
                    double score=StillQuality.lensScore(pixels,equivalentFocal(c,false),
                            hasMode(caps,CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA),
                            hasMode(caps,CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MONOCHROME),
                            hasMode(c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION),
                                    CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON));
                    if(facing==CameraCharacteristics.LENS_FACING_BACK && score>backScore){backId=key;backScore=score;}
                    if(facing==CameraCharacteristics.LENS_FACING_FRONT && score>frontScore){frontId=key;frontScore=score;}
                }catch(CameraAccessException|RuntimeException unavailable){Log.w("OjjudaFocus","Skipping unavailable camera",unavailable);}
            }
            hasBack=backId!=null;hasFront=frontId!=null;
            if(!hasBack&&!hasFront)throw new IllegalStateException();
            front=hasFront&&(front||!hasBack);
            info=m.getCameraCharacteristics(front?frontId:backId);
            try{exposure=new CaptureExposure(info);}
            catch(RuntimeException e){exposure=null;Log.w("OjjudaFocus","Exposure capabilities unavailable",e);}
            String id=front?frontId:backId;
            StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            photo=null;
            Size[] regular=map.getOutputSizes(ImageFormat.JPEG);
            List<Size> usablePhotos=new ArrayList<>(Arrays.asList(regular));
            for(Size size:regular)photo=StillQuality.prefer(photo,size);
            try{
                Size[] full=map.getHighResolutionOutputSizes(ImageFormat.JPEG);
                if(full!=null)for(Size size:full){
                    long stall=map.getOutputStallDuration(ImageFormat.JPEG,size);
                    long frame=map.getOutputMinFrameDuration(ImageFormat.JPEG,size);
                    if(stall+frame>0&&stall+frame<=AutoCapture.INTERVAL_MS*1_000_000L){
                        usablePhotos.add(size);
                        photo=StillQuality.prefer(photo,size);
                    }
                }
            }catch(IllegalArgumentException|UnsupportedOperationException ignored){}
            Size[] streams=map.getOutputSizes(SurfaceTexture.class);
            WidePhoto wide=WidePhoto.select(usablePhotos,streams,photo);
            wideSupported=wide!=null;
            long goal=budget.previewPixels(view.getWidth(),view.getHeight());
            plannedWide=wantWide;
            streamKey=id+"|"+plannedWide+"|"+Math.round(goal/200_000d);
            streamPlan=CameraStreams.plan(regular,streams,photo,plannedWide?wide:null,goal);
            streamPlan.prefer(workingStreams.get(streamKey));
            useStream();
            try{stillQuality=new StillQuality(info);}
            catch(RuntimeException unavailable){stillQuality=null;}
            sensor=info.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
            zoomRange=ZoomRange.read(info);
            ratioZoom=zoomRange.ratio;
            maxZoom=Math.min(front?1.35f:3f,zoomRange.max);
            zoom=manualZoom?zoomRange.clamp(manualRatio):1;
            hardwareZoom=maxZoom;
            opticalSteps=ratioZoom&&!front?opticalSteps(m,info):new float[]{1};
            longestOptical=opticalSteps[opticalSteps.length-1];
            Integer sensorDegrees=info.get(CameraCharacteristics.SENSOR_ORIENTATION);
            orientation=sensorDegrees==null?0:sensorDegrees;
            float[] f=info.get(CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES);
            supportedApertures=f;
            List<CaptureRequest.Key<?>> keys=info.getAvailableCaptureRequestKeys();
            if(keys==null)keys=Collections.emptyList();
            if (Build.VERSION.SDK_INT >= 36) {
                List<CaptureResult.Key<?>> results = info.getAvailableCaptureResultKeys();
                nightIndicatorSupported = results != null && results.contains(CaptureResult.EXTENSION_NIGHT_MODE_INDICATOR);
            }
            variable=f!=null&&f.length>1&&keys.contains(CaptureRequest.LENS_APERTURE);
            aperture=f!=null&&f.length>0?f[0]:0;
            widestAperture=narrowestAperture=aperture;
            if(f!=null)for(float available:f){
                widestAperture=Math.min(widestAperture,available);
                narrowestAperture=Math.max(narrowestAperture,available);
            }
            if(keys.contains(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE))
                darkFps=lowLightFps(info.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES));
            int[] modes=info.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
            int focusMode=CameraAutofocus.choose(false,keys.contains(CaptureRequest.CONTROL_AF_MODE),
                    keys.contains(CaptureRequest.CONTROL_AF_TRIGGER),modes);
            singleAf=focusMode==CameraMetadata.CONTROL_AF_MODE_AUTO;
            continuousAf=focusMode!=CameraAutofocus.TEMPLATE_DEFAULT&&!singleAf;
            if(continuousAf)continuousMode=focusMode;
            autoWb=keys.contains(CaptureRequest.CONTROL_AWB_MODE)
                    &&hasMode(info.get(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES),CameraMetadata.CONTROL_AWB_MODE_AUTO);
            int[] bands=info.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_ANTIBANDING_MODES);
            autoAntibanding=false;
            if(bands!=null&&keys.contains(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE))
                for(int band:bands)if(band==CameraMetadata.CONTROL_AE_ANTIBANDING_MODE_AUTO)autoAntibanding=true;
            int[] aeModes=info.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_MODES);
            holidayAE=false;
            if(aeModes!=null)for(int ae:aeModes)if(ae==CameraMetadata.CONTROL_AE_MODE_ON)holidayAE=true;
            flashControl=Boolean.TRUE.equals(info.get(CameraCharacteristics.FLASH_INFO_AVAILABLE))
                    &&keys.contains(CaptureRequest.FLASH_MODE);
            Integer maxAe=info.get(CameraCharacteristics.CONTROL_MAX_REGIONS_AE);
            Integer maxAf=info.get(CameraCharacteristics.CONTROL_MAX_REGIONS_AF);
            aeRegions=maxAe==null?0:maxAe;afRegions=maxAf==null?0:maxAf;
            int[] ois=info.get(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION);
            opticalStabilization=false;
            if(ois!=null&&keys.contains(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE)){
                for(int mode:ois)if(mode==CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON)opticalStabilization=true;
            }
            evRange=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE);
            Rational increment=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_STEP);step=increment==null?0:increment.floatValue();
            restorePreview(view.getSurfaceTexture(),view.getWidth(),view.getHeight());
            shutterSound.open(id);
            m.openCamera(id,new CameraDevice.StateCallback(){
                public void onOpened(CameraDevice d){if(token!=gen){d.close();return;}camera=d;opening=false;configure(token);}
                public void onDisconnected(CameraDevice d){d.close();if(token==gen&&!events.awaitingLastPhoto()){close();events.failed("카메라 연결이 끊겼어요");}}
                public void onError(CameraDevice d,int e){d.close();if(token==gen&&!events.awaitingLastPhoto()){close();events.failed("카메라를 열 수 없어요");}}
            },handler);
        } catch(Exception e){android.util.Log.e("OjjudaFocus","open",e);close();events.failed(front?"전면 카메라를 열 수 없어요":"후면 카메라를 열 수 없어요");}
    }
    // Let AE integrate longer than a fixed 30 fps preview when the camera advertises a suitable range.
    static Range<Integer> lowLightFps(Range<Integer>[] ranges){
        Range<Integer> best=null;
        if(ranges!=null)for(Range<Integer> r:ranges){
            if(r.getLower()<1||r.getLower()>15||r.getUpper()<15||r.getUpper()>30)continue;
            if(best==null||r.getLower()<best.getLower()||r.getLower().equals(best.getLower())&&r.getUpper()>best.getUpper())best=r;
        }
        return best;
    }

    static boolean recoverRoom(Guide.Light light,boolean active,boolean preserveDark){
        if(!light.samplesAvailable||preserveDark)return false;
        if(light.needsRoomLift(false))return true;
        // Keep the exposure that revealed the room until the lighting itself changes.
        return active&&light.mean<.34f&&(light.nearBlack>.08f||light.mean<.27f)&&light.clipped<.025f&&light.hot<.025f&&light.peaks<.065f;
    }
    private static boolean hasMode(int[] modes,int value){
        if(modes!=null)for(int mode:modes)if(mode==value)return true;
        return false;
    }
    private static float equivalentFocal(CameraCharacteristics c,boolean longest){
        float[] lenses=c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
        SizeF size=c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
        if(lenses==null||lenses.length==0||size==null||size.getWidth()<=0)return 0;
        float focal=lenses[0];
        if(longest)for(float f:lenses)focal=Math.max(focal,f);
        return focal/size.getWidth();
    }
    private static float[] opticalSteps(CameraManager manager,CameraCharacteristics logical){
        TreeSet<Float> steps=new TreeSet<>();steps.add(1f);
        try{
            float normal=equivalentFocal(logical,false);
            if(normal>0)for(String id:logical.getPhysicalCameraIds()){
                try{
                    float ratio=equivalentFocal(manager.getCameraCharacteristics(id),true)/normal;
                    if(Float.isFinite(ratio)&&ratio>1.05f)steps.add(ratio);
                }catch(CameraAccessException|RuntimeException ignored){}
            }
        }catch(RuntimeException ignored){}
        float[] result=new float[steps.size()];int i=0;
        for(float stop:steps)result[i++]=stop;
        return result;
    }
    float rainTeleRatio(){
        if(front||!ratioZoom)return 1;
        for(float ratio:opticalSteps)
            if(ratio>=1.5f&&ratio<=zoomRange.max&&ratio<=6f)return ratio;
        return 1;
    }
    void setRainScene(boolean active,long frameTime){rainAt=active?frameTime:-1;}
    void setFireworksScene(boolean active,long frameTime,float shake){
        if(!active){fireworksAt=fireworksSteadySince=-1;return;}
        boolean gap=fireworksAt<0||frameTime<fireworksAt||frameTime-fireworksAt>1200;
        if(!Float.isFinite(shake)||shake<0||shake>.10f)fireworksSteadySince=-1;
        else if(fireworksSteadySince<0||gap)fireworksSteadySince=frameTime;
        fireworksAt=frameTime;
    }
    void clearTrailScenes(){
        rainAt=fireworksAt=fireworksSteadySince=checkedFireworkMeterAt=-1;
        checkedFireworkPreview=null;fireworkHighlightsSafe=false;
    }
    private static boolean recentTrail(long at,long now){return at>=0&&now>=at&&now-at<=1200;}
    private Shutter.Trail trailScene(long now){
        if(front||filterCapture)return null;
        if(recentTrail(fireworksAt,now))return Shutter.Trail.FIREWORKS;
        return recentTrail(rainAt,now)?Shutter.Trail.RAIN:null;
    }
    long trailLimit(Shutter.Trail trail,float shake,float movement,long now){
        if(trail!=trailScene(now)||!Float.isFinite(shake)||shake<0||!Float.isFinite(movement)||movement>=.035f)return 0;
        if(trail==Shutter.Trail.FIREWORKS){
            if(shake>.10f||fireworksSteadySince<0||fireworksAt-fireworksSteadySince<1500)return 0;
            return trail.longest;
        }
        if(trail==null||shake>=.24f)return 0;
        return shake<=.10f&&zoom<=1.6f?trail.longest:trail.shortest;
    }
    boolean fireworksExposureReady(long now,float shake){
        long limit=trailLimit(Shutter.Trail.FIREWORKS,shake,0,now);
        if(limit==0||!fireworkHighlightsSafe||roomRecovery||currentEV>0||!captureAvailable()||!events.captureWindowVisible()
                ||exposure==null||!hasPreviewReading||focusing||exposureSearching||exposureCheck.preferAe(now)
                ||now<observedAt||now-observedAt>600)return false;
        if(checkedFireworkPreview!=latestPreview||checkedFireworkMeterAt!=observedAt){
            fireworkPlanValid=exposure.trailAvailable(latestPreview,Shutter.Trail.FIREWORKS,limit,now);
            checkedFireworkPreview=latestPreview;checkedFireworkMeterAt=observedAt;
        }
        return fireworkPlanValid;
    }
    static boolean fireworksLightFits(Guide.Light light){
        return light!=null&&light.samplesAvailable&&light.mean<.42f&&light.clipped<.03f&&light.hot<.09f;
    }
    private float detailZoom(float wanted){
        long pixels=photo==null?0:(long)photo.getWidth()*photo.getHeight();
        return StillQuality.detailZoom(wanted,maxZoom,opticalSteps,zoomLimit(hardwareZoom,1,pixels,false));
    }
    // Limit how much of a single sensor is cropped; the logical camera chooses its lens.
    static float zoomLimit(float hardware,float optical,long jpegPixels,boolean dim){
        if(dim)return 1;
        float crop=(float)Math.sqrt(Math.max(0L,jpegPixels)/8_000_000d);
        return Math.min(hardware,Math.max(1,Math.max(optical,Math.min(1.6f,crop))));
    }
    void observeLight(Integer iso,Long ns,long now){
        if(iso==null||iso<=0||ns==null||ns<=0)return;
        hasLightReading=true;lightSampleAt=now;meteredNs=ns;meteredIso=iso;
        if(iso>=800||iso>=320&&ns>=40_000_000L){dimCapture=true;brighterSince=0;}
        else if(dimCapture&&iso<=500&&ns<=33_333_334L){
            if(brighterSince==0)brighterSince=now;
            else if(now-brighterSince>=1800)dimCapture=false;
        }else brighterSince=0;
    }
    static int rotation(int sensor,int display,boolean front){return (sensor+(front?display:-display)+360)%360;}
    int rotation(){return rotation(orientation,owner.getWindowManager().getDefaultDisplay().getRotation()*90,front);}
    // TextureView has already oriented the buffer to the device's natural display
    // and stretched it into its bounds. Undo that stretch before display rotation.
    static Matrix previewTransform(int w,int h,Size stream,int sensorDegrees,int displayDegrees){
        boolean nativeSwap=sensorDegrees%180!=0;
        int nativeW=nativeSwap?stream.getHeight():stream.getWidth();
        int nativeH=nativeSwap?stream.getWidth():stream.getHeight();
        boolean displaySwap=displayDegrees%180!=0;
        float scale=Math.max(w/(float)(displaySwap?nativeH:nativeW),h/(float)(displaySwap?nativeW:nativeH));
        float cx=w*.5f,cy=h*.5f;
        Matrix matrix=new Matrix();
        matrix.setScale(scale*nativeW/w,scale*nativeH/h,cx,cy);
        matrix.postRotate(-displayDegrees,cx,cy);
        return matrix;
    }
    void geometry(int w,int h){
        if(preview==null)return;
        if(info!=null){
            Integer current=info.get(CameraCharacteristics.SENSOR_ORIENTATION);
            if(current!=null)orientation=current;
        }
        int display=owner.getWindowManager().getDefaultDisplay().getRotation()*90;
        boolean swap=rotation(orientation,display,front)%180!=0;
        events.aspect(swap?preview.getHeight():preview.getWidth(),swap?preview.getWidth():preview.getHeight());
        if(w>0&&h>0)view.setTransform(previewTransform(w,h,preview,orientation,display));
    }
    void restorePreview(SurfaceTexture texture,int w,int h){
        if(texture==null||preview==null||texture!=view.getSurfaceTexture())return;
        Size activePreview=vendorCapture!=null?vendorCapture.options.preview:preview;
        texture.setDefaultBufferSize(activePreview.getWidth(),activePreview.getHeight());
        geometry(w,h);
    }
    private void queryExtensions(){
        if(Build.VERSION.SDK_INT<31||extensionsQueried||jpegHandler==null||camera==null)return;
        extensionsQueried=true;
        final int token=gen;
        String id=camera.getId();
        Size standardPreview=preview,standardPhoto=photo;
        CameraManager manager=owner.getSystemService(CameraManager.class);
        jpegHandler.post(()->{
            VendorCapture.Options night=VendorCapture.options(manager,id,standardPreview,standardPhoto,VendorCapture.NIGHT);
            VendorCapture.Options day=VendorCapture.options(manager,id,standardPreview,standardPhoto,VendorCapture.AUTO);
            VendorCapture.Options hdr=VendorCapture.options(manager,id,standardPreview,standardPhoto,VendorCapture.HDR);
            handler.post(()->{if(token==gen){nightOptions=night;dayOptions=day;hdrOptions=hdr;}});
        });
    }
    private void useStream(){
        CameraStreams.Pair pair=streamPlan.current();
        photo=pair.jpeg;preview=pair.preview;usingWide=pair.wide;
    }
    private void configure(int token){
        final int attempt=streamAttempt;
        try{
            SurfaceTexture texture=view.getSurfaceTexture();
            if(texture==null)throw new IllegalStateException("Preview surface unavailable");
            restorePreview(texture,view.getWidth(),view.getHeight());
            sessionTexture=texture;surface=new Surface(texture);reader=ImageReader.newInstance(photo.getWidth(),photo.getHeight(),ImageFormat.JPEG,2);
            HandlerThread jpegThread=new HandlerThread("OjjudaFocus-JPEG",android.os.Process.THREAD_PRIORITY_BACKGROUND);
            jpegThread.start();
            jpegHandler=new Handler(jpegThread.getLooper());
            reader.setOnImageAvailableListener(r->{
                if(token!=gen||attempt!=streamAttempt)return;
                try(Image im=r.acquireNextImage()){
                    if(im==null)return;
                    ByteBuffer b=im.getPlanes()[0].getBuffer();byte[] data=new byte[b.remaining()];b.get(data);
                    handler.post(()->{if(attempt==streamAttempt)deliverJpeg(token,data);});
                }catch(Exception|OutOfMemoryError e){handler.post(()->{if(token==gen&&attempt==streamAttempt&&finishPending())events.shotFailed();});}
            },jpegHandler);
            startStandardSession(token,true,()->{
                if(plannedWide&&!usingWide)wideSupported=false;
                workingStreams.put(streamKey,streamPlan.current());
                events.opened();queryExtensions();
            });
        }catch(Exception|OutOfMemoryError e){configurationFailed("카메라 설정을 열 수 없어요",true);}
    }
    private void configurationFailed(String message,boolean initialSession){
        if(initialSession && camera!=null && !pending && streamPlan!=null && streamPlan.advance()){
            int token=gen,attempt=++streamAttempt;
            releaseOutputs();useStream();
            handler.post(()->{if(token==gen && attempt==streamAttempt && camera!=null)configure(token);});
        }else{close();events.failed(message);}
    }
    private void startStandardSession(int token,boolean initialSession,Runnable onReady) throws CameraAccessException{
        final int attempt=streamAttempt;
        camera.createCaptureSession(Arrays.asList(surface,reader.getSurface()),new CameraCaptureSession.StateCallback(){
            @Override public void onConfigured(CameraCaptureSession s){
                if(token!=gen||attempt!=streamAttempt){s.close();return;}
                session=s;
                lastAfTrigger=0;focusRetryUsed=sceneMoved=false;
                try{geometry(view.getWidth(),view.getHeight());repeat();onReady.run();}
                catch(CameraAccessException|RuntimeException e){configurationFailed("미리보기를 시작할 수 없어요",initialSession);}
            }
            @Override public void onConfigureFailed(CameraCaptureSession s){
                s.close();
                if(token==gen && attempt==streamAttempt)configurationFailed("카메라가 이 해상도를 열 수 없어요",initialSession);
            }
        },handler);
    }
    private Rect crop(){
        return ZoomRange.crop(sensor,zoom);
    }
    private CaptureRequest.Builder request(int template,Surface target) throws CameraAccessException{
        return request(template,target,true);
    }
    private CaptureRequest.Builder request(int template,Surface target,boolean includeFocus) throws CameraAccessException{
        CaptureRequest.Builder b=camera.createCaptureRequest(template);b.addTarget(target);
        b.set(CaptureRequest.CONTROL_MODE,CameraMetadata.CONTROL_MODE_AUTO);
        if(includeFocus)applyFocusAndColor(b);else applyColor(b);
        if(roomRecovery&&darkFps!=null)b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,darkFps);
        zoomRange.apply(b,sensor,zoom);
        if(evRange!=null&&evRange.contains(currentEV))b.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION,currentEV);
        if(variable&&!filterCapture)b.set(CaptureRequest.LENS_APERTURE,aperture);
        if(holiday)Holiday.applyCameraModes(b,holidayAE,flashControl,false);
        if(opticalStabilization)b.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON);
        if(meter!=null){
            if(aeRegions>0)b.set(CaptureRequest.CONTROL_AE_REGIONS,groupMeters!=null?groupMeters:new MeteringRectangle[]{meter});
            if(afRegions>0)b.set(CaptureRequest.CONTROL_AF_REGIONS,new MeteringRectangle[]{focusMeter});
        }
        return b;
    }
    void applyFocusAndColor(CaptureRequest.Builder b){
        applyPhotoFocus(b);
        applyColor(b);
    }
    private int photoFocusMode(){
        return continuousAf?continuousMode:singleAf?CameraMetadata.CONTROL_AF_MODE_AUTO:CameraAutofocus.TEMPLATE_DEFAULT;
    }
    private void useDefaultFocus(){
        continuousAf=singleAf=focusing=focusScanning=false;
    }
    private void applyPhotoFocus(CaptureRequest.Builder b){
        int mode=photoFocusMode();
        if(mode==CameraAutofocus.TEMPLATE_DEFAULT)return;
        try{b.set(CaptureRequest.CONTROL_AF_MODE,mode);}
        catch(IllegalArgumentException|UnsupportedOperationException rejected){useDefaultFocus();}
    }
    private void applyColor(CaptureRequest.Builder b){
        if(autoWb)b.set(CaptureRequest.CONTROL_AWB_MODE,CameraMetadata.CONTROL_AWB_MODE_AUTO);
        if(autoAntibanding)b.set(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE,CameraMetadata.CONTROL_AE_ANTIBANDING_MODE_AUTO);
    }
    private final CameraCaptureSession.CaptureCallback observe=new CameraCaptureSession.CaptureCallback(){
        public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest q,TotalCaptureResult r){
            if(s!=session||q!=latestPreview)return;
            observedAt=SystemClock.elapsedRealtime();hasPreviewReading=true;
            if(exposure!=null)exposure.meter(r,SystemClock.elapsedRealtime());
            if (Build.VERSION.SDK_INT >= 36 && nightIndicatorSupported)
                nightIndicator = r.get(CaptureResult.EXTENSION_NIGHT_MODE_INDICATOR);
            Integer state=r.get(CaptureResult.CONTROL_AF_STATE);
            focusing=state!=null&&(state==CaptureResult.CONTROL_AF_STATE_ACTIVE_SCAN||state==CaptureResult.CONTROL_AF_STATE_PASSIVE_SCAN
                ||state==CaptureResult.CONTROL_AF_STATE_PASSIVE_UNFOCUSED||state==CaptureResult.CONTROL_AF_STATE_NOT_FOCUSED_LOCKED);
            if(singleAf&&lastAfTrigger!=0&&observedAt-lastAfTrigger<850
                    &&(state==null||state==CameraMetadata.CONTROL_AF_STATE_INACTIVE))focusing=true;
            focusScanning=Objects.equals(state,CameraMetadata.CONTROL_AF_STATE_ACTIVE_SCAN)
                    ||Objects.equals(state,CameraMetadata.CONTROL_AF_STATE_PASSIVE_SCAN)
                    ||singleAf&&lastAfTrigger!=0&&observedAt-lastAfTrigger<850;
            Integer ae=r.get(CaptureResult.CONTROL_AE_STATE);
            exposureSearching=ae!=null&&(ae==CaptureResult.CONTROL_AE_STATE_SEARCHING||ae==CaptureResult.CONTROL_AE_STATE_PRECAPTURE);
            if(!exposureSearching){
                Integer iso=r.get(CaptureResult.SENSOR_SENSITIVITY);
                Long duration=r.get(CaptureResult.SENSOR_EXPOSURE_TIME);
                observeLight(iso,duration,observedAt);
                Float stop=r.get(CaptureResult.LENS_APERTURE);
                if(iso!=null && iso>0 && duration!=null && duration>0 && stop!=null && stop>0){
                    double light=(double)iso*duration/(stop*stop*Math.pow(2,currentEV*step));
                    if(lightBaseline==0)lightBaseline=light;
                    else if(observedAt-lastLightWake>=300 && (light>lightBaseline*2 || light*2<lightBaseline)){
                        lastLightWake=observedAt;lightBaseline=light;events.lightingChanged();
                    }
                }
            }
            Integer wb=r.get(CaptureResult.CONTROL_AWB_STATE);
            if(autoWb&&Objects.equals(wb,CameraMetadata.CONTROL_AWB_STATE_SEARCHING)){
                if(wbSearchingSince==0)wbSearchingSince=observedAt;
            }else wbSearchingSince=0;
            if(singleAf&&!pending){
                boolean targetChanged=refocusRequested||!near(triggeredMeter,focusMeter)||Math.abs(triggeredZoom-zoom)>.08f;
                boolean lostLock=Objects.equals(state,CameraMetadata.CONTROL_AF_STATE_NOT_FOCUSED_LOCKED)
                        ||Objects.equals(state,CameraMetadata.CONTROL_AF_STATE_INACTIVE);
                boolean retry=!focusRetryUsed&&lostLock&&observedAt-lastAfTrigger>=1800;
                if((lastAfTrigger==0||targetChanged||retry)&&(lastAfTrigger==0||observedAt-lastAfTrigger>=650)) {
                    focusRetryUsed=lastAfTrigger!=0&&!targetChanged;
                    triggerFocus(observedAt);
                }
            }
            Float f=r.get(CaptureResult.LENS_APERTURE);if(f!=null)actualAperture=f;
        }
    };
    private void triggerFocus(long now){
        try{
            CaptureRequest.Builder trigger=request(CameraDevice.TEMPLATE_PREVIEW,surface);
            if(lastAfTrigger>0){
                trigger.set(CaptureRequest.CONTROL_AF_TRIGGER,CameraMetadata.CONTROL_AF_TRIGGER_CANCEL);
                session.capture(trigger.build(),null,handler);
            }
            trigger.set(CaptureRequest.CONTROL_AF_TRIGGER,CameraMetadata.CONTROL_AF_TRIGGER_START);
            session.capture(trigger.build(),null,handler);
            sceneMoved=refocusRequested=false;triggeredMeter=focusMeter;triggeredZoom=zoom;focusedSpan=subjectSpan;
            lastAfTrigger=now;focusing=true;
        }catch(CameraAccessException|RuntimeException e){
            // Leave the manufacturer's preview template in charge on cameras rejecting single AF.
            singleAf=false;focusing=false;
            try{repeat();}catch(CameraAccessException|RuntimeException ignored){}
        }
    }
    boolean clarityMeterSettled(long now){return observedAt>0&&now-observedAt<1200&&!focusScanning&&!exposureSearching;}
    boolean stableFocus(){return !focusing;}
    boolean stableColor(long now){return wbSearchingSince==0||now-wbSearchingSince>=1000;}
    boolean waitingForRoomLight(Vision.Result r){
        if(filterCapture||trailScene(SystemClock.elapsedRealtime())==Shutter.Trail.FIREWORKS||r.preserveDarkExposure())return false;
        return r.light.needsRoomLift(roomRecovery)
                || roomRecovery && r.frameTime<=lastRoomExposureAt;
    }
    boolean captureAvailable(){return session!=null&&!pending&&!covered;}
    // The device recommendation is valid only for the current, recently observed preview.
    boolean wantsNight(long now) {
        if (hasPreviewReading && now - observedAt <= 900 && nightIndicator != null) {
            if (nightIndicator == CameraMetadata.EXTENSION_NIGHT_MODE_INDICATOR_ON) return true;
            if (nightIndicator == CameraMetadata.EXTENSION_NIGHT_MODE_INDICATOR_OFF) return false;
        }
        return dimCapture || roomRecovery;
    }
    private boolean canMergeNight(boolean steady){
        return Build.VERSION.SDK_INT>=31&&nightOptions!=null&&steady&&wantsNight(SystemClock.elapsedRealtime())
                &&(!userMeter||nightOptions.keepsFraming(latestPreview,zoom,currentEV,variable,singleAf))
                &&Math.abs(zoom-1f)<=.01f&&!holiday&&metering!=Metering.TRACKED&&metering!=Metering.SILHOUETTE;
    }
    private boolean steadyNightSubject(int people,float movement,float shake,long now){
        return people==0&&dayMeteredAt>0&&now-dayMeteredAt<=1200&&steadySceneSince>0&&now-steadySceneSince>=1300
                &&shake>=0&&shake<.12f&&movement<.025f;
    }
    VendorCapture.Options dayMode(int people,float movement,float shake,long now){
        if(!dayStill||dimCapture||roomRecovery||holiday||singleAf||metering==Metering.SILHOUETTE
                ||now-dayMeteredAt>900||movement>=.035f||shake<0||shake>.22f||latestPreview==null
                ||(lastPhotoCompleted>0&&now-lastPhotoCompleted<1600))return null;
        if(highContrast&&hdrOptions!=null&&hdrOptions.keepsFraming(latestPreview,zoom,currentEV,variable,singleAf))return hdrOptions;
        // Manufacturer Auto may add its own face retouch. Keep one natural portrait treatment.
        if(people>0||metering==Metering.PORTRAIT||metering==Metering.TRACKED||metering==Metering.GROUP)return null;
        return dayOptions!=null&&dayOptions.keepsFraming(latestPreview,zoom,currentEV,variable,singleAf)?dayOptions:null;
    }
    boolean darkNightCandidate(Vision.Result r,float shake){
        return trailScene(SystemClock.elapsedRealtime())==null&&!front&&r.scenic&&r.still&&!r.p.person&&!r.tracking&&r.group==null&&r.food==null
                &&r.advice.id!=14&&r.light.darkRoomDetail()&&r.frameTime>lastRoomExposureAt+600
                &&canMergeNight(steadyNightSubject(0,0,shake,SystemClock.elapsedRealtime()));
    }
    boolean readyForAuto(Vision.Result r,float shake){
        long now=SystemClock.elapsedRealtime();
        if(trailScene(now)==Shutter.Trail.FIREWORKS)return fireworksExposureReady(now,shake);
        if(darkNightCandidate(r,shake))
            return captureAvailable()&&exposureCheck.mayRelease(now)&&hasPreviewReading&&now-observedAt<1200;
        boolean allowMerge=r.light.mean>=.07f&&r.light.nearBlack<.90f&&r.frameTime>lastRoomExposureAt+1000
                &&!r.p.person&&!r.tracking&&r.group==null&&r.still
                &&canMergeNight(steadyNightSubject(0,0,shake,now));
        return captureAvailable()&&(!waitingForRoomLight(r)||allowMerge)&&exposureCheck.mayRelease(now)&&hasPreviewReading&&now-observedAt<1200&&!focusing&&!exposureSearching&&stableColor(now);
    }
    private boolean covered;
    void previewCovered(boolean value){
        if(covered==value)return;
        covered=value;
        if(value){adaptiveExposure.clear();clearTrailScenes();latestPreview=null;hasPreviewReading=false;}
        if(session==null)return;
        try{
            if(value){
                // stopRepeating leaves an already submitted JPEG request in flight.
                session.stopRepeating();
            }else{
                repeat();refocusRequested=true;
            }
        }catch(CameraAccessException|RuntimeException failure){
            if(!value){close();events.failed("미리보기를 다시 열어 주세요");}
        }
    }
    private void repeat() throws CameraAccessException{
        if(covered)return;
        CaptureRequest next;
        try{
            next=CameraAutofocus.repeat(session,request(CameraDevice.TEMPLATE_PREVIEW,surface,false),
                    photoFocusMode(),observe,handler,this::useDefaultFocus);
        }catch(IllegalArgumentException|UnsupportedOperationException rejectedRange){
            if(!roomRecovery||darkFps==null)throw rejectedRange;
            darkFps=null;
            next=CameraAutofocus.repeat(session,request(CameraDevice.TEMPLATE_PREVIEW,surface,false),
                    photoFocusMode(),observe,handler,this::useDefaultFocus);
        }
        latestPreview=next;hasPreviewReading=false;
        if(exposure!=null)exposure.resetMeter();
    }
    // TextureView already mirrors the front preview. Undo that mirror before mapping to the sensor.
    static PointF sensorPoint(float x,float y,int rotation,boolean front){
        if(front)x=1-x;
        switch(rotation){
            case 90:return new PointF(y,1-x);
            case 180:return new PointF(1-x,1-y);
            case 270:return new PointF(1-y,x);
            default:return new PointF(x,y);
        }
    }
    private MeteringRectangle meteringAt(float x,float y,float radius){
        if(sensor==null||sensor.isEmpty()||preview==null)return null;
        Rect box=ratioZoom?sensor:crop();PointF sensorPoint=sensorPoint(x,y,rotation(),front);float sx=sensorPoint.x,sy=sensorPoint.y;
        // A stream may have a different aspect ratio than the active sensor crop.
        float aspect=preview.getWidth()/(float)preview.getHeight(),bw=box.width(),bh=box.height();
        if(bw/bh>aspect)bw=bh*aspect;else bh=bw/aspect;
        int rad=Math.max(4,Math.round(Math.min(bw,bh)*radius));
        int cx=(int)Guide.clamp(box.centerX()+(sx-.5f)*bw,box.left+rad,box.right-rad);
        int cy=(int)Guide.clamp(box.centerY()+(sy-.5f)*bh,box.top+rad,box.bottom-rad);
        return new MeteringRectangle(cx-rad,cy-rad,rad*2,rad*2,850);
    }
    static boolean near(MeteringRectangle a,MeteringRectangle b){
        if(a==b)return true;if(a==null||b==null)return false;
        return a.getWidth()==b.getWidth()&&a.getHeight()==b.getHeight()
            &&Math.abs(a.getX()-b.getX())<Math.max(1,a.getWidth()/8)
            &&Math.abs(a.getY()-b.getY())<Math.max(1,a.getHeight()/8);
    }
    private MeteringRectangle subjectMeter(float x,float y,float radius,float frameZoom){
        float scale=frameZoom>0?zoom/frameZoom:1;
        return meteringAt(.5f+(x-.5f)*scale,.5f+(y-.5f)*scale,radius);
    }
    private MeteringRectangle[] groupMetering(GroupSelfie.Frame group,float frameZoom){
        int n=Math.min(aeRegions,group.faces.size());
        if(n<=1)return null;
        List<GroupSelfie.Face> faces=new ArrayList<>(group.faces);
        faces.sort((a,b)->Float.compare(a.bounds.centerX(),b.bounds.centerX()));
        MeteringRectangle[] regions=new MeteringRectangle[n];
        for(int i=0;i<n;i++){
            int index=Math.round(i*(faces.size()-1f)/(n-1));
            RectF b=faces.get(index).bounds;regions[i]=subjectMeter(b.centerX(),b.centerY(),.055f,frameZoom);
        }
        return regions;
    }
    private static boolean sameRegions(MeteringRectangle[] a,MeteringRectangle[] b){
        if(a==b)return true;
        if(a==null||b==null||a.length!=b.length)return false;
        for(int i=0;i<a.length;i++)if(!near(a[i],b[i]))return false;
        return true;
    }
    boolean touchMeter(float x,float y){
        if (!captureAvailable() || sensor == null || sensor.isEmpty() || preview == null || (afRegions == 0 && aeRegions == 0)) return false;
        MeteringRectangle oldMeter=meter,oldFocus=focusMeter;MeteringRectangle[] oldGroup=groupMeters;
        meter=meteringAt(x,y,.065f);focusMeter=meteringAt(x,y,.04f);groupMeters=null;adjusted=0;refocusRequested=true;
        try {
            repeat();
            userMeter = true;
            tapPriorityUntil = SystemClock.elapsedRealtime() + 3000;
            return true;
        } catch (CameraAccessException | RuntimeException rejected) {
            meter = oldMeter;
            focusMeter = oldFocus;
            groupMeters = oldGroup;
            return false;
        }
    }
    ZoomRange zoomRange=ZoomRange.FIXED;
    boolean manualZoom;
    float manualRatio=1;

    boolean setZoom(float wanted,boolean manual){
        if(!captureAvailable())return false;
        float previous=zoom;
        zoom=zoomRange.clamp(wanted);
        try{repeat();}
        catch(CameraAccessException|RuntimeException failed){zoom=previous;return false;}
        adaptiveExposure.clear();manualZoom=manual;manualRatio=zoom;adjusted=0;refocusRequested=true;
        return true;
    }

    private boolean filterCapture;
    void setFilterCapture(boolean enabled){
        if(filterCapture==enabled)return;
        adaptiveExposure.clear();clearTrailScenes();clearTouchPriority();
        filterCapture=enabled;currentEV=0;aperture=widestAperture;
        meter=focusMeter=null;groupMeters=null;triggeredMeter=null;appliedReference=null;metering=null;subjectStyle=null;
        roomRecovery=deepRoom=deepStill=holiday=highContrast=dayStill=false;dayMeteredAt=meteredPreviewAt=-1;
        steadySceneSince=lastRoomExposureAt=adjusted=0;exposureCheck.reset();refocusRequested=true;
        if(session!=null&&!covered&&!pending){
            try{repeat();}catch(CameraAccessException|RuntimeException e){close();events.failed("미리보기를 다시 열어 주세요");}
        }
    }
    void clearTouchPriority() {
        userMeter = false;
        tapPriorityUntil = 0;
    }
    boolean prioritizesTap(long now, boolean trackingSelectedFace) {
        return userMeter && now < tapPriorityUntil && !trackingSelectedFace;
    }
    void update(Vision.Result r){update(r,null);}
    void update(Vision.Result r,ReferenceLook reference){update(r,reference,-1f);}
    void update(Vision.Result r,ReferenceLook reference,float shake){
        if(r==null)return;
        long now=SystemClock.elapsedRealtime();
        if (!filterCapture && !covered) adaptiveExposure.observe(r,shake);
        if(singleAf && r.light!=null && r.light.samplesAvailable && !pending && !covered && !focusScanning
                && r.frameTime-lastAfTrigger>=850 && !prioritizesTap(now,r.tracking&&r.target!=null)) {
            // Reacquire after a pan settles, even when there is no recognized face or subject box.
            if(!r.still)sceneMoved=true;
            else if(sceneMoved){sceneMoved=false;refocusRequested=true;}
        }
        if(r.tracking&&r.target==null)return;
        if(filterCapture){
            // A fixed colour look still follows the subject. Leave exposure and tap metering to the camera.
            if(r.p!=null && r.light!=null && r.advice!=null && !manualZoom && !covered && captureAvailable()
                    && !prioritizesTap(now,r.tracking) && now-adjusted>=650 && Math.abs(r.frameZoom-zoom)<.035f){
                boolean dim=r.light.samplesAvailable&&r.light.mean<.27f;
                if(photo!=null)maxZoom=zoomLimit(hardwareZoom,longestOptical,(long)photo.getWidth()*photo.getHeight(),dim);
                float target=framingZoom(r,Math.min(zoom,maxZoom),r.light.holiday,dim,
                        r.light.darkRoomDetail(),null);
                if(Math.abs(target-zoom)>.025f && setZoom(target,false))adjusted=now;
            }
            return;
        }
        boolean widen=!manualZoom&&(r.group!=null||r.food!=null)&&zoom>1f;
        Shutter.Trail trail=trailScene(now);
        fireworkHighlightsSafe=trail==Shutter.Trail.FIREWORKS&&fireworksLightFits(r.light);
        boolean nextHoliday=trail==null&&r.light!=null&&r.light.holiday,changedProfile=nextHoliday!=holiday||reference!=appliedReference;
        if(r.light.samplesAvailable){meteredPreviewAt=r.frameTime;exposureCheck.scene(r.light,r.motion);}
        boolean preserveDark=trail==Shutter.Trail.FIREWORKS||r.preserveDarkExposure();
        deepRoom=r.light.almostBlack()&&!preserveDark&&!r.p.person&&!r.tracking&&r.group==null&&!r.light.holiday;
        boolean recover=recoverRoom(r.light,roomRecovery,preserveDark);
        boolean switchRecovery=recover!=roomRecovery;
        dayMeteredAt=r.frameTime;
        dayStill=r.light.samplesAvailable&&r.still&&r.advice.id!=14&&!nextHoliday&&r.light.mean>=.19f;
        highContrast=(r.light.clipped>.012f||r.light.peaks>.085f)
                &&(r.light.nearBlack>.10f||r.p.person&&r.light.face<.40f);
        if(r.still&&!r.tracking&&!r.p.person&&r.group==null){
            if(steadySceneSince==0)steadySceneSince=now;
        }else steadySceneSince=0;
        if (prioritizesTap(now, r.tracking && r.target != null)) return;
        SubjectStyle.Frame framing=r.light.subjectFrame;
        SubjectStyle nextStyle=framing==null?null:framing.style;
        Metering mode;
        if(r.tracking)mode=Metering.TRACKED;
        else if(r.group!=null)mode=Metering.GROUP;
        else if(r.food!=null)mode=Metering.FOOD;
        else if(r.p.person)mode=r.advice.id==14?Metering.SILHOUETTE:Metering.PORTRAIT;
        else if(trail==Shutter.Trail.FIREWORKS)mode=Metering.FIREWORKS;
        else if(trail==Shutter.Trail.RAIN)mode=Metering.RAIN;
        else mode=r.scenic?Metering.SCENERY:Metering.GENERAL;
        changedProfile|=nextStyle!=subjectStyle||mode!=metering;
        if(singleAf){
            if(r.target!=null)subjectSpan=r.target.height();
            else if(r.group!=null&&r.group.focus!=null)subjectSpan=r.group.focus.bounds.height();
            else if(r.p.person)subjectSpan=r.p.extent;
            else subjectSpan=framing==null?0:framing.extent;
            // A subject moving towards the lens can stay at exactly the same screen position.
            if(subjectSpan>0&&Math.abs(subjectSpan-focusedSpan)>Math.max(.06f,focusedSpan*.22f))refocusRequested=true;
        }
        if(session==null||pending||(!changedProfile&&!switchRecovery&&!widen&&now-adjusted<(nextHoliday||r.tracking?320: Math.abs(lastSceneMean-r.light.mean)>.12f?200:650)))return;
        lastSceneMean=r.light.mean;
        boolean oldHoliday=holiday,oldRecovery=roomRecovery;holiday=nextHoliday;roomRecovery=recover;
        adjusted=now;float z=zoom,oldAperture=aperture;int oldEV=currentEV;MeteringRectangle oldMeter=meter,oldFocus=focusMeter;int id=r.advice.id;
        boolean dim=roomRecovery||dimCapture||!hasLightReading&&r.light.mean<.27f;
        if(photo!=null)maxZoom=zoomLimit(hardwareZoom,longestOptical,(long)photo.getWidth()*photo.getHeight(),dim);
        zoom=framingZoom(r,Math.min(zoom,maxZoom),holiday,dim,roomRecovery,trail);
        if(variable)aperture=widestAperture;
        if(changedProfile||oldRecovery&&!roomRecovery)currentEV=0;
        float priorCompensation=currentEV*step;
        MeteringRectangle[] priorGroup=groupMeters;groupMeters=null;
        if(r.tracking){
            RectF face=r.target;
            int eye=Portrait.focusEye(r.p);
            float x=eye>=0?r.p.p[eye][1]:face.centerX(),y=eye>=0?r.p.p[eye][0]:face.top+face.height()*.40f;
            focusMeter=subjectMeter(x,y,.035f,r.frameZoom);
            meter=subjectMeter(face.centerX(),face.centerY(),.065f,r.frameZoom);
            if(evRange!=null&&step>0)currentEV=evRange.clamp(Math.round(Portrait.exposure(r.light,0,priorCompensation,step)/step));
        }else if(r.group!=null){
            if(variable&&!dim&&r.light.mean>.48f)aperture=narrowestAperture;
            groupMeters=groupMetering(r.group,r.frameZoom);
            GroupSelfie.Face f=r.group.focus;
            if(f==null){meter=focusMeter=null;currentEV=0;}
            else{
                focusMeter=subjectMeter(f.bounds.centerX(),f.bounds.top+f.bounds.height()*.40f,.05f,r.frameZoom);
                meter=subjectMeter(f.bounds.centerX(),f.bounds.centerY(),.08f,r.frameZoom);
                if(evRange!=null&&step>0)currentEV=evRange.clamp(Math.round(Portrait.exposure(r.light,id,currentEV*step,step)/step));
            }
        }else if(r.food!=null){
            if(variable && !dim && r.food.angle==Food.SPREAD && r.light.mean>.38f)aperture=narrowestAperture;
            focusMeter=meteringAt(.5f,r.food.focusY,.055f);
            meter=meteringAt(.5f,.52f,r.food.angle==Food.SPREAD?.28f:.16f);
            if(evRange!=null&&step>0)currentEV=evRange.clamp(Math.round(r.food.exposure(currentEV*step,step)/step));
        }else if(trail!=null){
            // The user may compose with the main or an optical lens. Recognition must not zoom the preview.
            meter=focusMeter=null;
            if(trail==Shutter.Trail.FIREWORKS)currentEV=Math.min(0,currentEV);
            else if(evRange!=null&&!roomRecovery&&!exposureSearching&&hasPreviewReading)
                currentEV=evRange.clamp(SceneMeter.generalEv(r.light,currentEV,step));
        }else if(framing!=null){
            float factor=zoom/Math.max(r.frameZoom,.01f);
            float x=.5f+(framing.x-.5f)*factor,y=.5f+(framing.y-.5f)*factor;
            focusMeter=meteringAt(x,y,nextStyle.product()?.055f:.095f);
            meter=meteringAt(x,y,nextStyle.product()?.14f:.23f);
            if(evRange!=null&&step>0)currentEV=evRange.clamp(Math.round(nextStyle.exposure(r.light,priorCompensation,step)/step));
            if(variable&&!dim&&!nextStyle.product()&&r.light.mean>.48f)aperture=narrowestAperture;
        }else if(holiday&&!r.p.person){
            focusMeter=meteringAt(r.light.bulbX,r.light.bulbY,.09f);
            meter=meteringAt(r.light.bulbX,r.light.bulbY,.20f);
        }else if(!r.p.person){
            meter=focusMeter=null;
            if(evRange!=null && !preserveDark && !holiday && !roomRecovery && !exposureSearching && hasPreviewReading)
                currentEV=evRange.clamp(SceneMeter.generalEv(r.light,currentEV,step));
        }
        else{
            int eye=Portrait.focusEye(r.p);
            focusMeter=eye<0?subjectMeter(r.p.faceX,r.p.eyeY,.08f,r.frameZoom):subjectMeter(r.p.p[eye][1],r.p.p[eye][0],.0375f,r.frameZoom);
            meter=id==14?meteringAt(.5f,.18f,.08f):subjectMeter(r.p.faceX,r.p.eyeY,.08f,r.frameZoom);
            if(evRange!=null&&step>0){
                float ev=Portrait.exposure(r.light,id,currentEV*step,step);
                currentEV=evRange.clamp(Math.round(Guide.clamp(ev,-.9f,1f)/step));
            }
            if(variable&&!dim&&(id==12||id==3)&&r.light.mean>.48f)aperture=narrowestAperture;
        }
        if(variable && aperture>widestAperture){
            boolean group=r.group!=null || r.p.person;
            aperture=now-lightSampleAt>800?widestAperture:SceneMeter.aperture(
                    supportedApertures,widestAperture,actualAperture,meteredNs,meteredIso,
                    group?160:opticalStabilization?60:100,group?400:250,oldAperture);
        }
        if(evRange!=null && step>0 && !preserveDark && !roomRecovery && !holiday && !exposureSearching && hasPreviewReading
                && r.light.meter!=null && r.light.meter.clippedColor>.05f && r.light.mean>.24f
                && (!r.p.person && r.group==null && !r.tracking || r.light.face>.57f)){
            int guard=SceneMeter.generalEv(r.light,oldEV,step);
            currentEV=evRange.clamp(Math.min(guard,currentEV));
        }
        if(reference!=null&&variable&&!dim&&r.light.mean>.32f)
            aperture=reference.nearestAperture(supportedApertures,aperture);
        if(holiday){
            if(variable)aperture=widestAperture;
            if(evRange!=null&&step>0){
                boolean hasFace=r.target!=null||r.p.person||r.group!=null&&!r.group.faces.isEmpty();
                currentEV=evRange.clamp(Math.round(Holiday.exposure(r.light,hasFace,priorCompensation,step)/step));
            }
        }
        if(reference==null&&evRange!=null&&step>0&&!exposureSearching&&(!preserveDark||holiday)&&!roomRecovery
                &&Float.isFinite(r.light.referenceEV)){
            float target=r.light.referenceEV;
            if(target<0||(!r.p.person||r.light.face<.38f)&&r.light.hot<.012f){
                int bound=evRange.clamp(Math.round(Guide.clamp(target,priorCompensation-step,priorCompensation+step)/step));
                currentEV=target<0?Math.min(currentEV,bound):Math.max(currentEV,bound);
            }
        }
        if(reference!=null&&!roomRecovery&&!dim&&id!=14&&r.group==null&&!r.tracking
                &&evRange!=null&&step>0&&r.light.samplesAvailable&&r.light.clipped<.025f && (r.light.meter==null || r.light.meter.clippedColor<.025f)
                &&(!r.p.person||r.light.face>.28f&&r.light.face<.78f&&r.light.faceBlown<.03f)){
            float target=reference.exposure(r.light,priorCompensation);
            if(holiday)target=Math.min(currentEV*step,target);
            currentEV=evRange.clamp(Math.round(target/step));
        }
        if(roomRecovery){
            if(variable)aperture=widestAperture;
            if(!r.tracking&&!r.p.person&&r.group==null&&r.food==null){
                meter=meteringAt(.5f,.5f,.36f);if(focusMeter==null)focusMeter=meter;
            }
            if(evRange!=null&&step>0){
                float ev=Math.max(0,oldEV*step);
                if(r.light.needsRoomLift(true)&&(switchRecovery||(!exposureSearching&&hasPreviewReading
                        &&r.frameTime>lastRoomExposureAt+450))){
                    float increment=r.light.mean<.10f?.67f:.34f;
                    ev=Math.min(2f,ev+Math.max(step,increment));
                }
                currentEV=evRange.clamp(Math.round(ev/step));
            }
        }
        // A face analysis can finish after a newer exposure request. Do not correct it twice.
        boolean portrait = mode == Metering.PORTRAIT || mode == Metering.TRACKED || mode == Metering.GROUP;
        if (portrait && !switchRecovery && !roomRecovery && !holiday
                && (!hasPreviewReading || exposureSearching || r.frameTime <= exposureChangedAt))
            currentEV = oldEV;
        if(!changedProfile&&!switchRecovery&&z==zoom&&oldEV==currentEV&&oldAperture==aperture&&near(meter,oldMeter)&&near(focusMeter,oldFocus)&&sameRegions(groupMeters,priorGroup)){
            meter=oldMeter;focusMeter=oldFocus;groupMeters=priorGroup;return;
        }
        try{repeat();
            clearTouchPriority();
            if (currentEV != oldEV) exposureChangedAt = now;
            if(roomRecovery&&(switchRecovery||currentEV!=oldEV))lastRoomExposureAt=now;
            appliedReference=reference;subjectStyle=nextStyle;metering=mode;refocusRequested|=changedProfile;}catch(Exception e){
            android.util.Log.w("OjjudaFocus","adjust",e);holiday=oldHoliday;roomRecovery=oldRecovery;zoom=z;currentEV=oldEV;aperture=oldAperture;meter=oldMeter;focusMeter=oldFocus;groupMeters=priorGroup;
        }
    }
    private float framingZoom(Vision.Result r,float current,boolean holiday,boolean dim,boolean room,Shutter.Trail trail){
        if(manualZoom || trail!=null)return zoom;
        if(room || r.group!=null || r.food!=null)return 1;
        if(r.tracking)return holiday?1:current;
        if(r.light.subjectFrame!=null){
            float target=detailZoom(r.light.subjectFrame.targetZoom(r.frameZoom));
            return Math.abs(target-current)>.065f || target==1?target:current;
        }
        if(!r.p.person)return 1;
        float scale=r.advice.scale;
        if(holiday){
            float target=detailZoom(Holiday.portraitZoom(r.p,r.light,r.frameZoom,maxZoom));
            if(r.referenceFraming!=null && r.advice==r.referenceFraming){
                float limit=r.light.mean>.37f&&r.light.face>.4f?3f:1.55f;
                target=dim?1f:detailZoom(Guide.clamp(r.frameZoom*scale,1,Math.min(maxZoom,limit)));
            }
            return Math.abs(target-current)>.09f || target==1?target:current;
        }
        if(scale>=.89f && scale<=1.12f)return current;
        float requested=detailZoom(current*scale);
        float gradual=detailZoom(current*Guide.clamp(scale,.87f,1.14f));
        return requested>gradual*1.35f?requested:gradual;
    }

    private void deliverJpeg(int token,byte[] data){
        if(token!=gen||!finishPending())return;
        lastPhotoCompleted=SystemClock.elapsedRealtime();events.jpeg(data,shotOrientation);
    }
    private long startedShot=-1;
    boolean exposureStarted(){
        return pending&&(startedShot==shotId||vendorCapture!=null&&vendorCapture.exposureStarted);
    }
    boolean usesPreviewTexture(SurfaceTexture texture){return sessionTexture!=null&&sessionTexture==texture;}
    private boolean finishPending(){
        if(!pending)return false;
        pending=false;activeStill=null;handler.removeCallbacks(shotTimeout);
        return true;
    }
    private void stillLost(CaptureRequest request){
        if(request==activeStill&&finishPending())events.shotFailed();
    }
    boolean shoot(int people,float movement,float shake){return shoot(people,movement,shake,false);}
    boolean shoot(int people,float movement,float shake,boolean requireNightMerge){
        return shoot(people,movement,shake,requireNightMerge,false);
    }
    boolean shootAutomaticFireworks(int people,float movement,float shake){
        return shoot(people,movement,shake,false,true);
    }
    private boolean shoot(int people,float movement,float shake,boolean requireNightMerge,boolean automaticFireworks){
        if(!captureAvailable()||!events.captureWindowVisible())return false;
        long now=SystemClock.elapsedRealtime();
        trailShot=people==0&&!requireNightMerge?trailScene(now):null;
        trailTimeLimit=trailShot==null?0:trailLimit(trailShot,shake,movement,now);
        if(trailShot==Shutter.Trail.FIREWORKS&&(!fireworkHighlightsSafe||roomRecovery||currentEV>0))trailTimeLimit=0;
        requireFireworksExposure=automaticFireworks;
        if(automaticFireworks&&(trailShot!=Shutter.Trail.FIREWORKS||trailTimeLimit==0||!fireworksExposureReady(now,shake)))return false;
        int rate=holiday?Holiday.shutter(people,movement,shake,opticalStabilization):Shutter.targetRate(people,movement,shake,zoom,opticalStabilization);
        boolean steadyScene=steadyNightSubject(people,movement,shake,SystemClock.elapsedRealtime());
        boolean recentDark=deepRoom&&SystemClock.elapsedRealtime()-dayMeteredAt<=1200;
        boolean manualNight=recentDark&&!requireNightMerge&&people==0&&movement<.025f&&(shake<0||shake<.35f);
        deepStill=trailShot==null&&recentDark&&steadyScene;
        nightShot=trailShot==null&&(steadyScene||manualNight)&&wantsNight(SystemClock.elapsedRealtime())&&zoom<=1.05f&&metering!=Metering.SILHOUETTE;
        if(steadyScene&&holiday||nightShot&&opticalStabilization)rate=15;
        else if(steadyScene&&dimCapture&&opticalStabilization)rate=30;
        if(subjectStyle==SubjectStyle.CREEK||subjectStyle==SubjectStyle.SEA)rate=Math.max(rate,120);
        if(appliedReference!=null&&!nightShot&&!roomRecovery&&!dimCapture&&SystemClock.elapsedRealtime()-dayMeteredAt<=1500)
            rate=appliedReference.targetRate(rate);
        exposureMode = adaptiveExposure.mode(people,movement,shake,zoom,now);
        // Keep the existing timing of intentional trails, water, light displays and reference shots.
        if (holiday || trailShot != null || metering == Metering.SILHOUETTE
                || subjectStyle == SubjectStyle.CREEK || subjectStyle == SubjectStyle.SEA
                || appliedReference != null && appliedReference.shutterRate > 0)
            exposureMode = AdaptiveStillExposure.Mode.STANDARD;
        shotOrientation=rotation();long id=++shotId;
        VendorCapture.Options selected=null;
        if(trailShot==null&&!filterCapture&&Build.VERSION.SDK_INT>=31){
            if(canMergeNight(steadyScene||manualNight))selected=nightOptions;
            else if(!requireNightMerge)selected=dayMode(people,movement,shake,SystemClock.elapsedRealtime());
        }
        if(requireNightMerge&&selected==null)return false;
        pending=true;handler.postDelayed(shotTimeout,selected!=null?selected.timeoutMs+(selected.mode==VendorCapture.NIGHT?selected.timeoutMs:3000L)+8000:8000+trailTimeLimit/1_000_000);
        try{
            if(Build.VERSION.SDK_INT>=31&&selected!=null){
                startVendorShot(id,rate,requireNightMerge,selected);
                // Both the extension and its fallback can fail before start returns.
                return pending;
            }
            if(submitShot(id,rate,!filterCapture))return true;
            finishPending();return false;
        }catch(CameraAccessException|RuntimeException e){
            finishPending();return false;
        }
    }
    @android.annotation.TargetApi(31)
    private void startVendorShot(long id,int rate,boolean requireNightMerge,VendorCapture.Options selected){
        int token=gen;
        VendorCapture capture=new VendorCapture(selected,camera,view.getSurfaceTexture(),jpegHandler,handler);
        vendorCapture=capture;
        // The regular reader remains idle and can be reused immediately after the extension closes.
        capture.allowDarkFocusSearch=deepRoom&&selected.mode==VendorCapture.NIGHT;
        session.close();session=null;hasPreviewReading=false;
        capture.start(shotOrientation,latestPreview,()->!covered&&pending&&id==shotId&&events.canReleaseVendor()&&soundForExposure(id),(jpeg,retry)->{
            if(token!=gen||vendorCapture!=capture)return;
            vendorCapture=null;
            if(jpeg==null&&!capture.vetoed){
                if(selected==nightOptions)nightOptions=null;
                if(selected==dayOptions)dayOptions=null;
                if(selected==hdrOptions)hdrOptions=null;
            }
            if(jpeg!=null)deliverJpeg(token,jpeg);
            else if(events.awaitingLastPhoto()){
                if(finishPending())events.shotFailed();
                return;
            }
            if(token!=gen)return;
            try{
                restorePreview(view.getSurfaceTexture(),view.getWidth(),view.getHeight());
                startStandardSession(token,false,()->{
                    events.captureAvailabilityChanged();
                    if(!pending||id!=shotId)return;
                    if(retry&&!covered&&!requireNightMerge&&events.canReleaseVendor()){
                        try{if(submitShot(id,rate,true))return;}
                        catch(CameraAccessException|RuntimeException ex){Log.w("OjjudaFocus","Manufacturer capture fallback",ex);}
                    }
                    if(finishPending())events.shotFailed();
                });
            }catch(CameraAccessException|RuntimeException ex){close();events.failed("미리보기를 다시 열어 주세요");}
        });
    }
    private boolean submitShot(long id,int rate,boolean allowOverride) throws CameraAccessException{
        CaptureRequest.Builder b=request(CameraDevice.TEMPLATE_STILL_CAPTURE,reader.getSurface());
        b.set(CaptureRequest.JPEG_ORIENTATION,shotOrientation);
        b.set(CaptureRequest.JPEG_QUALITY,(byte)97);
        boolean attemptingManual=false;profileInUse=manualInUse=false;
        try{
            if(allowOverride&&stillQuality!=null)profileInUse=stillQuality.apply(b,nightShot);
            long now=SystemClock.elapsedRealtime();
            if(trailShot!=null){
                if(allowOverride&&exposure!=null&&trailTimeLimit>0&&!focusing&&!exposureSearching&&!exposureCheck.preferAe(now)){
                    attemptingManual=true;
                    manualInUse=exposure.applyTrail(b,trailShot,trailTimeLimit,now);
                }
                if(requireFireworksExposure&&!manualInUse)return false;
            }else if(allowOverride&&exposure!=null&&deepStill&&!(nightShot&&stillQuality!=null&&stillQuality.night)){
                attemptingManual=true;manualInUse=exposure.applyDeepRoom(b,now);
            }else if(allowOverride&&exposure!=null&&!(nightShot&&stillQuality!=null&&stillQuality.night)&&!roomRecovery&&!exposureCheck.preferAe(now)
                    &&meteredPreviewAt>=0&&now-meteredPreviewAt<=800){
                attemptingManual=true;
                manualInUse=exposure.apply(b,rate,now,exposureMode);
            }
            final CaptureRequest submitted=b.build();
            activeStill=submitted;
            if(!soundForExposure(id))return false;
            startedShot=-1;
            session.capture(submitted,stillCallback(submitted,id,rate,manualInUse||profileInUse),handler);
            return true;
        }catch(IllegalArgumentException|UnsupportedOperationException e){
            if(!allowOverride||exposure==null&&stillQuality==null)throw e;
            if(stillQuality!=null)stillQuality=null;
            if(attemptingManual)exposure.rejected();
            return !requireFireworksExposure&&submitShot(id,rate,false);
        }
    }
    // A driver can reject custom exposure and immediately retry the same photo.
    private long soundedShot=-1,soundedAt;
    private boolean soundForExposure(long id){
        if(covered||!events.captureWindowVisible())return false;
        long now=SystemClock.elapsedRealtime();
        boolean needsClick=soundedShot!=id || now-soundedAt>=150;
        shutterSoundIssue=shutterSound.beforeExposure(needsClick);
        if(shutterSoundIssue!=null)return false;
        if(needsClick){soundedShot=id;soundedAt=now;}
        events.shutterReleasing();
        return true;
    }
    CameraCaptureSession.CaptureCallback stillCallback(CaptureRequest submitted,long id,int rate,boolean retryWithAuto){
        return new CameraCaptureSession.CaptureCallback(){
            @Override public void onCaptureStarted(CameraCaptureSession s,CaptureRequest q,long timestamp,long frameNumber){
                if(pending&&s==session&&id==shotId&&q==activeStill&&q==submitted)startedShot=id;
            }
            @Override public void onCaptureSequenceAborted(CameraCaptureSession s,int sequenceId){
                stillLost(submitted);
            }
            @Override public void onCaptureBufferLost(CameraCaptureSession s,CaptureRequest q,Surface target,long frameNumber){
                // A still request targets only the JPEG surface.
                stillLost(submitted);
            }
            @Override public void onCaptureFailed(CameraCaptureSession s,CaptureRequest q,CaptureFailure f){
                if(s!=session||id!=shotId||submitted!=activeStill||f.wasImageCaptured())return;
                if(retryWithAuto&&!covered&&!events.awaitingLastPhoto()&&events.captureWindowVisible()){
                    if(profileInUse)stillQuality=null;
                    if(manualInUse&&exposure!=null)exposure.rejected();
                    try{if(!requireFireworksExposure&&submitShot(id,rate,false))return;}
                    catch(CameraAccessException|RuntimeException e){Log.w("OjjudaFocus","Automatic exposure retry",e);}
                }
                if(finishPending())events.shotFailed();
            }
        };
    }
    void close(){
        adaptiveExposure.clear();clearTrailScenes();clearTouchPriority();
        nightIndicatorSupported = false;
        nightIndicator = null;
        exposureChangedAt = 0;
        gen++;streamAttempt++;streamPlan=null;sessionTexture=null;wideSupported=usingWide=false;
        if(pending&&session!=null&&!exposureStarted()){
            try{session.abortCaptures();}catch(CameraAccessException|RuntimeException ignored){}
        }
        if(Build.VERSION.SDK_INT>=31&&vendorCapture!=null)vendorCapture.cancel();
        vendorCapture=null;nightOptions=dayOptions=hdrOptions=null;dayStill=highContrast=deepRoom=deepStill=false;dayMeteredAt=lastPhotoCompleted=0;extensionsQueried=false;lastRoomExposureAt=-1;
        continuousAf=focusRetryUsed=sceneMoved=false;
        covered=false;finishPending();hasPreviewReading=false;stillQuality=null;nightShot=profileInUse=false;exposureCheck.reset();shutterSound.close();shutterSoundIssue=null;soundedShot=startedShot=-1;
        lastSceneMean=-1;lightBaseline=0;lastLightWake=0;lightSampleAt=meteredNs=0;meteredIso=0;appliedReference=null;supportedApertures=null;dimCapture=hasLightReading=roomRecovery=false;darkFps=null;meteredPreviewAt=-1;brighterSince=wbSearchingSince=lastAfTrigger=0;triggeredMeter=null;metering=null;subjectSpan=focusedSpan=0;singleAf=refocusRequested=false;
        preview=null;info=null;view.setTransform(new Matrix());exposure=null;latestPreview=null;groupMeters=null;holiday=false;subjectStyle=null;steadySceneSince=0;ratioZoom=false;adjusted=0;opening=false;zoom=1;currentEV=0;meter=focusMeter=null;actualAperture=0;focusing=focusScanning=false;exposureSearching=false;observedAt=0;
        releaseOutputs();
        if(camera!=null){camera.close();camera=null;}
    }
    private void releaseOutputs(){
        sessionTexture=null;
        if(session!=null){session.close();session=null;}
        ImageReader retired=reader;reader=null;
        if(jpegHandler!=null){
            // Closing an ImageReader invalidates buffers acquired from it. Release it after
            // the current JPEG copy on the same looper without blocking camera switching.
            if(retired!=null){
                retired.setOnImageAvailableListener(null,null);
                jpegHandler.post(retired::close);
            }
            jpegHandler.getLooper().quitSafely();jpegHandler=null;
        }else if(retired!=null)retired.close();
        if(surface!=null){surface.release();surface=null;}
    }
}
