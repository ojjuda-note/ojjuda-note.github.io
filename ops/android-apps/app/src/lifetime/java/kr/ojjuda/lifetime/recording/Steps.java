package kr.ojjuda.lifetime.recording;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONObject;
import java.util.Iterator;

public final class Steps {
    static final String READ="android.permission.health.READ_STEPS";
    static String message="";
    static int epoch;
    static boolean permission(Context c){
        return Build.VERSION.SDK_INT>=34 && c.checkSelfPermission(READ)==PackageManager.PERMISSION_GRANTED;
    }
    static boolean linked(Context c){
        return c.getSharedPreferences("lifetimeSources",0).getBoolean("health",false);
    }
    static void setLinked(Context c,boolean enable){
        epoch++;
        c.getSharedPreferences("lifetimeSources",0).edit().putBoolean("health",enable).apply();
        message="";
        if(!enable){Vault.open(c).write("connect","{}");WalkService.refreshNotice();}
    }
    public static void refresh(Activity a){
        if(!linked(a))return;
        if(!permission(a)){
            try{setLinked(a,false);}catch(Exception ignored){}
            message="걸음 읽기 권한을 다시 연결해 주세요.";return;
        }
        if(Build.VERSION.SDK_INT>=34){
            try{HealthReader.read(a,++epoch);}
            catch(RuntimeException|LinkageError ignored){message="헬스 커넥트를 확인해 주세요.";}
        }
    }
    // Preserve a live baseline when an imported total is already ahead. Only future
    // sensor increments extend that baseline; overlapping provider totals are never added.
    static void credit(Context c,String day,int diff)throws Exception{
        Vault db=Vault.open(c);
        synchronized(db){
            JSONObject raw=new JSONObject(db.read("steps","{}"));
            int local=raw.optInt(day,0);
            if(linked(c)&&permission(c)){
                JSONObject imp=new JSONObject(db.read("connect","{}"));
                JSONObject days=imp.optJSONObject("days");
                JSONObject anchors=imp.optJSONObject("anchors");
                if(anchors==null)anchors=new JSONObject();
                if(days!=null&&days.has(day)){
                    int prior=anchors.optInt(day,0),next=StepTotals.offset(prior,local,days.getInt(day));
                    if(next!=prior){
                        anchors.put(day,next);
                        imp.put("anchors",anchors);
                        db.write("connect",imp.toString());
                    }
                }
            }
            raw.put(day,Math.min(200000,local+diff));
            db.write("steps",raw.toString());
        }
    }
    static void acceptImported(Context c,JSONObject days)throws Exception{
        Vault db=Vault.open(c);
        synchronized(db){
            if(!linked(c)||!permission(c))return;
            JSONObject local=new JSONObject(db.read("steps","{}"));
            JSONObject old=new JSONObject(db.read("connect","{}"));
            JSONObject past=old.optJSONObject("anchors"), previous=old.optJSONObject("days"), anchors=new JSONObject();
            String today=ClockMath.date(System.currentTimeMillis());
            String oldest=java.time.LocalDate.parse(today).minusDays(13).toString();
            if(previous!=null)for(Iterator<String> it=previous.keys();it.hasNext();){
                String d=it.next();
                if(d.compareTo(oldest)<0&&!days.has(d))days.put(d,previous.getInt(d));
            }
            for(Iterator<String> it=days.keys();it.hasNext();){
                String d=it.next();
                int prior=past==null?0:past.optInt(d,0);
                if(d.equals(today))prior=StepTotals.offset(prior,local.optInt(d,0),days.getInt(d));
                if(prior>0)anchors.put(d,prior);
            }
            db.write("connect",new JSONObject().put("days",days).put("anchors",anchors)
                .put("updated",System.currentTimeMillis()).toString());
        }
    }
    static JSONObject summary(Context c)throws Exception{
        Vault db=Vault.open(c);
        JSONObject device=new JSONObject(db.read("steps","{}"));
        boolean connected=linked(c)&&permission(c);
        JSONObject imported=connected?new JSONObject(db.read("connect","{}")):new JSONObject();
        JSONObject health=imported.optJSONObject("days");
        JSONObject anchors=imported.optJSONObject("anchors");
        JSONObject selected=new JSONObject();
        for(Iterator<String> it=device.keys();it.hasNext();){
            String key=it.next();
            int external=health==null?0:health.optInt(key,0);
            int anchor=anchors==null?0:anchors.optInt(key,0);
            selected.put(key,StepTotals.selected(device.getInt(key),external,anchor));
        }
        if(health!=null)for(Iterator<String> it=health.keys();it.hasNext();){
            String key=it.next();
            if(!selected.has(key))selected.put(key,health.getInt(key));
        }
        String today=ClockMath.date(System.currentTimeMillis());
        if(WalkService.active&&!selected.has(today))selected.put(today,0);
        return new JSONObject().put("values",selected).put("sensor",device)
            .put("health",health==null?new JSONObject():health).put("linked",connected)
            .put("updated",imported.optLong("updated",0));
    }
}
