package kr.ojjuda.lifetime.recording;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Both services share one ongoing notification and retain independent stop actions. */
abstract class Recording extends Service {
    static final String STOP="kr.ojjuda.lifetime.STOP";
    private static final String LEGACY_CHANNEL="lifetime_recordings_v1";
    static final String CHANNEL="lifetime_recordings_v2";
    static volatile int generation;
    static volatile String issue="";
    private static final int NOTICE=120;
    private static Recording walking,route;
    int started;
    boolean running;

    static boolean alertsEnabled(Context c) {
        NotificationManager m=c.getSystemService(NotificationManager.class);
        if(!m.areNotificationsEnabled())return false;
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel ch=m.getNotificationChannel(CHANNEL);
            // Until migration completes, respect the previously installed channel's opt-out.
            if(ch==null)ch=m.getNotificationChannel(LEGACY_CHANNEL);
            if(ch!=null && ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        }
        return true;
    }

    // Android does not let apps change showBadge on an already registered channel.
    // Keep the old channel for its existing settings and create the badge-free channel once.
    @androidx.annotation.RequiresApi(26)
    private static void ensureRecordingChannel(NotificationManager m) {
        if(m.getNotificationChannel(CHANNEL)!=null)return;
        NotificationChannel legacy=m.getNotificationChannel(LEGACY_CHANNEL);
        if(legacy!=null && legacy.getImportance()==NotificationManager.IMPORTANCE_NONE)return;
        NotificationChannel ch=new NotificationChannel(CHANNEL,"걸음과 경로 기록",
            legacy==null?NotificationManager.IMPORTANCE_LOW:legacy.getImportance());
        ch.setShowBadge(false);
        if(legacy!=null){
            ch.setSound(legacy.getSound(),legacy.getAudioAttributes());
            ch.setVibrationPattern(legacy.getVibrationPattern());
            ch.enableVibration(legacy.shouldVibrate());
            ch.enableLights(legacy.shouldShowLights());
            ch.setLightColor(legacy.getLightColor());
            ch.setLockscreenVisibility(legacy.getLockscreenVisibility());
            ch.setGroup(legacy.getGroup());
        }
        m.createNotificationChannel(ch);
        if(legacy!=null && m.getNotificationChannel(CHANNEL)!=null){
            // Retain the old channel for rollback; do not delete its user settings.
            legacy.setName("걸음과 경로 기록 (이전)");
            m.createNotificationChannel(legacy);
        }
    }

    static void begin(Context c,Class<? extends Recording> type) {
        Intent i=new Intent(c,type).putExtra("generation",generation);
        if(Build.VERSION.SDK_INT>=26)c.startForegroundService(i);
        else c.startService(i);
    }
    @Override public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        boolean walk=this instanceof WalkService;
        if(intent!=null && STOP.equals(intent.getAction())){
            if(walk)WalkAccess.pause(this);else WalkAccess.route(this,false);
            finish("");return START_NOT_STICKY;
        }
        if(walk && !WalkAccess.canResume(this)){finish("");return START_NOT_STICKY;}
        if(!walk && (intent==null || !WalkAccess.routeAllowed(this))){finish("");return START_NOT_STICKY;}
        if(running)return walk?START_STICKY:START_NOT_STICKY;
        started=intent==null?generation:intent.getIntExtra("generation",-1);
        if(started!=generation){stopSelf();return START_NOT_STICKY;}
        int code=NOTICE;
        try{
            if(Build.VERSION.SDK_INT>=26){
                NotificationManager m=getSystemService(NotificationManager.class);
                ensureRecordingChannel(m);
            }
            if(!alertsEnabled(this)){finish("알림을 켜고 다시 시작해 주세요.");return START_NOT_STICKY;}
            Notification note=buildNotice(walk||WalkService.active,!walk||PathService.active);
            if(Build.VERSION.SDK_INT>=34 && walk) startForeground(code,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH);
            else if(Build.VERSION.SDK_INT>=29 && !walk) startForeground(code,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(code,note);
            issue="";
            if(!startReading())finish(walk?"이 휴대폰에서 걸음 센서를 사용할 수 없어요. 저장된 걸음을 불러올 수 있어요.":"위치를 켜고 다시 시작해 주세요.");
            else {running=true;setActive(true);if(walk)walking=this;else route=this;refreshShared();}
        }catch(RuntimeException e){finish("측정을 시작하지 못했어요. 권한과 알림 설정을 확인해 주세요.");}
        return walk&&running?START_STICKY:START_NOT_STICKY;
    }
    abstract boolean startReading();
    abstract void stopReading();
    abstract void setActive(boolean active);
    private Notification.Action stopAction(boolean walk){
        Intent i=new Intent(this,walk?WalkService.class:PathService.class).setAction(STOP);
        PendingIntent stop=PendingIntent.getService(this,walk?120:121,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder((android.graphics.drawable.Icon)null,walk?"걸음 일시중지":"경로 중지",stop).build();
    }
    private Notification buildNotice(boolean walk,boolean gps){
        PendingIntent ui=PendingIntent.getActivity(this,NOTICE,new Intent(this,TrackingActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
        b.setSmallIcon(kr.ojjuda.shell.R.drawable.ic_ojjuda_notify)
         .setContentTitle(stepSummaryTitle(this)).setShowWhen(false)
         .setContentIntent(ui).setOngoing(true).setOnlyAlertOnce(true)
         .setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_SERVICE);
        if(walk)b.addAction(stopAction(true));
        if(gps)b.addAction(stopAction(false));
        int iconRes=getApplicationInfo().icon;
        if(iconRes!=0){
            android.graphics.Bitmap logo=android.graphics.BitmapFactory.decodeResource(getResources(),iconRes);
            if(logo!=null)b.setLargeIcon(logo);
        }
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }
    static void refreshShared(){
        Recording owner=WalkService.active?walking:route;
        if(owner==null||!owner.running)return;
        NotificationManager m=owner.getSystemService(NotificationManager.class);
        if(m!=null)m.notify(NOTICE,owner.buildNotice(WalkService.active,PathService.active));
    }
    static int todaySteps(Context c) {
        try{
            String day=ClockMath.date(System.currentTimeMillis());
            Vault db=Vault.open(c);
            synchronized(db){return Steps.summary(c).getJSONObject("values").optInt(day,0);}
        }catch(Exception ignored){return 0;}
    }
    static int strideCm(Context c){
        try{
            int cm=Integer.parseInt(Vault.open(c).read("strideCm","70"));
            return cm>=40&&cm<=105?cm:70;
        }catch(Exception ignored){return 70;}
    }
    static String stepSummaryTitle(Context c) {
        int n=Math.max(0,todaySteps(c));
        return String.format(java.util.Locale.KOREA,"%,d걸음 · %.2f km",n,n*strideCm(c)/100000.0);
    }
    void finish(String reason) {
        if(!reason.isEmpty())issue=reason;
        running=false;setActive(false);PathService.revision++;stopSelf();
    }
    @Override public void onDestroy(){
        running=false;
        setActive(false);
        PathService.revision++;
        try{stopReading();}catch(RuntimeException ignored){}
        if(walking==this)walking=null;
        if(route==this)route=null;
        boolean remaining=WalkService.active||PathService.active;
        stopForeground(remaining?STOP_FOREGROUND_DETACH:STOP_FOREGROUND_REMOVE);
        if(remaining)refreshShared();
        super.onDestroy();
    }
}
