package kr.framenote.camera;

import android.app.Activity;
import android.os.Build;

/** Route system Back through the same action as the toolbar only while needed. */
final class SystemBackGuard {
    private Runnable unregister;

    void update(Activity activity, boolean intercept) {
        if (!intercept) {
            clear();
        } else if (unregister == null && Build.VERSION.SDK_INT >= 33) {
            unregister = Api33.register(activity);
        }
    }

    void clear() {
        if (unregister == null) return;
        unregister.run();
        unregister = null;
    }

    @android.annotation.TargetApi(33)
    private static final class Api33 {
        static Runnable register(Activity activity) {
            android.window.OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback = activity::onBackPressed;
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return () -> dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }
}
