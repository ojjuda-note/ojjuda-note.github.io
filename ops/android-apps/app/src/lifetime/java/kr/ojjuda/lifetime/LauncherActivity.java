package kr.ojjuda.lifetime;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.Manifest;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.os.Build;
import kr.ojjuda.lifetime.recording.WalkAccess;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.browser.customtabs.*;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import com.google.androidbrowserhelper.trusted.SessionStore;
import kr.ojjuda.lifetime.recording.ActivitySnapshot;
import kr.ojjuda.lifetime.recording.Steps;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Retain the existing web origin and storage. Only a verified TWA can read a session snapshot.
 * No permission requests, recording commands, or writes are exposed through the message port. */
public final class LauncherActivity extends kr.ojjuda.shell.SeasonalLauncherActivity {
    private static final Uri ORIGIN=Uri.parse("https://ojjuda.kr");
    private static final String CHROME="com.android.chrome", TAG="LifetimeChannel";
    private static final int INITIAL_TIMEOUT_MS=18000, BIND_TIMEOUT_MS=7000;
    private static final String STATE_TICKET="lifetime.device.ticket";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();
    private String ticket=UUID.randomUUID().toString();
    private final AtomicBoolean reading=new AtomicBoolean();
    private final Handler main=new Handler(Looper.getMainLooper());
    private CustomTabsClient browser;
    private CustomTabsSession session;
    private CustomTabsServiceConnection connection;
    private boolean bound,fallback,launched,disposed,warmed;
    private boolean stableSession,resumed,returning;
    private int callbackGeneration,bindAttempts;
    private long initialDeadline;
    private Runnable bindTimer,rebindTimer;
    private final Runnable finishReturn=()->{
        // Launcher resumed *under* a closing TWA. A brief transition or split
        // screen must not dispose the session that Chrome is still using.
        if(resumed&&returning&&launched&&hasWindowFocus()&&!isInMultiWindowMode())finish();
    };
    private static final int WALK_PERMISSION=417, WALK_NOTICE=418, ROUTE_PERMISSION=419;
    private boolean setupPending,routeDialog;
    private void finishRoute(boolean enabled){
        WalkAccess.route(this,enabled);
        routeDialog=false;
        finishWalkSetup();
    }

    private boolean home(Uri u){
        return u!=null && "https".equals(u.getScheme()) && "ojjuda.kr".equals(u.getAuthority())
            && ("/lifetime/".equals(u.getPath())||"/lifetime".equals(u.getPath()))
            && u.getFragment()==null;
    }
    @Override protected void onCreate(Bundle state){
        if(state!=null){
            String saved=state.getString(STATE_TICKET);
            if(saved!=null && saved.matches("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"))ticket=saved;
        }
        super.onCreate(state);
    }
    @Override protected void onSaveInstanceState(Bundle state){
        // The nonce is confined to this Activity instance/task state; never
        // persist it to shared preferences or transmit it as an HTTP parameter.
        state.putString(STATE_TICKET,ticket);
        super.onSaveInstanceState(state);
    }
    private Uri channelUrl(){
        return super.getLaunchingUrl().buildUpon().fragment("lt-device-"+ticket).build();
    }
    @Override protected void launchTwa(){
        if(unavailable()||launched||connection!=null||rebindTimer!=null)return;
        if(home(super.getLaunchingUrl()) && !WalkAccess.asked(this)){
            if(setupPending)return;
            setupPending=true;
            new AlertDialog.Builder(this).setTitle("자동 만보기")
                .setMessage("신체 활동 권한을 허용하면 화면을 꺼도 걸음을 기록하고, 재부팅 후에도 자동으로 시작해요. 이 휴대폰에만 저장하며 알림이나 휴대폰 설정에서 중지할 수 있어요.")
                .setNegativeButton("나중에",(d,w)->{WalkAccess.answer(this,false);finishWalkSetup();})
                .setPositiveButton("허용",(d,w)->{WalkAccess.answer(this,true);requestWalkPermissions();})
                .setOnCancelListener(d->{WalkAccess.answer(this,false);finishWalkSetup();}).show();
            return;
        }
        finishWalkSetup();
    }
    private void requestWalkPermissions(){
        if(Build.VERSION.SDK_INT>=29 && checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION},WALK_PERMISSION);return;
        }
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},WALK_NOTICE);return;
        }
        finishWalkSetup();
    }
    private void finishWalkSetup(){
        if(home(super.getLaunchingUrl()) && WalkAccess.allowed(this) && !WalkAccess.routeAsked(this)){
            if(setupPending && routeDialog)return;
            setupPending=true;
            routeDialog=true;
            new AlertDialog.Builder(this).setTitle("하루 이동 경로도 자동으로 기록할까요?")
                .setMessage("수명시계를 열면 정확한 위치와 시각을 이 휴대폰에 저장해요. 화면을 꺼도 다른 앱을 써도 계속 기록해요. 알림에서 경로를 중지하면 자동 기록도 꺼져요. 배터리 사용량이 늘 수 있어요.")
                .setNegativeButton("나중에",(d,w)->finishRoute(false))
                .setOnCancelListener(d->finishRoute(false))
                .setPositiveButton("자동 기록 켜기",(d,w)->{
                    if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)finishRoute(true);
                    else requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},ROUTE_PERMISSION);
                }).show();
            return;
        }
        setupPending=false;
        WalkAccess.ensure(this,true);
        kr.ojjuda.lifetime.recording.SleepReceiver.ensure(this);
        launchWeb();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] result){
        super.onRequestPermissionsResult(request,permissions,result);
        if(request==ROUTE_PERMISSION){finishRoute(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED);return;}
        if(request==WALK_PERMISSION && result.length>0 && result[0]==PackageManager.PERMISSION_GRANTED)requestWalkPermissions();
        else if(request==WALK_PERMISSION||request==WALK_NOTICE)finishWalkSetup();
    }
    private boolean unavailable(){return disposed||fallback||isFinishing();}
    private boolean chromeAvailable(){
        try{
            Intent intent=new Intent("android.support.customtabs.action.CustomTabsService").setPackage(CHROME);
            ResolveInfo info=getPackageManager().resolveService(intent,0);
            return info!=null && info.serviceInfo!=null && info.serviceInfo.enabled
                && info.serviceInfo.exported && CHROME.equals(info.serviceInfo.packageName);
        }catch(RuntimeException error){return false;}
    }
    private void launchWeb(){
        if(unavailable()||launched||connection!=null||rebindTimer!=null)return;
        // This data channel needs a Chrome Custom Tabs session, even when a
        // different browser is the preferred generic TWA provider.
        if(!home(super.getLaunchingUrl())||!chromeAvailable()){standardLaunch();return;}
        initialDeadline=SystemClock.uptimeMillis()+INITIAL_TIMEOUT_MS;
        bindBrowser();
    }
    private void bindBrowser(){
        if(unavailable()||connection!=null)return;
        if(!launched&&SystemClock.uptimeMillis()>=initialDeadline){standardLaunch();return;}
        bindAttempts=Math.min(bindAttempts+1,16);
        CustomTabsServiceConnection candidate=new CustomTabsServiceConnection(){
            @Override public void onCustomTabsServiceConnected(ComponentName component,CustomTabsClient client){
                main.post(()->connectedBrowser(this,component,client));
            }
            @Override public void onServiceDisconnected(ComponentName component){
                main.post(()->lostBrowser(this));
            }
            @Override public void onBindingDied(ComponentName component){
                main.post(()->lostBrowser(this));
            }
            @Override public void onNullBinding(ComponentName component){
                main.post(()->lostBrowser(this));
            }
        };
        connection=candidate;
        try{
            bound=CustomTabsClient.bindCustomTabsService(this,CHROME,candidate);
            Log.d(TAG,"bind accepted="+bound+" attempt="+bindAttempts);
            if(!bound){lostBrowser(candidate);return;}
        }catch(RuntimeException error){lostBrowser(candidate);return;}
        bindTimer=()->{if(connection==candidate&&session==null)lostBrowser(candidate);};
        long timeout=launched?BIND_TIMEOUT_MS:Math.max(0,Math.min(BIND_TIMEOUT_MS,initialDeadline-SystemClock.uptimeMillis()));
        main.postDelayed(bindTimer,timeout);
    }
    private void connectedBrowser(CustomTabsServiceConnection candidate,ComponentName component,CustomTabsClient client){
        if(unavailable()||connection!=candidate||session!=null)return;
        if(!CHROME.equals(component.getPackageName())){lostBrowser(candidate);return;}
        if(bindTimer!=null)main.removeCallbacks(bindTimer);
        bindTimer=null;
        // AndroidX delivers callbacks on the UI thread. Queue them again so
        // even an immediate callback cannot observe a half-installed session.
        int generation=++callbackGeneration;
        channel.stop();
        browser=client;
        warmup();
        try{
            CustomTabsCallback callback=callback(generation);
            CustomTabsSession next=client.newSession(callback,SessionStore.makeSessionId(getTaskId()));
            boolean withId=next!=null;
            if(next==null&&!launched)next=client.newSession(callback(++callbackGeneration));
            if(next==null){lostBrowser(candidate);return;}
            // A legacy session without an ID cannot attach a new callback to
            // an already-open tab. Never open another tab from the background.
            if(launched&&(!stableSession||!withId)){
                Log.w(TAG,"legacy session lost; reopen Lifetime to reconnect");
                releaseBrowser();
                return;
            }
            stableSession=withId;
            session=next;
            bindAttempts=0;
            Log.d(TAG,"session established id-supported="+withId+" existing-tab="+launched);
            if(!launched){
                // The very same session associates the intent and the callbacks,
                // with a fixed verified target origin for every message request.
                new TrustedWebActivityIntentBuilder(channelUrl()).setToolbarColor(0xffffce2c)
                    .setNavigationBarColor(0xfff5f6f8).build(session).launchTrustedWebActivity(this);
                launched=true;
            }
            // An existing tab may not repeat TAB_SHOWN after rebinding.
            channel.start(true);
        }catch(RuntimeException error){lostBrowser(candidate);}
    }
    private void warmup(){
        if(browser==null||warmed)return;
        try{warmed=browser.warmup(0);}
        catch(RuntimeException error){warmed=false;}
        Log.d(TAG,"warmup accepted="+warmed);
    }
    private void lostBrowser(CustomTabsServiceConnection candidate){
        if(connection!=candidate)return;
        Log.d(TAG,"browser disconnected or unavailable");
        releaseBrowser();
        if(unavailable())return;
        if(launched&&!stableSession)return;
        long delay=Math.min(30000,750L<<Math.min(5,Math.max(0,bindAttempts-1)));
        if(!launched)delay=Math.min(delay,Math.max(0,initialDeadline-SystemClock.uptimeMillis()));
        rebindTimer=()->{
            rebindTimer=null;
            bindBrowser();
        };
        main.postDelayed(rebindTimer,delay);
    }
    private void releaseBrowser(){
        // Revoke proof and readiness before callbacks from the old binder can run.
        callbackGeneration++;
        channel.stop();
        session=null;browser=null;warmed=false;
        if(bindTimer!=null)main.removeCallbacks(bindTimer);
        bindTimer=null;
        CustomTabsServiceConnection old=connection;
        connection=null;
        if(bound&&old!=null)try{unbindService(old);}catch(RuntimeException ignored){}
        bound=false;
    }
    private void standardLaunch(){
        if(launched||unavailable())return;
        fallback=true;
        if(rebindTimer!=null)main.removeCallbacks(rebindTimer);
        rebindTimer=null;
        releaseBrowser();
        Log.w(TAG,"standard browser fallback; no native channel ticket");
        // The generic browser has no verified native channel. Do not mark it
        // as a native client and leave the web UI waiting for an impossible port.
        super.launchTwa();
    }

    private final DeviceChannel channel=new DeviceChannel(new DeviceChannel.Transport(){
        public boolean validate(){
            if(session==null||unavailable())return false;
            warmup();
            boolean accepted=false;
            try{accepted=session.validateRelationship(CustomTabsService.RELATION_USE_AS_ORIGIN,ORIGIN,null);}
            catch(RuntimeException ignored){}
            Log.d(TAG,"validation requested="+accepted);
            return accepted;
        }
        public boolean request(){
            if(session==null||unavailable()||!launched)return false;
            boolean accepted=false;
            try{accepted=session.requestPostMessageChannel(ORIGIN,ORIGIN,new Bundle());}
            catch(RuntimeException ignored){}
            Log.d(TAG,"channel requested="+accepted);
            return accepted;
        }
        public boolean hello(){
            // The state machine has verified the current session, accepted a
            // pinned request and observed READY. This is a non-sensitive hello,
            // before the web page proves possession of the per-launch ticket.
            boolean sent=send("ojjuda-lifetime-device-v1");
            Log.d(TAG,"hello sent="+sent);
            return sent;
        }
        public void later(Runnable task,int delay){main.postDelayed(task,delay);}
        public void cancel(Runnable task){main.removeCallbacks(task);}
        public long now(){return SystemClock.uptimeMillis();}
    });
    private boolean send(String payload){
        if(session==null||unavailable())return false;
        try{return session.postMessage(payload,null)==CustomTabsService.RESULT_SUCCESS;}
        catch(RuntimeException error){return false;}
    }
    private void receive(String message){
        if(!channel.ready()||message==null||message.length()>100||
            !message.startsWith(ticket+"|"))return;
        if(!channel.acknowledge()||!reading.compareAndSet(false,true))return;
        final int requestPage=channel.generation(),requestSession=callbackGeneration;
        final String args=message.substring(ticket.length()+1);
        try{
            IO.execute(()->{
                String snapshot=null;
                try{snapshot=ActivitySnapshot.read(getApplicationContext(),args);}
                finally{
                    final String response=snapshot;
                    main.post(()->{
                        reading.set(false);
                        if(!unavailable() && requestSession==callbackGeneration &&
                            requestPage==channel.generation() && response!=null && channel.ready() &&
                            !send(response))channel.failed();
                    });
                }
            });
        }catch(RuntimeException error){reading.set(false);channel.failed();}
    }
    private CustomTabsCallback callback(int generation){
        return new CustomTabsCallback(){
            private void deliver(Runnable action){
                main.post(()->{
                    if(!unavailable()&&session!=null&&generation==callbackGeneration)action.run();
                });
            }
            @Override public void onRelationshipValidationResult(int relation,Uri origin,boolean result,Bundle extras){
                deliver(()->{
                    if(relation!=CustomTabsService.RELATION_USE_AS_ORIGIN ||
                        !DeviceChannel.trustedOrigin(origin==null?null:origin.toString())){
                        Log.d(TAG,"unrelated validation callback ignored");
                        return;
                    }
                    Log.d(TAG,"relationship verified="+result);
                    channel.validate(result);
                });
            }
            @Override public void onNavigationEvent(int event,Bundle extras){
                deliver(()->{
                    Log.d(TAG,"navigation event="+event);
                    if(event==NAVIGATION_STARTED)channel.navigationStarted();
                    else if(event==NAVIGATION_FINISHED)channel.navigationFinished();
                    else if(event==NAVIGATION_FAILED||event==NAVIGATION_ABORTED)channel.navigationFailed();
                    else if(event==TAB_SHOWN){returning=false;main.removeCallbacks(finishReturn);channel.shown();}
                    else if(event==TAB_HIDDEN){channel.hidden();}
                });
            }
            @Override public void onMessageChannelReady(Bundle extras){
                deliver(()->{Log.d(TAG,"channel ready callback");channel.connected();});
            }
            @Override public void onPostMessage(String message,Bundle extras){
                deliver(()->receive(message));
            }
        };
    }
    @Override protected void onResume(){
        super.onResume();
        resumed=true;
        if(!isFinishing()){
            if(!launched&&!setupPending)WalkAccess.ensure(this,true);
            Steps.refresh(this);
            kr.ojjuda.lifetime.recording.SharedSleep.refresh(this);
            if(launched){
                if(session!=null)channel.shown();
                else if(connection==null&&rebindTimer==null&&stableSession)bindBrowser();
                if(returning){
                    main.removeCallbacks(finishReturn);
                    main.postDelayed(finishReturn,1000);
                }
            }
        }
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        main.removeCallbacks(finishReturn);
        if(focused&&resumed&&returning&&launched)main.postDelayed(finishReturn,1000);
    }
    @Override protected void onPause(){
        resumed=false;
        main.removeCallbacks(finishReturn);
        super.onPause();
    }
    @Override protected void onRestart(){
        super.onRestart();
        // TAB_SHOWN (Chrome returns to foreground) retries independently.
        // Only finish after the actual Launcher remains resumed, not simply
        // because the Activity was restarted during a transient transition.
        returning=launched;
    }
    @Override protected void onDestroy(){
        disposed=true;
        releaseBrowser();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
