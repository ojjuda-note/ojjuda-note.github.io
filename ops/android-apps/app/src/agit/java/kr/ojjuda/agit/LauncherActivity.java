package kr.ojjuda.agit;

import android.content.Intent;
import android.net.Uri;
import kr.ojjuda.play.AgitPlayLaunchUrl;

/** Reconstructed wrapper retaining the original component name. */
public class LauncherActivity extends kr.ojjuda.shell.SeasonalLauncherActivity {
    private static final int ENABLE_LOCATION = 315;
    private boolean waitingForLocation;

    @Override protected void onCreate(android.os.Bundle saved) {
        waitingForLocation = saved != null && saved.getBoolean("waitingForLocation");
        super.onCreate(saved);
    }

    @Override protected boolean shouldLaunchImmediately() {
        if (waitingForLocation) return false;
        if (!Intent.ACTION_MAIN.equals(getIntent().getAction()) || EnableLocationActivity.enabled(this)) return true;
        waitingForLocation = true;
        Intent request = new Intent(this, EnableLocationActivity.class)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("ojjuda://agit-location/enable"));
        try { startActivityForResult(request, ENABLE_LOCATION); return false; }
        catch (RuntimeException unavailable) { waitingForLocation = false; return true; }
    }

    @Override protected void onSaveInstanceState(android.os.Bundle out) {
        out.putBoolean("waitingForLocation", waitingForLocation);
        super.onSaveInstanceState(out);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == ENABLE_LOCATION && waitingForLocation) {
            waitingForLocation = false;
            launchTwa();
        }
    }

    @Override protected Uri getUrlForIntent(Intent intent) {
        Uri incoming = super.getUrlForIntent(intent);
        // ABH also uses this hook for EXTRA_ORIGINAL_LAUNCH_URL.
        return incoming == null ? null : Uri.parse(AgitPlayLaunchUrl.normalize(incoming.toString()));
    }

    @Override protected Uri getLaunchingUrl() {
        // Preserve ABH's standard Activity/new-task lifecycle for every entry.
        return Uri.parse(AgitPlayLaunchUrl.normalize(super.getLaunchingUrl().toString()))
                .buildUpon().appendQueryParameter("agit_location_settings", "1").build();
    }
}
