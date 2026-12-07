package kr.framenote.camera;

import android.Manifest;
import android.content.ComponentName;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.os.Looper;
import android.view.MotionEvent;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.provider.MediaStore;
import android.view.View;
import android.widget.Button;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowBuild;
import org.robolectric.shadows.ShadowPackageManager;
import org.robolectric.shadows.ShadowToast;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class StockCameraTest {
    private static final String SAMSUNG="com.sec.android.app.camera";
    private static final String STILL=MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA;

    @Before public void checkInstalledActivities() {
        shadowOf(RuntimeEnvironment.getApplication()).checkActivities(true);
    }

    private ComponentName installCamera(String pkg,boolean still,boolean launcher) {
        return installCamera(pkg,still,launcher,true);
    }

    private ComponentName installCamera(String pkg,boolean still,boolean launcher,boolean system) {
        ShadowPackageManager manager=shadowOf(RuntimeEnvironment.getApplication().getPackageManager());
        ApplicationInfo app=new ApplicationInfo();
        app.packageName=pkg;app.flags=system?ApplicationInfo.FLAG_SYSTEM:0;app.enabled=true;
        PackageInfo data=new PackageInfo();data.packageName=pkg;data.applicationInfo=app;
        ActivityInfo info=new ActivityInfo();info.packageName=pkg;info.name=pkg+".Camera";info.applicationInfo=app;
        info.exported=true;info.enabled=true;
        manager.installPackage(data);manager.addOrUpdateActivity(info);
        ComponentName component=new ComponentName(pkg,info.name);
        if(still) {
            IntentFilter filter=new IntentFilter(STILL);filter.addCategory(Intent.CATEGORY_DEFAULT);
            manager.addIntentFilterForActivity(component,filter);
        }
        if(launcher) {
            IntentFilter filter=new IntentFilter(Intent.ACTION_MAIN);filter.addCategory(Intent.CATEGORY_LAUNCHER);
            manager.addIntentFilterForActivity(component,filter);
        }
        return component;
    }

    private ActivityController<MainActivity> photoScreen() {
        ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).create();
        life.get().getPreferences(0).edit().putBoolean("cameraPermissionRequested",true).commit();
        return life.start().resume().visible();
    }

    private Button stock(MainActivity host) {
        String label="기본카메라";
        View found=FocusSettingsTest.find(host.root,label);assertTrue(found instanceof Button);
        assertEquals(label,found.getContentDescription());assertEquals(label,found.getTooltipText());assertTrue(found.isFocusable());
        return (Button)found;
    }

    private void assertOrdinaryCamera(Intent intent,String pkg,String action) {
        assertNotNull(intent);assertEquals(action,intent.getAction());
        if(STILL.equals(action)) {
            assertNull(intent.getPackage());assertNull(intent.getComponent());
            assertNull(intent.getExtras());
        }
        String target=intent.getComponent()==null?intent.getPackage():intent.getComponent().getPackageName();
        if(target==null)target=intent.resolveActivity(RuntimeEnvironment.getApplication().getPackageManager()).getPackageName();
        assertEquals(pkg,target);
        assertEquals(0,intent.getFlags()&(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TASK
                |Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED|Intent.FLAG_ACTIVITY_NO_HISTORY));
        assertFalse(intent.hasExtra(MediaStore.EXTRA_OUTPUT));assertNull(intent.getData());assertNull(intent.getClipData());
    }

    @Test public void galaxyRespectsAnotherPreferredCameraWithoutFocusCameraAccess() {
        ShadowBuild.setManufacturer("samsung");
        ComponentName galaxy=installCamera(SAMSUNG,true,true);
        ComponentName preferred=installCamera("com.example.chosen",true,false,false);
        PackageManager pm=RuntimeEnvironment.getApplication().getPackageManager();
        IntentFilter filter=new IntentFilter(STILL);filter.addCategory(Intent.CATEGORY_DEFAULT);
        pm.addPreferredActivity(filter,IntentFilter.MATCH_CATEGORY_EMPTY,new ComponentName[]{galaxy,preferred},preferred);
        assertEquals(preferred,new Intent(STILL).resolveActivity(pm));
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();
            assertEquals(PackageManager.PERMISSION_DENIED,host.checkSelfPermission(Manifest.permission.CAMERA));
            assertFalse(host.connected);
            Button button=stock(host);assertTrue(button.isEnabled());
            assertTrue(button.performClick());assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),preferred.getPackageName(),STILL);
            button.performClick();host.videoMode.performClick();assertNull(shadowOf(host).getNextStartedActivity());
            assertFalse(host.isFinishing());
        }
    }

    private Rect bounds(View button) {
        int[] xy=new int[2];button.getLocationInWindow(xy);
        return new Rect(xy[0],xy[1],xy[0]+button.getWidth(),xy[1]+button.getHeight());
    }

    @Test public void stockButtonKeepsVisibleTapTargetOverPermissionCoverInBothOrientations() {
        ShadowBuild.setManufacturer("samsung");installCamera(SAMSUNG,true,true);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();Button button=stock(host);
            for(int[] size:new int[][]{{320,580},{580,320}}){
                host.root.measure(View.MeasureSpec.makeMeasureSpec(size[0],View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(size[1],View.MeasureSpec.EXACTLY));
                host.root.layout(0,0,size[0],size[1]);
                Rect hit=bounds(button),root=bounds(host.root);
                assertTrue(bounds(host.viewport).contains(hit));assertTrue(hit.width()>=48&&hit.height()>=48);
                assertFalse(Rect.intersects(hit,bounds(host.look)));assertFalse(Rect.intersects(hit,bounds(host.auto)));
                assertTrue(host.permissionBox.isShown());
                float x=hit.exactCenterX()-root.left,y=hit.exactCenterY()-root.top;
                for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
                    MotionEvent touch=MotionEvent.obtain(100,120,action,x,y,0);
                    try{assertTrue(host.root.dispatchTouchEvent(touch));}finally{touch.recycle();}
                }
                shadowOf(Looper.getMainLooper()).idle();
                assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),SAMSUNG,STILL);
                life.pause().resume();
            }
        }
    }

    @Test @Config(qualifiers="ko-rKR-night-mdpi")
    public void genericNightPhotoLaunchAndBackReleaseAndReopenTheFocusLensAndKeepSelections() {
        ShadowBuild.setManufacturer("generic");ShadowBuild.setBrand("generic");
        String stockPackage="com.example.stockcamera";
        installCamera(stockPackage,true,false);
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();host.chooseLook(CameraFilter.SEPIA.key);
            SurfaceTexture preview=new SurfaceTexture(0);
            LensLifecycle camera=new LensLifecycle(host);host.lens=camera;
            host.view.setSurfaceTexture(preview);assertTrue(host.view.isAvailable());
            camera.front=true;camera.manualZoom=true;camera.manualRatio=1.75f;host.connected=true;host.updateControls();
            Button button=stock(host);assertTrue(button.performClick());
            assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),stockPackage,STILL);
            life.pause().stop();assertFalse(host.resumed);assertTrue(camera.closed>0);
            assertFalse(host.isFinishing());
            // The external photo activity closes on system Back, returning to this instance.
            life.restart().start().resume().visible().topActivityResumed(true);
            CameraWindowFixture.showWindow(life);
            life.windowFocusChanged(true);
            assertSame(host,life.get());assertTrue(host.resumed);assertTrue(camera.opened>0);assertTrue(button.isEnabled());
            assertEquals(CameraFilter.SEPIA.key,host.style);assertTrue(camera.front);assertTrue(camera.manualZoom);
            assertEquals(1.75f,camera.manualRatio,0);
            assertNull(shadowOf(host).getNextStartedActivity());
            button.performClick();assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),stockPackage,STILL);
            preview.release();
        }
    }
    private static final class LensLifecycle extends Lens {
        int opened,closed;
        LensLifecycle(MainActivity host){super(host,host.view,host);}
        @Override void open(){opened++;}
        @Override void close(){closed++;super.close();}
    }

    @Test @Config(sdk={29,35}) public void pixelUsesTheRegisteredCameraWithTheSameButton() {
        assertBrandedCamera("Google","com.google.android.GoogleCamera");
    }

    @Test public void xiaomiUsesTheRegisteredCameraWithTheSameButton() {
        assertBrandedCamera("Xiaomi","com.android.camera");
    }

    private void assertBrandedCamera(String brand,String pkg) {
        ShadowBuild.setManufacturer(brand);ShadowBuild.setBrand(brand);
        installCamera(pkg,true,false);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();stock(host).performClick();
            assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),pkg,STILL);
        }
    }

    @Test public void ambiguousStillHandlersArePassedToAndroidsOwnResolver() {
        ShadowBuild.setManufacturer("samsung");
        installCamera(SAMSUNG,true,true);installCamera("com.example.other",true,false,false);
        PackageManager pm=RuntimeEnvironment.getApplication().getPackageManager();
        shadowOf(pm).setShouldShowActivityChooser(true);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();stock(host).performClick();
            Intent sent=shadowOf(host).getNextStartedActivity();
            assertNotNull(sent);assertEquals(STILL,sent.getAction());
            assertNull(sent.getComponent());assertNull(sent.getPackage());assertNull(sent.getExtras());
            ComponentName resolver=sent.resolveActivity(pm);assertNotNull(resolver);
            assertNotEquals(SAMSUNG,resolver.getPackageName());
            assertNotEquals("com.example.other",resolver.getPackageName());
        }
    }

    @Test public void untrustedSamsungLauncherOnlyPackageCannotBeSubstituted() {
        ShadowBuild.setManufacturer("samsung");installCamera(SAMSUNG,false,true,false);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();stock(host).performClick();
            assertNull(shadowOf(host).getNextStartedActivity());
            assertEquals("기본카메라를 열 수 없어요",ShadowToast.getTextOfLatestToast());
        }
    }

    @Test public void aCameraPolicyDenialDoesNotTriggerTheSamsungLauncherFallback() {
        ShadowBuild.setManufacturer("samsung");installCamera(SAMSUNG,false,true);
        android.app.Activity restricted=new android.app.Activity() {
            @Override public void startActivity(Intent intent) {
                assertEquals(STILL,intent.getAction());
                throw new SecurityException("Camera blocked in this profile");
            }
        };
        assertFalse(StockCamera.open(restricted));
    }

    @Test public void galaxyLauncherFallbackStaysInSameTask(){
        ShadowBuild.setManufacturer("samsung");
        ComponentName launcher=installCamera(SAMSUNG,false,true);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();stock(host).performClick();
            Intent intent=shadowOf(host).getNextStartedActivity();assertOrdinaryCamera(intent,SAMSUNG,Intent.ACTION_MAIN);
            assertEquals(launcher,intent.getComponent());
        }
    }

    @Test @Config(qualifiers="ko-rKR-sw600dp-mdpi")
    public void aospTabletWithoutCameraHandlerRecoversWhilePendingFocusShotCannotBeInterrupted(){
        ShadowBuild.setManufacturer("generic");ShadowBuild.setBrand("generic");
        shadowOf(RuntimeEnvironment.getApplication()).checkActivities(true);
        try(ActivityController<MainActivity> life=photoScreen()){
            MainActivity host=life.get();Button button=stock(host);
            button.performClick();assertNull(shadowOf(host).getNextStartedActivity());assertEquals("기본카메라를 열 수 없어요",ShadowToast.getTextOfLatestToast());
            assertTrue(button.isEnabled());
            String pkg="com.example.stockcamera";installCamera(pkg,true,false);
            host.lens.pending=true;host.updateControls();button.performClick();
            assertNull(shadowOf(host).getNextStartedActivity());
            host.lens.pending=false;host.saving=true;host.updateControls();button.performClick();
            assertNull(shadowOf(host).getNextStartedActivity());
            host.saving=false;host.updateControls();button.performClick();
            assertOrdinaryCamera(shadowOf(host).getNextStartedActivity(),pkg,STILL);
        } finally { shadowOf(RuntimeEnvironment.getApplication()).checkActivities(false); }
    }
}
