package kr.framenote.camera;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.provider.MediaStore;

final class StockCamera {
    private static final String SAMSUNG_CAMERA="com.sec.android.app.camera";

    static boolean open(Activity host) {
        try {
            // Android uses the user's preferred camera, or lets them choose one.
            host.startActivity(new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA));
            return true;
        } catch(ActivityNotFoundException missing) {
            return openLauncherOnlyCamera(host);
        } catch(SecurityException blocked) {
            return false;
        }
    }

    private static boolean openLauncherOnlyCamera(Activity host) {
        if(!"samsung".equalsIgnoreCase(Build.MANUFACTURER) && !"samsung".equalsIgnoreCase(Build.BRAND))
            return false;
        // Some Samsung cameras expose only their ordinary launcher to other apps.
        Intent launcher=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(SAMSUNG_CAMERA);
        try {
            PackageManager pm=host.getPackageManager();
            ResolveInfo target=pm.resolveActivity(launcher,0);
            ActivityInfo camera=target==null?null:target.activityInfo;
            if(camera==null || !SAMSUNG_CAMERA.equals(camera.packageName) || !camera.exported || !camera.enabled)
                return false;
            ApplicationInfo app=camera.applicationInfo;
            if(app==null || !app.enabled || (app.flags&(ApplicationInfo.FLAG_SYSTEM|ApplicationInfo.FLAG_UPDATED_SYSTEM_APP))==0)
                return false;
            host.startActivity(launcher.setComponent(new ComponentName(camera.packageName,camera.name)));
            return true;
        } catch(ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }
}
