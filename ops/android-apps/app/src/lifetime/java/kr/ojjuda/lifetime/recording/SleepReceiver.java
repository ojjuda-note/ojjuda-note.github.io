package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import com.google.android.gms.location.*;
import org.json.JSONArray;
import java.util.List;

public final class SleepReceiver extends BroadcastReceiver {
    private static final String KEY="sleepSegments";
    private static volatile boolean registered;
    private static volatile boolean pending;
    private static volatile boolean failed;
    private static int generation;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("lifetimeSleep",0);}
    static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
    static boolean allowed(Context c){
        return Build.VERSION.SDK_INT<29 || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)==PackageManager.PERMISSION_GRANTED;
    }
    static String state(Context c){
        if(!enabled(c))return "off";
        if(!allowed(c))return "permission";
        return registered?"on":failed?"error":"pending";
    }
    private static PendingIntent target(Context c){
        Intent i=new Intent(c,SleepReceiver.class).setAction("kr.ojjuda.lifetime.SLEEP");
        return PendingIntent.getBroadcast(c,208,i,PendingIntent.FLAG_UPDATE_CURRENT|
            (Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0));
    }
    static void enable(Context c,boolean on){
        generation++;
        SleepActivityMonitor.clear(c);
        prefs(c).edit().putBoolean("enabled",on).putLong("since",System.currentTimeMillis()).apply();
        registered=pending=failed=false;
        if(on)ensure(c);
        else try{ActivityRecognition.getClient(c).removeSleepSegmentUpdates(target(c));}catch(RuntimeException ignored){}
    }
    public static void ensure(Context c){
        if(!enabled(c)||!allowed(c)||registered||pending)return;
        final int token=generation;
        pending=true;failed=false;
        try{
            ActivityRecognition.getClient(c.getApplicationContext()).requestSleepSegmentUpdates(target(c),
                new SleepSegmentRequest(SleepSegmentRequest.SEGMENT_EVENTS_ONLY)).addOnCompleteListener(task->{
                    if(token!=generation)return;
                    pending=false;registered=task.isSuccessful();failed=!registered;
                });
        }catch(SecurityException denied){pending=false;registered=false;failed=true;}
        catch(RuntimeException e){pending=false;failed=true;}
    }
    static JSONArray records(Vault db,long now) throws Exception{
        JSONArray a=new JSONArray(db.read(KEY,"[]")),keep=new JSONArray();
        for(int i=0;i<a.length();i++){
            JSONArray p=a.getJSONArray(i);
            if(p.getLong(1)>now-90L*86400000)keep.put(p);
        }
        if(keep.length()!=a.length())db.write(KEY,keep.toString());
        return keep;
    }
    @Override public void onReceive(Context c,Intent intent){
        if(!enabled(c)||!allowed(c)||!"kr.ojjuda.lifetime.SLEEP".equals(intent.getAction()))return;
        try{
            if(!SleepSegmentEvent.hasEvents(intent))return;
            List<SleepSegmentEvent> events=SleepSegmentEvent.extractEvents(intent);
            long now=System.currentTimeMillis(),since=prefs(c).getLong("since",now);
            Vault db=Vault.open(c);
            synchronized(db){
                JSONArray a=records(db,now);
                for(SleepSegmentEvent e:events){
                    if(e.getStatus()!=SleepSegmentEvent.STATUS_SUCCESSFUL)continue;
                    long start=e.getStartTimeMillis(),end=e.getEndTimeMillis();
                    if(start<since||end>now||end<=start||end-start>86400000L||end-start<60000L||end<=now-90L*86400000)continue;
                    boolean duplicate=false;
                    for(int i=0;i<a.length();i++){
                        JSONArray p=a.getJSONArray(i);
                        if(p.getLong(0)==start&&p.getLong(1)==end){duplicate=true;break;}
                    }
                    if(!duplicate){
                        int awake=SleepActivityMonitor.overlap(c,start,end);
                        a.put(new JSONArray().put(start).put(end).put(awake));
                    }
                }
                while(a.length()>270)a.remove(0);
                db.write(KEY,a.toString());
            }
        }catch(Exception e){Recording.issue="수면 기록을 저장하지 못했어요.";}
    }
}
