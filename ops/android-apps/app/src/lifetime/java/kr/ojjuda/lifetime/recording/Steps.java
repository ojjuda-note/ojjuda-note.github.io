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
        if(!enable)Vault.open(c).write("connect","{}");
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
    static JSONObject summary(Context c)throws Exception{
        Vault db=Vault.open(c);
        JSONObject device=new JSONObject(db.read("steps","{}"));
        boolean connected=linked(c)&&permission(c);
        JSONObject imported=connected?new JSONObject(db.read("connect","{}")):new JSONObject();
        JSONObject health=imported.optJSONObject("days");
        JSONObject selected=new JSONObject();
        // A daily aggregate already includes other eligible apps and wearables.
        // A sensor-only day is a fallback. The two sources are never added.
        for(Iterator<String> it=device.keys();it.hasNext();){
            String key=it.next();
            selected.put(key,device.getInt(key));
        }
        if(health!=null)for(Iterator<String> it=health.keys();it.hasNext();){
            String key=it.next();
            int n=health.getInt(key);
            if(n>0 || !selected.has(key))selected.put(key,n);
        }
        return new JSONObject().put("values",selected).put("sensor",device)
            .put("health",health==null?new JSONObject():health).put("linked",connected)
            .put("updated",imported.optLong("updated",0));
    }
}
