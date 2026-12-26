package kr.ojjuda.agit;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;

/** Foreground permission and device switch only. Never reads a position or starts sharing. */
public final class EnableLocationActivity extends Activity {
    private static final int PERMISSION = 53, RESOLVE = 54;
    private static final String ROUTE = "ojjuda://agit-location/enable";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean waiting;
    private boolean showing;
    private final Runnable timeout = this::offerSettings;

    static boolean enabled(Activity activity) {
        LocationManager manager = activity.getSystemService(LocationManager.class);
        if (manager == null) return true;
        try {
            if (Build.VERSION.SDK_INT >= 28) return manager.isLocationEnabled();
            return manager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                    || manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (RuntimeException unavailable) {
            return true;
        }
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent request = getIntent();
        if (!Intent.ACTION_VIEW.equals(request.getAction()) || !ROUTE.equals(request.getDataString())) {
            finish();
            return;
        }
        waiting = state != null && state.getBoolean("waiting");
        if (waiting) return;
        if (!DelegationService.allowed(this)) {
            waiting = true;
            requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION,
                    android.Manifest.permission.ACCESS_FINE_LOCATION}, PERMISSION);
            return;
        }
        ensureSwitch();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] grants) {
        super.onRequestPermissionsResult(code, names, grants);
        if (code != PERMISSION) return;
        waiting = false;
        if (DelegationService.allowed(this)) { ensureSwitch(); return; }
        if (grants.length == 0 || shouldShowRequestPermissionRationale(android.Manifest.permission.ACCESS_COARSE_LOCATION)) {
            finish();
            return;
        }
        showing = true;
        new AlertDialog.Builder(this)
                .setTitle("오쭈다 라운지 위치 권한이 꺼져 있어요")
                .setMessage("앱 설정에서 권한 → 위치를 선택해 주세요.")
                .setNegativeButton("취소", (dialog, which) -> finish())
                .setOnCancelListener(dialog -> finish())
                .setPositiveButton("오쭈다 라운지 설정", (dialog, which) -> {
                    showing = false;
                    waiting = true;
                    try {
                        startActivityForResult(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                android.net.Uri.parse("package:" + getPackageName())), PERMISSION);
                    } catch (RuntimeException unavailable) { finish(); }
                }).show();
    }

    private void ensureSwitch() {
        if (enabled(this)) { finish(); return; }
        handler.postDelayed(timeout, 5000);
        try {
            LocationRequest foreground = new LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, 10000L).build();
            LocationSettingsRequest settings = new LocationSettingsRequest.Builder()
                    .addLocationRequest(foreground).setAlwaysShow(true).build();
            LocationServices.getSettingsClient(this).checkLocationSettings(settings)
                    .addOnSuccessListener(result -> {
                        if (!busy()) {
                            if (enabled(this)) finish();
                            else offerSettings();
                        }
                    })
                    .addOnFailureListener(this::resolve);
        } catch (RuntimeException unavailable) {
            offerSettings();
        }
    }

    private boolean busy() { return waiting || showing || isFinishing() || isDestroyed(); }

    private void resolve(Exception error) {
        if (busy()) return;
        handler.removeCallbacks(timeout);
        if (enabled(this)) { finish(); return; }
        if (error instanceof ResolvableApiException) {
            try {
                waiting = true;
                ((ResolvableApiException) error).startResolutionForResult(this, RESOLVE);
                return;
            } catch (android.content.IntentSender.SendIntentException | RuntimeException unavailable) {
                waiting = false;
            }
        }
        offerSettings();
    }

    private void offerSettings() {
        if (busy()) return;
        handler.removeCallbacks(timeout);
        if (enabled(this)) { finish(); return; }
        showing = true;
        new AlertDialog.Builder(this)
                .setTitle("휴대폰 위치를 켤까요?")
                .setMessage("주변 맛집과 축제, 데이트 코스의 거리를 확인하려면 위치 설정에서 위치를 켜 주세요.")
                .setNegativeButton("나중에", (dialog, which) -> finish())
                .setOnCancelListener(dialog -> finish())
                .setPositiveButton("위치 설정 열기", (dialog, which) -> {
                    waiting = true;
                    try { startActivityForResult(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS), RESOLVE); }
                    catch (RuntimeException unavailable) { finish(); }
                }).show();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == RESOLVE) finish();
        if (code == PERMISSION) {
            waiting = false;
            if (DelegationService.allowed(this)) ensureSwitch();
            else finish();
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        out.putBoolean("waiting", waiting);
        super.onSaveInstanceState(out);
    }

    @Override protected void onDestroy() {
        handler.removeCallbacks(timeout);
        super.onDestroy();
    }
}
