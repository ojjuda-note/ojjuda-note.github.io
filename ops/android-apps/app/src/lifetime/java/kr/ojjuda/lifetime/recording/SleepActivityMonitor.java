package kr.ojjuda.lifetime.recording;

import android.content.*;
import android.os.Build;

/** Runs on the main thread alongside the already active pedometer. */
final class SleepActivityMonitor extends BroadcastReceiver {
    private static final String KEY="awakeMinutes";
    private static final AwakeMinutes data=new AwakeMinutes();
    private static boolean loaded;
    private boolean listening;
    static void clear(Context c){
        data.reset();loaded=false;
        try{Vault.open(c).write(KEY,"");}catch(Exception ignored){}
    }
    private static void load(Context c){
        if(loaded)return;
        data.restore(Vault.open(c).read(KEY,""),System.currentTimeMillis());
        loaded=true;
    }
    private static void save(Context c){
        Vault.open(c).write(KEY,data.encode(System.currentTimeMillis()));
    }
    void start(Context c){
        if(listening)return;
        IntentFilter f=new IntentFilter(Intent.ACTION_USER_PRESENT);
        try{
            if(Build.VERSION.SDK_INT>=33)c.registerReceiver(this,f,Context.RECEIVER_NOT_EXPORTED);
            else c.registerReceiver(this,f);
            listening=true;
        }catch(RuntimeException ignored){}
    }
    void stop(Context c){
        data.forgetUnlock();
        if(listening){c.unregisterReceiver(this);listening=false;}
    }
    @Override public void onReceive(Context c,Intent i){
        if(!Intent.ACTION_USER_PRESENT.equals(i.getAction()))return;
        if(!SleepReceiver.enabled(c)||!SleepReceiver.allowed(c)){data.forgetUnlock();return;}
        try{
            android.media.AudioManager audio=c.getSystemService(android.media.AudioManager.class);
            boolean playing=audio==null||audio.isMusicActive();
            load(c);
            if(data.unlock(System.currentTimeMillis(),playing))save(c);
        }catch(Exception ignored){data.forgetUnlock();}
    }
    static void steps(Context c,long time,int diff){
        try{
            if(!SleepReceiver.enabled(c)||!SleepReceiver.allowed(c))return;
            load(c);if(data.steps(time,diff))save(c);
        }catch(Exception ignored){}
    }
    static int overlap(Context c,long start,long end){
        try{
            load(c);
            save(c);
            return data.overlap(start,end);
        }catch(Exception ignored){return 0;}
    }
}
