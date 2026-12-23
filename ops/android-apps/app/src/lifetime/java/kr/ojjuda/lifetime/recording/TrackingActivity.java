package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.*;
import android.hardware.*;
import android.location.LocationManager;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import java.time.*;
import java.util.Locale;
import org.json.JSONObject;

/** This screen can be opened via an intent, but an intent can never grant or start anything. */
public final class TrackingActivity extends Activity {
    private Button sleepBtn,watch;
    private TextView watchStatus;
    private TextView sleepInfo;
    static final int SLEEP=4, WALK=1, GPS=2, CONNECT=3;
    static final int DARK=0xff182137,GOLD=0xffffce2c,BG=0xfff5f6f8,WHITE=0xffffffff,INK=0xff182137,MUTED=0xff536075;
    private final Handler h=new Handler(Looper.getMainLooper());
    private LinearLayout page;
    private TextView total,source,pathInfo,reason,day,connectStatus;
    private Button stepBtn,pathBtn,health,disconnect;
    private boolean resumed,manuallySelected,quickAction;
    private int pending;
    private LocalDate selected=LocalDate.now(ClockMath.KOREA);
    private final Runnable tick=new Runnable(){public void run(){if(resumed){update();h.postDelayed(this,500);}}};
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    LinearLayout.LayoutParams box(int top){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.topMargin=dp(top);return lp;
    }
    GradientDrawable shape(int color,int corner){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(corner));return d;
    }
    LinearLayout card(int color){
        LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.VERTICAL);
        v.setPadding(dp(17),dp(16),dp(17),dp(16));v.setBackground(shape(color,20));page.addView(v,box(12));return v;
    }
    TextView label(LinearLayout p,String s,int size,int color,boolean bold,int top){
        TextView v=new TextView(this);v.setTextSize(size);v.setText(s);v.setTextColor(color);
        v.setLineSpacing(dp(2),1);if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);
        p.addView(v,box(top));return v;
    }
    Button button(LinearLayout p,String s,int bg,Runnable task){
        Button b=new Button(this);b.setText(s);b.setTextSize(15);b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT_BOLD);b.setMinHeight(dp(48));b.setTextColor(bg==DARK?WHITE:INK);
        b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x21000000),shape(bg,14),null));
        b.setFilterTouchesWhenObscured(true);
        b.setOnClickListener(v->task.run());p.addView(b,box(10));return b;
    }
    @Override protected void onCreate(Bundle b){
        super.onCreate(b);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(BG);
        scroll.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
        });
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setPadding(dp(16),dp(8),dp(16),dp(20));
        scroll.addView(page);
        LinearLayout header=new LinearLayout(this);header.setGravity(Gravity.CENTER_VERTICAL);page.addView(header,box(0));
        TextView title=label(header,"수명시계  ·  활동 기록",19,INK,true,0);
        title.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        Button back=button(header,"닫기",WHITE,this::finish);
        back.setLayoutParams(new LinearLayout.LayoutParams(dp(68),dp(46)));
        LinearLayout dark=card(DARK);
        day=label(dark,"오늘",14,GOLD,true,0);
        total=label(dark,"— 걸음",32,WHITE,true,3);
        source=label(dark,"기록을 확인하는 중이에요.",13,0xffe1e6f5,false,1);
        button(dark,"날짜 선택",WHITE,this::pick);
        reason=label(page,"",14,0xffa52625,true,6);
        reason.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        LinearLayout sleep=card(WHITE);
        label(sleep,"수면 시간",18,INK,true,0);
        sleepInfo=label(sleep,"",14,MUTED,false,5);
        sleepBtn=button(sleep,"자동 측정 켜기",GOLD,this::toggleSleep);
        if(Build.VERSION.SDK_INT>=34){
            watchStatus=label(sleep,"",14,MUTED,false,5);
            watch=button(sleep,"워치 수면 연결",BG,()->{
                if(SharedSleep.linked(this)){SharedSleep.link(this,false);update();return;}
                confirm("헬스 커넥트 수면 연결","삼성 헬스 등에서 공유한 최근 14일의 수면 시간과 깨어 있던 구간을 읽어요. 직접 입력한 기록이 우선이며, 휴대폰 추정과 합산하지 않아요. 연결을 끄면 가져온 기록은 화면에서 사라져요.","연결",()->{
                    if(SharedSleep.allowed(this))SharedSleep.link(this,true);
                    else requestPermissions(new String[]{SharedSleep.READ},205);
                });
            });
        }
        LinearLayout loc=card(WHITE);
        label(loc,"하루 이동 경로",18,INK,true,0);
        pathInfo=label(loc,"",14,MUTED,false,5);
        pathBtn=button(loc,"경로 기록 시작",GOLD,()->toggle(GPS));
        button(loc,"이날 지도 보기",BG,()->{
            try{DayMap.open(this,Vault.open(this),selected.toString());}
            catch(Exception e){toast("경로를 읽지 못했어요.");}
        });
        LinearLayout steps=card(WHITE);
        label(steps,"만보기",18,INK,true,0);
        connectStatus=label(steps,"",14,MUTED,false,5);
        health=button(steps,"저장된 걸음 불러오기",GOLD,this::connect);
        disconnect=button(steps,"걸음 연동 해제",BG,()->confirm("연동을 해제할까요?","이 앱이 불러온 걸음을 지우고 더 이상 읽지 않아요. 헬스 커넥트 원본은 남아요.", "연동 해제",()->{
            try{Steps.setLinked(this,false);update();}catch(Exception e){toast("기록을 지우지 못했어요.");}
        }));
        stepBtn=button(steps,"만보기 권한 확인",BG,()->toggle(WALK));
        label(page,"만보기는 권한 허용 후 자동 기록해요. 경로 자동 기록을 켜면 앱을 열 때마다 시작해요.",13,MUTED,false,13);
        button(page,"기록과 개인정보",WHITE,()->startActivity(new Intent(this,PrivacyActivity.class)));
        button(page,"앱 권한 설정",WHITE,this::settings);
        button(page,"휴대폰 활동 기록 지우기",WHITE,this::clear);
        setContentView(scroll);
        handleQuickAction(getIntent());
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);handleQuickAction(intent);}
    void handleQuickAction(Intent intent){
        Uri data=intent!=null?intent.getData():null;
        String act=data!=null?data.getQueryParameter("do"):null;
        if(act==null)return;
        quickAction=true;
        if("sleep".equals(act)){quickAction=false;if(!SleepReceiver.enabled(this))toggleSleep();}
        else if("walk".equals(act)){
            if(WalkService.active)finish();
            else if(WalkAccess.allowed(this)){WalkAccess.ensure(this,true);finish();}
            else toggle(WALK);
        }else if("gps".equals(act)){
            toggle(GPS);
        }else if("connect".equals(act)){
            quickAction=false;connect();
        }else if("clear".equals(act)){
            quickAction=false;clear();
        }
    }
    void settings(){open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}
    void open(Intent i){try{startActivity(i);}catch(RuntimeException e){toast("휴대폰 설정에서 확인해 주세요.");}}
    void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    boolean has(String p){return checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;}
    void confirm(String title,String text,String yes,Runnable done){
        new AlertDialog.Builder(this).setTitle(title).setMessage(text).setNegativeButton("취소",null)
            .setPositiveButton(yes,(d,i)->done.run()).show();
    }
    void pick(){
        DatePickerDialog picker=new DatePickerDialog(this,(v,y,m,d)->{selected=LocalDate.of(y,m+1,d);manuallySelected=!selected.equals(LocalDate.now(ClockMath.KOREA));update();},
            selected.getYear(),selected.getMonthValue()-1,selected.getDayOfMonth());
        picker.getDatePicker().setMaxDate(System.currentTimeMillis());picker.show();
    }
    void toggleSleep(){
        if(SleepReceiver.enabled(this)){SleepReceiver.enable(this,false);update();return;}
        confirm("수면 시간을 자동으로 측정할까요?","Google Play 서비스가 휴대폰의 움직임과 주변 밝기로 취침과 기상 시각을 추정해요. 만보기가 켜져 있으면 반복된 잠금 해제와 걸음을 반영해요. 화면이 켜진 시간과 미디어 재생 중 감지한 잠금 해제는 제외해요. 보정용 분 단위 기록은 이 기기에서 최근 48시간만 사용해요. 신체 활동 권한이 필요해요. 기상 후 추정한 기록은 이 휴대폰에 암호화해 최대 90일 동안 표시해요. 언제든 끌 수 있어요.","켜기",()->{
            if(!SleepReceiver.allowed(this)){
                requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION},SLEEP);
            }else{SleepReceiver.enable(this,true);update();}
        });
    }
    void update(){
        if(total==null)return;
        boolean walk=WalkService.active,gps=PathService.active;
        pathBtn.setText((gps||WalkAccess.routeEnabled(this))?"경로 자동 기록 끄기":"경로 자동 기록 켜기");
        stepBtn.setText(walk?"자동 측정 중":"만보기 권한 확인");
        stepBtn.setEnabled(!walk);
        if(watch!=null){
            watch.setText(SharedSleep.linked(this)?"워치 수면 연결 해제":"워치 수면 연결");
            watchStatus.setText(SharedSleep.linked(this)?SharedSleep.status:"삼성 헬스 등에서 공유한 수면을 불러올 수 있어요.");
        }
        sleepBtn.setText(SleepReceiver.enabled(this)?"자동 측정 끄기":"자동 측정 켜기");
        switch(SleepReceiver.state(this)){
            case "on":sleepInfo.setText(walk?"자동 측정 중 · 반복 잠금 해제와 걸음으로 보정해요.":"자동 측정 중 · 만보기를 켜면 반복 잠금 해제와 걸음도 반영해요.");break;
            case "pending":sleepInfo.setText("자동 측정을 준비하고 있어요.");break;
            case "permission":sleepInfo.setText("앱 설정에서 신체 활동 권한을 허용해 주세요.");break;
            case "error":sleepInfo.setText("Google Play 서비스를 확인하고 다시 켜 주세요.");break;
            default:sleepInfo.setText("휴대폰 움직임과 주변 밝기로 수면 시간을 추정해요.");
        }
        boolean connected=Steps.linked(this)&&Steps.permission(this);
        health.setVisibility(Build.VERSION.SDK_INT>=34?View.VISIBLE:View.GONE);
        health.setText(connected?"저장된 걸음 새로고침":"저장된 걸음 불러오기");
        disconnect.setVisibility(connected?View.VISIBLE:View.GONE);
        connectStatus.setText(Build.VERSION.SDK_INT<34?"휴대폰의 걸음 센서로 측정해요.":Steps.message.isEmpty()?
             "휴대폰 센서와 연동 걸음을 하나의 합계로 표시해요. 새 걸음은 실시간으로 더해요.":Steps.message);
        if(!manuallySelected)selected=LocalDate.now(ClockMath.KOREA);
        String date=selected.toString();
        day.setText((date.equals(ClockMath.date(System.currentTimeMillis()))?"오늘   ":"")+date);
        String error=Recording.issue;
        try{
            JSONObject summary=Steps.summary(this);
            int value=summary.getJSONObject("values").optInt(date,-1);
            int measured=summary.getJSONObject("sensor").optInt(date,-1);
            int fromHealth=summary.getJSONObject("health").optInt(date,-1);
            boolean primary=fromHealth>=0&&value>measured;
            total.setText(value<0?"— 걸음":String.format(Locale.KOREA,"%,d 걸음",value));
            String info=primary?"연동 + 센서 합계":measured>=0||walk?"휴대폰 센서":"저장된 걸음이 없어요.";
            if(walk)info+=WalkService.estimating?"  ·  움직임으로 추정 중":"  ·  측정 중";
            source.setText(info);
            boolean saved=Vault.open(this).has(date);
            pathInfo.setText((gps?PathService.status+"\n":"")+(saved?"선택한 날짜의 경로가 저장되어 있어요.":"화면을 꺼도 GPS로 이동한 길을 그려요."));
        }catch(Exception e){error="기기 잠금을 풀고 다시 열어 주세요.";}
        reason.setText(error);reason.setVisibility(error.isEmpty()?View.GONE:View.VISIBLE);
    }
    void clear(){
        confirm("활동 기록을 지울까요?","측정을 모두 멈추고 수명시계 앱에서 직접 측정한 걸음과 이동 경로, 자동 수면 기록, 불러온 걸음을 삭제해요. 헬스 커넥트 원본과 브라우저의 기록은 남아요.","기록 삭제",()->{
            SharedSleep.link(this,false);
            SleepReceiver.enable(this,false);
            WalkAccess.pause(this);
            Recording.generation++;
            WalkAccess.route(this,false);stopService(new Intent(this,WalkService.class));
            try{Steps.setLinked(this,false);Vault.open(this).clearAll();DayMap.clear(this);Recording.issue="";update();toast("활동 기록을 삭제했어요.");}
            catch(Exception e){toast("일부 기록을 지우지 못했어요.");}
        });
    }
    void connect(){
        if(Build.VERSION.SDK_INT<34)return;
        if(Steps.linked(this)&&Steps.permission(this)){Steps.refresh(this);update();return;}
        confirm("저장된 걸음을 불러올까요?","최근 14일 동안 헬스 커넥트에 저장된 걸음 수만 읽어요. 삼성 헬스에서 공유한 걸음도 포함돼요. 이 휴대폰의 수명시계에만 표시하며, 연결 해제로 불러온 기록을 지울 수 있어요.","걸음 연결",()->prepare(CONNECT));
    }
    void toggle(int what){
        boolean gps=what==GPS;
        if(!gps&&WalkService.active)return;
        if(gps&&(PathService.active||WalkAccess.routeEnabled(this))){
            WalkAccess.route(this,false);if(quickAction)finish();return;
        }
        confirm(gps?"경로 자동 기록 켜기":"걸음 측정 시작",gps?
            "앱을 열 때마다 경로 기록을 시작하고 지도에 표시하기 위해 정확한 위치와 시각을 사용해요. 화면을 꺼도, 다른 앱을 사용해도 중지할 때까지 기록해요. 이 휴대폰에만 저장하며 알림에서 중지할 수 있어요. GPS를 켜면 배터리를 더 사용해요.":
            "신체 활동 권한을 허용하면 화면을 꺼도 걸음을 기록하고 재부팅 후 자동으로 다시 시작해요. 이 휴대폰에만 저장하며 알림이나 휴대폰 설정에서 중지할 수 있어요.",
            "시작",()->{if(what==WALK)WalkAccess.answer(this,true);prepare(what);});
    }
    void prepare(int what){
        if(what==CONNECT){
            if(!Steps.permission(this)){requestPermissions(new String[]{Steps.READ},what);return;}
            try{Steps.setLinked(this,true);Steps.refresh(this);update();}catch(Exception e){toast("걸음 연결을 확인해 주세요.");}
            return;
        }
        if(what==GPS&&!has(Manifest.permission.ACCESS_FINE_LOCATION)){
            requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},what);return;
        }
        if(what==WALK&&Build.VERSION.SDK_INT>=29&&!has(Manifest.permission.ACTIVITY_RECOGNITION)){
            requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION},what);return;
        }
        if(Build.VERSION.SDK_INT>=33&&!has(Manifest.permission.POST_NOTIFICATIONS)){
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},what+10);return;
        }
        if(!Recording.alertsEnabled(this)){confirm("알림을 켜 주세요","중지 버튼이 있는 기록 알림을 켠 뒤 다시 시작해 주세요.","설정 열기",this::settings);return;}
        if(what==GPS){
            LocationManager lm=getSystemService(LocationManager.class);
            if(lm==null||(!lm.isProviderEnabled(LocationManager.GPS_PROVIDER)&&!lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER))){
                confirm("휴대폰 위치가 꺼져 있어요","위치를 켜고 다시 기록을 시작해 주세요.","위치 설정",()->open(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)));return;
            }
        }
        if(!resumed){pending=what;return;}
        try{
            manuallySelected=false;selected=LocalDate.now(ClockMath.KOREA);
            if(what==WALK){WalkAccess.answer(this,true);WalkAccess.ensure(this,true);}
            else {WalkAccess.route(this,true);WalkAccess.ensureRoute(this);}
            if(quickAction){quickAction=false;finish();return;}
            h.postDelayed(this::update,250);
        }catch(RuntimeException e){quickAction=false;toast("앱을 화면에 열고 권한을 확인한 뒤 다시 시도해 주세요.");}
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] result){
        super.onRequestPermissionsResult(code,permissions,result);
        if(code==205){if(SharedSleep.allowed(this))SharedSleep.link(this,true);else toast("수면 읽기 권한이 필요해요.");update();return;}
        if(code==SLEEP){
            if(SleepReceiver.allowed(this))SleepReceiver.enable(this,true);
            else toast("신체 활동 권한이 없어 자동 수면 측정을 켜지 않았어요.");
            update();return;
        }
        int what=code%10;
        boolean ok=code>=10?has(Manifest.permission.POST_NOTIFICATIONS):
            what==CONNECT?Steps.permission(this):what==GPS?has(Manifest.permission.ACCESS_FINE_LOCATION):has(Manifest.permission.ACTIVITY_RECOGNITION);
        if(!ok){confirm("권한을 확인해 주세요",code>=10?"중지 알림을 표시하려면 알림 권한이 필요해요.":
            what==GPS?"지도에는 ‘정확한 위치’가 필요해요. 앱 사용 중에만 허용해 주세요.":
            what==WALK?"직접 걸음을 세려면 신체 활동 권한이 필요해요.":"헬스 커넥트에서 수명시계에 걸음 읽기를 허용해 주세요.",
            "설정 열기",()->{if(what==CONNECT&&code<10) open(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS"));else settings();});return;}
        if(resumed)prepare(what);else pending=what;
    }
    @Override protected void onResume(){
        super.onResume();resumed=true;SleepReceiver.ensure(this);SharedSleep.refresh(this);
        if(pending!=0){int n=pending;pending=0;prepare(n);}
        else {WalkAccess.ensure(this,false);Steps.refresh(this);}
        h.post(tick);
    }
    @Override protected void onPause(){resumed=false;h.removeCallbacksAndMessages(null);super.onPause();}
}
