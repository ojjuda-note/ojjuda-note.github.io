package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.DialogInterface;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
@LooperMode(LooperMode.Mode.PAUSED)
public class ReviewReturnTest {
    private void deliverManualPhoto(MainActivity camera,int id){
        MainActivity.Shot shot=new MainActivity.Shot();
        shot.id=-1;
        shot.sequence=++camera.sequence;
        shot.epoch=camera.epoch;
        finishSave(camera,id,shot);
    }

    private void finishSave(MainActivity camera,int id,MainActivity.Shot shot){
        Uri uri=Uri.parse("content://media/external/images/media/"+id);
        Bitmap bitmap=Bitmap.createBitmap(160,120,Bitmap.Config.ARGB_8888);
        bitmap.eraseColor(0xff878787);
        camera.getPreferences(0).edit().putString("latest",uri.toString()).apply();
        ReflectionHelpers.callInstanceMethod(camera,"afterSave",
                ClassParameter.from(Photo.Saved.class,new Photo.Saved(uri,bitmap,bitmap,null)),
                ClassParameter.from(MainActivity.Shot.class,shot));
    }

    private void finishAnalysis(MainActivity camera) throws Exception {
        camera.worker.submit(()->{}).get(10,TimeUnit.SECONDS);
        shadowOf(Looper.getMainLooper()).idle();
        assertNotNull(camera.recentReview);
    }

    private void returnToCamera(MainActivity camera,AlertDialog review){
        assertTrue(review.isShowing());
        review.getButton(DialogInterface.BUTTON_POSITIVE).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(review.isShowing());
        assertFalse(camera.dialogOpen);
    }

    @Test public void returningBeforeAnalysisFinishesKeepsCameraOpenUntilAnotherReview() throws Exception {
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();
            camera.autoReview=true;
            camera.connected=true;
            View galleryButton=(View)camera.thumbnail.getParent();
            CountDownLatch release=new CountDownLatch(1);
            camera.worker.submit(()->release.await(15,TimeUnit.SECONDS));
            try{
                deliverManualPhoto(camera,7193);
                assertNull(camera.recentReview);
                assertTrue(galleryButton.performClick());
                returnToCamera(camera,ShadowAlertDialog.getLatestAlertDialog());
            }finally{
                release.countDown();
            }
            finishAnalysis(camera);
            assertFalse(camera.dialogOpen);

            assertTrue(galleryButton.performClick());
            returnToCamera(camera,ShadowAlertDialog.getLatestAlertDialog());

            deliverManualPhoto(camera,7194);
            finishAnalysis(camera);
            assertTrue(camera.dialogOpen);
            returnToCamera(camera,ShadowAlertDialog.getLatestAlertDialog());
        }
    }

    @Test public void galleryReadCannotReopenAnOldReviewAfterWindowReturns() throws Exception {
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();
            camera.latest=Uri.parse("content://media/external/images/media/8292");
            CountDownLatch release=new CountDownLatch(1);
            camera.writer.submit(()->release.await(15,TimeUnit.SECONDS));
            try{
                camera.openLatest();
                owner.windowFocusChanged(false).windowFocusChanged(true);
            }finally{release.countDown();}
            camera.writer.submit(()->{}).get(10,TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            assertFalse(camera.dialogOpen);
            camera.openLatest();
            camera.writer.submit(()->{}).get(10,TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            assertTrue(camera.dialogOpen);
        }
    }

    @Test public void lateManualEditSaveCannotOpenReviewOverTheNewCameraSession(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();
            camera.autoReview=true;
            MainActivity.Shot shot=new MainActivity.Shot();
            shot.id=-1;shot.epoch=camera.epoch;shot.sequence=++camera.sequence;shot.chooseEdits=true;
            owner.windowFocusChanged(false).windowFocusChanged(true);
            camera.connected=true;
            finishSave(camera,8293,shot);
            assertFalse(camera.dialogOpen);
            assertEquals(Uri.parse("content://media/external/images/media/8293"),camera.latest);
            camera.openLatest();
            assertTrue(camera.dialogOpen);
        }
    }

    @Test public void stockCameraSaveCannotOpenReviewWhileAppWindowIsCovered(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();
            camera.autoReview=true;
            MainActivity.Shot shot=new MainActivity.Shot();
            shot.id=-1;shot.epoch=camera.epoch;shot.sequence=++camera.sequence;
            shot.sourceUri=Uri.parse("content://media/external/images/media/8294");
            owner.windowFocusChanged(false);
            assertTrue(camera.resumed);
            finishSave(camera,8294,shot);
            assertFalse(camera.dialogOpen);
            owner.windowFocusChanged(true);
            // Stock photos remain reviewable even without our own camera permission.
            shot.epoch=camera.epoch;shot.sequence=++camera.sequence;
            finishSave(camera,8295,shot);
            assertTrue(camera.dialogOpen);
        }
    }

    @Test public void pendingGalleryReadDoesNotCoverAnotherSheet() throws Exception {
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            camera.latest=Uri.parse("content://media/external/images/media/8197");
            camera.reviewPreview=null;
            camera.openLatest();
            camera.sheet(new AlertDialog.Builder(camera).setTitle("다른 메뉴"));
            AlertDialog menu=ShadowAlertDialog.getLatestAlertDialog();
            camera.writer.submit(()->{}).get(10,TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            assertSame(menu,ShadowAlertDialog.getLatestAlertDialog());
            assertTrue(menu.isShowing());
        }
    }
}
