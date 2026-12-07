package kr.framenote.camera;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.SessionConfiguration;
import android.media.CamcorderProfile;
import android.media.MediaRecorder;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.media.EncoderProfiles;
import android.os.Build;
import android.net.Uri;
import android.os.Handler;
import android.os.SystemClock;
import android.util.Size;
import android.util.DisplayMetrics;
import android.view.Surface;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.function.ToLongFunction;
import java.util.function.BooleanSupplier;

/** Camera and recorder operations run on the camera thread. Gallery work runs independently. */
final class VideoCapture {
    enum State { CLOSED, OPENING, READY, PREPARING, RECORDING, SAVING, ERROR }
    interface Events {
        void state(State state, long started, boolean microphone);
        void framing(Size preview, int orientation, ZoomRange range, float zoom, boolean graded);
        void zoom(float value);
        default void directSceneMeter(boolean needed) {}
        default void nightShow(boolean detected) {}
        default void stabilization(VideoStabilization.Status status,boolean supported) {}
        void saved(Uri file,String audioWarning);
        void message(String message);
    }

    private final Context context;
    private final Handler handler;
    private final Events events;
    private State state=State.CLOSED;
    private CameraDevice camera;
    private CameraCaptureSession session;
    private Surface previewSurface, recordSurface;
    private CaptureRequest.Builder request;
    private VideoColorRenderer renderer,previousGrade;
    private Size previewSize, colorSource;
    private boolean stabilizationEnabled, recordingSession;
    private boolean videoSessionKey, opticalSessionKey;
    private int repeatVersion;
    private final CameraAutofocus videoFocus = new CameraAutofocus();
    private VideoExposure exposure=new VideoExposure(0,0);
    private final NightShowLook nightLook=new NightShowLook();
    private NightVideoControls nightControls=new NightVideoControls();
    private boolean nightActive,meterRequestPending;
    private long lastNightMeter=-1;
    private static final long NIGHT_FRESH_MS=1350;
    private final Runnable expireNight=this::expireNight;
    private boolean directMetering;
    private long directMeterSince;
    private VideoStabilization.Capabilities stabilizationHardware=VideoStabilization.NONE;
    private VideoStabilization stabilization;
    private VideoStabilization.Status displayedStabilization;
    private boolean displayedSupport;
    private SurfaceTexture displayTexture;
    private MediaRecorder recorder;
    private BooleanSupplier startStillWanted;
    private MicrophoneTrack microphone;
    private File output;
    private static final int[] MOVIE_QUALITY={CamcorderProfile.QUALITY_1080P,CamcorderProfile.QUALITY_720P,CamcorderProfile.QUALITY_480P,CamcorderProfile.QUALITY_LOW};
    private int audioRate,audioChannels,audioBitrate;
    private String cameraId;
    private int audioAttempt;
    private int audioSource,recordDegrees;
    private ZoomRange range=ZoomRange.FIXED;
    private Rect sensor;
    private Size videoSize,ordinarySize,ordinarySource;
    private int ordinaryFps,ordinaryBitrate,nightUhdBitrate;
    private boolean usingNightUhd;
    private float zoom=1;
    private int generation, sessionNumber, sensorDegrees, fps, bitrate;
    private boolean front, audio;
    private long started;

    VideoCapture(Context context,Handler handler,Events events){
        this.context=context;this.handler=handler;this.events=events;
    }

    private void state(State next){state=next;events.state(next,started,audio);}

    @SuppressLint("MissingPermission")
    void open(SurfaceTexture texture,boolean useFront,float initialZoom,String preferredCamera){
        close();
        int token=generation;
        front=useFront;
        try{
            CameraManager manager=context.getSystemService(CameraManager.class);
            CameraCharacteristics info=null;
            String id=null;
            for(String candidate:manager.getCameraIdList()){
                try{
                    CameraCharacteristics item=manager.getCameraCharacteristics(candidate);
                    Integer facing=item.get(CameraCharacteristics.LENS_FACING);
                    if(facing==null||facing!=(front?CameraCharacteristics.LENS_FACING_FRONT:CameraCharacteristics.LENS_FACING_BACK))continue;
                    StreamConfigurationMap map=item.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                    Size[] supported=map==null?null:map.getOutputSizes(MediaRecorder.class);
                    Size[] viewSizes=map==null?null:map.getOutputSizes(SurfaceTexture.class);
                    if(supported==null||supported.length==0||viewSizes==null||viewSizes.length==0)continue;
                    if(id==null||candidate.equals(preferredCamera)){id=candidate;info=item;}
                    if(candidate.equals(preferredCamera))break;
                }catch(CameraAccessException|RuntimeException unavailable){
                    android.util.Log.w("OjjudaFocus","Skipping unavailable video camera",unavailable);
                }
            }
            if(info==null)throw new IOException("Camera unavailable");
            StreamConfigurationMap streams=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            List<Size> sizes=Arrays.asList(streams.getOutputSizes(MediaRecorder.class));
            cameraId=id;
            videoFocus.readVideo(info);
            nightControls=NightVideoControls.read(info);
            exposure=readExposure(info);
            stabilizationEnabled=stabilizationEnabled(context);
            stabilizationHardware=stabilizationHardware(info);
            videoSessionKey=false;opticalSessionKey=false;
            try {
                List<CaptureRequest.Key<?>> keys=info.getAvailableSessionKeys();
                videoSessionKey=keys!=null && keys.contains(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE);
                opticalSessionKey=keys!=null && keys.contains(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE);
            } catch (RuntimeException ignored) { /* Optional hints. Repeating requests still carry the modes. */ }
            audioRate=audioChannels=audioBitrate=0;
            List<Size> textureSizes=Arrays.asList(streams.getOutputSizes(SurfaceTexture.class));
            ToLongFunction<Size> cameraInterval=size -> minInterval(streams,SurfaceTexture.class,size);
            if(!selectEncoding(id,sizes)){
                Size fullHd = new Size(1920,1080);
                boolean fullHdAvailable = sizes.contains(fullHd)
                        && canRecordFullHd(streams,textureSizes,cameraInterval,fullHd);
                videoSize=fullHdAvailable ? fullHd : choose(sizes,null,1280L*720);
                long interval = minInterval(streams,MediaRecorder.class,videoSize);
                fps=interval>0 ? Math.max(1,Math.min(30,(int)Math.round(1e9/interval))) : 30;
                bitrate=fullHdAvailable ? FULL_HD_BITRATE : Math.max(1_000_000,videoSize.getWidth()*videoSize.getHeight()*5);
            }
            ordinarySize=videoSize;ordinaryFps=fps;ordinaryBitrate=bitrate;
            ordinarySource=chooseColorSource(textureSizes,videoSize,fps,cameraInterval);
            nightUhdBitrate=front?0:NightVideoUhd.supportedBitrate(id,info,streams,sizes,textureSizes);
            previewSize=choose(textureSizes,videoSize,1280L*720);
            Integer facingDegrees=info.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorDegrees=facingDegrees==null?0:facingDegrees;
            sensor=info.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
            range=ZoomRange.read(info);zoom=range.clamp(initialZoom);
            displayTexture=texture;
            DisplayMetrics display=context.getResources().getDisplayMetrics();
            Size gradedPreview=displayBuffer(videoSize,display.widthPixels,display.heightPixels);
            texture.setDefaultBufferSize(gradedPreview.getWidth(),gradedPreview.getHeight());
            previewSurface=new Surface(texture);
            try{
                colorSource=ordinarySource;
                renderer=VideoColorRenderer.open(context,handler,previewSurface,colorSource,videoSize,this::meterCameraTexture,this::colorFailed);
            }catch(IOException|RuntimeException unsupported){
                texture.setDefaultBufferSize(previewSize.getWidth(),previewSize.getHeight());
                android.util.Log.w("OjjudaFocus","Video colour unavailable",unsupported);
            }
            reportFraming();
            if(renderer==null)events.message("이 카메라에서는 기본 색감으로 촬영해요");
            state(State.OPENING);
            manager.openCamera(id,new CameraDevice.StateCallback(){
                @Override public void onOpened(CameraDevice device){
                    if(token!=generation){device.close();return;}
                    camera=device;configure(false);
                }
                @Override public void onDisconnected(CameraDevice device){lost(device);}
                @Override public void onError(CameraDevice device,int error){lost(device);}
                private void lost(CameraDevice device){
                    if(token==generation)unavailable();
                    device.close();
                }
            },handler);
        }catch(Exception e){unavailable();}
    }

    static boolean supportedRecording(List<Size> sizes,Size size,int codec,int frameRate,int bits){
        return codec==MediaRecorder.VideoEncoder.H264 && frameRate>0 && frameRate<=30 && bits>0 && sizes.contains(size);
    }
    private boolean selectEncoding(String id,List<Size> sizes){
        if(Build.VERSION.SDK_INT>=31 && modernEncoding(id,sizes))return true;
        try{
            int number=Integer.parseInt(id);
            for(int quality:MOVIE_QUALITY){
                if(!CamcorderProfile.hasProfile(number,quality))continue;
                CamcorderProfile p=CamcorderProfile.get(number,quality);
                Size size=new Size(p.videoFrameWidth,p.videoFrameHeight);
                if(!supportedRecording(sizes,size,p.videoCodec,p.videoFrameRate,p.videoBitRate))continue;
                videoSize=size;fps=p.videoFrameRate;bitrate=p.videoBitRate;
                if(p.audioCodec==MediaRecorder.AudioEncoder.AAC){
                    audioRate=p.audioSampleRate;audioChannels=p.audioChannels;audioBitrate=p.audioBitRate;
                }
                return true;
            }
        }catch(RuntimeException ignored){}
        return false;
    }
    @android.annotation.TargetApi(31)
    private boolean modernEncoding(String id,List<Size> sizes){
        for(int quality:MOVIE_QUALITY){
            try{
                EncoderProfiles profiles=CamcorderProfile.getAll(id,quality);
                if(profiles==null)continue;
                for(EncoderProfiles.VideoProfile v:profiles.getVideoProfiles()){
                    Size size=new Size(v.getWidth(),v.getHeight());
                    if(!supportedRecording(sizes,size,v.getCodec(),v.getFrameRate(),v.getBitrate()))continue;
                    if(Build.VERSION.SDK_INT>=33 && (v.getBitDepth()!=8||v.getHdrFormat()!=EncoderProfiles.VideoProfile.HDR_NONE))continue;
                    videoSize=size;fps=v.getFrameRate();bitrate=v.getBitrate();
                    for(EncoderProfiles.AudioProfile a:profiles.getAudioProfiles()){
                        if(a.getCodec()==MediaRecorder.AudioEncoder.AAC && usableAudioProfile(a.getSampleRate(),a.getChannels(),a.getBitrate())){
                            audioRate=a.getSampleRate();audioChannels=a.getChannels();audioBitrate=a.getBitrate();break;
                        }
                    }
                    return true;
                }
            }catch(RuntimeException unavailable){/* Continue with the next advertised quality. */}
        }
        return false;
    }

    private static final int FULL_HD_BITRATE = 12_000_000;

    private static <T> long minInterval(StreamConfigurationMap streams, Class<T> type, Size size) {
        try {
            return streams.getOutputMinFrameDuration(type,size);
        } catch (UnsupportedOperationException | IllegalArgumentException missing) {
            return 0;
        }
    }

    private static boolean canRecordFullHd(StreamConfigurationMap streams, List<Size> textureSizes,
                                          ToLongFunction<Size> cameraInterval, Size movie) {
        // Only upgrade the profile-less fallback when both camera streams and an AVC
        // surface encoder can sustain the requested 30 fps at the native dimensions.
        long maxInterval = 1_010_000_000L / 30;
        if (minInterval(streams,MediaRecorder.class,movie) > maxInterval) return false;
        Size source = chooseColorSource(textureSizes,movie,30,cameraInterval);
        if (source.getWidth()<movie.getWidth() || source.getHeight()<movie.getHeight()
                || cameraInterval.applyAsLong(source)>maxInterval) return false;
        try {
            MediaFormat format=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,movie.getWidth(),movie.getHeight());
            format.setInteger(MediaFormat.KEY_FRAME_RATE,30);
            format.setInteger(MediaFormat.KEY_BIT_RATE,FULL_HD_BITRATE);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            return new MediaCodecList(MediaCodecList.REGULAR_CODECS).findEncoderForFormat(format)!=null;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    static Size chooseColorSource(List<Size> sizes, Size movie, int fps, ToLongFunction<Size> duration) {
        Size best=null;
        long shortestOverrun=Long.MAX_VALUE, leastPixels=Long.MAX_VALUE;
        double bestCoverage=0;
        long frameBudget=1_010_000_000L/fps;
        for (Size size : sizes) {
            long overrun=Math.max(0,duration.applyAsLong(size)-frameBudget);
            // A centre crop can only keep detail present on both axes.
            double coverage=Math.min(1d,Math.min(size.getWidth()/(double)movie.getWidth(),
                    size.getHeight()/(double)movie.getHeight()));
            long pixels=(long)size.getWidth()*size.getHeight();
            if (overrun<shortestOverrun || (overrun==shortestOverrun
                    && (coverage>bestCoverage || (coverage==bestCoverage && pixels<leastPixels)))) {
                best=size;
                shortestOverrun=overrun;
                bestCoverage=coverage;
                leastPixels=pixels;
            }
        }
        if (best==null) throw new IllegalArgumentException("No camera texture sizes");
        return best;
    }

    static Size displayBuffer(Size movie, int deviceWidth, int deviceHeight) {
        if (deviceWidth<=0 || deviceHeight<=0) return movie;
        int longEdge=Math.max(deviceWidth,deviceHeight), shortEdge=Math.min(deviceWidth,deviceHeight);
        double scale=Math.min(1d,Math.max(longEdge/(double)Math.max(movie.getWidth(),movie.getHeight()),
                shortEdge/(double)Math.min(movie.getWidth(),movie.getHeight())));
        return new Size(Math.max(1,(int)Math.round(movie.getWidth()*scale)),
                Math.max(1,(int)Math.round(movie.getHeight()*scale)));
    }

    static Size choose(List<Size> sizes,Size target,long limit){
        Size best=null;
        double min=Double.POSITIVE_INFINITY;
        double aspect=target==null?16.0/9:target.getWidth()/(double)target.getHeight();
        for(Size candidate:sizes){
            long pixels=(long)candidate.getWidth()*candidate.getHeight();
            double cost=5*Math.abs(Math.log(candidate.getWidth()/(candidate.getHeight()*aspect)))
                    +Math.abs(Math.log(pixels/(double)limit))+(pixels>limit?2:0);
            if(cost<min){min=cost;best=candidate;}
        }
        if(best==null)throw new IllegalArgumentException("No video stream size");
        return best;
    }

    private void endSession(){
        if(renderer!=null)renderer.invalidateMeter();
        videoFocus.newSession();exposure.newSession();nightControls.reset();meterRequestPending=false;
        sessionNumber++;repeatVersion++;request=null;stabilization=null;
        setDirectMetering(false);
        if(session!=null){
            try{session.stopRepeating();}catch(CameraAccessException|RuntimeException ignored){}
            session.close();session=null;
        }
    }

    private void reportFraming(){
        events.framing(renderer==null?previewSize:videoSize,sensorDegrees,range,zoom,renderer!=null);
    }

    // Called only before the first frame or after finalizing a clip.
    private boolean changeMovieFormat(boolean uhd){
        endSession();
        if(renderer!=null){previousGrade=renderer;renderer.close();renderer=null;}
        usingNightUhd=uhd;videoSize=uhd?NightVideoUhd.SIZE:ordinarySize;
        fps=uhd?30:ordinaryFps;bitrate=uhd?nightUhdBitrate:ordinaryBitrate;
        colorSource=uhd?NightVideoUhd.SIZE:ordinarySource;
        DisplayMetrics display=context.getResources().getDisplayMetrics();
        Size preview=displayBuffer(videoSize,display.widthPixels,display.heightPixels);
        displayTexture.setDefaultBufferSize(preview.getWidth(),preview.getHeight());
        try{
            renderer=VideoColorRenderer.open(context,handler,previewSurface,colorSource,videoSize,this::meterCameraTexture,this::colorFailed);
            if(previousGrade!=null)renderer.inheritGrade(previousGrade);
        }catch(IOException|RuntimeException unavailable){
            if(uhd)return false;
            displayTexture.setDefaultBufferSize(previewSize.getWidth(),previewSize.getHeight());
        }
        previousGrade=null;reportFraming();
        return true;
    }

    private boolean retryOrdinaryFormat(){
        if(!usingNightUhd||state!=State.PREPARING)return false;
        BooleanSupplier wanted=startStillWanted;
        if(wanted==null||!wanted.getAsBoolean()){close();return true;}
        boolean sound=audio;
        finishFile(false); // Discard only the unstarted attempt, including its private audio sidecars.
        nightUhdBitrate=0;changeMovieFormat(false);
        audio=sound;startStillWanted=wanted;
        try{output=MovieStore.begin(context,sound);prepare();}
        catch(IOException|RuntimeException unavailable){recordFailed();}
        return true;
    }
    private void disableColor(){
        endSession();
        renderer.close();renderer=null;
        displayTexture.setDefaultBufferSize(previewSize.getWidth(),previewSize.getHeight());
        reportFraming();
        events.message("이 카메라에서는 기본 색감으로 촬영해요");
    }

    private void colorFailed(){
        if(renderer==null)return;
        if(retryOrdinaryFormat())return;
        boolean recording=state==State.RECORDING;
        if(recording){
            state(State.SAVING);
            finishFile(true);
        }
        if(usingNightUhd){nightUhdBitrate=0;changeMovieFormat(false);}
        else disableColor();
        if(camera!=null)configure(state==State.PREPARING && recorder!=null);
    }

    private void configure(boolean record){
        endSession();
        int token=sessionNumber;
        if(!record)state(State.OPENING);
        try{
            Surface input=renderer==null?previewSurface:renderer.input;
            recordingSession=record;
            resetStabilization();
            List<Surface> surfaces=record && renderer==null?Arrays.asList(input,recordSurface):Collections.singletonList(input);
            class Configure extends CameraCaptureSession.StateCallback {
                boolean usedHints;
                void create() throws CameraAccessException {
                    Integer video=videoSessionKey?stabilization.videoSetting():null;
                    Integer optical=opticalSessionKey?stabilization.opticalSetting():null;
                    if(video!=null || optical!=null) {
                        // A declared session parameter can change the pipeline/FOV. Initialize it before
                        // the first preview frame; HALs rejecting this optional hint get a plain session.
                        try {
                            CaptureRequest.Builder hints=camera.createCaptureRequest(template());
                            if(video!=null) hints.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,video);
                            if(optical!=null) hints.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,optical);
                            List<OutputConfiguration> outputs=new ArrayList<>();
                            for(Surface surface:surfaces) outputs.add(new OutputConfiguration(surface));
                            SessionConfiguration config=new SessionConfiguration(SessionConfiguration.SESSION_REGULAR,
                                    outputs,handler::post,this);
                            config.setSessionParameters(hints.build());
                            usedHints=true;
                            camera.createCaptureSession(config);
                            return;
                        } catch(CameraAccessException | RuntimeException unsupported) {
                            usedHints=false;
                        }
                    }
                    camera.createCaptureSession(surfaces,this,handler);
                }
                @Override public void onConfigured(CameraCaptureSession opened){
                    if(token!=sessionNumber){opened.close();return;}
                    session=opened;
                    try{
                        submit(zoom);
                        updateDirectMetering();
                        if(record){
                            beginRecording();
                        }else state(State.READY);
                    }catch(CameraAccessException|RuntimeException e){failed();}
                }
                @Override public void onConfigureFailed(CameraCaptureSession failed){
                    failed.close();
                    if(token!=sessionNumber) return;
                    if(usedHints) {
                        usedHints=false;
                        try {
                            camera.createCaptureSession(surfaces,this,handler);
                            return;
                        } catch(CameraAccessException | RuntimeException ignored) { }
                    }
                    failed();
                }
                private void failed(){configurationFailed(record);}
            }
            new Configure().create();
        }catch(CameraAccessException|RuntimeException e){configurationFailed(record);}
    }

    private static VideoExposure readExposure(CameraCharacteristics info) {
        try {
            List<CaptureRequest.Key<?>> keys=info.getAvailableCaptureRequestKeys();
            android.util.Range<Integer> range=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE);
            android.util.Rational step=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_STEP);
            if(keys!=null && keys.contains(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION)
                    && range!=null && range.contains(0) && step!=null)
                return new VideoExposure(range.getLower(),step.floatValue());
        } catch(RuntimeException ignored) { /* Device auto exposure remains active. */ }
        return new VideoExposure(0,0);
    }

    private void updateDirectMetering() {
        setDirectMetering(renderer==null && session!=null && (!front || exposure.available() || videoFocus.needsScene()));
    }
    private void setDirectMetering(boolean enabled) {
        if(directMetering==enabled) return;
        directMetering=enabled;
        directMeterSince=SystemClock.elapsedRealtime();
        events.directSceneMeter(enabled);
    }

    private void resetNightScene(){
        if(renderer!=null)renderer.invalidateMeter();
        handler.removeCallbacks(expireNight);
        lastNightMeter=-1;nightLook.reset();nightControls.reset();
        if(nightActive){nightActive=false;events.nightShow(false);}
        exposure.nightScene(false);
    }
    private void expireNight(){
        if(!nightActive&&!nightControls.engaged()&&!meterRequestPending)return;
        long now=SystemClock.elapsedRealtime();
        long age=now-lastNightMeter;
        if(lastNightMeter>=0&&age>=0&&age<NIGHT_FRESH_MS){
            handler.postDelayed(expireNight,NIGHT_FRESH_MS-age);
            return;
        }
        boolean restore=nightControls.engaged()||meterRequestPending;
        resetNightScene();
        if(restore&&request!=null&&session!=null){
            meterRequestPending=true;
            updateMeterRequest(now,false);
        }
    }
    private boolean meterCameraTexture(ByteBuffer rgba,int pixels,long capturedAtMs) {
        if(renderer==null || session==null || request==null || pixels!=32*18) return false;
        long now=SystemClock.elapsedRealtime();
        videoFocus.sample(rgba,null);
        boolean detected=!front&&nightLook.update(rgba,32,18,capturedAtMs*1_000_000L);
        updateNightScene(detected,capturedAtMs);
        int before=exposure.value();
        boolean bias=exposure.sampleRgba(rgba,pixels,capturedAtMs)!=before;
        updateMeterRequest(now,bias);
        return detected;
    }
    private void updateNightScene(boolean detected,long now){
        lastNightMeter=now;
        if(nightActive!=detected){
            nightActive=detected;events.nightShow(detected);
            // White balance can take several more samples to return to automatic after exit.
            if(detected)scheduleMeterExpiry();
        }
        exposure.nightScene(detected);
    }
    private void scheduleMeterExpiry(){
        handler.removeCallbacks(expireNight);
        handler.postDelayed(expireNight,NIGHT_FRESH_MS);
    }
    private void updateMeterRequest(long now,boolean bias){
        if(nightControls.update(nightActive,now,fps))meterRequestPending=true;
        if(meterRequestPending){
            try{submit(zoom);}
            catch(CameraAccessException|RuntimeException rejected){scheduleMeterExpiry();}
        }else if(bias)updateExposureRequest();
    }
    void meterDirectPreview(int[] argb,long capturedAtMs) {
        long now=SystemClock.elapsedRealtime();
        long age=now-capturedAtMs;
        if(!directMetering || capturedAtMs<directMeterSince || age<0 || age>500 || session==null || request==null) return;
        videoFocus.sample(null,argb);
        updateNightScene(!front&&argb!=null&&argb.length==32*18
                &&nightLook.updateArgb(argb,32,18,capturedAtMs*1_000_000L),capturedAtMs);
        int before=exposure.value();
        boolean bias=exposure.sampleArgb(argb,capturedAtMs)!=before;
        // Camera feedback can arrive while the UI thread is reading the bitmap.
        updateMeterRequest(now,bias);
    }

    private void updateExposureRequest() {
        // Amend only AE on the existing builder. Recording, stabilization, AF and zoom survive.
        int version=repeatVersion+1;
        try {
            request.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION,exposure.value());
            session.setRepeatingRequest(request.build(),observeStabilization(version),handler);
            repeatVersion=version;
        } catch(CameraAccessException | RuntimeException rejected) {
            // Some drivers reject even an explicit zero. Rebuild from the recording template
            // so that the last accepted negative exposure cannot stay active.
            exposure.disable();
            updateDirectMetering();
            meterRequestPending=true;
            updateMeterRequest(SystemClock.elapsedRealtime(),false);
        }
    }

    static boolean stabilizationEnabled(Context context) {
        return context.getSharedPreferences("video-capture",Context.MODE_PRIVATE).getBoolean("stabilization",true);
    }

    private static VideoStabilization.Capabilities stabilizationHardware(CameraCharacteristics info) {
        try {
            List<CaptureRequest.Key<?>> keys=info.getAvailableCaptureRequestKeys();
            return new VideoStabilization.Capabilities(Build.VERSION.SDK_INT,
                    keys!=null && keys.contains(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE),
                    info.get(CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES),
                    keys!=null && keys.contains(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE),
                    info.get(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION));
        } catch (RuntimeException badMetadata) {
            android.util.Log.w("OjjudaFocus","Video stabilization capabilities unavailable",badMetadata);
            return VideoStabilization.NONE;
        }
    }

    private void reportStabilization(VideoStabilization.Status status, boolean supported) {
        if(status==displayedStabilization && supported==displayedSupport) return;
        displayedStabilization=status;displayedSupport=supported;
        events.stabilization(status,supported);
    }

    private void resetStabilization() {
        Size input=renderer==null?previewSize:colorSource;
        stabilization=new VideoStabilization(stabilizationHardware,stabilizationEnabled,
                renderer==null && recordingSession,Math.max(input.getWidth(),videoSize.getWidth()),
                Math.max(input.getHeight(),videoSize.getHeight()),fps);
        reportStabilization(stabilization.status(),stabilization.supported);
    }

    void setStabilization(boolean enabled) {
        context.getSharedPreferences("video-capture",Context.MODE_PRIVATE).edit()
                .putBoolean("stabilization",enabled).apply();
        if(stabilizationEnabled==enabled) return;
        stabilizationEnabled=enabled;
        if(stabilization==null || state==State.RECORDING || state==State.PREPARING || state==State.SAVING) return;
        resetStabilization();
        if(session!=null) retryRepeating();
    }

    private void retryRepeating() {
        try {
            submit(zoom);
        } catch(CameraAccessException | RuntimeException rejected) {
            // The last accepted request still supplies AF, exposure and stabilization feedback.
            reportStabilization(VideoStabilization.Status.UNCONFIRMED,stabilization.supported);
            android.util.Log.w("OjjudaFocus","Cannot update stabilization request",rejected);
        }
    }

    private int template() {
        return recordingSession||renderer!=null ? CameraDevice.TEMPLATE_RECORD : CameraDevice.TEMPLATE_PREVIEW;
    }

    /** Each fallback builds a pristine template. Rejected settings cannot leak into the next request. */
    private void submit(float requestedZoom) throws CameraAccessException {
        while(true) {
            CaptureRequest.Builder builder=camera.createCaptureRequest(template());
            builder.addTarget(renderer==null?previewSurface:renderer.input);
            if(recordingSession && renderer==null) builder.addTarget(recordSurface);
            range.apply(builder,sensor,requestedZoom);
            Integer video=stabilization.videoSetting(), optical=stabilization.opticalSetting();
            int version=repeatVersion+1;
            try {
                if(exposure.available() && exposure.value()!=0)
                    builder.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION,exposure.value());
                if(video!=null) builder.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,video);
                if(optical!=null) builder.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,optical);
                if(usingNightUhd)builder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,NightVideoUhd.FPS);
                nightControls.apply(builder);
                int focusMode=nightControls.fixedFocus()?CameraAutofocus.TEMPLATE_DEFAULT:videoFocus.mode();
                CameraAutofocus.repeat(session,builder,focusMode,observeStabilization(version),handler,
                        () -> videoFocus.reset(CameraAutofocus.TEMPLATE_DEFAULT));
                repeatVersion=version;
                request=builder;meterRequestPending=false;
                reportStabilization(stabilization.status(),stabilization.supported);
                return;
            } catch(IllegalArgumentException | UnsupportedOperationException rejected) {
                if(nightControls.engaged()){nightControls.reject();continue;}
                if(exposure.available() && exposure.value()!=0) {
                    exposure.disable();
                    updateDirectMetering();
                    continue;
                }
                if(state==State.RECORDING || !stabilization.next()) throw rejected;
            } catch(CameraAccessException rejected) {
                if(rejected.getReason()!=CameraAccessException.CAMERA_ERROR) throw rejected;
                if(nightControls.engaged()){nightControls.reject();continue;}
                if(exposure.available() && exposure.value()!=0) {
                    exposure.disable();
                    updateDirectMetering();
                    continue;
                }
                if(state==State.RECORDING || !stabilization.next()) throw rejected;
            }
        }
    }

    private CameraCaptureSession.CaptureCallback observeStabilization(int version) {
        return new CameraCaptureSession.CaptureCallback() {
            private int failures;

            @Override public void onCaptureCompleted(CameraCaptureSession opened,CaptureRequest shot,TotalCaptureResult result) {
                if(opened!=session || repeatVersion!=version || stabilization==null) return;
                failures=0;
                long now=SystemClock.elapsedRealtime();
                nightControls.observe(result,now);
                if(!nightControls.fixedFocus())observeVideoFocus(result);
                if(exposure.available()) {
                    try { exposure.sensorResult(result.get(CaptureResult.CONTROL_AE_EXPOSURE_COMPENSATION)); }
                    catch(IllegalArgumentException ignored) { /* Capture-result reporting is optional. */ }
                    if(exposure.needsExposureReading(now)){
                        try{
                            exposure.sensorExposure(result.get(CaptureResult.SENSOR_EXPOSURE_TIME),
                                    result.get(CaptureResult.SENSOR_SENSITIVITY),result.get(CaptureResult.LENS_APERTURE),
                                    result.get(CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST),now);
                        }catch(IllegalArgumentException missing){exposure.sensorExposure(null,null,null,null,now);}
                    }
                }
                Integer video=null,optical=null;
                try {
                    video=result.get(CaptureResult.CONTROL_VIDEO_STABILIZATION_MODE);
                    optical=result.get(CaptureResult.LENS_OPTICAL_STABILIZATION_MODE);
                } catch(IllegalArgumentException incomplete) { /* Vendor result keys can be absent. */ }
                if(stabilization.observe(video,optical,SystemClock.elapsedRealtime())) {
                    retryAfterDriverRefusal();
                } else reportStabilization(stabilization.status(),stabilization.supported);
            }

            @Override public void onCaptureFailed(CameraCaptureSession opened,CaptureRequest shot,CaptureFailure failure) {
                if(opened!=session || repeatVersion!=version || stabilization==null) return;
                if(failure.getReason()!=CaptureFailure.REASON_ERROR || ++failures<3) return;
                if(nightControls.engaged()){nightControls.reject();meterRequestPending=true;retryRepeating();return;}
                if(exposure.available() && exposure.value()!=0) {
                    // Some HALs reject compensation only after the repeating request was queued.
                    exposure.disable();
                    updateDirectMetering();
                    updateExposureRequest();
                } else retryAfterDriverRefusal();
            }
        };
    }

    private void observeVideoFocus(TotalCaptureResult result) {
        if (!videoFocus.needsScene() || request == null) return;
        Integer state = null;
        try { state = result.get(CaptureResult.CONTROL_AF_STATE); }
        catch (IllegalArgumentException ignored) { /* Some lenses omit AF feedback. */ }
        long now = SystemClock.elapsedRealtime();
        if (!videoFocus.shouldScan(now, zoom, state)) return;
        try {
            // The same single captures keep all active surfaces, crop, exposure and stabilization.
            // The repeating sequence already submitted to the camera always stays at IDLE.
            if (videoFocus.previouslyTriggered()) {
                request.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_CANCEL);
                session.capture(request.build(), null, handler);
            }
            request.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_START);
            session.capture(request.build(), null, handler);
            videoFocus.scanned(now, zoom);
        } catch (CameraAccessException | RuntimeException rejected) {
            videoFocus.reset(CameraAutofocus.TEMPLATE_DEFAULT);
            android.util.Log.w("OjjudaFocus", "Camera rejected individual focus triggers", rejected);
        } finally {
            try { request.set(CaptureRequest.CONTROL_AF_TRIGGER, CameraMetadata.CONTROL_AF_TRIGGER_IDLE); }
            catch (IllegalArgumentException | UnsupportedOperationException ignored) { /* Replaced below. */ }
        }
        if (!videoFocus.needsScene()) {
            updateDirectMetering();
            try { submit(zoom); }
            catch (CameraAccessException | RuntimeException ignored) { /* Keep the ongoing stream. */ }
        }
    }

    private void retryAfterDriverRefusal() {
        // A mode change can reframe or stall the stream. Finish the current clip using one pipeline.
        if(state==State.RECORDING) reportStabilization(VideoStabilization.Status.UNCONFIRMED,stabilization.supported);
        else if(stabilization.next()) retryRepeating();
    }

    private void configurationFailed(boolean record){
        if(record&&retryOrdinaryFormat())return;
        if(renderer!=null){
            disableColor();
            configure(record);
        }else if(record)recordFailed();
        else unavailable();
    }

    private void beginRecording(){
        // A device can report its recording session ready after the user has already left.
        if(startStillWanted==null || !startStillWanted.getAsBoolean()){close();return;}
        long originUs=System.nanoTime()/1000;
        recorder.start();
        if(microphone!=null)microphone.start(originUs);
        started=SystemClock.elapsedRealtime();state(State.RECORDING);
    }

    void start(boolean microphone,int displayDegrees,BooleanSupplier stillWanted){
        if(state!=State.READY || !stillWanted.getAsBoolean())return;
        startStillWanted=stillWanted;
        audio=microphone;
        recordDegrees=displayDegrees;
        audioAttempt=context.getSharedPreferences("movie-audio",Context.MODE_PRIVATE)
                .getBoolean("mic."+cameraId,false)?1:0;
        audioSource=audioAttempt==0?MediaRecorder.AudioSource.CAMCORDER:MediaRecorder.AudioSource.MIC;
        state(State.PREPARING);
        try{
            boolean stableFormat=!stabilizationEnabled || !stabilizationHardware.preview&&!stabilizationHardware.electronic
                    || displayedStabilization==VideoStabilization.Status.OPTICAL;
            if(nightActive&&SystemClock.elapsedRealtime()-lastNightMeter<NIGHT_FRESH_MS&&nightUhdBitrate>0&&renderer!=null&&stableFormat&&!changeMovieFormat(true)){
                nightUhdBitrate=0;changeMovieFormat(false);
            }
            output=MovieStore.begin(context,audio);
        }catch(IOException|RuntimeException e){recordFailed();return;}
        prepare();
    }

    static boolean usableAudioProfile(int rate,int channels,int bitrate){
        return rate>=32000&&rate<=48000&&channels>=1&&channels<=2&&bitrate>=64000;
    }

    private void prepare(){
        try{
            boolean profileAudio=audioAttempt==0 && usableAudioProfile(audioRate,audioChannels,audioBitrate);
            int channels=profileAudio?audioChannels:1;
            int rate=profileAudio?audioRate:(audioAttempt==0?48000:44100);
            int audioBitRate=profileAudio?audioBitrate:96000;
            if(audio && audioAttempt<2)
                microphone=MicrophoneTrack.open(output,rate,channels,audioBitRate,audioSource);
            recorder=new MediaRecorder();
            boolean integrated=audio&&microphone==null;
            if(integrated)recorder.setAudioSource(audioSource);
            recorder.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
            recorder.setVideoSize(videoSize.getWidth(),videoSize.getHeight());
            recorder.setVideoFrameRate(fps);recorder.setVideoEncodingBitRate(bitrate);
            if(integrated){
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                if(audioAttempt<2){
                    recorder.setAudioChannels(channels);recorder.setAudioSamplingRate(rate);
                    recorder.setAudioEncodingBitRate(audioBitRate);
                }
            }
            recorder.setOrientationHint(Lens.rotation(sensorDegrees,recordDegrees,front));
            recorder.setOutputFile(output.getAbsolutePath());
            recorder.setOnErrorListener((source,what,extra)->{
                if(source==recorder)recordFailed();
            });
            recorder.setOnInfoListener((source,what,extra)->{
                if(source==recorder && (what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED
                        ||what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED))stop();
            });
            recorder.prepare();recordSurface=recorder.getSurface();
            if(renderer!=null){
                try{renderer.attachEncoder(recordSurface);}
                catch(RuntimeException unsupported){
                    if(!retryOrdinaryFormat()){disableColor();configure(true);}
                    return;
                }
                if(session!=null)beginRecording();
                else configure(true);
            }else configure(true);
        }catch(IOException|RuntimeException e){recordFailed();}
    }

    void zoomBy(float value){
        if((state!=State.RECORDING&&state!=State.READY)||request==null)return;
        float next=range.clamp(value);
        if(Math.abs(next-zoom)>.04f){meterRequestPending|=nightControls.engaged();resetNightScene();}
        try{
            submit(next);
            zoom=next;events.zoom(next);
        }catch(CameraAccessException|RuntimeException e){events.zoom(zoom);}
    }

    void stop(){
        if(state!=State.RECORDING)return;
        state(State.SAVING);
        finishFile(true);
        if(usingNightUhd){changeMovieFormat(false);configure(false);return;}
        if(renderer!=null && session!=null) {
            state(State.READY);
            if(stabilization!=null && stabilization.enabled!=stabilizationEnabled) {
                resetStabilization();
                retryRepeating();
            }
        } else configure(false);
    }

    private void finishFile(boolean save){
        startStillWanted=null;
        if(renderer!=null)renderer.detachEncoder();
        MicrophoneTrack sound=microphone;microphone=null;
        if(sound!=null)sound.requestStop();
        boolean complete=false;
        if(recorder!=null){
            if(save){
                if(session!=null && renderer==null)try{session.stopRepeating();}catch(CameraAccessException|RuntimeException ignored){}
                try{recorder.stop();complete=true;}
                catch(RuntimeException e){android.util.Log.w("OjjudaFocus","Recorder interrupted while finalizing",e);}
            }
            try{recorder.release();}catch(RuntimeException ignored){}
            recorder=null;
        }
        if(recordSurface!=null){recordSurface.release();recordSurface=null;}

        File item=output;output=null;
        String lensId=cameraId;
        boolean fromCameraMic=audio && audioAttempt==0;
        boolean finalized=complete;
        Runnable publish=()->{
            if(item==null)return;
            if(finalized){
                MovieStore.finish(context,item,(uri,warning)->{
                    if(fromCameraMic && uri!=null && warning!=null)
                        context.getSharedPreferences("movie-audio",Context.MODE_PRIVATE).edit().putBoolean("mic."+lensId,true).apply();
                    if(uri!=null)events.saved(uri,warning);
                    else events.message("동영상 원본을 보관했어요. 갤러리 저장을 다시 시도할게요");
                });
            }else if(save){
                MovieStore.salvage(context,item,(uri,warning)->{
                    if(uri!=null)events.saved(uri,warning);
                    else events.message(warning);
                });
            }else MovieStore.discard(item);
        };
        if(sound!=null)sound.finish(publish);else publish.run();
        started=0;audio=false;
    }

    private void recordFailed(){
        if(retryOrdinaryFormat())return;
        if(state==State.PREPARING && audio && output!=null && audioAttempt<2){
            if(renderer!=null)renderer.detachEncoder();
            else endSession();
            if(recorder!=null){try{recorder.release();}catch(RuntimeException ignored){}recorder=null;}
            if(recordSurface!=null){recordSurface.release();recordSurface=null;}
            if(microphone!=null){microphone.finish(()->{});microphone=null;}
            audioAttempt++;
            audioSource=MediaRecorder.AudioSource.MIC;
            prepare();
            return;
        }
        boolean active=state==State.RECORDING;
        if(active)state(State.SAVING);
        finishFile(active);endSession();
        if(usingNightUhd){nightUhdBitrate=0;changeMovieFormat(false);}
        if(!active)events.message("녹화할 수 없어요. 마이크 권한과 저장 공간을 확인해 주세요");
        if(camera!=null)configure(false);
    }

    void close(){
        boolean save=state==State.RECORDING;
        generation++;finishFile(save);endSession();resetNightScene();previousGrade=null;
        if(camera!=null){camera.close();camera=null;}
        if(renderer!=null){renderer.close();renderer=null;}
        if(previewSurface!=null){previewSurface.release();previewSurface=null;}
        displayTexture=null;
        usingNightUhd=false;nightUhdBitrate=0;
        stabilizationHardware=VideoStabilization.NONE;
        reportStabilization(VideoStabilization.Status.CHECKING,false);
        state(State.CLOSED);
    }

    private void unavailable(){close();state(State.ERROR);}
}
