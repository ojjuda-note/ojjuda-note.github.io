package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

/** Automatic walking is separate from GPS and requires a one-time informed opt-in. */
public final class WalkAccess {
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("lifetimeWalk",0);}
    public static boolean asked(Context c){return prefs(c).getBoolean("asked",false);}
    public static void answer(Context c,boolean yes){
        prefs(c).edit().putBoolean("asked",true).putBoolean("consent",yes).putBoolean("paused",false).apply();
    }
    static void pause(Context c){prefs(c).edit().putBoolean("paused",true).apply();}
    public static boolean allowed(Context c){
        return prefs(c).getBoolean("consent",false)
            && (Build.VERSION.SDK_INT<29 || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)==PackageManager.PERMISSION_GRANTED)
            && Recording.alertsEnabled(c);
    }
    static boolean canResume(Context c){return allowed(c)&&!prefs(c).getBoolean("paused",false);}
    private static final String ROUTE="autoRoute";
    public static boolean routeAsked(Context c){return prefs(c).contains(ROUTE);}
    public static boolean routeEnabled(Context c){return prefs(c).getBoolean(ROUTE,false);}
    public static void route(Context c,boolean yes){
        prefs(c).edit().putBoolean(ROUTE,yes).apply();
        if(!yes)c.stopService(new android.content.Intent(c,PathService.class));
    }
    static boolean routeAllowed(Context c){
        return routeEnabled(c)&&Recording.alertsEnabled(c)
            && c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    public static void ensureRoute(android.app.Activity c){
        if(PathService.active||!routeAllowed(c))return;
        try{Recording.begin(c,PathService.class);}
        catch(RuntimeException e){Recording.issue="위치 설정을 확인하고 앱을 다시 열어 주세요.";}
    }
    public static void ensure(Context c,boolean reopen){
        // Never start a location service from a boot receiver.
        if(c instanceof android.app.Activity)ensureRoute((android.app.Activity)c);
        if(!allowed(c))return;
        if(reopen)prefs(c).edit().putBoolean("paused",false).apply();
        if(!canResume(c)||WalkService.active)return;
        try{Recording.begin(c,WalkService.class);}
        catch(RuntimeException e){Recording.issue="앱을 열고 만보기 권한을 확인해 주세요.";}
    }
}
