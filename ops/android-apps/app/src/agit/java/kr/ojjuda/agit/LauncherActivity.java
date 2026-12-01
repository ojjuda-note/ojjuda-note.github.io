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
        // Preserve ABH's standard Activity/new-task lifecycle for every entry.
        return Uri.parse(AgitPlayLaunchUrl.normalize(super.getLaunchingUrl().toString()));
    }
}
