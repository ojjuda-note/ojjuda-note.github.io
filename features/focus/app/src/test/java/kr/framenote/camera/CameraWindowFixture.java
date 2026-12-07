package kr.framenote.camera;

import android.os.Looper;
import android.view.View;
import java.time.Duration;
import org.robolectric.Robolectric;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.util.ReflectionHelpers;

final class CameraWindowFixture {
    private CameraWindowFixture() {}

    static ActivityController<MainActivity> open() {
        ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).setup();
        showWindow(screen);
        return screen.windowFocusChanged(true);
    }

    static void showWindow(ActivityController<MainActivity> screen) {
        View decor=screen.get().getWindow().getDecorView();
        Object root=ReflectionHelpers.callInstanceMethod(decor,"getViewRootImpl");
        // Robolectric has no system window manager to send the app-visibility notification.
        ReflectionHelpers.callInstanceMethod(root,"handleAppVisibility",
                ReflectionHelpers.ClassParameter.from(boolean.class,true));
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(32));
    }
}
