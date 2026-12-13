package kr.ojjuda.agit;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.location.Location;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.google.android.gms.location.CurrentLocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.android.gms.tasks.CancellationTokenSource;
import org.json.JSONException;
import org.json.JSONObject;

/** A foreground, single-use read. No access to login, shared positions or the network. */
public final class OutingFixActivity extends Activity {
    private static final int PERMISSION = 72;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final CancellationTokenSource cancellation = new CancellationTokenSource();
    private OutingLauncher.Channel channel;
    private String id, feature;
    private AlertDialog progress;
    private boolean measuring, done;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri uri = getIntent().getData();
        if (state != null || !android.content.Intent.ACTION_VIEW.equals(getIntent().getAction())
                || uri == null || !uri.toString().matches("ojjuda://agit-location/fix[?]id=[a-f0-9-]{36}&feature=(restaurants|festival|date|planner|doori)")) {
            finish();
            return;
        }
        id = uri.getQueryParameter("id");
        feature = uri.getQueryParameter("feature");
        getIntent().setData(null);
        channel = OutingLauncher.claim(id);
        if (channel == null) { finish(); return; }
        if (DelegationService.allowed(this)) measure();
        else requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION}, PERMISSION);
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] grants) {
        super.onRequestPermissionsResult(request, names, grants);
        if (request != PERMISSION || done) return;
        if (DelegationService.allowed(this)) measure();
        else fail("denied");
    }

    @android.annotation.SuppressLint("MissingPermission")
    private void measure() {
        if (!channel.current(id) || !DelegationService.allowed(this)) { fail("denied"); return; }
        if (!EnableLocationActivity.enabled(this)) { fail("unavailable"); return; }
        measuring = true;
        progress = new AlertDialog.Builder(this)
                .setMessage("내 위치를 확인하고 있어요.")
                .setNegativeButton("취소", (dialog, which) -> fail("cancelled"))
                .setOnCancelListener(dialog -> fail("cancelled")).show();
        handler.postDelayed(() -> fail("timeout"), 14500);
        try {
            CurrentLocationRequest request = new CurrentLocationRequest.Builder()
                    .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                    .setMaxUpdateAgeMillis(5000L).setDurationMillis(14000L).build();
            LocationServices.getFusedLocationProviderClient(this)
                    .getCurrentLocation(request, cancellation.getToken())
                    .addOnSuccessListener(this::receive)
                    .addOnFailureListener(error -> fail(error instanceof SecurityException ? "denied" : "unavailable"));
        } catch (SecurityException denied) { fail("denied"); }
        catch (RuntimeException unavailable) { fail("unavailable"); }
    }

    private void receive(Location fix) {
        if (done) return;
        if (!DelegationService.allowed(this)) { fail("denied"); return; }
        if (fix == null || !EnableLocationActivity.enabled(this)) { fail("unavailable"); return; }
        long age = (SystemClock.elapsedRealtimeNanos() - fix.getElapsedRealtimeNanos()) / 1000000L;
        if (age < 0 || age > 60000 || !fix.hasAccuracy() || fix.getAccuracy() < 0 || fix.getAccuracy() > 5000) {
            fail("inaccurate"); return;
        }
        try {
            send(new JSONObject().put("latitude", fix.getLatitude()).put("longitude", fix.getLongitude())
                    .put("accuracy", fix.getAccuracy()).put("capturedAt", System.currentTimeMillis() - age));
        } catch (JSONException invalid) { fail("inaccurate"); }
    }

    private void fail(String reason) {
        try { send(new JSONObject().put("error", reason)); }
        catch (JSONException invalid) { finish(); }
    }
    private void send(JSONObject result) {
        if (done) return;
        done = true;
        handler.removeCallbacksAndMessages(null);
        cancellation.cancel();
        if (progress != null) progress.dismiss();
        if (channel != null) channel.complete(id, feature, result);
        finish();
    }
    @Override protected void onStop() {
        if (measuring && !done) fail("cancelled");
        super.onStop();
    }
    @Override protected void onDestroy() {
        if (channel != null && !done) fail("cancelled");
        super.onDestroy();
    }
}
