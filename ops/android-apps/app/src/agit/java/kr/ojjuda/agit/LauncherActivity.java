package kr.ojjuda.agit;

import android.content.Intent;
import android.net.Uri;
import kr.ojjuda.play.AgitPlayLaunchUrl;

/** Reconstructed wrapper retaining the original component name. */
public class LauncherActivity extends kr.ojjuda.shell.SeasonalLauncherActivity {
    @Override protected Uri getUrlForIntent(Intent intent) {
        Uri incoming = super.getUrlForIntent(intent);
        // ABH also uses this hook for EXTRA_ORIGINAL_LAUNCH_URL.
        return incoming == null ? null : Uri.parse(AgitPlayLaunchUrl.normalize(incoming.toString()));
    }

    @Override protected Uri getLaunchingUrl() {
        Uri entry = Uri.parse(AgitPlayLaunchUrl.normalize(super.getLaunchingUrl().toString()));
        // Only Agit owns /agit/. World links used by other apps stay untouched.
        Uri.Builder launch = entry.buildUpon();
        if ("/world.html".equals(entry.getPath())) launch.path("/agit/app.html");
        return launch.appendQueryParameter("agit_location_settings", "2").build();
    }
}
