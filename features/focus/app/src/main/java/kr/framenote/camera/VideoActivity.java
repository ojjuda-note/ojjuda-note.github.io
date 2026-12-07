package kr.framenote.camera;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.*;
import android.util.Size;
import android.util.TypedValue;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.*;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public final class VideoActivity extends Activity implements TextureView.SurfaceTextureListener {
    static final String RECORD_ON_OPEN="recordOnOpen";
    private static final int MIC=20;
    static final String NIGHT_SHOW_TIP="night_architecture_video";
    private boolean quickRecord,awaitingMicrophone;
    // Only the main thread changes this; the camera worker also checks it just before recorder.start().
    private volatile int recordingGeneration;
    private Runnable unregisterBack;
    private final Handler main=new Handler(Looper.getMainLooper());
    private HandlerThread cameraThread;
    private Handler worker;
    private VideoCapture capture;
    private FrameLayout screen, frame;
    private TextureView preview;
    private SurfaceTexture bound;
    private Size stream;
    private int sensorDegrees;
    private boolean graded,nightShow;
    private boolean directSceneMeter;
    private Bitmap directMeterBitmap;
    private int[] directMeterPixels;
    private long nextMeterMs;
    private final AtomicBoolean meterInFlight=new AtomicBoolean();
    private PreviewFraming previewFraming;
    private boolean resumed,leaving,front,startWhenReady,withAudio;
    private String audioWarning;
    private ZoomRange zoomRange=ZoomRange.FIXED;
    private float zoom;
    private ZoomBar zoomBar;
    private CameraModeSwitch modeSwitch;
    private CaptureLayout.ShutterBar shutterBar;
    private TextView status,record;
    private ImageButton lastVideo;
    private TextView stabilizationToggle;
    private VideoStabilization.Status stabilizationStatus=VideoStabilization.Status.CHECKING;
    private boolean stabilizationSupported,stabilizationWanted;
    private Uri latest;
    private long started;
    private VideoCapture.State current=VideoCapture.State.CLOSED;
    private final Runnable clock=new Runnable(){
        @Override public void run(){
            if(current!=VideoCapture.State.RECORDING)return;
            long seconds=Math.max(0,SystemClock.elapsedRealtime()-started)/1000;
            status.setText(String.format(Locale.ROOT,"●  %02d:%02d",seconds/60,seconds%60)+(withAudio?"":" · 무음"));
            main.postDelayed(this,500);
        }
    };

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        ScreenDirection.saved(this).apply(this);
        quickRecord=saved==null&&getIntent().getBooleanExtra(RECORD_ON_OPEN,false);
        front=getIntent().getBooleanExtra("front",false);
        zoom=getIntent().getFloatExtra("zoom",1);
        stabilizationWanted=VideoCapture.stabilizationEnabled(this);
        readLatest();
        cameraThread=new HandlerThread("Focus-Video");
        cameraThread.start();worker=new Handler(cameraThread.getLooper());
        capture=new VideoCapture(getApplicationContext(),worker,new VideoCapture.Events(){
            public void state(VideoCapture.State state,long time,boolean mic){main.post(()->showState(state,time,mic));}
            public void framing(Size size,int degrees,ZoomRange range,float ratio,boolean color){main.post(()->{
                graded=color;
                stream=size;sensorDegrees=degrees;zoomRange=range;showZoom(ratio);geometry();
            });}
            public void zoom(float ratio){main.post(()->showZoom(ratio));}
            @Override public void nightShow(boolean active){main.post(()->{
                if(isDestroyed()||leaving||active&&!resumed)return;
                nightShow=active;
                if(current==VideoCapture.State.READY)showReadyStatus();
            });}
            @Override public void directSceneMeter(boolean needed){main.post(()->{
                directSceneMeter=needed;
                nextMeterMs=0;
            });}
            @Override public void stabilization(VideoStabilization.Status state,boolean supported){
                main.post(()->{if(!isDestroyed())showStabilization(state,supported);});
            }
            public void saved(Uri file,String warning){main.post(()->{
                if(isDestroyed())return;
                readLatest();
                if(resumed)toast(warning==null?"동영상을 갤러리에 저장했어요":"동영상을 저장했어요. "+warning);
            });}
            public void message(String message){main.post(()->{if(!isDestroyed())toast(message);});}
        });
        previewFraming=PreviewFraming.saved(this);
        buildScreen();showState(current,0,false);
        if(Build.VERSION.SDK_INT>=33){
            android.window.OnBackInvokedDispatcher dispatcher=getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback=this::returnToCamera;
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,callback);
            unregisterBack=()->dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }

    private int dp(int value){return Skin.dp(this,value);}
    private TextView label(String text,int sp){
        TextView view=new TextView(this);view.setText(text);view.setTextColor(Skin.LIGHT);
        view.setTextSize(sp);view.setGravity(Gravity.CENTER);view.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        return view;
    }
    private FrameLayout.LayoutParams place(int w,int h,int gravity){
        return new FrameLayout.LayoutParams(w<0?w:dp(w),h<0?h:dp(h),gravity);
    }
    private void buildScreen(){
        screen=new FrameLayout(this);screen.setBackgroundColor(Skin.DARK);setContentView(screen);
        screen.setOnApplyWindowInsetsListener((v,insets)->{
            screen.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        frame=new FrameLayout(this){
            @Override protected void onMeasure(int widthSpec,int heightSpec){
                if(shutterBar!=null && zoomBar!=null && zoomBar.getLayoutParams()!=null){
                    int barHeight=shutterBar.desiredHeight(MeasureSpec.getSize(widthSpec));
                    shutterBar.getLayoutParams().height=barHeight;
                    ((FrameLayout.LayoutParams)zoomBar.getLayoutParams()).bottomMargin=barHeight+dp(6);
                }
                if(stream!=null){
                    boolean swap=Lens.rotation(sensorDegrees,displayDegrees(),front)%180!=0;
                    int w=swap?stream.getHeight():stream.getWidth();
                    int h=swap?stream.getWidth():stream.getHeight();
                    double scale=previewFraming.scale(MeasureSpec.getSize(widthSpec),MeasureSpec.getSize(heightSpec),w,h);
                    FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)preview.getLayoutParams();
                    p.width=(int)Math.round(w*scale);
                    p.height=(int)Math.round(h*scale);
                }
                super.onMeasure(widthSpec,heightSpec);
            }
        };
        screen.addView(frame,place(-1,-1,Gravity.CENTER));
        preview=new TextureView(this);frame.addView(preview,place(-1,-1,Gravity.CENTER));
        preview.setSurfaceTextureListener(this);
        preview.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->transform());

        status=label("동영상",14);status.setFontFeatureSettings("tnum");status.setPadding(dp(14),0,dp(14),0);
        status.setBackground(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,20));
        status.setOnClickListener(v->openPreviewOptions());
        FrameLayout.LayoutParams top=place(-2,48,Gravity.TOP|Gravity.CENTER_HORIZONTAL);
        top.topMargin=dp(10);frame.addView(status,top);
        lastVideo=Skin.tool(this,R.drawable.ic_video,"최근 영상 재생");
        lastVideo.setBackground(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,16));
        lastVideo.setOnClickListener(v->playLatest());
        lastVideo.setVisibility(latest==null?View.GONE:View.VISIBLE);

        zoomBar=new ZoomBar(this,this::setZoom,()->setZoom(1),"기본 배율");
        shutterBar=new CaptureLayout.ShutterBar(this);
        frame.addView(shutterBar,place(-1,80,Gravity.BOTTOM));
        record=label("",30);record.setFocusable(true);
        FrameLayout well=new FrameLayout(this);well.addView(record,place(68,68,Gravity.CENTER));shutterBar.addView(well);
        stabilizationToggle=createStabilizationToggle();
        shutterBar.addView(stabilizationToggle);shutterBar.addView(lastVideo);
        modeSwitch=new CameraModeSwitch(this,true,this::returnToCamera);shutterBar.addView(modeSwitch);
        zoomBar.attach(frame,60,86);
        record.setOnClickListener(v->pressRecord());
        ScaleGestureDetector pinch=new ScaleGestureDetector(this,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(ScaleGestureDetector detector){setZoom(zoom*detector.getScaleFactor());return true;}
        });
        pinch.setQuickScaleEnabled(false);
        preview.setOnTouchListener((v,e)->{pinch.onTouchEvent(e);return true;});
        screen.requestApplyInsets();
    }
    @android.annotation.SuppressLint("AppCompatCustomView") // This control uses the app’s platform Material theme.
    private TextView createStabilizationToggle(){
        TextView button=new TextView(this){
            @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info){
                super.onInitializeAccessibilityNodeInfo(info);
                info.setClassName(Switch.class.getName());
                info.setCheckable(stabilizationSupported);
                info.setChecked(stabilizationSupported && stabilizationWanted);
            }
        };
        button.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        button.setGravity(Gravity.CENTER);
        button.setIncludeFontPadding(false);
        button.setMaxLines(2);
        button.setAutoSizeTextTypeUniformWithConfiguration(10,14,1,TypedValue.COMPLEX_UNIT_SP);
        button.setBackground(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,14));
        button.setFocusable(true);
        button.setOnClickListener(v->{
            if(!button.isEnabled() || current!=VideoCapture.State.READY || leaving)return;
            final boolean wanted=!stabilizationWanted;
            stabilizationWanted=wanted;
            showStabilization(VideoStabilization.Status.CHECKING,stabilizationSupported);
            worker.post(()->capture.setStabilization(wanted));
        });
        return button;
    }

    private void showStabilization(VideoStabilization.Status state,boolean supported){
        stabilizationStatus=state;
        stabilizationSupported=supported;
        String shortState,description;
        switch(state){
            case ELECTRONIC: shortState="보정 중";description="전자식 보정 적용 중";break;
            case OPTICAL: shortState="보정 중";description="광학식 보정 적용 중";break;
            case OFF: shortState="꺼짐";description="꺼짐";break;
            case UNAVAILABLE: shortState="미지원";description="현재 촬영 조건에서 사용할 수 없음";break;
            case UNCONFIRMED:
                shortState=stabilizationWanted?"요청됨":"해제 요청";
                description=stabilizationWanted?"켜기를 요청했지만 카메라가 적용 여부를 알려주지 않음"
                        :"끄기를 요청했지만 카메라가 해제 여부를 알려주지 않음";
                break;
            default:
                boolean waiting=current==VideoCapture.State.CLOSED || current==VideoCapture.State.ERROR;
                shortState=waiting?"대기":"확인 중";
                description=waiting?"카메라 연결 대기 중":"카메라 상태 확인 중";
        }
        boolean active=state==VideoStabilization.Status.ELECTRONIC || state==VideoStabilization.Status.OPTICAL;
        boolean canToggle=supported && current==VideoCapture.State.READY && !leaving;
        if(current==VideoCapture.State.RECORDING)description+=". 녹화 중에는 변경할 수 없음";
        stabilizationToggle.setText("손떨림\n"+shortState);
        stabilizationToggle.setTextColor(active?Skin.STUDIO_ACCENT:Skin.LIGHT);
        stabilizationToggle.setEnabled(canToggle);
        stabilizationToggle.setAlpha(supported?1f:.75f);
        stabilizationToggle.setContentDescription("동영상 손떨림 보정, "+description);
        stabilizationToggle.setTooltipText(stabilizationToggle.getContentDescription());
    }

    private void geometry(){
        frame.requestLayout();
        transform();
    }
    private int displayDegrees(){return getWindowManager().getDefaultDisplay().getRotation()*90;}
    private void transform(){
        int w=preview.getWidth(),h=preview.getHeight();
        if(stream==null||w==0||h==0)return;
        if(!graded){
            preview.setTransform(Lens.previewTransform(w,h,stream,sensorDegrees,displayDegrees()));
            return;
        }
        preview.setTransform(gradedTransform(w,h,stream,Lens.rotation(sensorDegrees,displayDegrees(),front),front));
    }
    static android.graphics.Matrix gradedTransform(int w,int h,Size stream,int rotation,boolean front){
        boolean swap=rotation%180!=0;
        float fit=Math.min(w/(float)(swap?stream.getHeight():stream.getWidth()),
                h/(float)(swap?stream.getWidth():stream.getHeight()));
        float cx=w*.5f,cy=h*.5f;
        android.graphics.Matrix m=new android.graphics.Matrix();
        m.setScale(fit*stream.getWidth()/w,fit*stream.getHeight()/h,cx,cy);
        m.postRotate(rotation,cx,cy);
        if(front)m.postScale(-1f,1f,cx,cy);
        return m;
    }
    @Override public void onConfigurationChanged(Configuration configuration){super.onConfigurationChanged(configuration);geometry();}

    private void openPreviewOptions(){
        android.app.AlertDialog.Builder options=PreviewFraming.picker(this,()->{
            previewFraming=PreviewFraming.saved(this);geometry();
        });
        if(nightShow)options.setNeutralButton("야간 촬영 팁",(dialog,which)->
                startActivity(new Intent(this,TipsActivity.class).putExtra("key",NIGHT_SHOW_TIP)));
        Skin.bottomDialog(this,options.create());
    }
    private void showReadyStatus(){
        String label=nightShow?"야간 조명":"동영상";
        status.setText(label);
        status.setContentDescription(label+" · "+PreviewFraming.MENU);
    }
    private void showState(VideoCapture.State state,long time,boolean mic){
        if(state==VideoCapture.State.CLOSED||state==VideoCapture.State.ERROR)nightShow=false;
        current=state;started=time;withAudio=mic;main.removeCallbacks(clock);
        if(state==VideoCapture.State.CLOSED || state==VideoCapture.State.ERROR)
            showStabilization(VideoStabilization.Status.CHECKING,false);
        else showStabilization(stabilizationStatus,stabilizationSupported);
        boolean filming=state==VideoCapture.State.RECORDING;
        if(filming)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        boolean ready=state==VideoCapture.State.READY, retry=state==VideoCapture.State.ERROR;
        modeSwitch.setEnabled(!leaving && !filming && state!=VideoCapture.State.PREPARING && state!=VideoCapture.State.SAVING);
        modeSwitch.setAlpha(modeSwitch.isEnabled()?1f:.45f);
        record.setEnabled(!leaving&&(ready||filming||retry));
        record.setAlpha(record.isEnabled()?1f:.5f);
        record.setBackground(retry?Skin.button(this,Skin.PANEL,Skin.LIGHT,40):Skin.recordButton(this,filming));
        record.setText(retry?"↻":"");
        record.setContentDescription(retry?"동영상 카메라 다시 열기":filming?"녹화 정지 및 저장":"동영상 녹화 시작");
        lastVideo.setEnabled(ready);
        status.setEnabled(ready);
        status.setContentDescription(ready ? "동영상 · "+PreviewFraming.MENU : null);
        status.setCompoundDrawablesRelative(null,null,ready?Skin.icon(this,R.drawable.ic_angle,Skin.LIGHT,12):null,null);
        status.setCompoundDrawablePadding(dp(5));
        if(filming)clock.run();
        else if(ready)showReadyStatus();
        else if(retry)status.setText("다시 열기");
        else if(state==VideoCapture.State.SAVING)status.setText("저장 중");
        else status.setText("준비 중");
        if(ready&&resumed&&!leaving){
            if(startWhenReady){startWhenReady=false;startRecording();}
            else if(quickRecord){quickRecord=false;pressRecord();}
        }
    }
    private void showZoom(float ratio){zoom=ratio;zoomBar.show(zoom,zoomRange,0);}
    private void setZoom(float ratio){
        if(current!=VideoCapture.State.READY&&current!=VideoCapture.State.RECORDING)return;
        float next=zoomRange.clamp(ratio);showZoom(next);
        worker.post(()->capture.zoomBy(next));
    }
    private boolean hasMicrophone(){return getPackageManager().hasSystemFeature(PackageManager.FEATURE_MICROPHONE);}
    private void pressRecord(){
        if(!resumed||leaving||awaitingMicrophone)return;
        if(current==VideoCapture.State.ERROR){bound=null;connect();return;}
        if(current==VideoCapture.State.RECORDING){record.setEnabled(false);worker.post(capture::stop);return;}
        if(current!=VideoCapture.State.READY)return;
        if(hasMicrophone()&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED
                &&!getPreferences(0).getBoolean("askedMic",false)){
            awaitingMicrophone=true;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},MIC);
        }else startRecording();
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code!=MIC||!awaitingMicrophone)return;
        awaitingMicrophone=false;
        if(grants.length==0||leaving)return;
        getPreferences(0).edit().putBoolean("askedMic",true).apply();
        if(resumed&&current==VideoCapture.State.READY)startRecording();
        else startWhenReady=true;
    }
    private void startRecording(){
        boolean mic=hasMicrophone()&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED;
        if(!mic)toast("소리 없이 녹화해요");
        int orientation=displayDegrees();record.setEnabled(false);
        stabilizationToggle.setEnabled(false);
        int generation=recordingGeneration;
        worker.post(()->capture.start(mic,orientation,()->generation==recordingGeneration));
    }
    private void readLatest(){
        android.content.SharedPreferences recent=MovieStore.recentPreferences(this);
        String value=recent.getString("lastVideo",null);
        latest=value==null?null:Uri.parse(value);
        audioWarning=recent.getString("audioWarning",null);
        if(lastVideo!=null)lastVideo.setVisibility(latest==null?View.GONE:View.VISIBLE);
    }
    private final android.content.SharedPreferences.OnSharedPreferenceChangeListener recentChanged=(prefs,key)->{
        if("lastVideo".equals(key)||"audioWarning".equals(key))readLatest();
    };
    private void playLatest(){
        if(latest==null||current!=VideoCapture.State.READY)return;
        if(audioWarning!=null)toast(audioWarning);
        try{startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(latest,"video/mp4")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));}
        catch(RuntimeException e){toast("갤러리에서 최근 동영상을 확인해 주세요");}
    }
    private void connect(){
        if(!resumed||leaving||!preview.isAvailable()||bound!=null)return;
        SurfaceTexture texture=preview.getSurfaceTexture();
        if(texture==null)return;
        bound=texture;float ratio=zoom;String cameraId=getIntent().getStringExtra("cameraId");
        worker.post(()->capture.open(texture,front,ratio,cameraId));
    }
    private void returnToCamera(){
        if(leaving)return;
        recordingGeneration++;leaving=true;startWhenReady=false;
        worker.post(()->{capture.close();main.post(this::finish);});
    }
    @Override public void onBackPressed(){returnToCamera();}
    @Override protected void onResume(){super.onResume();previewFraming=PreviewFraming.saved(this);geometry();resumed=true;MovieStore.recentPreferences(this).registerOnSharedPreferenceChangeListener(recentChanged);readLatest();connect();}
    @Override protected void onPause(){
        recordingGeneration++;quickRecord=false;startWhenReady=false;
        MovieStore.recentPreferences(this).unregisterOnSharedPreferenceChangeListener(recentChanged);
        resumed=false;nightShow=false;bound=null;directSceneMeter=false;worker.post(capture::close);super.onPause();
    }
    @Override protected void onStop(){
        awaitingMicrophone=false;startWhenReady=false;
        super.onStop();
    }
    @Override protected void onDestroy(){
        if(unregisterBack!=null)unregisterBack.run();
        worker.post(()->{capture.close();cameraThread.quitSafely();});
        main.removeCallbacks(clock);super.onDestroy();
    }
    public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){connect();}
    public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){transform();}
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s){
        recordingGeneration++;bound=null;
        if(!worker.post(()->{capture.close();s.release();}))s.release();
        return false;
    }
    public void onSurfaceTextureUpdated(SurfaceTexture s){
        if(!directSceneMeter || !resumed || leaving || s!=bound || !preview.isAvailable())return;
        long now=SystemClock.elapsedRealtime();
        if(now<nextMeterMs || !meterInFlight.compareAndSet(false,true))return;
        nextMeterMs=now+VideoColor.SAMPLE_NS/1_000_000L;
        boolean posted=false;
        try{
            int width=CameraAutofocus.SAMPLE_WIDTH, height=CameraAutofocus.SAMPLE_HEIGHT;
            if(directMeterBitmap==null){
                directMeterBitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
                directMeterPixels=new int[width*height];
            }
            if(preview.getBitmap(directMeterBitmap)==null)return;
            int[] pixels=directMeterPixels; // meterInFlight guards the array until the worker returns.
            directMeterBitmap.getPixels(pixels,0,width,0,0,width,height);
            posted=worker.post(()->{
                try{capture.meterDirectPreview(pixels,now);}
                finally{meterInFlight.set(false);}
            });
        }catch(IllegalStateException unavailable){
            // A surface may detach between its update notification and readback.
        }finally{if(!posted)meterInFlight.set(false);}
    }
    private void toast(String message){Toast.makeText(this,message,Toast.LENGTH_SHORT).show();}
}
