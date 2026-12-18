package kr.ojjuda.lifetime;

import android.content.ComponentName;
import android.Manifest;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.os.Build;
import kr.ojjuda.lifetime.recording.WalkAccess;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.browser.customtabs.*;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import com.google.androidbrowserhelper.trusted.TwaProviderPicker;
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
    private static final String CHROME="com.android.chrome";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();
    private final String ticket=UUID.randomUUID().toString();
    private final AtomicBoolean reading=new AtomicBoolean();
    private final Handler main=new Handler(Looper.getMainLooper());
    private CustomTabsSession session;
    private CustomTabsServiceConnection connection;
    private boolean bound,fallback,launched,disposed;
    private int page;
    private static final int WALK_PERMISSION=417, WALK_NOTICE=418;
    private boolean setupPending;

    private boolean home(Uri u){
        return u!=null && "https".equals(u.getScheme()) && "ojjuda.kr".equals(u.getAuthority())
            && ("/lifetime/".equals(u.getPath())||"/lifetime".equals(u.getPath()))
            && u.getFragment()==null;
    }
    @Override protected Uri getLaunchingUrl(){
        Uri u=super.getLaunchingUrl();
        return home(u)?u.buildUpon().fragment("lt-device-"+ticket).build():u;
    }
    @Override protected void launchTwa(){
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
        WalkAccess.ensure(this,true);
        launchWeb();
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
        setupPending=false;
        WalkAccess.ensure(this,true);
        launchWeb();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] result){
        super.onRequestPermissionsResult(request,permissions,result);
        if(request==WALK_PERMISSION && result.length>0 && result[0]==PackageManager.PERMISSION_GRANTED)requestWalkPermissions();
        else if(request==WALK_PERMISSION||request==WALK_NOTICE)finishWalkSetup();
    }
    private void launchWeb(){
        try{
            if(!home(super.getLaunchingUrl()) || !CHROME.equals(TwaProviderPicker.pickProvider(getPackageManager()).provider)){
                standardLaunch();return;
            }
            connection=new CustomTabsServiceConnection(){
                @Override public void onCustomTabsServiceConnected(ComponentName component,CustomTabsClient client){
                    if(fallback||disposed||isFinishing())return;
                    try{
                        if(!CHROME.equals(component.getPackageName())){standardLaunch();return;}
                        client.warmup(0);
                        session=client.newSession(callback);
                        if(session==null){standardLaunch();return;}
                        session.validateRelationship(CustomTabsService.RELATION_USE_AS_ORIGIN,ORIGIN,null);
                        new TrustedWebActivityIntentBuilder(getLaunchingUrl()).setToolbarColor(0xffffce2c)
                                .setNavigationBarColor(0xfff5f6f8).build(session).launchTrustedWebActivity(LauncherActivity.this);
                        launched=true;
                    }catch(RuntimeException problem){standardLaunch();}
                }
                @Override public void onServiceDisconnected(ComponentName name){
                    invalidate();session=null;
                    if(!launched)standardLaunch();
                }
            };
            bound=CustomTabsClient.bindCustomTabsService(this,CHROME,connection);
            if(!bound)standardLaunch();
            else main.postDelayed(this::standardLaunch,3000);
        }catch(RuntimeException unsupported){standardLaunch();}
    }
    private void standardLaunch(){
        if(launched||fallback||disposed||isFinishing())return;
        fallback=true;invalidate();session=null;
        super.launchTwa();
    }
    private final DeviceChannel channel=new DeviceChannel(new DeviceChannel.Transport(){
        public boolean request(){
            if(session==null||disposed||fallback)return false;
            try{return session.requestPostMessageChannel(ORIGIN,ORIGIN,new Bundle());}
            catch(RuntimeException error){return false;}
        }
        public boolean hello(){return post("ojjuda-lifetime-device-v1");}
        public void later(Runnable task,int delay){main.postDelayed(task,delay);}
    });
    private void invalidate(){page++;channel.reset();}
    private boolean post(String payload){
        if(session==null||disposed||fallback||!channel.ready())return false;
        try{return session.postMessage(payload,null)==CustomTabsService.RESULT_SUCCESS;}
        catch(RuntimeException error){return false;}
    }
    private final CustomTabsCallback callback=new CustomTabsCallback(){
        @Override public void onRelationshipValidationResult(int relation,Uri origin,boolean result,Bundle extras){
            if(relation!=CustomTabsService.RELATION_USE_AS_ORIGIN || !ORIGIN.equals(origin))return;
            if(!result)page++;
            channel.validate(result);
        }
        @Override public void onNavigationEvent(int event,Bundle extras){
            if(event==NAVIGATION_STARTED)invalidate();
            if(event==NAVIGATION_FINISHED)channel.loaded();
        }
        @Override public void onMessageChannelReady(Bundle extras){
            if(!disposed&&session!=null)channel.connected();
        }
        @Override public void onPostMessage(String message,Bundle extras){
            if(!channel.ready()||disposed||message==null||message.length()>100||
                !message.startsWith(ticket+"|")||!reading.compareAndSet(false,true))return;
            channel.acknowledge();
            final int requestPage=page;
            IO.execute(()->{
                String response=ActivitySnapshot.read(getApplicationContext(),message.substring(ticket.length()+1));
                main.post(()->{
                    reading.set(false);
                    if(page==requestPage && response!=null && !post(response))channel.failed();
                });
            });
        }
    };
    @Override protected void onResume(){
        super.onResume();
        if(!isFinishing()){if(!launched && !setupPending)WalkAccess.ensure(this,true);Steps.refresh(this);}
    }
    @Override protected void onRestart(){super.onRestart();if(launched)finish();}
    @Override protected void onDestroy(){
        disposed=true;invalidate();main.removeCallbacksAndMessages(null);
        if(bound)try{unbindService(connection);}catch(RuntimeException ignored){}
        super.onDestroy();
    }
}
