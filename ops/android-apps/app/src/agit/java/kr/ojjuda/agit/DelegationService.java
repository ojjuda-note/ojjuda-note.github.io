package kr.ojjuda.agit;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;

/** Notifications only. Location is never delegated by shared website origin. */
public final class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    static boolean allowed(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

}
