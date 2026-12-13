package kr.ojjuda.shell;

import android.os.Bundle;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import com.google.androidbrowserhelper.trusted.SessionStore;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;
import com.google.androidbrowserhelper.trusted.TwaProviderPicker;
import kr.ojjuda.play.LocationBrowserPolicy;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The actual TWA activity stays enabled; only MAIN/LAUNCHER aliases are switched. */
public class SeasonalLauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    private static final ExecutorService REFRESH = Executors.newSingleThreadExecutor();
    // Only the two affected wrappers use the alternate provider. No phone
    // default, app permission, stored login or coordinates are read or changed.
    @Override protected TwaLauncher createTwaLauncher() {
        String app = getPackageName();
        if (LocationBrowserPolicy.usesGpsWrapper(app)) {
            try {
                String selected = TwaProviderPicker.pickProvider(getPackageManager()).provider;
                if (LocationBrowserPolicy.SAMSUNG.equals(selected)) {
                    Intent service = new Intent("android.support.customtabs.action.CustomTabsService")
                            .setPackage(LocationBrowserPolicy.CHROME);
                    ResolveInfo result = getPackageManager().resolveService(service, 0);
                    boolean available = result != null && result.serviceInfo != null
                            && result.serviceInfo.exported && result.serviceInfo.enabled
                            && LocationBrowserPolicy.CHROME.equals(result.serviceInfo.packageName);
                    if (LocationBrowserPolicy.preferChrome(app, selected, available)) {
                        return new TwaLauncher(this, LocationBrowserPolicy.CHROME,
                                SessionStore.makeSessionId(getTaskId()), new SharedPreferencesTokenStore(this));
                    }
                }
            } catch (RuntimeException unavailable) {
                // A profile may hide the alternate package. Keep the standard fallback.
            }
        }
        return super.createTwaLauncher();
    }

    @Override protected void onCreate(Bundle state) {
        SeasonalIconController.applyLocal(getApplicationContext());
        SeasonalIconScheduler.schedule(getApplicationContext());
        super.onCreate(state);
        android.content.Context app = getApplicationContext();
        REFRESH.submit(() -> {
            if (CalendarStore.refreshIfDue(app)) SeasonalIconController.applyLocal(app);
        });
    }
}
