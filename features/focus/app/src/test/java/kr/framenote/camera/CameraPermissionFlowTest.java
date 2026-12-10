package kr.framenote.camera;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.provider.Settings;
import android.view.TextureView;
import android.view.View;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class CameraPermissionFlowTest {
    private static final String CAMERA = Manifest.permission.CAMERA;

    private static void permissionResult(MainActivity camera, Integer result) {
        Intent data = result == null ? null : new Intent()
                .putExtra("android.content.pm.extra.REQUEST_PERMISSIONS_NAMES", new String[]{CAMERA})
                .putExtra("android.content.pm.extra.REQUEST_PERMISSIONS_RESULTS", new int[]{result});
        // Dispatch through the framework so it also clears the outstanding permission request.
        ReflectionHelpers.callInstanceMethod(Activity.class,camera,"dispatchRequestPermissionsResult",
                from(int.class,41),from(Intent.class,data));
    }

    private static void assertCameraRequest(MainActivity camera) {
        Intent started=shadowOf(camera).getNextStartedActivity();
        if(started!=null)assertNotEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,started.getAction());
        assertTrue(camera.cameraPermissionPending);
        assertEquals(41,shadowOf(camera).getLastRequestedPermission().requestCode);
    }

    @Test public void interruptedPermissionDialogCanBeRequestedAgainFromCameraButton() {
        try (ActivityController<MainActivity> screen = Robolectric.buildActivity(MainActivity.class).create().start().resume()) {
            MainActivity camera = screen.get();
            if(!camera.cameraPermissionPending)camera.permissionButton.performClick();
            assertTrue(camera.cameraPermissionPending);
            permissionResult(camera,null);
            assertFalse(camera.cameraPermissionPending);
            camera.permissionButton.performClick();
            assertCameraRequest(camera);
        }
    }

    @Test public void expiredTemporaryGrantCanBeRequestedAgainWithoutOpeningSettings() {
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(CAMERA);
        try (ActivityController<MainActivity> screen = CameraWindowFixture.open()) {
            MainActivity camera = screen.get();
            assertEquals(PackageManager.PERMISSION_GRANTED,camera.checkSelfPermission(CAMERA));
            assertTrue(camera.getPreferences(0).getBoolean("cameraPermissionRequested", false));
            screen.pause().stop();
            shadowOf(RuntimeEnvironment.getApplication()).denyPermissions(CAMERA);
            screen.restart().start().resume().visible();
            assertEquals(View.VISIBLE,camera.permissionBox.getVisibility());
            camera.permissionButton.performClick();
            assertCameraRequest(camera);
        }
    }

    @Test public void deniedPermissionLeavesNoUsableShutterWhenRecheckedOnAnOpenCamera() {
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(CAMERA);
        try (ActivityController<MainActivity> screen = CameraWindowFixture.open()) {
            MainActivity camera = screen.get();
            class RecordingLens extends Lens {
                int requests;
                RecordingLens(MainActivity owner) { super(owner,owner.view,owner); }
                @Override boolean captureAvailable() { return true; }
                @Override boolean shoot(int people,float motion,float shake,boolean merge) { requests++;return true; }
            }
            RecordingLens lens = new RecordingLens(camera);
            camera.lens = lens;
            camera.connected = true;
            int initial = lens.gen;
            shadowOf(RuntimeEnvironment.getApplication()).denyPermissions(CAMERA);
            camera.access(false);
            camera.capture();
            assertEquals(0, lens.requests);
            assertFalse(camera.connected);
            assertTrue(lens.gen > initial);
            assertEquals(View.VISIBLE,camera.permissionBox.getVisibility());
        }
    }

    @Test public void settingsCanRestoreAskEveryTimeWithoutGrantingYet() {
        try (ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).create().start().resume()) {
            MainActivity camera=screen.get();
            permissionResult(camera,PackageManager.PERMISSION_DENIED);
            camera.permissionButton.performClick();
            permissionResult(camera,PackageManager.PERMISSION_DENIED);
            camera.permissionButton.performClick();
            assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,shadowOf(camera).getNextStartedActivity().getAction());
            screen.pause().resume();
            camera.permissionButton.performClick();
            assertCameraRequest(camera);
        }
    }

    @Test public void permanentDenialOpensSettingsAndForegroundGrantClearsTheDenial() {
        try (ActivityController<MainActivity> screen = CameraWindowFixture.open()) {
            MainActivity camera = screen.get();
            permissionResult(camera,PackageManager.PERMISSION_DENIED);
            camera.permissionButton.performClick();
            assertCameraRequest(camera);
            permissionResult(camera,PackageManager.PERMISSION_DENIED);
            camera.permissionButton.performClick();
            Intent settings = shadowOf(camera).getNextStartedActivity();
            assertNotNull(settings);
            assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, settings.getAction());
            assertEquals("package:"+camera.getPackageName(), settings.getDataString());
            screen.pause();
            shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(CAMERA);
            permissionResult(camera,PackageManager.PERMISSION_GRANTED);
            final int[] opens = {0};
            android.view.ViewGroup.LayoutParams frame = camera.view.getLayoutParams();
            camera.view = new TextureView(camera) { @Override public boolean isAvailable() { return true; } };
            camera.view.setLayoutParams(frame);
            camera.lens = new Lens(camera,camera.view,camera) { @Override void open() { opens[0]++; } };
            camera.access(false);
            assertEquals(0,opens[0]);
            screen.resume().windowFocusChanged(true);
            assertTrue(opens[0]>0);
            assertEquals(View.GONE,camera.permissionBox.getVisibility());
            shadowOf(RuntimeEnvironment.getApplication()).denyPermissions(CAMERA);
            camera.access(true);
            assertCameraRequest(camera);
        }
    }
}
