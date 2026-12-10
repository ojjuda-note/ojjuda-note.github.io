package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.DialogInterface;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.io.FileOutputStream;
import java.io.File;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.Robolectric;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;
import org.robolectric.Shadows;
import org.robolectric.shadows.ShadowAlertDialog;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import android.net.Uri;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class BurstAlbumTest {
    @Test public void onlyAdjacentMatchingAutoPhotosJoinTheSameScene(){
        BurstAlbum.Run run=new BurstAlbum.Run();
        int[] gray={0x505050},near={0x5c595e},other={0xb4b402};
        String first=run.group("back",1,100,gray);
        assertEquals(first,run.group("back",2,650,near));
        String newView=run.group("back",3,1200,other);
        assertNotEquals(first,newView);
        String afterManual=run.group("back",5,1900,other);
        assertNotEquals(newView,afterManual);
        String afterPause=run.group("back",6,5900,other);
        assertNotEquals(afterManual,afterPause);
        assertNotEquals(afterPause,run.group("front",7,6400,other));
    }

    @Test public void focusNearEyesCanOutrankSharperBackground(){
        RectF eyes=new RectF(.25f,.25f,.75f,.75f);
        Bitmap focused=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        Bitmap behind=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        for(int y=0;y<128;y++)for(int x=0;x<128;x++){
            int v=(x/3)%2==0?54:192,pattern=Color.rgb(v,v,v);
            boolean inside=eyes.contains((x+.5f)/128,(y+.5f)/128);
            focused.setPixel(x,y,inside?pattern:Color.GRAY);
            behind.setPixel(x,y,inside?Color.GRAY:pattern);
        }
        assertTrue(BurstAlbum.measure(behind,null,0).quality>BurstAlbum.measure(focused,null,0).quality);
        RectF[] region={eyes};
        assertTrue(BurstAlbum.measure(focused,region,.1f).quality>BurstAlbum.measure(behind,region,0).quality);
        assertTrue(BurstAlbum.measure(focused,region,0).quality>BurstAlbum.measure(focused,region,.5f).quality);
        focused.recycle();behind.recycle();
    }

    @Test public void cameraThumbnailStartsAtBestPhotoAndCanBrowseEveryFrame() throws Exception{
        try(ActivityController<MainActivity> activity=
                    Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=activity.get();
            String batch=UUID.randomUUID().toString();
            Bitmap pixels=Bitmap.createBitmap(20,24,Bitmap.Config.ARGB_8888);
            Uri latest=null;
            for(int i=0;i<3;i++){
                File file=new File(camera.getCacheDir(),batch+i+".png");
                try(FileOutputStream stream=new FileOutputStream(file)){
                    pixels.compress(Bitmap.CompressFormat.PNG,100,stream);
                }
                latest=Uri.fromFile(file);
                BurstAlbum.get(camera).add(batch,latest,i==1?8:1,100+i);
            }
            pixels.recycle();
            camera.latest=latest;
            camera.getPreferences(0).edit().putString("latest",latest.toString()).putString("latestBurst",batch).apply();
            ((View)camera.thumbnail.getParent()).performClick();
            drain(camera);
            AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
            View content=dialog.getWindow().getDecorView();
            assertNotNull(text(content,"대표 컷"));
            assertFalse(text(content,"다음").isShown());
            assertTrue(text(content,"다른 2장 보기").performClick());
            assertTrue(text(content,"다음").isShown());
            assertNotNull(text(content,"대표 컷 · 2 / 3"));
            assertTrue(text(content,"다음").performClick());
            drain(camera);
            assertNotNull(text(content,"3 / 3"));
            assertFalse(text(content,"다음").isEnabled());
            text(content,"접기").performClick();
            drain(camera);
            assertNotNull(text(content,"대표 컷"));
            assertFalse(text(content,"다음").isShown());
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).performClick();
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertFalse(camera.dialogOpen);
        }
    }

    @Test public void completedBurstKeepsCameraOpenUnlessReviewWasEnabled() throws Exception {
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();camera.connected=true;
            String batch=UUID.randomUUID().toString();
            Bitmap image=Bitmap.createBitmap(20,24,Bitmap.Config.ARGB_8888);
            Uri latest=null;
            for(int i=0;i<2;i++){
                File f=new File(camera.getCacheDir(),batch+i+".png");
                try(FileOutputStream out=new FileOutputStream(f)){image.compress(Bitmap.CompressFormat.PNG,100,out);}
                latest=Uri.fromFile(f);
                BurstAlbum.get(camera).add(batch,latest,5-i,1000+i);
            }
            camera.getPreferences(0).edit().putString("latest",latest.toString()).putString("latestBurst",batch).apply();
            MainActivity.Shot shot=new MainActivity.Shot();
            shot.id=-1;shot.automatic=true;shot.sequence=camera.sequence;shot.epoch=camera.epoch;
            ReflectionHelpers.callInstanceMethod(camera,"afterSave",
                    ClassParameter.from(Photo.Saved.class,new Photo.Saved(latest,image,image,null)),
                    ClassParameter.from(MainActivity.Shot.class,shot));
            Runnable backgroundReview=camera.pendingReview;
            assertNotNull(backgroundReview);camera.main.removeCallbacks(backgroundReview);
            backgroundReview.run();
            camera.worker.submit(()->{}).get(10,TimeUnit.SECONDS);
            drain(camera);
            assertFalse(camera.dialogOpen);
            camera.getPreferences(0).edit().putBoolean("burstBestReview",true).apply();
            ReflectionHelpers.callInstanceMethod(camera,"afterSave",
                    ClassParameter.from(Photo.Saved.class,new Photo.Saved(latest,image,image,null)),
                    ClassParameter.from(MainActivity.Shot.class,shot));
            Runnable waiting=camera.pendingReview;
            assertNotNull(waiting);camera.main.removeCallbacks(waiting);
            camera.saving=true;waiting.run();assertFalse(camera.dialogOpen);
            camera.main.removeCallbacks(waiting);camera.saving=false;waiting.run();drain(camera);
            assertTrue(camera.dialogOpen);assertEquals(batch,camera.reviewedBurst);
            AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
            assertNotNull(text(dialog.getWindow().getDecorView(),"다른 1장 보기"));
            dialog.dismiss();Shadows.shadowOf(Looper.getMainLooper()).idle();
            waiting.run();assertFalse(camera.dialogOpen);
        }
    }

    private static AlertDialog openPair(MainActivity camera, boolean missingFirst) throws Exception {
        String batch = UUID.randomUUID().toString();
        Bitmap frame = Bitmap.createBitmap(20, 24, Bitmap.Config.ARGB_8888);
        try {
            for (int i = 0; i < 2; i++) {
                File file = new File(camera.getCacheDir(), batch + i + ".png");
                if (i != 0 || !missingFirst) {
                    frame.eraseColor(i == 0 ? Color.CYAN : Color.YELLOW);
                    try (FileOutputStream stream = new FileOutputStream(file)) {
                        assertTrue(frame.compress(Bitmap.CompressFormat.PNG, 100, stream));
                    }
                }
                camera.latest = Uri.fromFile(file);
                BurstAlbum.get(camera).add(batch, camera.latest, 2-i, i+1);
            }
        } finally { frame.recycle(); }
        camera.getPreferences(0).edit().putString("latest", camera.latest.toString())
                .putString("latestBurst", batch).apply();
        ((View) camera.thumbnail.getParent()).performClick();
        drain(camera);
        return ShadowAlertDialog.getLatestAlertDialog();
    }

    @Test public void editWorksOnRepresentativeThatIsNotTheLatestFrame() throws Exception {
        try (ActivityController<MainActivity> owner = CameraWindowFixture.open()) {
            MainActivity camera = owner.get();
            AlertDialog browser = openPair(camera, false);
            assertTrue(browser.getButton(DialogInterface.BUTTON_NEGATIVE).isEnabled());
            browser.getButton(DialogInterface.BUTTON_NEGATIVE).performClick();
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            drain(camera);
            AlertDialog review = ShadowAlertDialog.getLatestAlertDialog();
            assertTrue("The chosen frame should open for editing", review.isShowing());
            String batch = camera.getPreferences(0).getString("latestBurst", null);
            Uri chosen = BurstAlbum.get(camera).frame(batch, -1).uri;
            assertNotEquals(camera.latest, chosen);
            text(review.getWindow().getDecorView(), "얼굴·체형 상세보정").performClick();
            assertEquals(chosen, Shadows.shadowOf(camera).getNextStartedActivity().getData());
        }
    }

    @Test public void loadingAnotherFrameBlocksEditingThePreviousOne() throws Exception {
        try (ActivityController<MainActivity> owner = CameraWindowFixture.open()) {
            MainActivity camera = owner.get();
            AlertDialog browser = openPair(camera, false);
            View body = browser.getWindow().getDecorView();
            assertTrue(text(body, "다른 1장 보기").performClick());
            java.util.concurrent.CountDownLatch hold = new java.util.concurrent.CountDownLatch(1);
            camera.writer.submit(() -> hold.await(10, TimeUnit.SECONDS));
            try {
                assertTrue(text(body, "다음").performClick());
                assertFalse("Previous photo is still actionable", browser.getButton(DialogInterface.BUTTON_NEGATIVE).isEnabled());
            } finally { hold.countDown(); }
            drain(camera);
            assertNotNull(text(body, "2 / 2"));
            assertTrue(browser.getButton(DialogInterface.BUTTON_NEGATIVE).isEnabled());
        }
    }

    @Test public void unreadableFrameDoesNotOfferEditAndOtherFramesRemainReachable() throws Exception {
        try (ActivityController<MainActivity> owner = CameraWindowFixture.open()) {
            MainActivity camera = owner.get();
            AlertDialog browser = openPair(camera, true);
            View body = browser.getWindow().getDecorView();
            assertNotNull(text(body, "사진을 열 수 없어요"));
            assertFalse(browser.getButton(DialogInterface.BUTTON_NEGATIVE).isEnabled());
            text(body, "다른 1장 보기").performClick();
            text(body, "다음").performClick();
            drain(camera);
            assertTrue(browser.getButton(DialogInterface.BUTTON_NEGATIVE).isEnabled());
            assertNotNull(text(body, "2 / 2"));
        }
    }

    private static void drain(MainActivity camera) throws Exception{
        camera.writer.submit(()->{}).get(10,TimeUnit.SECONDS);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
    private static TextView text(View view,String value){
        if(view instanceof TextView&&value.contentEquals(((TextView)view).getText()))
            return (TextView)view;
        if(view instanceof ViewGroup){
            ViewGroup children=(ViewGroup)view;
            for(int i=0;i<children.getChildCount();i++){
                TextView found=text(children.getChildAt(i),value);if(found!=null)return found;
            }
        }
        return null;
    }

    @Test public void reopenedAlbumKeepsAllFramesAndSelectsTheBest(){
        Context app=RuntimeEnvironment.getApplication();
        Uri first=Uri.parse("content://media/external/images/media/4");
        Uri second=Uri.parse("content://media/external/images/media/5");
        Uri third=Uri.parse("content://media/external/images/media/6");
        try(BurstAlbum album=new BurstAlbum(app)){
            assertFalse(album.add("run",first,3,1000));
            assertTrue(album.page(0,10).isEmpty());
            assertTrue(album.add("run",second,8,1600));
            assertTrue(album.add("run",second,8,1600));
            assertTrue(album.add("run",third,8,2200));
            assertFalse(album.add("solo",Uri.parse("content://media/external/images/media/7"),99,3000));
        }
        try(BurstAlbum album=new BurstAlbum(app)){
            assertEquals(1,album.page(0,10).size());assertEquals(3,album.page(0,10).get(0).count);
            BurstAlbum.Frame best=album.frame("run",-1);
            assertTrue(best.best);assertEquals(1,best.number);assertEquals(second,best.uri);
            assertEquals(3,best.count);assertEquals(first,album.frame("run",0).uri);assertEquals(third,album.frame("run",2).uri);
            assertNull(album.frame("missing",-1));
        }
    }
}
