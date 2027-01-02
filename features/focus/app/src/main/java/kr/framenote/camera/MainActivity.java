package kr.framenote.camera;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.hardware.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity implements TextureView.SurfaceTextureListener,SensorEventListener,Lens.Events {
    static final int BG=Skin.DARK, PANEL=Skin.PANEL, INK=Skin.LIGHT, MUTE=Skin.MUTED, GREEN=Skin.STUDIO_ACCENT;
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    final ExecutorService eyeWorker=Executors.newSingleThreadExecutor();
    final ExecutorService writer=Executors.newSingleThreadExecutor();
    Vision stillVision;Vision.Mask mask;PowerManager power;DeviceBudget budget;boolean sensing,loading,batterySaver;
    long lastSensorAt,lastWake,powerChecked,frameSerial,lastFrame=-1;
    Bitmap sample;final Paint tonePaint=new Paint(Paint.FILTER_BITMAP_FLAG);int shownTone=-1;
    TextureView view; Grid grid; Lens lens; FrameLayout stage,viewport,stageControls;CaptureLayout root;FrameLayout permissionBox;ImageView welcomePhoto;
    TextView mode,hint,phoneAngle,permissionText,permissionButton,auto,look,shutter,gallery;ImageButton gridKey,flipKey,directionKey;
    ZoomBar zoomBar; CameraModeSwitch videoMode;
    Button stockCameraButton;
    private final NightCameraSuggestion nightSuggestion=new NightCameraSuggestion();
    private boolean nightShortcut;
    private Boolean systemPhotoAvailable;
    private final Runnable expireNightShortcut=this::expireNightSuggestion;
    private LinearLayout captureOptions;
    private boolean shutterHeld,openingCamera,palmEnabled;
    private boolean cameraWindowFocused,topResumed,screenOff,captureWindowActive;
    private KeyguardManager keyguard;
    private final BroadcastReceiver screenChanges=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            screenOff=Intent.ACTION_SCREEN_OFF.equals(intent.getAction());
            refreshCaptureVisibility();
        }
    };
    final PalmShutter palm=new PalmShutter();
    final PalmShutter.Latch palmLatch=new PalmShutter.Latch();
    final FramingFeedback feedback=new FramingFeedback(this);
    final CoverPreview cover=new CoverPreview(this);
    private TextView countdown;
    private long palmDue;
    boolean openingCameraForCover(){return openingCamera;}
    private boolean palmMode(){return palmEnabled && lens!=null && lens.front;}
    private void cancelCountdown(){
        main.removeCallbacks(countPalm);palmDue=0;
        if(countdown!=null)countdown.setVisibility(View.GONE);
    }
    private final Runnable countPalm=new Runnable(){public void run(){
        if(!live()||!palmMode()||shutterMotion.blocksRelease(SystemClock.elapsedRealtime())||browsingFilters()||shutterHeld){cancelCountdown();return;}
        long remaining=palmDue-SystemClock.elapsedRealtime();
        if(remaining<=0){cancelCountdown();capture();return;}
        int n=(int)((remaining+999)/1000);
        countdown.setText(String.valueOf(n));countdown.setContentDescription(n+"초 후 촬영, 눌러서 취소");
        countdown.setVisibility(View.VISIBLE);main.postDelayed(this,remaining-(n-1)*1000);
    }};
    private void observePalm(boolean open,boolean failed,long time){
        if(!palmMode())return;
        if(failed){
            palmEnabled=false;updateAuto();
            Toast.makeText(this,"손바닥 인식을 시작할 수 없어요",Toast.LENGTH_SHORT).show();return;
        }
        if(SystemClock.elapsedRealtime()-time>1000 || shutterMotion.blocksRelease(SystemClock.elapsedRealtime()) || !palmLatch.update(open,time) || palmDue!=0 ||
           !live()||saving||shutterHeld||browsingFilters())return;
        resetBurst();palmDue=SystemClock.elapsedRealtime()+3000;countPalm.run();
    }
    ImageView thumbnail;SensorManager sensors; Sensor gravity,accelerometer;
    final AutoShutterMotion shutterMotion=new AutoShutterMotion();
    private final CompositionHint compositionHint=new CompositionHint();
    Vision vision; boolean loaded,loadError,resumed,connected,analyzing,saving,autoOn,blur;
    boolean cameraPermissionPending,dialogOpen,mirrorSelfie;int rearLock=-1,selfieLock=-1;int epoch,style,locked=-1,aspectW=3,aspectH=4;
    boolean fieldTips=true;String activeTip;float roll;long cueAt;String cueCandidate,heldCue;
    long lastShutterAt=-1;
    private boolean firstAutoPending=true;
    private SlowShutterScene slowScene;
    private long lastFireworkShot=-1;
    private static final long FIREWORK_INTERVAL_MS=8000;
    private int displayTurn=-1,rotationRevision;
    int pendingWrites;
    private boolean destroying,drainingPhoto;
    private SurfaceTexture retainedPreview;
    // Both references are accessed on the main looper. A recreated camera may return
    // before the previous instance has received its last exposure from the device.
    private static MainActivity lastExposureOwner;
    private static long latestSavedAt=Long.MIN_VALUE,latestRecoveryAt=Long.MIN_VALUE;
    private static java.lang.ref.WeakReference<MainActivity> foregroundCamera=new java.lang.ref.WeakReference<>(null);
    Runnable pendingReview;
    FilterRail filterRail;
    private Runnable unregisterFilterBack;
    MotionCoach coach;TextView heightBadge,targetBadge;CameraHeight shownHeight;boolean targetMode;
    long readySince,firstReadyFrame,firstReadySubject,lastResultAt;int recentId=-2;float tilt,lastGX,lastGY,lastGZ,jitter;
    final Shutter.Movement subjectMovement=new Shutter.Movement();
    Vision.Result last;Uri latest;Shot shot;
    private Uri reviewRequestedFor,loadingReview;
    private long reviewLoadId;
    Bitmap reviewPreview,reviewOriginal;CaptureReview recentReview;String reviewLook;
    boolean autoReview,naturalProportions;long sequence;Uri refining;TextView refineButton;
    private final ReferenceAlbum.Matcher references=new ReferenceAlbum.Matcher();
    private final ReferenceAlbum.Matcher defaultLooks=new ReferenceAlbum.Matcher();
    private final ReferenceAlbum.Matcher framingReferences=new ReferenceAlbum.Matcher();
    private ReferenceLook reference,legacyReference,pinnedGuide,matchedGuide;
    private boolean showReferenceGuide=true,hasReferenceGuides;
    final SceneFilter.Choice sceneFilters=new SceneFilter.Choice();
    private SceneFilter displayedScene;
    private int displayedMeter=-1;
    private boolean groupReferences;
    private int currentCouple=-1,currentPortrait=-1,currentLandscape=-1;
    private List<ReferenceLook> communityLooks=java.util.Collections.emptyList();
    private ReferenceLook communityLook;
    private final Runnable communityRefresh=new Runnable(){
        @Override public void run(){
            if(!resumed)return;
            if(!communityLooks.isEmpty()&&!CommunityLearning.cacheFresh(getPreferences(0),System.currentTimeMillis()))
                readCaptureOptions();
            CommunityLearning.schedule(MainActivity.this,getPreferences(0));
            main.postDelayed(this,15*60_000L);
        }
    };
    private int albumRevision;

    private final android.content.SharedPreferences.OnSharedPreferenceChangeListener referenceChanged=(prefs,key)->{
        if(ReferenceAlbum.OVERLAY.equals(key)){
            showReferenceGuide=prefs.getBoolean(key,true);refreshReferenceGuide();resetBurst();
        }else if(CommunityLearning.CACHE.equals(key)||CommunityLearning.FETCHED.equals(key)){
            // Preserve the active personal recipe and ongoing burst when public recipes refresh.
            if(prefs.getBoolean(ReferenceAlbum.AUTO,true))
                communityLooks=CommunityLearning.cached(prefs,System.currentTimeMillis());
        }else if(ReferenceLook.KEY.equals(key)||ReferenceAlbum.CHANGED.equals(key)||ReferenceAlbum.AUTO.equals(key)||ReferenceAlbum.PIN.equals(key)||CommunityLearning.USE.equals(key)){
            readCaptureOptions();resetBurst();schedule(0);
        }
    };
    private boolean filterCapture(){return CameraFilter.fromKey(style)!=null;}
    private String lookLabel(){
        if(style==0&&reference!=null){
            if(reference==communityLook)return "공동 추천";
            if(references.active!=null)return "참고 · "+references.active.label;
            if(defaultLooks.active!=null)return "기본 색감 · "+defaultLooks.active.label;
            return "필터 · 참고 사진";
        }
        if(style==0&&sceneFilters.active!=null)return "자동 · "+sceneFilters.active.title;
        return style==0?"자동 색감":"필터 · "+Photo.lookName(style);
    }
    private PreviewFraming previewFraming = PreviewFraming.FILL;
    private void refreshPreviewFraming() {
        PreviewFraming selected = PreviewFraming.saved(this);
        if (previewFraming != selected) {
            previewFraming = selected;
            stage.requestLayout();
        }
    }
    private boolean awaitFrame, allowWidePhoto=true;
    private final Runnable reframeCamera=()->{
        if(!resumed || !connected || saving || !lens.captureAvailable() || !lens.needsFramingRestart())return;
        connected=false;epoch++;syncCameraWork();clearAnalysis();filterRail.clearFrame();
        lens.close();updateControls();access(false);
    };
    private void queueReframe(){
        main.removeCallbacks(reframeCamera);
        if(resumed && connected && lens!=null && lens.needsFramingRestart())main.postDelayed(reframeCamera,160);
    }
    private void updateFramePreference(){
        if(lens==null || viewport.getHeight()==0)return;
        double ratio=viewport.getWidth()/(double)viewport.getHeight();
        // Hysteresis avoids repeated session changes while resizing a foldable window.
        lens.wantWide=allowWidePhoto && root.landscape && ratio>=(lens.wantWide?1.52:1.58);
    }
    private long shownReference=Long.MIN_VALUE;
    final BurstAlbum.Run burstAlbumRun=new BurstAlbum.Run();
    private TextView burstBadge;
    String reviewedBurst;
    static class Shot{int previewPeople;PersonalRetouch personalRetouch;String captureId,saveNote;Uri sourceUri;EditDraft editDraft;boolean chooseEdits;String burstScene;RectF[] burstEyes;float burstShake;long takenAt;ReferenceLook reference;SceneFilter filter;int style,id,epoch;long sequence,startedAt;float pitch;boolean front,automatic,collapsed,preserveDark;Guide.Light light;boolean blur,selfieFace,mirror,proportions;RectF reviewFace;Portrait[] fills;}
    int dp(float n){return (int)(getResources().getDisplayMetrics().density*n+.5f);}
    GradientDrawable shape(int fill,int border,int r){GradientDrawable g=new GradientDrawable();g.setColor(fill);g.setCornerRadius(dp(r));if(border!=0)g.setStroke(dp(1),border);return g;}
    TextView label(String t,int size,int color,boolean bold){
        TextView a=Skin.text(this,t,size,color,bold);a.setGravity(Gravity.CENTER);return a;
    }
    TextView pill(String t,int size){TextView a=label(t,size,INK,true);a.setPadding(dp(12),0,dp(12),0);a.setBackground(Skin.button(this,PANEL,0,12));return a;}
    LinearLayout line(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.HORIZONTAL);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    FrameLayout.LayoutParams place(int w,int h,int gravity){return new FrameLayout.LayoutParams(w<0?w:dp(w),h<0?h:dp(h),gravity);}
    void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    protected void onCreate(Bundle b){
        super.onCreate(b);budget=DeviceBudget.read(this);ScreenDirection.saved(this).apply(this);power=getSystemService(PowerManager.class);keyguard=getSystemService(KeyguardManager.class);getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        updateStatusBar(getResources().getConfiguration());
        int savedLook=getPreferences(0).getInt("look",0);
        style=savedLook>0&&savedLook<Photo.LOOKS.length?CameraFilter.ORIGINAL.key+savedLook:savedLook;
        if(!CameraFilter.MANUAL.contains(CameraFilter.fromKey(style)))style=0;
        if(style!=savedLook)getPreferences(0).edit().putInt("look",style).apply();
        String u=getPreferences(0).getString("latest",null);if(u!=null)latest=Uri.parse(u);
        autoOn=loadAutoShutter();
        if(u!=null&&u.equals(getPreferences(0).getString("reviewFor",null))){
            recentReview=new CaptureReview(getPreferences(0).getString("reviewNext",""),getPreferences(0).getString("reviewLight",""),getPreferences(0).getBoolean("reviewShadows",false));
            reviewLook=getPreferences(0).getString("reviewLook","");
        }
        readCaptureOptions();buildUI();lens=new Lens(this,view,this);lens.front=getPreferences(0).getBoolean("front",false);
        lens.setFilterCapture(filterCapture());showStartingHeight();view.setSurfaceTextureListener(this);
        sensors=(SensorManager)getSystemService(SENSOR_SERVICE);accelerometer=sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        gravity=sensors.getDefaultSensor(Sensor.TYPE_GRAVITY);if(gravity==null)gravity=accelerometer;
        if(android.os.Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets z=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(z.left,z.top,z.right,z.bottom);return i;});
        loadLatestThumbnail(latest);
    }
    private void refreshLatestPhoto(){
        String value=getPreferences(0).getString("latest",null);
        if(value==null||latest!=null&&value.equals(latest.toString()))return;
        latest=Uri.parse(value);recentReview=null;reviewOriginal=null;reviewPreview=null;reviewLook=null;
        loadLatestThumbnail(latest);
    }
    private void loadLatestThumbnail(Uri previous){
        if(previous!=null)writer.execute(()->{try{
            EditDraft draft=EditDraft.from(this,previous);
            Bitmap m=draft!=null?PhotoEdit.read(draft.finished,128,null):getContentResolver().loadThumbnail(previous,new android.util.Size(128,128),null);
            main.post(()->{if(!isDestroyed()&&previous.equals(latest)){showThumb(m);}});
        }catch(Exception ignored){}});
    }
    void buildUI(){
        root=new CaptureLayout(this);root.visibilityChanged=this::refreshCaptureVisibility;root.setBackgroundColor(BG);
        LinearLayout shell=new LinearLayout(this);shell.setOrientation(LinearLayout.VERTICAL);setContentView(shell);
        shell.addView(root,new LinearLayout.LayoutParams(-1,0,1));shell.addView(StudioNav.bar(this,"촬영"),-1,dp(52));
        if(android.os.Build.VERSION.SDK_INT>=35)shell.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets b=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            v.setPadding(b.left,b.top,b.right,b.bottom);return WindowInsets.CONSUMED;
        });
        CaptureLayout.Toolbar head=new CaptureLayout.Toolbar(this);
        LinearLayout identity=line();
        identity.setFocusable(true);identity.setContentDescription("촬영 구도 선택");identity.setOnClickListener(v->modes());
        head.addView(identity);
        ImageView mark=new ImageView(this);mark.setImageDrawable(Skin.icon(this,R.drawable.ic_iris,INK,23));
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);identity.addView(mark,dp(25),dp(28));
        mode=label("자동 구도",16,INK,true);mode.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        mode.setPadding(dp(7),0,0,0);mode.setSingleLine(true);mode.setEllipsize(android.text.TextUtils.TruncateAt.END);
        mode.setCompoundDrawablesRelative(null,null,Skin.icon(this,R.drawable.ic_angle,MUTE,12),null);
        mode.setCompoundDrawablePadding(dp(3));identity.addView(mode,new LinearLayout.LayoutParams(-2,-1));
        identity.setAccessibilityDelegate(new View.AccessibilityDelegate(){
            @Override public void onInitializeAccessibilityNodeInfo(View host,android.view.accessibility.AccessibilityNodeInfo info){
                super.onInitializeAccessibilityNodeInfo(host,info);info.setClassName(Button.class.getName());
                info.setContentDescription("촬영 구도 선택 · "+mode.getText());
            }
        });
        mode.setFocusable(false);mode.setOnClickListener(v->identity.performClick());
        gridKey=Skin.tool(this,R.drawable.ic_grid,"격자");head.addView(gridKey,dp(48),dp(48));
        directionKey=Skin.tool(this,ScreenDirection.AUTO.icon,"화면 방향");
        head.addView(directionKey,dp(48),dp(48));
        updateDirectionButton(ScreenDirection.saved(this));
        directionKey.setOnClickListener(v->chooseDirection());
        ImageButton settings=Skin.tool(this,R.drawable.ic_settings,"촬영 설정");head.addView(settings,dp(48),dp(48));settings.setOnClickListener(v->settings());

        viewport=new FrameLayout(this);viewport.setBackgroundColor(Skin.DARK);
        viewport.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            updateFramePreference();queueReframe();
        });
        stage=new FrameLayout(this){
            @Override protected void onMeasure(int ws,int hs){
                int w=View.MeasureSpec.getSize(ws),h=View.MeasureSpec.getSize(hs);
                // Clip an aspect-correct surface. Touches, guides and saved-photo analysis
                // then all use the same full-frame coordinates, including at the crop edges.
                double scale=previewFraming.scale(w,h,aspectW,aspectH);
                int imageW=(int)Math.round(aspectW*scale),imageH=(int)Math.round(aspectH*scale);
                view.getLayoutParams().width=grid.getLayoutParams().width=imageW;
                view.getLayoutParams().height=grid.getLayoutParams().height=imageH;

                FrameLayout.LayoutParams controls=(FrameLayout.LayoutParams)stageControls.getLayoutParams();
                controls.topMargin=root.overlayTop;controls.bottomMargin=root.overlayBottom;controls.rightMargin=root.overlayRight;
                // Reserve the end of the options row even when the permission panel covers the preview.
                FrameLayout.LayoutParams stock=(FrameLayout.LayoutParams)stockCameraButton.getLayoutParams();
                int stockLimit=Math.max(dp(48),(w-root.overlayRight)*42/100);
                int labelWidth=(int)Math.ceil(stockCameraButton.getPaint().measureText(stockCameraButton.getText().toString()));
                stock.width=Math.min(stockLimit,Math.max(dp(48),labelWidth+dp(22)));
                stock.rightMargin=root.overlayRight+dp(9);stock.topMargin=root.overlayTop+dp(6);
                ((FrameLayout.LayoutParams)captureOptions.getLayoutParams()).rightMargin=stock.width+dp(5);

                int inset=root.filterOverlap;
                boolean shallow=h-root.overlayTop-root.overlayBottom-inset<dp(236) && w>=dp(190);
                FrameLayout.LayoutParams zoom=(FrameLayout.LayoutParams)zoomBar.getLayoutParams();
                zoom.rightMargin=dp(shallow?74:6);
                zoom.bottomMargin=inset+dp(shallow?9:53);
                ((FrameLayout.LayoutParams)heightBadge.getLayoutParams()).bottomMargin=inset+dp(9);
                ((FrameLayout.LayoutParams)coach.getLayoutParams()).bottomMargin=inset+dp(10);
                super.onMeasure(ws,hs);
            }
        };
        viewport.addView(stage,place(-1,-1,Gravity.CENTER));
        view=new TextureView(this);stage.addView(view,place(-1,-1,Gravity.CENTER));
        view.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(lens!=null)lens.geometry(r-l,b-t);});
        grid=new Grid(this);grid.thirds=getPreferences(0).getBoolean("grid",true);stage.addView(grid,place(-1,-1,Gravity.CENTER));updateGrid();
        updatePreviewDescription();
        ScaleGestureDetector pinch=new ScaleGestureDetector(this,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(ScaleGestureDetector gesture){
                if(lens!=null)changeZoom(lens.zoom*gesture.getScaleFactor(),true);
                return true;
            }
        });
        pinch.setQuickScaleEnabled(false);
        view.setOnTouchListener(new View.OnTouchListener(){
            boolean multiple;
            float downX,downY;
            public boolean onTouch(View v,MotionEvent e){
                pinch.onTouchEvent(e);
                if(e.getPointerCount()>1)multiple=true;
                if(e.getActionMasked()==MotionEvent.ACTION_DOWN){multiple=false;downX=e.getX();downY=e.getY();return true;}
                if(!multiple&&e.getActionMasked()==MotionEvent.ACTION_UP&&Math.hypot(e.getX()-downX,e.getY()-downY)<dp(16)
                        &&v.getWidth()>0&&v.getHeight()>0){
                    v.performClick();
                    if(browsingFilters())setFiltersOpen(false);
                    else selectSubject(e.getX()/v.getWidth(),e.getY()/v.getHeight());
                }
                return true;
            }
        });
        stageControls=new FrameLayout(this);stage.addView(stageControls,place(-1,-1,Gravity.TOP));
        countdown=label("",34,INK,true);
        countdown.setBackground(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,40));
        countdown.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        countdown.setOnClickListener(v->cancelCountdown());countdown.setVisibility(View.GONE);
        stageControls.addView(countdown,place(72,72,Gravity.CENTER));
        gridKey.setOnClickListener(v->chooseGrid());
        LinearLayout chips=line();captureOptions=chips;chips.setPadding(dp(9),0,dp(9),0);
        FrameLayout.LayoutParams chipParams=place(-1,48,Gravity.TOP);chipParams.topMargin=dp(6);stageControls.addView(chips,chipParams);
        look=pill(lookLabel(),13);Skin.iconText(look,R.drawable.ic_tone,INK,17);
        look.setBackground(new android.graphics.drawable.InsetDrawable(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,20),0,dp(5),0,dp(5)));
        pad(look,12,0);look.setSingleLine(true);look.setEllipsize(android.text.TextUtils.TruncateAt.END);chips.addView(look,-2,-1);
        look.setOnClickListener(v -> {
            if (!saving && !dialogOpen) setFiltersOpen(!browsingFilters());
        });
        look.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName(Button.class.getName());
                info.addAction(new android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction(
                        android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK, browsingFilters() ? "필터 접기" : "필터 열기"));
            }
        });
        look.setTooltipText("필터 열기");
        chips.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));
        auto=pill("",13);auto.setSingleLine(true);auto.setEllipsize(android.text.TextUtils.TruncateAt.END);
        chips.addView(auto,-2,-1);auto.setOnClickListener(v->{
            if(palmMode()){palmEnabled=false;getPreferences(0).edit().putBoolean("palmShutter",false).apply();cancelCountdown();updateAuto();}
            else setAutoShutter(!autoOn);
        });updateAuto();
        chips.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            int max=Math.max(1,(r-l-dp(24))/2);
            if(look.getMaxWidth()!=max){look.setMaxWidth(max);auto.setMaxWidth(max);}
        });
        zoomBar=new ZoomBar(this,ratio->changeZoom(ratio,true),()->changeZoom(1,false),"자동 줌");
        zoomBar.attach(stageControls,56,53);
        phoneAngle=pill("",12);phoneAngle.setTextColor(GREEN);phoneAngle.setBackground(shape(Skin.GLASS,0,13));phoneAngle.setVisibility(View.GONE);
        FrameLayout.LayoutParams ang=place(-2,28,Gravity.TOP|Gravity.END);ang.setMargins(0,dp(57),dp(61),0);stageControls.addView(phoneAngle,ang);
        targetBadge=label("주인공 해제  ×",12,INK,true);targetBadge.setBackground(Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,15));
        pad(targetBadge,10,0);targetBadge.setContentDescription("주인공 선택 해제");targetBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams targetParams=place(-2,48,Gravity.TOP|Gravity.START);
        targetParams.setMargins(dp(10),dp(55),0,0);stageControls.addView(targetBadge,targetParams);
        targetBadge.setOnClickListener(v->clearSubject());
        heightBadge=label("",11,INK,true);heightBadge.setBackground(shape(Skin.GLASS,0,16));heightBadge.setPadding(dp(8),0,dp(8),0);heightBadge.setCompoundDrawablePadding(dp(4));
        FrameLayout.LayoutParams heightParams=place(-2,30,Gravity.BOTTOM|Gravity.END);
        heightParams.setMargins(0,0,dp(9),dp(9));stageControls.addView(heightBadge,heightParams);
        coach=new MotionCoach(this);FrameLayout.LayoutParams coachParams=place(86,56,Gravity.BOTTOM|Gravity.START);
        coachParams.setMargins(dp(8),0,0,dp(10));stageControls.addView(coach,coachParams);

        permissionBox=new FrameLayout(this);permissionBox.setBackgroundColor(PANEL);
        welcomePhoto=new ImageView(this);welcomePhoto.setScaleType(ImageView.ScaleType.CENTER_CROP);
        welcomePhoto.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);permissionBox.addView(welcomePhoto,place(-1,-1,Gravity.CENTER));
        View shade=new View(this);shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x13000000,0x08000000,0xef101114}));
        permissionBox.addView(shade,place(-1,-1,Gravity.CENTER));
        LinearLayout permissionInfo=new LinearLayout(this);permissionInfo.setOrientation(LinearLayout.VERTICAL);permissionInfo.setGravity(Gravity.START);pad(permissionInfo,24,20);
        permissionBox.addView(permissionInfo,place(-1,-2,Gravity.BOTTOM));
        permissionBox.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)permissionInfo.getLayoutParams();
            if(p.bottomMargin!=root.overlayBottom||p.rightMargin!=root.overlayRight){
                p.bottomMargin=root.overlayBottom;p.rightMargin=root.overlayRight;permissionInfo.setLayoutParams(p);
            }
        });permissionText=label("",21,INK,true);permissionText.setGravity(Gravity.START);
        permissionInfo.addView(permissionText,-1,-2);
        permissionButton=pill("카메라 켜기",15);permissionButton.setTextColor(BG);Skin.iconText(permissionButton,R.drawable.ic_iris,BG,19);
        permissionButton.setBackground(Skin.button(this,GREEN,0,15));LinearLayout.LayoutParams actionP=new LinearLayout.LayoutParams(-2,dp(45));actionP.topMargin=dp(11);
        permissionInfo.addView(permissionButton,actionP);permissionButton.setOnClickListener(v->access(true));permissionBox.setVisibility(View.GONE);viewport.addView(permissionBox,place(-1,-1,Gravity.CENTER));

        String stockLabel="기본카메라";
        stockCameraButton=new Button(this);
        stockCameraButton.setText(stockLabel);stockCameraButton.setContentDescription(stockLabel);
        stockCameraButton.setTooltipText(stockLabel);stockCameraButton.setAllCaps(false);
        stockCameraButton.setTextColor(INK);stockCameraButton.setMinWidth(0);stockCameraButton.setMinHeight(0);
        stockCameraButton.setMaxLines(2);stockCameraButton.setIncludeFontPadding(false);
        stockCameraButton.setAutoSizeTextTypeUniformWithConfiguration(11,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        stockCameraButton.setGravity(Gravity.CENTER);pad(stockCameraButton,5,0);
        stockCameraButton.setBackground(new android.graphics.drawable.InsetDrawable(
                Skin.button(this,Skin.GLASS,Skin.GLASS_EDGE,20),0,dp(4),0,dp(4)));
        stockCameraButton.setOnClickListener(v->{if(nightShortcut)openStockPhoto();else openStockCamera();});
        stockCameraButton.setOnLongClickListener(v->{openStockPhoto();return true;});
        viewport.addView(stockCameraButton,place(146,48,Gravity.RIGHT|Gravity.TOP));

        filterRail=new FilterRail(this);
        filterRail.setVisibility(View.GONE);
        hint=label("카메라 준비 중",14,INK,true);hint.setGravity(Gravity.CENTER);hint.setMaxLines(2);
        hint.setAutoSizeTextTypeUniformWithConfiguration(12,15,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        hint.setTooltipText("상황별 촬영 팁");hint.setOnClickListener(v->openTips());
        hint.setBackground(new android.graphics.drawable.InsetDrawable(Skin.button(this,Skin.GLASS,0,18),0,dp(3),0,dp(3)));
        hint.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){
                boolean visible=s.length()>0;
                hint.setAlpha(visible?1f:0f);
                hint.setClickable(visible);
                hint.setImportantForAccessibility(visible?View.IMPORTANT_FOR_ACCESSIBILITY_YES:View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            }
            public void afterTextChanged(android.text.Editable s){}
        });
        hint.setPadding(dp(14),0,dp(14),0);
        CaptureLayout.ShutterBar bar=new CaptureLayout.ShutterBar(this);
        FrameLayout shutterWell=new FrameLayout(this);shutterWell.setBackground(shape(0x70000000,Skin.LIGHT,38));bar.addView(shutterWell,place(73,73,Gravity.CENTER));
        shutter=label("",14,INK,false);shutter.setBackground(Skin.shutter(this));
        shutterWell.addView(shutter,place(61,61,Gravity.CENTER));
        shutter.setContentDescription("사진 촬영, 길게 눌러 동영상 녹화");
        shutter.setOnClickListener(v->capture());
        shutter.setOnLongClickListener(v->{openVideo(true);return true;});
        View.OnTouchListener manualControlTouch=(v,event)->{
            switch(event.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    shutterHeld=true;resetBurst();cancelCountdown();break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    shutterHeld=false;break;
            }
            return false; // Leave the click or long press to the button.
        };
        shutter.setOnTouchListener(manualControlTouch);
        stockCameraButton.setOnTouchListener(manualControlTouch);
        FrameLayout previewButton=new FrameLayout(this);previewButton.setContentDescription(latest==null?"갤러리 열기":"최근 사진과 촬영 리뷰");previewButton.setTooltipText(previewButton.getContentDescription());
        previewButton.setFocusable(true);
        bar.addView(previewButton);
        gallery=label("",13,MUTE,true);gallery.setBackground(Skin.button(this,PANEL,Skin.LINE,13));previewButton.addView(gallery,place(-1,-1,Gravity.CENTER));
        ImageView galleryIcon=new ImageView(this);galleryIcon.setImageDrawable(Skin.icon(this,R.drawable.ic_gallery,INK,21));previewButton.addView(galleryIcon,place(21,21,Gravity.CENTER));
        thumbnail=new ImageView(this);thumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);thumbnail.setBackground(shape(PANEL,0,12));
        thumbnail.setClipToOutline(true);thumbnail.setVisibility(View.GONE);previewButton.addView(thumbnail,place(48,48,Gravity.CENTER));previewButton.setOnClickListener(v->BurstBrowser.openThumbnail(this));
        previewButton.setOnLongClickListener(v->{EditPicker.archive(this,0);return true;});
        burstBadge=label("연사",10,BG,true);burstBadge.setBackground(Skin.box(this,GREEN,0,6));
        burstBadge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);burstBadge.setVisibility(View.GONE);
        previewButton.addView(burstBadge,place(28,16,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL));
        flipKey=Skin.tool(this,R.drawable.ic_switch_camera,"전면 카메라로 전환");flipKey.setBackground(Skin.button(this,Skin.GLASS,0,26));
        bar.addView(flipKey);
        videoMode=new CameraModeSwitch(this,false,()->openVideo(false));
        videoMode.setOnTouchListener(manualControlTouch);bar.addView(videoMode);
        flipKey.setOnClickListener(v->switchLens());
        root.attach(head,viewport,filterRail,hint,bar);
        pad(identity,7,0);
        updateControls();
    }
    private void updateDirectionButton(ScreenDirection current) {
        String description = "화면 방향 · " + current.label;
        directionKey.setImageDrawable(Skin.icon(this,current.icon,current == ScreenDirection.AUTO ? INK : GREEN,22));
        directionKey.setContentDescription(description);
        directionKey.setTooltipText(description);
    }
    private void chooseDirection() {
        ScreenDirection current = ScreenDirection.saved(this);
        ScreenDirection[] choices = ScreenDirection.values();
        String[] labels = new String[choices.length];
        for (int i = 0; i < choices.length; i++) labels[i] = choices[i].label;
        AlertDialog.Builder orientation=new FocusMenu(this,"화면 방향")
                .setSingleChoiceItems(labels,current.ordinal(),(dialog,index)->{
                    dialog.dismiss();
                    ScreenDirection choice = choices[index];
                    updateDirectionButton(choice);
                    choice.select(this);
                }).setNegativeButton("닫기",null);
        orientation.setPositiveButton(PreviewFraming.MENU,(d,i)->main.post(()->
                sheet(PreviewFraming.picker(this,this::refreshPreviewFraming))));
        if(cover.offered() && lens!=null && !lens.front)orientation.setNeutralButton(
                cover.actionLabel(),(d,i)->main.post(cover::toggle));
        sheet(orientation);
    }
    private void setThirds(boolean on){
        grid.thirds=on;grid.invalidate();updateGrid();getPreferences(0).edit().putBoolean("grid",on).apply();
    }
    private void chooseGrid(){
        if(!hasReferenceGuides&&currentCouple<0&&currentPortrait<0&&currentLandscape<0){setThirds(!grid.thirds);return;}
        AlertDialog.Builder choices=new FocusMenu(this,"구도 표시")
                .setMultiChoiceItems(new String[]{"삼분할 격자","참고 구도 겹쳐보기"},
                        new boolean[]{grid.thirds,showReferenceGuide},(d,index,on)->{
                            if(index==0)setThirds(on);
                            else getPreferences(0).edit().putBoolean(ReferenceAlbum.OVERLAY,on).apply();
                        }).setPositiveButton("완료",null);
        if(pinnedGuide!=null)choices.setNeutralButton("구도 지정 해제",(d,w)->getPreferences(0).edit().remove(ReferenceAlbum.PIN).apply());
        sheet(choices);
    }
    private void refreshReferenceGuide(){
        if(grid==null)return;
        grid.coupleMode=showReferenceGuide?currentCouple:-1;
        grid.portraitMode=showReferenceGuide?currentPortrait:-1;
        grid.landscapeMode=showReferenceGuide?currentLandscape:-1;
        grid.invalidate();
        ReferenceLook candidate=pinnedGuide!=null?pinnedGuide:currentCouple<0&&currentPortrait<0&&currentLandscape<0&&locked<0&&!targetMode?matchedGuide:null;
        grid.guide(showReferenceGuide&&candidate!=null&&candidate.hasGuide()?candidate:null,
                lens!=null&&lens.front&&!mirrorSelfie);
    }
    void updateGrid(){
        gridKey.setSelected(grid.thirds);gridKey.setImageDrawable(Skin.icon(this,R.drawable.ic_grid,grid.thirds?GREEN:MUTE,21));
        String description=hasReferenceGuides||currentCouple>=0||currentPortrait>=0||currentLandscape>=0?"격자와 참고 구도 표시 설정":grid.thirds?"격자 끄기":"격자 켜기";
        gridKey.setContentDescription(description);gridKey.setTooltipText(description);
    }
    void changeZoom(float wanted,boolean manual){
        if(connected&&!saving&&lens.setZoom(wanted,manual)){
            resetBurst();last=null;refreshZoom();schedule(0);
        }
    }
    void refreshZoom(){
        if(zoomBar!=null&&lens!=null)zoomBar.show(lens.zoom,lens.zoomRange,lens.actualAperture);
    }
    private boolean canSwitchCameraApp(){
        return resumed && !openingCamera && !dialogOpen && !saving && lens!=null && !lens.pending
                && lastExposureOwner==null;
    }
    private boolean canOpenVideo(){
        return canSwitchCameraApp() && checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;
    }
    private void updateNightShortcut(Vision.Result frame,long now){
        if(!live()||!canSwitchCameraApp()||browsingFilters()){
            clearNightShortcut();
            return;
        }
        // Keep the action the photographer touched until the tap is released.
        if(stockCameraButton.isPressed())return;
        if(!nightSuggestion.update(frame.light,captureShake(),frame.frameTime,now)){
            showNightShortcut(false);
            return;
        }
        if(systemPhotoAvailable==null){
            Intent request=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
            systemPhotoAvailable=request.resolveActivity(getPackageManager())!=null;
        }
        showNightShortcut(systemPhotoAvailable);
        if(nightShortcut){
            main.removeCallbacks(expireNightShortcut);
            main.postDelayed(expireNightShortcut,NightCameraSuggestion.STALE_MS-(now-frame.frameTime));
        }
    }
    private void showNightShortcut(boolean show){
        if(nightShortcut==show)return;
        nightShortcut=show;
        String label=show?"기본카메라로 찍기":"기본카메라";
        stockCameraButton.setText(label);
        stockCameraButton.setContentDescription(show?"야간 촬영 · 기본카메라로 찍고 돌아오기":label);
        stockCameraButton.setTooltipText(show?"어둡고 흔들릴 때 기본카메라로 한 장 촬영":label);
    }
    private void expireNightSuggestion(){
        if(stockCameraButton.isPressed()&&live())main.postDelayed(expireNightShortcut,100);
        else clearNightShortcut();
    }
    private void clearNightShortcut(){
        main.removeCallbacks(expireNightShortcut);
        nightSuggestion.clear();
        showNightShortcut(false);
    }
    private void openStockCamera(){
        if(!canSwitchCameraApp())return;
        openingCamera=true;resetBurst();cancelCountdown();updateControls();
        if(!StockCamera.open(this)) {
            openingCamera=false;updateControls();schedule(0);
            Toast.makeText(this,"기본카메라를 열 수 없어요",Toast.LENGTH_SHORT).show();
        }
    }
    private void openStockPhoto(){
        if(!canSwitchCameraApp())return;
        openingCamera=true;resetBurst();cancelCountdown();updateControls();
        try{
            if(StockPhoto.launch(this))return;
            Toast.makeText(this,"이전 촬영을 마친 뒤 다시 시도해 주세요",Toast.LENGTH_SHORT).show();
        }catch(SecurityException denied){
            Toast.makeText(this,"한 장 촬영에는 카메라 권한이 필요해요",Toast.LENGTH_LONG).show();
        }catch(java.io.IOException|RuntimeException unavailable){
            android.util.Log.w("OjjudaFocus","Cannot open camera photo request",unavailable);
            Toast.makeText(this,"기본카메라로 한 장 촬영을 열 수 없어요",Toast.LENGTH_LONG).show();
        }
        openingCamera=false;updateControls();schedule(0);
    }

    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=StockPhoto.REQUEST||!StockPhoto.awaiting(this))return;
        // Only the private file supplied in EXTRA_OUTPUT belongs to this request.
        boolean ready=StockPhoto.returned(this,result==RESULT_OK);
        if(ready)finishStockPhoto();
        else if(result==RESULT_OK)Toast.makeText(this,"기본카메라에서 사진 파일을 받지 못했어요",Toast.LENGTH_LONG).show();
    }

    private void finishStockPhoto(){
        String id=StockPhoto.claim(this);
        if(id==null)return;
        Shot s=new Shot();s.personalRetouch=PersonalRetouch.snapshot(getPreferences(0));s.captureId=id;s.id=-1;s.epoch=epoch;s.sequence=++sequence;
        s.startedAt=SystemClock.elapsedRealtime();s.chooseEdits=getPreferences(0).getBoolean("chooseEdits",false);
        s.proportions=getPreferences(0).getBoolean("naturalProportions",true);
        pendingWrites++;
        writer.execute(()->{
            boolean release=true;
            try{
                java.io.File file=StockPhoto.file(this,id);
                try(java.io.InputStream header=new java.io.FileInputStream(file)){
                    if(header.read()!=255||header.read()!=216)throw new java.io.IOException("Missing camera JPEG");
                }
                release=false;
                s.sourceUri=Photo.publishStockOriginal(this,file,id);
                release=true;
                recordLatest(s,s.sourceUri,null,s.startedAt);
                byte[] jpeg=java.nio.file.Files.readAllBytes(file.toPath());
                saveShot(jpeg,0,s,s.startedAt);
            }catch(Exception|OutOfMemoryError failure){
                android.util.Log.w("OjjudaFocus","Read camera result",failure);
                String message=s.sourceUri!=null?"원본은 저장했지만 보정을 마치지 못했어요"
                        :release?"기본카메라 사진을 읽을 수 없어요":"원본을 저장할 공간이 부족하거나 갤러리를 열 수 없어요. 다음에 다시 시도해요";
                main.post(()->{pendingWrites--;if(!destroying){
                    if(s.sourceUri!=null)refreshLatestPhoto();
                    Toast.makeText(this,message,Toast.LENGTH_LONG).show();updateControls();
                }});
            }finally{if(release)StockPhoto.clear(this,id);else StockPhoto.retryLater(id);}
        });
    }
    private void openVideo(boolean recordNow){
        if(!canOpenVideo() || (recordNow && !connected))return;
        openingCamera=true;
        resetBurst();
        Intent intent=new Intent(this,VideoActivity.class)
                .putExtra("front",lens.front).putExtra("zoom",lens.zoom)
                .putExtra("cameraId",lens.camera==null?null:lens.camera.getId())
                .putExtra(VideoActivity.RECORD_ON_OPEN,recordNow);
        try{startActivity(intent);}
        catch(android.content.ActivityNotFoundException unavailable){
            openingCamera=false;
            Toast.makeText(this,"동영상 카메라를 열 수 없어요",Toast.LENGTH_SHORT).show();
            schedule(0);
        }
    }
    void updateControls(){
        refreshZoom();
        if(stockCameraButton!=null){
            boolean available=canSwitchCameraApp();
            stockCameraButton.setEnabled(available);
            stockCameraButton.setAlpha(available?1f:.6f);
        }
        if(videoMode!=null){
            boolean available=canOpenVideo();
            videoMode.setEnabled(available);
            videoMode.setAlpha(available?1f:.6f);
        }
if(flipKey!=null){
        boolean canSwitch=lens!=null&&lens.hasFront&&lens.hasBack&&!saving&&!lens.opening&&(connected||permissionBox.getVisibility()==View.VISIBLE);
        flipKey.setVisibility(lens!=null&&(lens.hasFront^lens.hasBack)?View.GONE:View.VISIBLE);
        flipKey.setEnabled(canSwitch);flipKey.setAlpha(canSwitch?1:.42f);
        String text=lens!=null&&lens.front?"후면 카메라로 전환":"전면 카메라로 전환";flipKey.setContentDescription(text);flipKey.setTooltipText(text);
    }if(shutter!=null){boolean available=connected&&lens!=null&&lens.captureAvailable()&&!saving&&pendingWrites<budget.writes(false);shutter.setEnabled(available);shutter.setAlpha(available?1:.44f);}}
    private String shutterPreference(){return filterCapture()?"filterAutoShutter":"autoShutter";}
    private boolean loadAutoShutter(){return getPreferences(0).getBoolean(shutterPreference(),!filterCapture());}
    void setAutoShutter(boolean enabled){
        if(enabled&&!autoOn)firstAutoPending=true;
        autoOn=enabled;resetBurst();
        getPreferences(0).edit().putBoolean(shutterPreference(),autoOn).apply();
        updateAuto();schedule(0);
    }
    void updateAuto(){
        auto.setText(palmMode()?"손바닥 · 3초":autoOn?"자동 촬영":"직접 촬영");auto.setContentDescription(palmMode()?"손바닥 셔터 설정":autoOn?"자동 촬영 켜짐, 눌러서 끄기":"자동 촬영 꺼짐, 눌러서 켜기");auto.setTooltipText("구도·초점·밝기가 안정되면 첫 장을 바로 찍어요. 연사는 최소 0.5초 간격이에요.");if(palmMode())auto.setTooltipText("손바닥을 펴면 3초 후 촬영 · 눌러서 연사 모드로 복귀");
        int tint=autoOn?GREEN:INK;
        auto.setTextColor(tint);Skin.iconText(auto,R.drawable.ic_timer,tint,17);auto.setSelected(autoOn);
        auto.setBackground(new android.graphics.drawable.InsetDrawable(Skin.button(this,Skin.GLASS,0,24),0,dp(5),0,dp(5)));pad(auto,12,0);
    }
    void showThumb(Bitmap m){
        thumbnail.setImageBitmap(m);thumbnail.setVisibility(View.VISIBLE);
        boolean burst=getPreferences(0).getString("latestBurst",null)!=null;
        burstBadge.setVisibility(burst?View.VISIBLE:View.GONE);
        View button=(View)thumbnail.getParent();
        button.setContentDescription(burst?"연사 베스트컷과 전체 사진":"최근 사진과 촬영 리뷰");
        button.setTooltipText(burst?"연사 베스트컷":"촬영 리뷰");
    }
    void openLatest(){
        if(!resumed||isFinishing()||isDestroyed()||(activeSheet!=null&&activeSheet.isShowing()))return;
        if(latest==null){FocusGalleryActivity.open(this);return;}
        Uri uri=latest;
        reviewRequestedFor=uri;
        EditDraft draft=EditDraft.from(this,uri);
        if(draft!=null){EditPicker.open(this,draft);return;}
        if(reviewPreview==null){
            if(uri.equals(loadingReview))return;
            loadingReview=uri;
            long requestId=++reviewLoadId;
            writer.execute(()->{
                Bitmap decoded=null;
                try{decoded=Photo.readReview(this,uri);}catch(Exception|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Decode saved review",e);}
                final Bitmap photo=decoded;
                main.post(()->{
                    boolean current=requestId==reviewLoadId&&uri.equals(loadingReview);
                    if(current)loadingReview=null;
                    if(!current||!captureWindowVisible()||!uri.equals(latest)){
                        if(photo!=null)photo.recycle();
                        return;
                    }
                    if(photo==null){
                        sheet(new FocusMenu(this,"촬영한 사진").setMessage("사진을 크게 보려면 갤러리를 열어 주세요.")
                                .setNeutralButton("갤러리",(dialog,index)->openGallery(uri)).setPositiveButton("카메라로 돌아가기",null));return;
                    }
                    reviewPreview=photo;openLatest();
                });
            });
            return;
        }
        showStoredReview(uri,reviewPreview,reviewOriginal,recentReview,reviewLook);
    }
    void openStoredReview(Uri uri){
        EditDraft draft=EditDraft.from(this,uri);
        if(draft!=null && resumed && !isDestroyed()){reviewRequestedFor=latest;EditPicker.open(this,draft);return;}
        if(uri.equals(latest)){openLatest();return;}
        if(!resumed||isFinishing()||isDestroyed()||dialogOpen)return;
        reviewRequestedFor=latest;
        loadingReview=uri;long requestId=++reviewLoadId;
        writer.execute(()->{
            Bitmap read=null;
            try{read=Photo.readReview(this,uri);}catch(Exception|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Read burst photo",e);}
            final Bitmap image=read;
            main.post(()->{
                boolean current=requestId==reviewLoadId&&uri.equals(loadingReview);
                if(current)loadingReview=null;
                if(!current||!captureWindowVisible()){
                    if(image!=null)image.recycle();return;
                }
                if(image==null){Toast.makeText(this,"사진을 열 수 없어요",Toast.LENGTH_SHORT).show();return;}
                showStoredReview(uri,image,null,null,null);
            });
        });
    }
    private void showStoredReview(Uri uri,Bitmap finished,Bitmap original,CaptureReview feedback,String look){
        ScrollView scroll=new ScrollView(this);
        LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);pad(content,20,8);scroll.addView(content);
        content.addView(new ReviewPanel(this,uri,finished,original,()->openGallery(uri)),-1,-2);
        LinearLayout editsRow=line();
        content.addView(editsRow,-1,dp(48));
        TextView automatic=pill("자동 편집",14);
        automatic.setTextColor(Skin.STUDIO_ON_ACCENT);
        automatic.setBackground(Skin.button(this,Skin.STUDIO_ACCENT,0,14));
        editsRow.addView(automatic,new LinearLayout.LayoutParams(0,-1,1));
        automatic.setOnClickListener(v->startActivity(new Intent(this,FocusAiEditorActivity.class)
                .setData(uri).putExtra("tool","suggest")));
        TextView detail=pill("얼굴·체형 상세보정",14);
        LinearLayout.LayoutParams detailParams=new LinearLayout.LayoutParams(0,-1,1);
        detailParams.setMarginStart(dp(8));editsRow.addView(detail,detailParams);
        detail.setOnClickListener(v->DetailEditActivity.open(this,uri));
        String draftUri=uri.toString().equals(getPreferences(0).getString("latest",null))
                ?getPreferences(0).getString("latestEditDraft",null):null;
        EditDraft draft=draftUri==null?null:EditDraft.from(this,Uri.parse(draftUri));
        if(draft!=null&&draft.finished.isFile()){
            TextView edits=pill("추가 편집 보기",14);
            content.addView(edits,-1,dp(48));edits.setOnClickListener(v->EditPicker.open(this,draft));
        }
        BurstBrowser.addHistory(this,content);
        reviewLine(content,look,MUTE,12,false);
        if(feedback!=null){
            reviewLine(content,"다음 한 컷",GREEN,13,true);reviewLine(content,feedback.next,INK,16,false);
            reviewLine(content,"빛과 색감",GREEN,13,true);reviewLine(content,feedback.light,INK,16,false);
        }
        if(feedback!=null&&feedback.liftShadows){
            refineButton=pill("",14);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(44));lp.topMargin=dp(12);
            content.addView(refineButton,lp);setRefineButton(uri);
            refineButton.setOnClickListener(v->refine(uri));
        }else refineButton=null;
        sheet(new FocusMenu(this,"촬영 리뷰").setView(scroll)
                .setNeutralButton("갤러리",(dialog,index)->openGallery(uri)).setPositiveButton("카메라로 돌아가기",null));
    }
    private Uri savedCopy(Uri original){
        if(!original.toString().equals(getPreferences(0).getString("copyFor",null)))return null;
        String copy=getPreferences(0).getString("copyUri",null);return copy==null?null:Uri.parse(copy);
    }
    private void setRefineButton(Uri original){
        if(refineButton==null||!original.equals(latest))return;
        boolean busy=original.equals(refining);refineButton.setEnabled(!busy);
        refineButton.setText(busy?"보정본 저장 중":savedCopy(original)!=null?"보정본 열기":"그림자를 살린 복사본 저장");
    }
    private void refine(Uri original){
        Uri saved=savedCopy(original);if(saved!=null){openGallery(saved);return;}
        if(refining!=null)return;
        refining=original;setRefineButton(original);
        writer.execute(()->{
            boolean success=false;
            try{Uri copy=Photo.saveShadowCopy(this,original);
                getPreferences(0).edit().putString("copyFor",original.toString()).putString("copyUri",copy.toString()).apply();success=true;
            }catch(Exception|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Shadow copy",e);}
            final boolean completed=success;
            main.post(()->{refining=null;if(isDestroyed())return;
                setRefineButton(original);
                if(resumed)Toast.makeText(this,completed?"보정본을 따로 저장했어요":"보정본을 저장할 수 없어요",Toast.LENGTH_SHORT).show();
            });
        });
    }
    private void reviewLine(LinearLayout parent,String value,int color,int size,boolean title){
        if(value==null||value.isEmpty())return;
        TextView t=label(value,size,color,title);t.setGravity(Gravity.START);t.setPadding(0,dp(title?16:6),0,0);t.setLineSpacing(dp(2),1);parent.addView(t,-1,-2);
    }
    void draftRemoved(Uri uri,Uri next){
        if(!uri.equals(latest))return;
        latest=null;reviewPreview=reviewOriginal=null;recentReview=null;
        getPreferences(0).edit().remove("latest").remove("latestBurst").remove("reviewFor").apply();
        thumbnail.setImageDrawable(null);thumbnail.setVisibility(View.GONE);burstBadge.setVisibility(View.GONE);
        if(next!=null){
            latest=next;getPreferences(0).edit().putString("latest",next.toString()).apply();
            loadLatestThumbnail(next);
        }
    }
    void openGallery(Uri uri){
        EditDraft draft=EditDraft.from(this,uri);
        if(draft!=null){EditPicker.open(this,draft);return;}
        try{startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"image/jpeg").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));}catch(Exception e){Toast.makeText(this,"갤러리에서 최근 사진을 확인해 주세요",Toast.LENGTH_SHORT).show();}
    }
    private AlertDialog activeSheet;
    AlertDialog replaceReviewSheet(AlertDialog.Builder builder){
        AlertDialog previous=activeSheet;
        sheet(builder);
        if(previous!=null)previous.dismiss();
        return activeSheet;
    }
    void sheet(AlertDialog.Builder b){
        clearNightShortcut();
        setFiltersOpen(false);
        loadingReview=null;
        dialogOpen=true;resetBurst();syncCameraWork();AlertDialog d=b.create();activeSheet=d;
        d.setOnDismissListener(x->{
            if(activeSheet!=d)return;
            activeSheet=null;dialogOpen=false;resetBurst();if(!connected&&captureWindowActive)access(false);syncCameraWork();
        });
        Skin.bottomDialog(this,d);
    }
    String modeName(int id){return id==Holiday.MODE?Holiday.NAME:lens.front?"포즈 · "+Selfie.name(id):Food.mode(id)?Food.name(id):id<0?"자동 구도":Guide.NAMES[id];}
    void selectMode(int id){
        phoneAngle.setVisibility(View.GONE);
        epoch++;clearAnalysis();locked=id;refreshReferenceGuide();if(lens.front)selfieLock=id;else rearLock=id;
        recentId=-2;resetBurst();mode.setText(modeName(id));cueCandidate=heldCue=activeTip=null;schedule(0);
    }
    void modes(){
        if(lens.front){
            PoseChoices choices=new PoseChoices(this,locked,(last!=null&&last.group!=null)||Selfie.groupPose(locked));
            sheet(new FocusMenu(this,"셀카 포즈").setAdapter(choices,(dialog,index)->{
                selectMode(choices.getItem(index).id);dialog.dismiss();
            }).setPositiveButton("기본카메라 한 장 보정",(dialog,index)->main.post(this::openStockPhoto)).setNeutralButton("셀카 팁",(dialog,which)->openTips()));
            return;
        }
        String[] categories={"자동 추천","인물·풍경 구도","음식 구도",Holiday.NAME};
        int active=locked==Holiday.MODE?3:Food.mode(locked)?2:locked<0?0:1;
        sheet(new FocusMenu(this,"촬영 구도").setSingleChoiceItems(categories,active,(dialog,index)->{
            dialog.dismiss();
            if(index==1)main.post(()->compositionChoices(false));
            else if(index==2)main.post(()->compositionChoices(true));
            else selectMode(index==3?Holiday.MODE:-1);
        }).setPositiveButton("기본카메라 한 장 보정",(dialog,index)->main.post(this::openStockPhoto)));
    }
    private void compositionChoices(boolean food){
        String[] choices=food?Food.MODES:Guide.NAMES;
        int choice=food?locked-Food.AUTO:locked;
        int checked=choice>=0&&choice<choices.length?choice:-1;
        AlertDialog.Builder picker=new FocusMenu(this,food?"음식 구도":"인물·풍경 구도")
                .setSingleChoiceItems(choices,checked,(dialog,index)->{
                    selectMode(food?Food.AUTO+index:index);dialog.dismiss();
                }).setNegativeButton("다른 구도",(dialog,index)->main.post(this::modes));
        if(food)picker.setNeutralButton("음식 유형",(dialog,index)->main.post(this::foodTypes));
        sheet(picker);
    }
    void foodTypes(){
        CharSequence[] types=new CharSequence[Food.FAMILIES.length+1];types[0]="음식 자동 추천";
        for(int i=0;i<Food.FAMILIES.length;i++){
            Food.Family f=Food.FAMILIES[i];
            android.text.SpannableString label=new android.text.SpannableString(f.name+"\n"+f.examples);
            label.setSpan(new android.text.style.RelativeSizeSpan(.78f),f.name.length()+1,label.length(),0);
            types[i+1]=label;
        }
        int checked=Food.family(locked)!=null?1+locked-Food.STEW:locked==Food.AUTO?0:-1;
        sheet(new FocusMenu(this,"음식 유형").setSingleChoiceItems(types,checked,(d,i)->{
            selectMode(i==0?Food.AUTO:Food.FAMILIES[i-1].id);d.dismiss();
        }));
    }
    void switchLens(){
        if(saving||lens.opening||!lens.hasBack||!lens.hasFront)return;
        if(lens.front)selfieLock=locked;else rearLock=locked;
        connected=false;epoch++;syncCameraWork();lens.close();clearAnalysis();
        cover.close();filterRail.clearFrame();lens.manualZoom=false;lens.front=!lens.front;updateAuto();locked=lens.front?selfieLock:rearLock;
        getPreferences(0).edit().putBoolean("front",lens.front).apply();
        mode.setText(modeName(locked));zoomBar.show(1,ZoomRange.FIXED,0);hint.setText("카메라 전환 중");
        updateControls();access(false);
    }
    private void updatePreviewDescription(){
        if(view!=null)view.setContentDescription(filterCapture()?"카메라 미리보기 · 터치해 초점 맞추기":"카메라 미리보기 · 얼굴이나 상반신을 터치해 주인공 선택");
    }
    private boolean browsingFilters() {
        return filterRail != null && filterRail.getVisibility() == View.VISIBLE;
    }

    private void setFiltersOpen(boolean open) {
        if (open == browsingFilters()) return;
        filterRail.setVisibility(open ? View.VISIBLE : View.GONE);
        look.setSelected(open);
        look.setTooltipText(open ? "필터 접기" : "필터 열기");
        resetBurst();
        if (open) { clearNightShortcut(); cancelCountdown(); }
        else filterRail.clearFrame();
        if (open && android.os.Build.VERSION.SDK_INT >= 33) {
            unregisterFilterBack = FilterBack.register(this);
        } else if (unregisterFilterBack != null) {
            unregisterFilterBack.run();
            unregisterFilterBack = null;
        }
    }

    @android.annotation.TargetApi(33)
    private static final class FilterBack {
        static Runnable register(MainActivity camera) {
            android.window.OnBackInvokedDispatcher dispatcher = camera.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback dismiss = () -> camera.setFiltersOpen(false);
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, dismiss);
            return () -> dispatcher.unregisterOnBackInvokedCallback(dismiss);
        }
    }

    @Override public void onBackPressed() {
        if (browsingFilters()) setFiltersOpen(false);
        else super.onBackPressed();
    }
    void chooseLook(int next){
        if(saving||next!=0&&!CameraFilter.MANUAL.contains(CameraFilter.fromKey(next)))return;
        setFiltersOpen(false);
        if(next==style){
            if(activeSheet!=null)activeSheet.dismiss();
            return;
        }
        boolean switchMode=filterCapture()!=(CameraFilter.fromKey(next)!=null);
        style=next;getPreferences(0).edit().putInt("look",style).apply();
        if(switchMode){
            autoOn=loadAutoShutter();updateAuto();epoch++;
            lens.setFilterCapture(filterCapture());updatePreviewDescription();resetBurst();cancelCountdown();
            sceneFilters.reset();
            if(slowScene!=null){slowScene=null;changedText(mode,modeName(locked));}
        }
        shownTone=-1;changedText(look,lookLabel());
        filterRail.select(style);tone();
        if(activeSheet!=null)activeSheet.dismiss();
        schedule(0);
    }
    void openTips(){startActivity(tipsIntent());}
    private Intent tipsIntent(){
        boolean food=!lens.front&&(Food.mode(locked)||last!=null&&last.food!=null);
        Intent i=new Intent(this,TipsActivity.class);i.putExtra("selfie",lens.front);i.putExtra("scene",food?-1:last!=null&&last.p.person?last.advice.id:locked);
        i.putExtra("subject",food?0:last==null?-1:last.subject);i.putExtra("key",activeTip);return i;
    }
    void settings(){
        Intent intent=new Intent(this,FocusSettingsActivity.class);
        intent.putExtra("preferences",getLocalClassName());
        intent.putExtra("front",lens.front);
        intent.putExtra("tips",tipsIntent());
        startActivity(intent);
    }
    private void readCaptureOptions(){
        android.content.SharedPreferences p=getPreferences(0);
        sceneFilters.reset();albumRevision++;references.reset();references.entries=java.util.Collections.emptyList();
        defaultLooks.reset();defaultLooks.entries=java.util.Collections.emptyList();
        framingReferences.reset();framingReferences.entries=new ArrayList<>();
        legacyReference=null;groupReferences=false;pinnedGuide=null;hasReferenceGuides=false;
        showReferenceGuide=p.getBoolean(ReferenceAlbum.OVERLAY,true);
        long pin=p.getLong(ReferenceAlbum.PIN,-1);
        boolean autoReference=p.getBoolean(ReferenceAlbum.AUTO,true);
        communityLook=null;currentCouple=currentPortrait=currentLandscape=-1;
        communityLooks=autoReference?CommunityLearning.cached(p,System.currentTimeMillis()):java.util.Collections.emptyList();
        for(ReferenceLook candidate:communityLooks)if(candidate.hasGuide())hasReferenceGuides=true;
        if(autoReference||pin>=0){
            try{
                List<ReferenceAlbum.Entry> saved=ReferenceAlbum.get(this).entries();
                if(autoReference)references.entries=saved;
                for(ReferenceAlbum.Entry entry:saved){
                    if(autoReference&&entry.look.hasGuide())framingReferences.entries.add(entry);
                    if(entry.id==pin)pinnedGuide=entry.look;
                    if(autoReference&&entry.people==2)groupReferences=true;
                    if((autoReference||entry.id==pin)&&entry.look.hasGuide())hasReferenceGuides=true;
                }
            }catch(android.database.sqlite.SQLiteException e){android.util.Log.w("OjjudaFocus","Reference album unavailable",e);}
            if(autoReference&&references.entries.isEmpty())legacyReference=ReferenceLook.parse(p.getString(ReferenceLook.KEY,null));
            if(legacyReference!=null&&legacyReference.hasGuide())hasReferenceGuides=true;
            if(autoReference&&(legacyReference==null||!legacyReference.hasGuide())){
                defaultLooks.entries=DefaultLooks.load(getAssets());
                if(!defaultLooks.entries.isEmpty()){hasReferenceGuides=true;groupReferences=true;}
            }
        }
        reference=style==0?legacyReference:null;matchedGuide=legacyReference;updatePreviewDescription();
        shownTone=-1;if(look!=null)changedText(look,lookLabel());
        blur=p.getBoolean("blur",true);fieldTips=p.getBoolean("fieldTips",true);
        allowWidePhoto=p.getBoolean("wideLandscapePhoto",true);
        naturalProportions=p.getBoolean("naturalProportions",true);
        mirrorSelfie=p.getBoolean("mirrorSelfie",true);autoReview=p.getBoolean("autoReview",false);
        refreshReferenceGuide();if(grid!=null)updateGrid();
    }
    void tone(){
        Guide.Light l=last==null?null:last.light;int id=last==null?-1:last.advice.id,key=Photo.toneKey(style,l,id,lens.front&&last!=null&&last.group==null&&last.p.person);
        boolean match=style==0&&reference!=null&&last!=null&&last.referenceStats!=null;
        long adjustment=match?reference.adjustment(last.referenceStats,last.p.person||last.group!=null||last.tracking):Long.MIN_VALUE;
        SceneFilter selected=style==0&&reference==null?sceneFilters.active:null;
        SceneMeter.Reading meter=style==0 && reference==null && key!=Holiday.TONE && id!=14
                && selected!=SceneFilter.NIGHT && l!=null && !l.fireworkSky && l.meter!=null?l.meter.forScene(l,id):null;
        int meterKey=meter==null?-1:meter.key();
        if(key==shownTone&&adjustment==shownReference&&selected==displayedScene&&meterKey==displayedMeter)return;
        displayedMeter=meterKey;
        displayedScene=selected;
        shownTone=key;shownReference=adjustment;
        ColorMatrixColorFilter color=selected!=null?selected.color():match?Photo.referenceFilter(style,key,reference.filter(adjustment)):Photo.color(key);
        tonePaint.setColorFilter(meter==null?color:meter.apply(color));
        view.setLayerPaint(tonePaint);
        filterRail.automatic.photo.setColorFilter(style==0?tonePaint.getColorFilter():null);
    }
    void panel(String msg,String action){
        setFiltersOpen(false);
        if(welcomePhoto.getDrawable()==null)welcomePhoto.setImageResource(R.drawable.welcome_frame);
        filterRail.clearFrame();permissionText.setText(msg);permissionButton.setText(action);permissionBox.setVisibility(View.VISIBLE);
    }
    static void changedText(TextView v,String t){if(!android.text.TextUtils.equals(v.getText(),t))v.setText(t);}
    private static final String CAMERA_DENIALS="cameraPermissionDenials";
    void access(boolean deliberate){
        updateControls();
        SharedPreferences prefs=getPreferences(0);
        boolean requested=prefs.getBoolean("cameraPermissionRequested",false);
        if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED){
            if(!requested||prefs.contains(CAMERA_DENIALS))
                prefs.edit().putBoolean("cameraPermissionRequested",true).remove(CAMERA_DENIALS).apply();
            permissionBox.setVisibility(View.GONE);
            if(captureWindowVisible()&&lastExposureOwner==null&&view.isAvailable()){updateFramePreference();lens.open();}
            return;
        }
        if(connected||lens.opening){
            epoch++;connected=false;clearAnalysis();leaveCamera();syncCameraWork();
        }
        boolean canAskAgain=shouldShowRequestPermissionRationale(Manifest.permission.CAMERA);
        boolean needsSettings=prefs.getInt(CAMERA_DENIALS,0)>=2&&!canAskAgain;
        panel(needsSettings?"설정에서 카메라 권한을 허용해 주세요":"촬영하려면 카메라 권한이 필요해요",
                needsSettings?"권한 설정 열기":"카메라 켜기");
        if(!resumed||cameraPermissionPending)return;
        if(!deliberate&&(requested||canAskAgain))return;
        if(deliberate&&needsSettings){
            // Settings may switch the permission back to "Ask every time".
            prefs.edit().putInt(CAMERA_DENIALS,1).apply();
            try{
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.fromParts("package",getPackageName(),null)));
                return;
            }catch(ActivityNotFoundException|SecurityException unavailable){
                android.util.Log.w("OjjudaFocus","Cannot open camera permission settings",unavailable);
            }
        }
        cameraPermissionPending=true;
        prefs.edit().putBoolean("cameraPermissionRequested",true).apply();
        requestPermissions(new String[]{Manifest.permission.CAMERA},41);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==41){
            cameraPermissionPending=false;
            // A dismissed dialog can return an empty result or a denial without rationale.
            // Give the user a retry before offering Settings, even after an earlier grant expired.
            if(permissions.length==1&&Manifest.permission.CAMERA.equals(permissions[0])&&results.length==1
                    &&results[0]==PackageManager.PERMISSION_DENIED){
                SharedPreferences prefs=getPreferences(0);
                prefs.edit().putInt(CAMERA_DENIALS,Math.min(2,prefs.getInt(CAMERA_DENIALS,0)+1)).apply();
            }
            access(false);
        }
    }
    public void aspect(int w,int h){
        if(w<=0||h<=0||aspectW==w&&aspectH==h)return;
        aspectW=w;aspectH=h;stage.requestLayout();
    }
    private final android.hardware.display.DisplayManager.DisplayListener displayChanges=new android.hardware.display.DisplayManager.DisplayListener(){
        public void onDisplayAdded(int id){}
        public void onDisplayRemoved(int id){}
        public void onDisplayChanged(int id){
            if(resumed&&root.getDisplay()!=null&&root.getDisplay().getDisplayId()==id){
                refreshCaptureVisibility();refreshOrientation();
            }
        }
    };
    private void updateStatusBar(Configuration config) {
        int fullscreen=WindowManager.LayoutParams.FLAG_FULLSCREEN;
        if(config.orientation==Configuration.ORIENTATION_LANDSCAPE && !isInMultiWindowMode()){
            getWindow().addFlags(fullscreen);
        }else{
            getWindow().clearFlags(fullscreen);
        }
    }
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        updateStatusBar(config);
        if(lens==null)return;
        refreshOrientation();
        root.requestLayout();
    }
    private void refreshOrientation(){
        int next=getWindowManager().getDefaultDisplay().getRotation();
        if(next!=displayTurn){
            if(displayTurn!=-1){
                // Results from before the turn use different screen coordinates.
                rotationRevision++;
                clearAnalysis();
                lastFrame=frameSerial;
                lastSensorAt=0;roll=0;
                filterRail.clearFrame();
            }
            displayTurn=next;
        }
        if(lens.preview==null){
            boolean wide=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;
            aspect(wide?4:3,wide?3:4);
        }else lens.geometry(view.getWidth(),view.getHeight());
    }
    @Override protected void onStart(){
        super.onStart();
        screenOff=!power.isInteractive();
        IntentFilter filter=new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(screenChanges,filter);
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        cameraWindowFocused=focused;
        refreshCaptureVisibility();
    }
    @Override public void onTopResumedActivityChanged(boolean top){
        super.onTopResumedActivityChanged(top);
        topResumed=top;
        refreshCaptureVisibility();
    }
    private boolean windowCanShowCamera(){
        if(!resumed||destroying||isFinishing()||!cameraWindowFocused||!topResumed||screenOff
                ||root==null||!root.isShown()||root.getWindowVisibility()!=View.VISIBLE)return false;
        Display display=root.getDisplay();
        return display!=null&&display.getState()==Display.STATE_ON&&power.isInteractive()
                &&!keyguard.isKeyguardLocked();
    }
    @Override public boolean captureWindowVisible(){
        // Read the physical display again at the shutter boundary; broadcasts can be queued.
        return captureWindowActive&&!dialogOpen&&!openingCamera&&windowCanShowCamera();
    }
    private void refreshCaptureVisibility(){
        if(!resumed||destroying||lens==null)return;
        boolean visible=windowCanShowCamera();
        if(visible==captureWindowActive)return;
        captureWindowActive=visible;
        if(!visible){
            epoch++;connected=false;loadingReview=null;
            main.removeCallbacks(reframeCamera);
            if(pendingReview!=null){main.removeCallbacks(pendingReview);pendingReview=null;}
            clearAnalysis();
            leaveCamera();
        }else{
            // The last TextureView buffer may still show the scene from before we left.
            lastFrame=frameSerial;
            access(false);
        }
        syncCameraWork();
    }
    protected void onResume(){
        openingCamera=false;shutterHeld=false;systemPhotoAvailable=null;
        super.onResume();cover.resume();refreshPreviewFraming();
        palmEnabled=getPreferences(0).getBoolean("palmShutter",false);
        feedback.configure(getPreferences(0).getBoolean("spokenGuide",false),getPreferences(0).getBoolean("framingVibration",false));
        updateAuto();MovieStore.recover(getApplicationContext());getPreferences(0).registerOnSharedPreferenceChangeListener(referenceChanged);readCaptureOptions();resumed=true;foregroundCamera=new java.lang.ref.WeakReference<>(this);refreshLatestPhoto();
        getSystemService(android.hardware.display.DisplayManager.class).registerDisplayListener(displayChanges,main);
        cameraWindowFocused=hasWindowFocus();
        captureWindowActive=windowCanShowCamera();
        lastFrame=frameSerial;
        refreshOrientation();access(false);syncCameraWork();
        communityRefresh.run();finishStockPhoto();
    }
    private void showStartingHeight(){
        heightBadge.setVisibility(View.VISIBLE);
        showHeight(lens.front?CameraHeight.EYE:CameraHeight.CHEST);
    }
    void showHeight(CameraHeight next){
        if(next==null||next==shownHeight)return;
        shownHeight=next;
        android.graphics.drawable.Drawable icon=getDrawable(next.icon);
        icon.setBounds(0,0,dp(24),dp(22));heightBadge.setCompoundDrawablesRelative(icon,null,null,null);
        heightBadge.setText(next.label);heightBadge.setContentDescription("추천 촬영 자세 · "+next.label);
    }
    void selectSubject(float x,float y){
        if(!live()||saving)return;
        if (filterCapture() || loadError) {
            if (lens.touchMeter(x,y)) changedText(hint,"터치한 곳에 맞춰 촬영을 조절해요");
            return;
        }
        if(!loaded&&!loading)ensureModels();
        if(Food.mode(locked))selectMode(-1);
        epoch++;resetBurst();last=null;recentId=-2;subjectMovement.clear();
        coach.show(null,false);targetMode=true;currentCouple=currentPortrait=currentLandscape=-1;refreshReferenceGuide();grid.selectedFace=null;grid.group=null;grid.pose=null;grid.invalidate();
        targetBadge.setVisibility(View.VISIBLE);changedText(hint,"선택한 얼굴을 찾고 있어요");
        lens.touchMeter(x,y);
        int width=Math.max(32,Math.round(320*view.getWidth()/(float)Math.max(1,view.getHeight())));
        Bitmap reference=null;
        try{if(view.isAvailable())reference=view.getBitmap(width,320);}catch(RuntimeException ignored){}
        final Bitmap tapped=reference;
        worker.execute(()->{
            try{if(vision!=null)vision.select(x,y,tapped);}
            finally{if(tapped!=null)tapped.recycle();}
        });
        schedule(0);
    }
    void clearSubject(){epoch++;clearAnalysis();schedule(0);}
    private final LensClarity lensClarity=new LensClarity();
    private boolean lensHintVisible;
    private String ordinaryHint="";
    private int ordinaryHintColor;
    private final Runnable clearLensHint=this::clearLensHint;
    private void clearLensHint(){
        lensClarity.reset();
        if(lensHintVisible){
            main.removeCallbacks(clearLensHint);
            if(LensClarity.MESSAGE.contentEquals(hint.getText())){changedText(hint,ordinaryHint);hint.setTextColor(ordinaryHintColor);}
            lensHintVisible=false;
        }
    }
    private void clearAnalysis(){
        firstAutoPending=true;
        clearNightShortcut();
        if (lens != null) {
            lens.clearTouchPriority();lens.clearTrailScenes();
            if(slowScene!=null)changedText(mode,modeName(locked));
        }
        slowScene=null;
        compositionHint.reset();currentCouple=currentPortrait=currentLandscape=-1;cancelCountdown();palmLatch.reset();feedback.pause();
        sceneFilters.reset();
        references.reset();framingReferences.reset();defaultLooks.reset();
        reference=style==0?legacyReference:null;matchedGuide=legacyReference;if(look!=null)changedText(look,lookLabel());
        clearLensHint();
        coach.show(null,false);targetMode=false;grid.selectedFace=null;targetBadge.setVisibility(View.GONE);
        phoneAngle.setVisibility(View.GONE);subjectMovement.clear();
        resetBurst();lastFrame=-1;recentId=-2;last=null;lastResultAt=0;activeTip=cueCandidate=heldCue=null;
        refreshReferenceGuide();grid.food=null;grid.group=null;grid.pose=null;grid.advice=null;grid.invalidate();shownTone=-1;tone();
        if(!worker.isShutdown())worker.execute(()->{if(vision!=null)vision.reset();});
    }
    protected void onPause(){
        main.removeCallbacks(communityRefresh);
        loadingReview=null;cover.blank();feedback.pause();
        getSystemService(android.hardware.display.DisplayManager.class).unregisterDisplayListener(displayChanges);
        getPreferences(0).unregisterOnSharedPreferenceChangeListener(referenceChanged);
        main.removeCallbacks(reframeCamera);resumed=false;captureWindowActive=false;setFiltersOpen(false);epoch++;connected=false;clearAnalysis();syncCameraWork();leaveCamera();
        if(foregroundCamera.get()==this)foregroundCamera.clear();
        updateControls();super.onPause();
    }
    @Override protected void onStop(){unregisterReceiver(screenChanges);cover.stop();super.onStop();}
    protected void onDestroy(){
        destroying=true;cover.destroy();feedback.close();eyeWorker.shutdown();
        if(shot!=null&&!drainingPhoto)leaveCamera();
        resetBurst();if(pendingReview!=null)main.removeCallbacks(pendingReview);
        worker.execute(()->{palm.close();if(vision!=null)vision.close();});worker.shutdown();
        closeWriterWhenReady();super.onDestroy();
    }
    private void leaveCamera(){
        if(drainingPhoto)return;
        if(shot!=null&&lens.exposureStarted()){
            drainingPhoto=true;lastExposureOwner=this;lens.previewCovered(true);
        }else{
            lens.close();shot=null;saving=false;
        }
    }
    @Override public boolean awaitingLastPhoto(){return drainingPhoto;}
    private void finishPhotoDelivery(){
        if(drainingPhoto){
            drainingPhoto=false;lens.close();
            if(retainedPreview!=null){retainedPreview.release();retainedPreview=null;}
            if(lastExposureOwner==this)lastExposureOwner=null;
            MainActivity foreground=foregroundCamera.get();
            if(foreground!=null&&foreground.resumed&&!foreground.destroying)foreground.access(false);
        }
        closeWriterWhenReady();
    }
    private void closeWriterWhenReady(){
        if(!destroying||shot!=null||writer.isShutdown())return;
        writer.execute(()->{if(mask!=null)mask.close();if(stillVision!=null)stillVision.close();});
        writer.shutdown();
    }
    private void ensureModels(){
        if(loaded||loading||loadError)return;loading=true;
        worker.execute(()->{try{
            vision=new Vision(this);main.post(()->{loading=false;if(!isDestroyed()){loaded=true;if(connected)hint.setText(lens.front?"얼굴을 화면에 담아주세요":"장면을 비춰주세요");schedule(0);}});
        }catch(Exception|LinkageError|OutOfMemoryError e){android.util.Log.e("OjjudaFocus","models",e);main.post(()->{loading=false;loadError=true;if(!isDestroyed())hint.setText("수동 촬영 가능");});}});
    }
    private boolean live(){return resumed&&captureWindowActive&&connected&&!dialogOpen&&!openingCamera;}
    private void syncCameraWork(){
        main.removeCallbacks(tick);awaitFrame=false;
        if(lens!=null&&resumed&&connected)lens.previewCovered(dialogOpen);
        updateControls();
        if(!live()){cover.blank();cancelCountdown();palmLatch.reset();feedback.pause();coach.show(null,false);clearLensHint();}
        boolean active=live();if(!active)resetBurst();root.setKeepScreenOn(active);
        if(active&&!sensing&&gravity!=null){
            sensing=sensors.registerListener(this,gravity,50000);
            if(sensing&&accelerometer!=null&&accelerometer!=gravity)sensors.registerListener(this,accelerometer,50000);
            lastSensorAt=0;
        }
        if(!active)shutterMotion.reset();
        if(!active&&sensing){sensors.unregisterListener(this);sensing=false;}
        if(active){schedule(0);queueReframe();}
    }
    private void schedule(long delay){
        main.removeCallbacks(tick);
        if(live()&&loaded&&!analyzing)main.postDelayed(tick,Math.max(0,delay));
    }
    public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){
        if(captureWindowVisible()&&!drainingPhoto){access(false);lens.restorePreview(s,w,h);}
    }
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s){
        epoch++;connected=false;if(resumed)clearAnalysis();leaveCamera();syncCameraWork();updateControls();
        if(drainingPhoto&&lens.usesPreviewTexture(s)){retainedPreview=s;return false;}
        return true;
    }
    public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){lens.restorePreview(s,w,h);}
    public void onSurfaceTextureUpdated(SurfaceTexture s){
        cover.frame();
        frameSerial++;
        if(awaitFrame){awaitFrame=false;schedule(0);}
        if(!loaded&&live()&&filterRail.frameDue()&&view.getWidth()>0&&view.getHeight()>0){
            float scale=128f/Math.max(view.getWidth(),view.getHeight());
            Bitmap first=null;
            try{
                first=view.getBitmap(Math.max(1,Math.round(view.getWidth()*scale)),Math.max(1,Math.round(view.getHeight()*scale)));
                if(first!=null)filterRail.showFrame(first);
            }catch(IllegalStateException ignored){}finally{if(first!=null)first.recycle();}
        }
    }
    public void onAccuracyChanged(Sensor s,int a){}
    static float screenRoll(float gx,float gy,int quarterTurns){
        float degrees=(float)Math.toDegrees(Math.atan2(gx,gy))-90f*quarterTurns;
        return (degrees+540f)%360f-180f;
    }
    private void pauseAutomaticRelease(){
        if(readySince!=0)resetBurst();
        if(palmDue!=0)cancelCountdown();
    }
    public void onSensorChanged(SensorEvent e){
        if(!sensing||!live())return;
        float gx=e.values[0],gy=e.values[1],gz=e.values[2],len=(float)Math.sqrt(gx*gx+gy*gy+gz*gz);
        long now=SystemClock.elapsedRealtime();
        if(e.sensor!=null&&e.sensor==accelerometer){
            shutterMotion.acceleration(len,now);
            if(shutterMotion.blocksRelease(now))pauseAutomaticRelease();
            if(accelerometer!=gravity)return;
        }
        if(Math.hypot(gx,gy)>3)roll=screenRoll(gx,gy,displayTurn);
        if(len>1)tilt=(float)Math.toDegrees(Math.asin(Guide.clamp(gz/len,-1,1)));
        if(lastSensorAt!=0){
            float dt=Guide.clamp((e.timestamp-lastSensorAt)*1e-9f,.005f,.2f);
            float delta=(Math.abs(gx-lastGX)+Math.abs(gy-lastGY)+Math.abs(gz-lastGZ))*.02f/dt;
            float weight=1-(float)Math.exp(-dt/.10f);jitter+=(delta-jitter)*weight;
        }else jitter=0;
        lastSensorAt=e.timestamp;lastGX=gx;lastGY=gy;lastGZ=gz;
        if(len>1)shutterMotion.pitch(lens.front?-tilt:tilt,now);
        if(shutterMotion.blocksRelease(now))pauseAutomaticRelease();
        if(jitter>=.55f)clearLensHint();
        if(jitter>=.55f&&readySince!=0)resetBurst();
        if(jitter>.55f&&now-lastWake>300&&now-lastResultAt>200){lastWake=now;schedule(0);}
    }
    public void opened(){
        connected=true;tone();locked=lens.front?selfieLock:rearLock;mode.setText(modeName(locked));permissionBox.setVisibility(View.GONE);
        showStartingHeight();
        welcomePhoto.setImageDrawable(null);
        hint.setText(loaded?(lens.front?"얼굴을 화면에 담아주세요":"장면을 비춰주세요"):loadError?"수동 촬영 가능":"구도 분석 준비 중");
        updateControls();ensureModels();syncCameraWork();queueReframe();
    }
    public void failed(String t){
        epoch++;connected=false;shot=null;saving=false;
        if(drainingPhoto||destroying){finishPhotoDelivery();return;}
        clearAnalysis();syncCameraWork();panel(t,"다시 열기");updateControls();
    }
    final Runnable tick=new Runnable(){public void run(){
        if(!live()||!loaded||analyzing||!view.isAvailable())return;
        if(view.getWidth()==0||view.getHeight()==0||lastFrame==frameSerial){awaitFrame=true;return;}
        awaitFrame=false;
        long start=SystemClock.elapsedRealtime();
        if(start-powerChecked>5000||powerChecked==0){
            batterySaver=power.isPowerSaveMode();
            try{budget.thermal(power.getCurrentThermalStatus());}catch(RuntimeException unavailable){budget.thermal(0);}
            powerChecked=start;
        }
        float resize=(float)budget.liveEdge()/Math.max(view.getWidth(),view.getHeight());
        int h=Math.max(1,Math.round(view.getHeight()*resize)),w=Math.max(1,Math.round(view.getWidth()*resize));
        if(sample==null||sample.getWidth()!=w||sample.getHeight()!=h){if(sample!=null)sample.recycle();sample=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);}
        try{if(view.getBitmap(sample)==null){schedule(200);return;}}catch(RuntimeException e){schedule(350);return;}
        if(filterRail.frameDue())filterRail.showFrame(sample);
        lastFrame=frameSerial;
        final Bitmap frame=sample;int token=epoch,turn=rotationRevision,selected=locked;float angle=!sensing||lastSensorAt==0?Float.NaN:tilt,frameZoom=lens.zoom;boolean economy=batterySaver||budget.economy(),selfie=lens.front;
        boolean candidate=last!=null&&(last.p.person||last.target!=null||last.food!=null||last.scenic||last.group!=null&&!last.group.faces.isEmpty());
        final boolean automaticTone = style == 0 && reference == null;
        final boolean automaticComposition=locked<0&&!targetMode&&pinnedGuide==null
                &&(legacyReference==null||!legacyReference.hasGuide());
        boolean checkPalm=palmMode();boolean automatic=autoOn&&candidate;final int revision=albumRevision;final boolean useAlbum=!references.entries.isEmpty()||canUseDefaultLooks(),checkGroups=groupReferences,measureLegacy=legacyReference!=null||!communityLooks.isEmpty();
        analyzing=true;
        worker.execute(()->{
            try{
                long analysisStart=SystemClock.elapsedRealtime();
                vision.matchingReferences=useAlbum;vision.checkGroupReferences=checkGroups;
                Vision.Result r=vision.analyze(frame,angle,selected,automatic,economy,selfie);r.frameTime=start;r.frameZoom=frameZoom;
                if (automaticTone) vision.estimateLowLight(frame,r,economy);
                if(useAlbum){
                    try{vision.measureReference(frame,r,economy);}
                    catch(Exception e){android.util.Log.w("OjjudaFocus","Reference frame unavailable",e);}
                }
                else if(measureLegacy)r.referenceStats=vision.referenceStats(frame.getWidth(),frame.getHeight());
                if(automaticComposition){
                    vision.measureCouple(frame,r,selfie,economy);
                    vision.measureLandscape(frame,r,selfie,economy);
                }else vision.clearLandscape();
                boolean openPalm=checkPalm && palm.open(getApplicationContext(),frame);
                boolean failedPalm=checkPalm && palm.failed;
                long analysisTime=SystemClock.elapsedRealtime()-analysisStart;
                main.post(()->{
                    analyzing=false;if(isDestroyed())return;
                    if(token==epoch)budget.analyzed(analysisTime);
                    if(live() && token==epoch && turn==rotationRevision && checkPalm)observePalm(openPalm,failedPalm,start);
                    if(live()&&token==epoch&&turn==rotationRevision&&selected==locked&&revision==albumRevision)apply(r);
                    long elapsed=SystemClock.elapsedRealtime()-start;schedule(token!=epoch||turn!=rotationRevision?0:Math.max(50,(checkPalm?Math.min(300,r.period):r.period)-elapsed));
                });
            }catch(Exception|OutOfMemoryError e){android.util.Log.e("OjjudaFocus","inference",e);main.post(()->{analyzing=false;
                if(live()&&token==epoch&&turn==rotationRevision){resetBurst();hint.setText("구도 분석 대기 중 · 수동 촬영 가능");}schedule(700);});}
        });
    }};
    private boolean canUseDefaultLooks(){
        return !defaultLooks.entries.isEmpty() && (style==0 || locked<0&&!targetMode);
    }
    void apply(Vision.Result r){
        long now=SystemClock.elapsedRealtime();

        ReferenceAlbum.Entry chosen=references.entries.isEmpty()?null:references.choose(r);
        ReferenceLook personal=chosen==null?legacyReference:references.personal(chosen);
        ReferenceLook guide=personal!=null&&personal.hasGuide()?personal:null;
        if(guide==null && locked<0 && !targetMode && pinnedGuide==null && !framingReferences.entries.isEmpty()){
            ReferenceAlbum.Entry entry=framingReferences.choose(r);
            if(entry!=null)guide=framingReferences.personal(entry);
        }
        boolean automaticGuide=guide==null&&pinnedGuide==null&&locked<0&&!targetMode&&!r.tracking;
        SlowShutterScene detected=SlowShutterScene.detect(r,style==0&&automaticGuide,lens.front,now);
        if(slowScene!=detected){slowScene=detected;resetBurst();}
        if(slowScene==SlowShutterScene.FIREWORKS)clearNightShortcut();
        else updateNightShortcut(r,now);
        lens.setRainScene(slowScene==SlowShutterScene.RAIN,r.frameTime);
        lens.setFireworksScene(slowScene==SlowShutterScene.FIREWORKS,r.frameTime,captureShake());
        ReferenceLook next=slowScene==null?personal:null;
        if(slowScene==null && (next==null || guide==null&&automaticGuide)){
            communityLook=CommunityRecipes.match(communityLooks,r,communityLook);
            if(next==null)next=communityLook;
            if(guide==null && communityLook!=null && communityLook.hasGuide())guide=communityLook;
        }else communityLook=null;
        if(slowScene==null && (next==null || guide==null&&automaticGuide) && canUseDefaultLooks()){
            ReferenceAlbum.Entry example=defaultLooks.choose(r);
            if(example!=null){
                if(next==null)next=example.look;
                if(guide==null&&example.look.hasGuide())guide=example.look;
            }
        }else if(defaultLooks.active!=null)defaultLooks.reset();
        if(style!=0)next=null;
        if(pinnedGuide!=null || locked>=0 || targetMode || r.tracking)guide=null;
        if(matchedGuide!=guide){matchedGuide=guide;resetBurst();}
        SceneFilter previous=sceneFilters.active;
        if(slowScene==null&&style==0&&next==null&&now-r.frameTime<=1200)sceneFilters.update(r);
        else sceneFilters.reset();
        if(previous!=sceneFilters.active)changedText(look,lookLabel());
        if(reference!=next){reference=next;changedText(look,lookLabel());shownTone=-1;}
        automaticGuide&=slowScene==null;
        int landscape=automaticGuide&&r.landscapeMode>=0&&r.landscapeMode<LandscapeComposition.MODES.length?r.landscapeMode:-1;
        // The combined chart abstains when uncertain. Independent portrait/pair guides remain available.
        int couple=automaticGuide&&landscape<0&&r.coupleMode>=0&&r.coupleMode<CoupleComposition.NAMES.length?r.coupleMode:-1;
        int portrait=automaticGuide&&landscape<0&&couple<0&&r.portraitMode>=0&&r.portraitMode<PortraitComposition.NAMES.length?r.portraitMode:-1;
        boolean chart=couple>=0||portrait>=0||landscape>=0;
        if(landscape>=0){
            if(!r.landscapeGuideOnly&&!r.scenic&&!lens.front&&!r.p.person&&r.group==null&&r.food==null&&r.referencePeople==0
                    &&r.coupleMode<0&&r.portraitMode<0&&(r.measuredFaces==null||r.measuredFaces.isEmpty())){
                r.scenic=true;r.subjectAt=r.frameTime;r.advice.ready=r.still;
            }
            r.light.landscapeGuide=landscape;
        }
        boolean lowerHorizon=landscape==LandscapeComposition.HORIZON&&r.light.subjectFrame!=null&&r.light.subjectFrame.horizon>=.5f;
        if(currentCouple!=couple||currentPortrait!=portrait||currentLandscape!=landscape
                ||landscape>=0&&(grid.landscapeFlipped!=r.landscapeFlipped||grid.lowerHorizon!=lowerHorizon)
                ||couple>=0&&grid.coupleFlipped!=r.coupleFlipped
                ||portrait>=0&&grid.portraitFlipped!=r.portraitFlipped){
            currentCouple=couple;currentPortrait=portrait;currentLandscape=landscape;
            grid.landscapeFlipped=r.landscapeFlipped;grid.lowerHorizon=lowerHorizon;
            grid.coupleFlipped=r.coupleFlipped;
            grid.portraitFlipped=r.portraitFlipped;updateGrid();resetBurst();
        }
        ReferenceLook framingLook=pinnedGuide!=null?pinnedGuide:chart?null:matchedGuide;
        float frameRatio=aspectW/(float)aspectH;
        Guide.Advice matched=framingLook==null||locked>=0?null:framingLook.framing(r,lens.front&&!mirrorSelfie,frameRatio);
        r.light.referenceHorizon=matched!=null && framingLook.kind==ReferenceLook.HORIZON;
        refreshReferenceGuide();
        if(matched!=null){r.referenceFraming=matched;r.advice=matched;}
        Guide.Advice a=r.advice;
        r.light.fireworkSky=slowScene==SlowShutterScene.FIREWORKS;
        if(slowScene!=null){
            r.scenic=true;r.subjectAt=r.frameTime;a.ready=r.still;
        }
        if(chart||slowScene!=null)a.scale=1; // Keep the measured field of view.
        float oldZoom=lens.zoom;lens.update(r,reference,captureShake());
        boolean selfieTilt=lens.front&&sensing&&lastSensorAt!=0&&Math.abs(roll)>12&&Math.abs(roll)<45;
        if(lens.front&&a.id==Selfie.HEAD_TILT&&sensing&&lastSensorAt!=0&&!a.angleFits(Math.abs(roll)-8)){
            a.ready=false;a.message="폰은 세우고 고개만 한쪽으로 기울여요";
        }
        boolean steady=!selfieTilt&&last!=null&&last.p.person&&r.p.person&&Math.abs(last.p.x-r.p.x)<.042f&&Math.abs(last.p.eyeY-r.p.eyeY)<.045f&&Math.abs(oldZoom-lens.zoom)<.02f&&jitter<.7f;
        if(r.group!=null)steady=!selfieTilt&&r.group.stable&&last!=null&&last.group!=null
            &&r.group.faces.size()==last.group.faces.size()&&Math.abs(oldZoom-lens.zoom)<.02f&&jitter<.7f;
        if(r.food!=null)steady=last!=null&&last.food!=null&&last.food.angle==r.food.angle&&r.food.still&&jitter<.55f;
        if(r.tracking)steady=r.target!=null&&last!=null&&last.target!=null&&!selfieTilt&&jitter<.55f
                &&Math.abs(last.target.centerX()-r.target.centerX())<.036f&&Math.abs(last.target.centerY()-r.target.centerY())<.036f;
        if(r.scenic&&r.light.subjectFrame!=null&&r.light.subjectFrame.style.product()
                &&r.light.subjectFrame.extent>0&&r.frameZoom>=Math.min(lens.maxZoom,1.4f)-.06f
                &&!a.sizeFits(.48f-r.light.subjectFrame.extent)){
            a.ready=false;a.move=MotionCoach.Move.CLOSER;a.message="피사체에 조금 가까이 가세요";
        }
        if(r.scenic){
            steady=r.still&&last!=null&&last.scenic&&r.subject==last.subject&&last.light!=null&&r.light.venue==last.light.venue&&jitter<.5f&&Math.abs(oldZoom-lens.zoom)<.025f;
            if((r.light.subjectFrame!=null&&!r.light.subjectFrame.style.product()||r.light.holiday||r.light.venue!=null)&&sensing&&lastSensorAt>0&&Math.abs(tilt)<55){
                float level=Math.abs(roll)%90;level=Math.min(level,90-level);
                if(!a.angleFits(level-6)){a.ready=false;a.move=MotionCoach.Move.LEVEL;a.message="폰을 조금 돌려 수평을 맞춰요";}
            }
        }
        // Exemplar guidance can veto a shot. Focus, exposure and ordinary stability still apply.
        if(couple>=0&&!r.coupleAligned||portrait>=0&&!r.portraitAligned||landscape>=0&&!r.landscapeVerified)a.ready=false;
        // Never auto-release against guidance from a different field of view.
        steady&=Math.abs(r.frameZoom-lens.zoom)<.035f;
        shutterMotion.frame(r,steady&&r.still,now);
        if(shutterMotion.blocksRelease(now))pauseAutomaticRelease();
        boolean quality=autoOn&&fireworkAutoAllowed(now)&&!shutterMotion.blocksRelease(now)&&!palmMode()&&!browsingFilters()&&!shutterHeld&&a.ready&&steady&&enoughLight(r)&&lens.readyForAuto(r,captureShake())
                &&now-r.frameTime<=AutoCapture.MAX_FRAME_AGE_MS&&(r.tracking||r.scenic||now-r.subjectAt<=1100);
        if(quality&&firstAutoPending){
            // The two observations used for stability already confirm this first shot.
            // A repeated detector result or a frame before a cut cannot establish it.
            quality=last!=null&&a.id==recentId&&!r.sceneCut&&r.frameTime<=now
                    &&r.frameTime>last.frameTime&&r.frameTime-last.frameTime<=AutoCapture.MAX_FRAME_AGE_MS
                    &&Math.abs(last.frameZoom-r.frameZoom)<.035f
                    &&(r.scenic||r.subjectAt<=now&&(readySince!=0||r.subjectAt>last.subjectAt));
        }
        if(!quality||a.id!=recentId||last==null||r.frameTime-last.frameTime>AutoCapture.MAX_FRAME_AGE_MS)resetBurst();
        if(quality&&readySince==0){
            readySince=now;
            firstReadyFrame=r.frameTime;
            firstReadySubject=r.subjectAt;
        }
        grid.selectedFace=r.target;showHeight(matched!=null&&framingLook.kind==ReferenceLook.FULL&&!lens.front?CameraHeight.WAIST:CameraHeight.recommend(r,lens.front));
        subjectMovement.update(last,r);
        last=r;lastResultAt=now;recentId=a.id;grid.food=r.food;grid.group=r.group;grid.advice=a;grid.pose=r.p;grid.invalidate();tone();
        if(slowScene!=null){
            changedText(mode,"자동 · "+slowScene.label);
        }else if(r.tracking){
            changedText(mode,r.light.holiday?"주인공 · 야간 트리":"주인공 선택");
        }else if(couple>=0){
            changedText(mode,"자동 · "+CoupleComposition.NAMES[couple]);
        }else if(portrait>=0){
            changedText(mode,"자동 · "+PortraitComposition.NAMES[portrait]);
        }else if(landscape>=0){
            changedText(mode,"자동 · "+LandscapeComposition.MODES[landscape].label);
        }else if(lens.front){
            String choice=modeName(a.id<0?locked:a.id);
            if(r.group!=null){
                int preset=Selfie.groupPose(locked)?locked:GroupSelfie.MODE;
                choice=modeName(preset)+(r.group.faces.isEmpty()?"":" · "+r.group.faces.size()+"명");
            }
            changedText(mode,r.light.holiday?Holiday.NAME+" · "+(r.group==null?"셀카":r.group.faces.size()+"명"):choice);
        }else if(r.light.holiday){
            changedText(mode,(locked<0?"자동 · ":"")+Holiday.NAME);
        }else if(r.food!=null){
            changedText(mode,(locked<0?"자동 · ":"")+Food.name(r.food.angle));
        }else if(r.light.venue!=null){
            changedText(mode,"자동 · "+r.light.venue.label);
        }else{
            changedText(mode,a.id<0?(r.subject>=0?"자동 · "+FieldTips.subjectName(r.subject):"자동 구도"):(locked<0?"자동 · ":"")+Guide.NAMES[a.id]);
        }
        refreshZoom();
        boolean showAngle=lens.front&&r.group==null&&sensing&&lastSensorAt!=0
            &&(locked==0||locked==5||locked<0&&a.id==5);
        boolean foodAngle=r.food!=null&&sensing&&lastSensorAt!=0;
        phoneAngle.setVisibility(showAngle||foodAngle?View.VISIBLE:View.GONE);
        if(foodAngle)changedText(phoneAngle,Math.round(tilt)+"°  /  목표 "+Food.target(r.food.angle)+"°");
        else if(showAngle){
            int down=Math.round(-tilt);
            changedText(phoneAngle,(Math.abs(down)<2?"수평 0":down>0?"아래 "+down:"위 "+Math.abs(down))+"°");
        }
        activeTip=slowScene!=null?slowScene.tip:r.light.holiday?Holiday.tip(r.light,r.p.person||r.group!=null&&!r.group.faces.isEmpty()):lens.front?SelfieTips.current(r,locked,jitter):FieldTips.liveKey(r,roll,jitter);String cue=fieldTips&&!r.light.holiday?FieldTips.cue(activeTip):null;
        if(!Objects.equals(cue,cueCandidate)){cueCandidate=cue;cueAt=now;heldCue=null;}
        if(now-cueAt>750)heldCue=cue;
        boolean showCue=heldCue!=null&&(r.group!=null?a.ready:!r.p.person||a.ready)
            &&(!autoOn||(r.group==null&&!r.p.person)||"highlightfill".equals(activeTip)||"busyhead".equals(activeTip));
        String instruction=a.message;
        MotionCoach.Move suggestedMove=a.move;
        if(chart){
            instruction=couple>=0?CoupleComposition.TIPS[couple]:portrait>=0?
                    PortraitComposition.TIPS[portrait]:LandscapeComposition.MODES[landscape].tip;
            suggestedMove=null;
        }else if(r.food!=null&&!grid.thirds&&instruction!=null&&instruction.contains("작은 원")){
            instruction="앞쪽 재료를 화면에 담아요";
        }else if(matched==null&&r.light.venue==null&&showCue&&a.move==null&&r.food==null
                &&r.light.subjectFrame==null&&heldCue.length()<=24){
            instruction=heldCue;
        }
        boolean chartAligned=couple>=0&&r.coupleAligned||portrait>=0&&r.portraitAligned||landscape>=0&&r.landscapeVerified;
        if(a.ready||chartAligned){instruction="";suggestedMove=null;}
        if(lens.front&&(r.p.person||r.group!=null)&&jitter>.7f){
            instruction="폰을 잠깐 멈춰주세요";suggestedMove=null;
        }else if(selfieTilt&&a.ready){
            instruction="폰을 돌려 수평을 맞춰요";suggestedMove=MotionCoach.Move.LEVEL;
        }
        if(slowScene!=null){
            float shake=captureShake();
            instruction=slowScene.instruction(shake>=0&&shake<.35f,autoOn,lens.rainTeleRatio(),lens.zoom);
            suggestedMove=null;
        }
        int guideKey=slowScene!=null?4000+slowScene.ordinal():couple>=0?1000+couple:portrait>=0?2000+portrait:landscape>=0?3000+landscape:a.id;
        String message=compositionHint.select(guideKey,instruction,suggestedMove,now);
        boolean motionPaused=(autoOn||palmMode())&&shutterMotion.paused();
        if(motionPaused)message="피사체를 향해 폰을 잠깐 멈춰요";
        if(lens.waitingForRoomLight(r))message=r.light.almostBlack()
                ?"야간 촬영 · 폰을 고정하거나 셔터를 눌러 주세요":"장면이 어두워 밝기를 맞추고 있어요";
        if(lens.exposureCheck.hold())message="사진이 너무 어두워요 · 구도를 바꾸거나 수동으로 찍어보세요";
        if(lens.shutterSoundIssue!=null)message=lens.shutterSoundIssue;
        ordinaryHint=message;
        ordinaryHintColor=lens.shutterSoundIssue==null&&a.ready&&!selfieTilt&&jitter<.7f?GREEN:INK;
        boolean softPreview=slowScene==null&&r.globallySoft&&r.still&&r.light.mean>.12f&&r.light.mean<.90f
                &&!lens.waitingForRoomLight(r)&&r.light.clipped<.18f&&jitter<.55f&&lens.clarityMeterSettled(now)
                &&Math.abs(r.frameZoom-lens.zoom)<.035f&&now-r.frameTime<1000
                &&lens.shutterSoundIssue==null&&!lens.exposureCheck.hold();
        lensHintVisible=lensClarity.update(softPreview,r.frameTime);
        main.removeCallbacks(clearLensHint);
        if(lensHintVisible)main.postDelayed(clearLensHint,LensClarity.MAX_GAP_MS-(now-r.frameTime));
        boolean showingComposition=!lensHintVisible&&!motionPaused&&!lens.waitingForRoomLight(r)&&!lens.exposureCheck.hold()&&lens.shutterSoundIssue==null;
        coach.show(showingComposition?compositionHint.move:null,batterySaver);
        heightBadge.setVisibility(showingComposition&&(compositionHint.move==MotionCoach.Move.RAISE
                ||compositionHint.move==MotionCoach.Move.LOWER)?View.VISIBLE:View.INVISIBLE);
        changedText(hint,lensHintVisible?LensClarity.MESSAGE:ordinaryHint);
        hint.setTextColor(lensHintVisible?INK:ordinaryHintColor);
        if(palmDue==0 && !browsingFilters() && now-r.frameTime<1000)
            feedback.update(showingComposition?compositionHint.move:null,!motionPaused && a.ready && steady && enoughLight(r) && lens.readyForAuto(r,captureShake()),now,shutter);
        if(quality)scheduleBurst();
    }
    private void resetBurst(){
        readySince=0;main.removeCallbacks(burstTick);
    }
    private long nextAutoShotAt(){
        long due=firstAutoPending?readySince:readySince+AutoCapture.SETTLE_MS;
        return lastShutterAt<0?due:Math.max(due,lastShutterAt+AutoCapture.INTERVAL_MS);
    }
    private void scheduleBurst(){
        main.removeCallbacks(burstTick);
        if(!autoOn||!live()||readySince==0||saving||pendingWrites>=budget.writes(true))return;
        main.postDelayed(burstTick,Math.max(0,nextAutoShotAt()-SystemClock.elapsedRealtime()));
    }
    private final Runnable burstTick=new Runnable(){public void run(){
        if(!autoOn||palmMode()||shutterMotion.blocksRelease(SystemClock.elapsedRealtime())||!live()||readySince==0||last==null||saving||pendingWrites>=budget.writes(true))return;
        long now=SystemClock.elapsedRealtime();
        // A late JPEG or analyzer can delay a shot. Never catch up using the old pose.
        if(last.frameTime<=lastShutterAt||now-last.frameTime>AutoCapture.MAX_FRAME_AGE_MS
                ||!last.scenic&&last.subjectAt<=lastShutterAt)return;
        if(!firstAutoPending&&(last.frameTime<=firstReadyFrame||!last.scenic&&last.subjectAt<=firstReadySubject))return;
        if(!fireworkAutoAllowed(now)||!last.advice.ready||!enoughLight(last)||!lens.readyForAuto(last,captureShake())||jitter>=(last.food!=null||last.tracking?.55f:.7f)
                ||targetMode&&last.target==null){resetBurst();return;}
        if(now<nextAutoShotAt()){scheduleBurst();return;}
        capture(true);
    }};
    private boolean fireworkAutoAllowed(long now){
        if(lastFireworkShot>=0&&now-lastFireworkShot<FIREWORK_INTERVAL_MS)return false;
        return slowScene!=SlowShutterScene.FIREWORKS||lens.fireworksExposureReady(now,captureShake());
    }
    private boolean enoughLight(Vision.Result r){
        if(slowScene==SlowShutterScene.FIREWORKS)return lens.fireworksExposureReady(SystemClock.elapsedRealtime(),captureShake());
        return AutoCapture.lit(r)||lens.darkNightCandidate(r,captureShake());
    }
    private float captureShake(){
        boolean fresh=sensing&&lastSensorAt>0&&SystemClock.elapsedRealtimeNanos()-lastSensorAt<400_000_000L;
        return fresh?jitter:-1;
    }
    static boolean usableCaptureFrame(Vision.Result frame,long now,float zoom){
        return frame!=null && now>=frame.frameTime && now-frame.frameTime<=1500
                && Math.abs(frame.frameZoom-zoom)<=.065f;
    }
    void capture(){setFiltersOpen(false);cancelCountdown();capture(false);}
    private void capture(boolean automatic){
        int capacity=budget.writes(automatic);
        if(!live()||!captureWindowVisible()||!lens.captureAvailable()||saving||pendingWrites>=capacity||automatic&&(shutterMotion.blocksRelease(SystemClock.elapsedRealtime())||browsingFilters()||shutterHeld))return;
        long now=SystemClock.elapsedRealtime();
        Vision.Result frame=usableCaptureFrame(last,now,lens.zoom)?last:null;
        boolean fireworks=slowScene==SlowShutterScene.FIREWORKS&&frame!=null;
        if(automatic&&(!fireworkAutoAllowed(now)||slowScene==SlowShutterScene.FIREWORKS&&!fireworks))return;
        Shot s=new Shot();s.personalRetouch=PersonalRetouch.snapshot(getPreferences(0));s.chooseEdits=getPreferences(0).getBoolean("chooseEdits",false);
        s.reference=style==0?(frame!=null?reference:legacyReference):null;
        s.automatic=automatic;s.preserveDark=fireworks||frame!=null&&frame.preserveDarkExposure();
        s.style=style;s.id=frame==null?locked:frame.advice.id;s.light=frame==null?null:frame.light;
        if(sceneFilters.active!=null && frame==null){sceneFilters.reset();tone();changedText(look,lookLabel());}
        s.filter=style==0&&s.reference==null?sceneFilters.active:null;
        if(!fireworks&&(!lens.front&&locked==Holiday.MODE||s.light!=null&&s.light.holiday))s.id=Holiday.MODE;
        if(!lens.front&&Food.mode(locked)&&(frame==null||frame.food==null))s.id=locked;
        if(s.light!=null&&(s.light.subjectFrame!=null||s.light.venue!=null)&&now-frame.frameTime>1000)s.light=null;
        s.front=lens.front;s.epoch=epoch;s.pitch=sensing&&lastSensorAt>0&&SystemClock.elapsedRealtimeNanos()-lastSensorAt<500_000_000L?tilt:Float.NaN;
        s.selfieFace=lens.front&&frame!=null&&frame.group==null&&frame.p.person;s.mirror=lens.front&&mirrorSelfie;
        if(frame!=null&&now-Math.min(frame.frameTime,frame.subjectAt)<=900&&Math.abs(frame.frameZoom-lens.zoom)<.04f&&Math.abs(frame.motion)<.06f&&jitter<.7f&&style==0){
            float aspect=aspectW/(float)aspectH;boolean reverse=lens.front&&!s.mirror;
            if(frame.group!=null){
                if(frame.group.stable)s.fills=Portrait.groupFill(frame.group,frame.light,reverse,aspect);
            }
            else{
                Portrait fill=Portrait.fillRegion(frame.p,frame.light,s.id,style,reverse,aspect);
                if(fill!=null)s.fills=new Portrait[]{fill};
            }
        }
        if(frame!=null&&frame.target!=null&&now-frame.frameTime<800&&Math.abs(frame.frameZoom-lens.zoom)<.04f){
            RectF f=frame.target;
            s.reviewFace=lens.front&&!s.mirror?new RectF(1-f.right,f.top,1-f.left,f.bottom):new RectF(f);
        }
        boolean fresh=frame!=null&&now-Math.min(frame.subjectAt,frame.frameTime)<=1500&&Math.abs(frame.frameZoom-lens.zoom)<.05f;
        int people=fresh?(frame.group!=null?frame.group.faces.size():frame.target!=null||frame.p.person?1:0):0;
        // The scene label can change with holiday lighting. Use fresh face evidence for retouching,
        // but keep the visible count for camera timing and burst grouping.
        int detected=fresh?frame.capturePeople(people):0;
        Photo.PreviewGroup preview=new Photo.PreviewGroup(detected,fresh&&frame.group!=null&&people==2&&frame.group.stable,
                fresh?frame.recentPeople:0,fresh?now-frame.recentPeopleAt:0);
        s.previewPeople=preview.people;
        boolean singleCandidate=!Selfie.groupPose(locked)
                &&(frame==null||frame.group==null&&(frame.p.person||frame.referencePeople==1||frame.portraitMode>=0
                        ||!frame.scenic&&frame.target==null&&frame.food==null));
        // A directly observed pair still needs independent confirmation on the saved image.
        boolean measuredPair=fresh&&frame.group==null&&detected==2&&preview.people==2;
        s.proportions=!filterCapture()&&naturalProportions&&!targetMode&&!Food.mode(s.id)
                &&(preview.stablePair||measuredPair||singleCandidate&&preview.people<2);
        boolean treePortrait=s.id==Holiday.MODE&&frame!=null&&frame.p.person&&!frame.p.full
                &&frame.group==null&&now-frame.frameTime<900;
        boolean busyPortrait=frame!=null&&frame.p.person&&frame.light.busyBackdrop
                &&now-frame.frameTime<900&&Selfie.closePortrait(s.id);
        s.blur=!filterCapture()&&blur&&!Selfie.groupPose(locked)&&!lens.variable&&(busyPortrait||treePortrait);
        if(filterCapture()){s.id=-1;s.reference=null;}
        float movement=fresh?subjectMovement.speed(now):0;
        boolean requireNightMerge=automatic&&frame!=null&&lens.waitingForRoomLight(frame);
        boolean submitted=automatic&&fireworks?lens.shootAutomaticFireworks(people,movement,captureShake())
                :lens.shoot(people,movement,captureShake(),requireNightMerge);
        if(submitted){
            if(fireworks)lastFireworkShot=now;
            s.takenAt=System.currentTimeMillis();
            lastShutterAt=Math.max(now,lastShutterAt);s.startedAt=now;s.sequence=++sequence;shot=s;saving=true;
            if(automatic){
                firstAutoPending=false;
                s.burstScene=epoch+"/"+rotationRevision+"/"+s.id+"/"+s.style+"/"+s.front+"/"+people+"/"+Math.round(lens.zoom*10);
                s.burstShake=captureShake();
                s.burstEyes=BurstAlbum.eyes(fresh?frame:null,s.reviewFace,s.front&&!s.mirror);
            }
            if(!automatic){resetBurst();shutter.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);}
            hint.setText("촬영 중");updateControls();
        }
        else shotFailed();
    }
    public boolean canReleaseVendor(){
        if(!live()||!captureWindowVisible())return false;
        if(shot==null||!shot.automatic)return true;
        float shake=captureShake();
        return autoOn&&!shutterMotion.blocksRelease(SystemClock.elapsedRealtime())&&!browsingFilters()&&!shutterHeld&&last!=null&&last.advice.ready&&enoughLight(last)&&shake>=0&&shake<.55f
                &&SystemClock.elapsedRealtime()-last.frameTime<1000&&Math.abs(last.frameZoom-lens.zoom)<.035f;
    }
    public void lightingChanged(){resetBurst();schedule(0);}
    public void shutterReleasing(){lastShutterAt=SystemClock.elapsedRealtime();}
    public void captureAvailabilityChanged(){updateControls();queueReframe();}
    public void shotFailed(){
        shot=null;saving=false;
        if(drainingPhoto||destroying){finishPhotoDelivery();return;}
        queueReframe();resetBurst();hint.setText(lens.shutterSoundIssue!=null?lens.shutterSoundIssue:"다시 촬영해주세요");updateControls();schedule(0);
    }
    public void jpeg(byte[] bytes,int rotation){
        Shot s=shot;if(s==null)return;
        if(s.captureId==null)s.captureId=EditDraft.captureId();
        long jpegAt=SystemClock.elapsedRealtime();
        shot=null;saving=false;pendingWrites++;
        if(!destroying&&resumed){updateControls();scheduleBurst();queueReframe();if(!s.automatic)hint.setText("사진 저장 중");}
        writer.execute(()->saveShot(bytes,rotation,s,jpegAt));
        // Queue the save before the Activity can retire its writer and its vision models.
        finishPhotoDelivery();
    }

    private void saveShot(byte[] bytes,int rotation,Shot s,long jpegAt){
        Uri original=s.sourceUri;
        Photo.CameraJpeg capture=null;
        if(s.takenAt<=0)s.takenAt=System.currentTimeMillis();
        try{
            String captureId=s.captureId;
            capture=new Photo.CameraJpeg(bytes,rotation,s.mirror);
            capture.takenAt=s.takenAt;
            try{original=capture.publishOriginal(this,captureId,s);}
            catch(Exception unavailable){
                capture.retainOriginal(this,original,s);
            }
            if(original!=null){
                if(s.front)getSharedPreferences("focus_front_captures",0).edit().putBoolean(original.toString(),true).apply();
                recordLatest(s,original,null,jpegAt);
            }
            if((s.blur||s.proportions)&&mask==null)try{mask=new Vision.Mask(this);}
            catch(RuntimeException|LinkageError|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Portrait effect unavailable",e);}
            if(s.proportions&&mask!=null&&stillVision==null)try{stillVision=new Vision(this);}
            catch(Exception|LinkageError|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Portrait analysis unavailable",e);}
            EditDraft draft=null;
            if(s.chooseEdits)try{draft=EditDraft.create(this,captureId);}
            catch(java.io.IOException failure){android.util.Log.w("OjjudaFocus","Optional edit workspace unavailable",failure);}
            Photo.Saved completed;
            try{completed=finishShot(capture,s,draft);}
            catch(java.io.IOException preparation){
                if(draft==null)throw preparation;
                draft.discard();draft=null;
                completed=finishShot(capture,s,null);
            }catch(Exception|OutOfMemoryError failure){if(draft!=null)draft.discard();throw failure;}
            final Photo.Saved saved=completed;
            s.editDraft=draft;s.saveNote=capture.fallback;
            if(capture.deferred){
                PendingPhotos.finish(this,s.captureId,s.takenAt,true);
                MovieStore.recover(this);
                main.post(()->{
                    pendingWrites--;
                    if(isDestroyed()||destroying)return;
                    if(s.automatic&&autoOn)setAutoShutter(false);
                    hint.setText("사진을 임시 보관했어요. 갤러리에 자동으로 저장할게요.");
                    updateControls();schedule(0);
                });
                return;
            }
            if(s.light!=null&&s.light.samplesAvailable&&!s.preserveDark&&s.id!=14)
                s.collapsed=AutoCapture.collapsed(saved.originalReview!=null?saved.originalReview:saved.review,s.light.mean);
            String group=s.automatic&&s.burstScene!=null?indexBurst(saved,s):null;
            recordLatest(s,saved.uri,group,jpegAt);
            PendingPhotos.finish(this,s.captureId,s.takenAt,true);
            main.post(()->{
                pendingWrites--;
                if(saved.uri.toString().equals(getPreferences(0).getString("latest",null)))afterSave(saved,s);
                else if(!destroying)updateControls();
                MainActivity foreground=foregroundCamera.get();
                if(foreground!=null&&foreground!=this&&foreground.resumed&&!foreground.destroying)foreground.refreshLatestPhoto();
            });
        }catch(Exception|OutOfMemoryError e){
            android.util.Log.e("OjjudaFocus","save",e);
            boolean deferred=capture!=null&&capture.deferred;
            if(PendingPhotos.finish(this,s.captureId,s.takenAt,false)||deferred)MovieStore.recover(this);
            boolean keptOriginal=original!=null,pendingOriginal=deferred;
            main.post(()->{
                pendingWrites--;
                MainActivity foreground=foregroundCamera.get();
                if(keptOriginal && foreground!=null && foreground!=this && foreground.resumed && !foreground.destroying)
                    foreground.refreshLatestPhoto();
                if(isDestroyed()||destroying)return;
                if(keptOriginal)refreshLatestPhoto();
                if(s.automatic&&autoOn)setAutoShutter(false);
                String message;
                if(keptOriginal)message="원본은 갤러리에 저장했어요. 추가 처리를 마치지 못했어요.";
                else if(pendingOriginal)message="원본을 임시 보관했어요. 갤러리 저장을 다시 시도할게요.";
                else message="원본을 저장할 수 없어요. 저장 공간을 확인해 주세요.";
                hint.setText(message);Toast.makeText(this,message,Toast.LENGTH_LONG).show();
                updateControls();schedule(0);
            });
        }
    }
    private Photo.Saved finishShot(Photo.CameraJpeg capture,Shot s,EditDraft draft)throws Exception{
        return Photo.finishCapture(this,capture,s.style,s.light,s.id,mask,s.blur,s.selfieFace,s.fills,
                s.proportions?stillVision:null,s.reference,s.filter,draft,s.personalRetouch,s.previewPeople);
    }
    static void recoveredPhoto(Context app,Uri saved,long takenAt,String id,boolean corrected){
        String name=new android.content.ComponentName(app,MainActivity.class).getShortClassName();
        android.content.SharedPreferences prefs=app.getSharedPreferences(name.startsWith(".")?name.substring(1):name,0);
        synchronized(MainActivity.class){
            // Older installations have no timestamp for the current thumbnail. Preserve that choice.
            long latestTime=prefs.getLong("latestCapturedAt",Long.MAX_VALUE);
            boolean sameShot=corrected&&id.equals(prefs.getString("latestCaptureId",null));
            if(prefs.contains("latest")&&(takenAt<latestTime||takenAt==latestTime&&!sameShot))return;
            Uri draft=EditDraft.finishedUri(app,id);
            latestRecoveryAt=SystemClock.elapsedRealtime();
            prefs.edit().putString("latest",saved.toString()).putLong("latestCapturedAt",takenAt).putString("latestCaptureId",id)
                    .putString("latestEditDraft",draft==null?null:draft.toString()).remove("latestBurst").commit();
        }
        MainActivity active=foregroundCamera.get();
        if(active!=null)active.main.post(()->{if(active.resumed&&!active.destroying)active.refreshLatestPhoto();});
    }
    private void recordLatest(Shot shot,Uri uri,String burst,long jpegAt){
        synchronized(MainActivity.class){
            // A recreated camera may finish a newer shot before the old one finishes its edit.
            if(shot.startedAt<latestSavedAt)return;
            if(shot.startedAt<=latestRecoveryAt&&shot.takenAt<getPreferences(0).getLong("latestCapturedAt",0))return;
            latestSavedAt=shot.startedAt;
            android.content.SharedPreferences.Editor record=getPreferences(0).edit()
                    .putString("latest",uri.toString()).putLong("latestCapturedAt",shot.takenAt).putString("latestCaptureId",shot.captureId).putString("latestBurst",burst)
                    .putString("latestEditDraft",shot.editDraft==null?null:shot.editDraft.uri().toString());
            CaptureTiming.record(record,uri.toString(),shot.startedAt,jpegAt,SystemClock.elapsedRealtime());
            record.apply();
        }
    }
    private String indexBurst(Photo.Saved saved,Shot s){
        try{
            BurstAlbum.Measure measure=BurstAlbum.measure(saved.originalReview!=null?saved.originalReview:saved.review,s.burstEyes,s.burstShake);
            String batch=burstAlbumRun.group(s.burstScene,s.sequence,s.startedAt,measure.colors);
            if(BurstAlbum.get(this).add(batch,saved.uri,measure.quality,s.takenAt)){
                if(!getPreferences(0).getBoolean("hasBurstHistory",false))getPreferences(0).edit().putBoolean("hasBurstHistory",true).apply();
                return batch;
            }
        }catch(RuntimeException|OutOfMemoryError problem){android.util.Log.w("OjjudaFocus","Cannot index saved burst frame",problem);}
        return null;
    }
    private void afterSave(Photo.Saved saved,Shot s){
        latest=saved.uri;if(isDestroyed()||isFinishing())return;
        if(s.epoch==epoch&&s.front==lens.front&&s.light!=null&&s.light.samplesAvailable&&!s.preserveDark&&s.id!=14){
            lens.exposureCheck.observe(s.collapsed,s.light.mean,s.startedAt,SystemClock.elapsedRealtime());
            if(s.collapsed)resetBurst();
        }
        recentReview=null;reviewOriginal=saved.originalReview;reviewPreview=saved.review;showThumb(saved.thumb);
        String finish=s.style==0&&saved.originalReview==null?"원본 색감":s.reference==null?Photo.lookName(s.style):"참고 사진 색감";
        if(s.filter!=null&&saved.originalReview!=null)finish="자동 · "+s.filter.title;
        Food.Family family=Food.family(s.id);
        String tone=family!=null?family.name+" · "+finish:Food.mode(s.id)?"음식 · "+finish:finish;
        if(s.id==Holiday.MODE)tone=Holiday.NAME+" · "+tone;
        if(s.light!=null&&s.light.subjectFrame!=null)tone=s.light.subjectFrame.style.name+" · "+tone;
        if(saved.proportions)tone+=" · 전신 비율 보정";
        reviewLook=saved.shutterText==null?tone:tone+" · "+saved.shutterText;
        if(s.saveNote!=null){
            hint.setText(s.saveNote);
            if(!s.automatic&&resumed)Toast.makeText(this,s.saveNote,Toast.LENGTH_LONG).show();
        }
        else if(!s.automatic&&!saving)hint.setText(saved.originalReview!=null?"자동 보정본과 원본을 저장했어요":"원본 색감으로 저장했어요");
        updateControls();scheduleBurst();
        if(pendingReview!=null){main.removeCallbacks(pendingReview);pendingReview=null;}
        String batch=getPreferences(0).getString("latestBurst",null);
        if(s.automatic && batch!=null && !batch.equals(reviewedBurst) && getPreferences(0).getBoolean("burstBestReview",false)){
            pendingReview=new Runnable(){
                public void run(){
                    pendingReview=null;
                    if(!saved.uri.equals(latest)||sequence!=s.sequence||epoch!=s.epoch||!live()||!captureWindowVisible()
                            ||batch.equals(reviewedBurst)||!batch.equals(getPreferences(0).getString("latestBurst",null))
                            ||browsingFilters()||shutterHeld||palmDue>0)return;
                    if(saving||pendingWrites>0||readySince>0 && SystemClock.elapsedRealtime()-lastResultAt<1000){
                        pendingReview=this;main.postDelayed(this,350);return;
                    }
                    BurstBrowser.openThumbnail(MainActivity.this);
                }
            };
            main.postDelayed(pendingReview,AutoCapture.INTERVAL_MS+500);
            return;
        }
        if(autoReview&&!s.automatic&&!saving&&s.sequence==sequence&&s.epoch==epoch
                &&(s.sourceUri!=null||s.chooseEdits&&connected)&&captureWindowVisible()){
            openLatest();return;
        }
        if(s.chooseEdits){
            if(autoReview && s.automatic){
                pendingReview=new Runnable(){public void run(){
                    if(!saved.uri.equals(latest)||!live()||!captureWindowVisible()||s.epoch!=epoch||saved.uri.equals(reviewRequestedFor)){pendingReview=null;return;}
                    if(saving || pendingWrites>0 || readySince>0 && SystemClock.elapsedRealtime()-lastResultAt<1000){
                        main.postDelayed(this,350);return;
                    }
                    pendingReview=null;openLatest();
                }};
                main.postDelayed(pendingReview,AutoCapture.INTERVAL_MS+350);
            }
            return;
        }
        if(s.automatic){
            // Let live analysis run between shots. Review the latest photo once the burst slows.
            pendingReview=()->{pendingReview=null;analyzeSaved(saved,s);};
            main.postDelayed(pendingReview,AutoCapture.INTERVAL_MS+250);
        }else analyzeSaved(saved,s);
    }
    private void analyzeSaved(Photo.Saved saved,Shot s){
        if(isDestroyed()||worker.isShutdown())return;
        worker.execute(()->{
            CaptureReview result;
            try{
                result=s.light!=null&&s.light.subjectFrame!=null?CaptureReview.forSubject(saved.review,s.light.subjectFrame.style)
                        :s.reviewFace!=null?CaptureReview.selected(saved.review,s.reviewFace):vision==null?CaptureReview.analyze(saved.review,s.id,s.front,s.pitch,null,null)
                        :vision.review(saved.review,s.id,s.front,s.pitch);
            }catch(RuntimeException|LinkageError e){
                android.util.Log.w("OjjudaFocus","Photo review",e);
                result=CaptureReview.analyze(saved.review,s.id,s.front,s.pitch,null,null);
            }
            final CaptureReview feedback=result;
            main.post(()->{
                if(!saved.uri.equals(latest)||!saved.uri.toString().equals(getPreferences(0).getString("latest",null)))return;
                recentReview=feedback;
                getPreferences(0).edit().putString("reviewFor",saved.uri.toString()).putString("reviewNext",feedback.next)
                    .putString("reviewLight",feedback.light).putBoolean("reviewShadows",feedback.liftShadows).putString("reviewLook",reviewLook).apply();
                if(!saved.uri.equals(reviewRequestedFor)&&!s.automatic&&autoReview&&live()&&captureWindowVisible()&&!saving&&s.sequence==sequence&&s.epoch==epoch)openLatest();
            });
        });
    }

}
