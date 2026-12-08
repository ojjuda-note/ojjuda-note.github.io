package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.RadioButton;
import android.widget.SeekBar;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,qualifiers="ko-rKR-port-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DetailEditorFlowTest {
    private final Context app=RuntimeEnvironment.getApplication();

    private static TextView text(View view,String title){
        if(view instanceof TextView && title.contentEquals(((TextView)view).getText()))return (TextView)view;
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){TextView child=text(group.getChildAt(i),title);if(child!=null)return child;}
        }
        return null;
    }

    @Test public void displayedYesDoesNotCountUntilConfirmedAndNoPersists(){
        CommunityLearning.preferences(app).edit().clear().commit();
        try(ActivityController<Activity> screen=Robolectric.buildActivity(Activity.class).setup()){
            Activity host=screen.get();
            AtomicInteger saves=new AtomicInteger();
            DetailConsent prompt=new DetailConsent(host,null);
            prompt.beforeSave(saves::incrementAndGet);
            AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
            assertTrue(((RadioButton)text(dialog.getWindow().getDecorView(),"예")).isChecked());
            assertNotNull(text(dialog.getWindow().getDecorView(),DetailConsent.NOTICE));
            assertEquals("수동 보정 후 저장한 사진만 AI 학습에 사용합니다. 검수 작업 후 조절값이 자동보정에 학습됩니다.",DetailConsent.NOTICE);
            TextView details=text(dialog.getWindow().getDecorView(),DetailConsent.DETAILS);
            assertEquals(View.GONE,details.getVisibility());
            text(dialog.getWindow().getDecorView(),"자세히").performClick();
            assertEquals(View.VISIBLE,details.getVisibility());
            assertFalse(DetailReviewClient.hasChoice(host));
            dialog.getButton(DialogInterface.BUTTON_NEGATIVE).performClick();shadowOf(Looper.getMainLooper()).idle();
            assertFalse(DetailReviewClient.hasChoice(host));assertEquals(0,saves.get());
            prompt.beforeSave(saves::incrementAndGet);
            dialog=ShadowAlertDialog.getLatestAlertDialog();
            text(dialog.getWindow().getDecorView(),"아니요").performClick();
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).performClick();shadowOf(Looper.getMainLooper()).idle();
            assertTrue(DetailReviewClient.hasChoice(host));assertFalse(DetailReviewClient.allowed(host));
            prompt.beforeSave(saves::incrementAndGet);assertEquals(2,saves.get());
            View options=DetailConsent.options(host,true,yes->DetailReviewClient.setConsent(host,yes));
            assertTrue(((RadioButton)text(options,"아니요")).isChecked());
            text(options,"예").performClick();assertTrue(DetailReviewClient.allowed(host));
        }
    }

    @Test public void letterboxedCoordinatesExcludeBarsAndPreservePortraitAspect(){
        assertEquals(new RectF(75,0,125,100),DetailFrame.area(200,100,60,120));
        assertEquals(new RectF(0,75,100,125),DetailFrame.area(100,200,120,60));
    }

    private void idle(DetailEditActivity host)throws Exception{
        ExecutorService worker=ReflectionHelpers.getField(host,"work");
        worker.submit(()->{}).get(40,TimeUnit.SECONDS);
        shadowOf(Looper.getMainLooper()).idle();
    }

    @Test public void manualSavePublishesFullResolutionCopyOnlyAndOptOutLeavesQueueEmpty()throws Exception{
        manualSave(false,false,Manual.TONE);
    }

    @Test public void acceptedSaveSurvivesEditorDestructionAndRestoresItsResult()throws Exception{
        manualSave(false,false,Manual.TONE,Exit.RECREATE);
    }

    @Test public void systemBackOffersToKeepUnsavedAdjustments()throws Exception{
        // Robolectric defaults to legacy Back even when the application targets predictive Back.
        Class<?> dispatcher=Class.forName("android.window.WindowOnBackInvokedDispatcher");
        boolean enabled=ReflectionHelpers.getStaticField(dispatcher,"ENABLE_PREDICTIVE_BACK");
        boolean enforced=ReflectionHelpers.getStaticField(dispatcher,"ALWAYS_ENFORCE_PREDICTIVE_BACK");
        try{
            ReflectionHelpers.setStaticField(dispatcher,"ENABLE_PREDICTIVE_BACK",true);
            ReflectionHelpers.setStaticField(dispatcher,"ALWAYS_ENFORCE_PREDICTIVE_BACK",true);
            manualSave(false,false,Manual.TONE,Exit.SYSTEM_BACK);
        }finally{
            ReflectionHelpers.setStaticField(dispatcher,"ENABLE_PREDICTIVE_BACK",enabled);
            ReflectionHelpers.setStaticField(dispatcher,"ALWAYS_ENFORCE_PREDICTIVE_BACK",enforced);
        }
    }

    @Test public void consentingManualSaveQueuesTheMatchingBeforeAndAfterPixels()throws Exception{
        queuedSave(false,Manual.TONE);
    }

    @Test public void presetCopyStaysLocalEvenWithLearningOn()throws Exception{
        queuedSave(true,Manual.NONE);
    }

    @Test public void mixedSaveSendsOnlyManualDeltasWithThePresetBaseline()throws Exception{
        queuedSave(true,Manual.TONE);
    }

    @Test public void ineffectiveManualShapeOnAFlatBackgroundDoesNotShareTheLook()throws Exception{
        queuedSave(true,Manual.FLAT_SHAPE);
    }

    private static android.window.OnBackInvokedCallback systemBack(View decor){
        Object root=ReflectionHelpers.callInstanceMethod(decor,"getViewRootImpl");
        Object dispatcher=ReflectionHelpers.callInstanceMethod(root,"getOnBackInvokedDispatcher");
        return ReflectionHelpers.callInstanceMethod(dispatcher,"getTopCallback");
    }

    @Test public void rememberFromAnEditedPhotoIsLocalAndResettableWithoutSavingOrConsent()throws Exception{
        manualSave(false,false,Manual.TONE,Exit.REMEMBER);
    }

    private enum Exit { NONE, RECREATE, SYSTEM_BACK, REMEMBER }
    private enum Manual { NONE, TONE, FLAT_SHAPE }

    private void queuedSave(boolean useLook,Manual manual)throws Exception{
        // The network worker is held until this synthetic example has been removed.
        ScheduledThreadPoolExecutor network=ReflectionHelpers.getStaticField(DetailReviewClient.class,"worker");
        CountDownLatch release=new CountDownLatch(1);
        network.submit(()->{release.await(60,TimeUnit.SECONDS);return null;});
        try{manualSave(true,useLook,manual);}
        finally{DetailReviewClient.setConsent(app,false);release.countDown();}
    }

    private void manualSave(boolean participate,boolean useLook,Manual manual)throws Exception{
        manualSave(participate,useLook,manual,Exit.NONE);
    }

    private void manualSave(boolean participate,boolean useLook,Manual manual,Exit exit)throws Exception{
        if(exit!=Exit.REMEMBER)DetailReviewClient.setConsent(app,participate);
        PostCaptureAutoTest.Gallery gallery=new PostCaptureAutoTest.Gallery();
        ProviderInfo meta=new ProviderInfo();meta.authority="media";
        gallery.attachInfo(app,meta);ShadowContentResolver.registerProviderInternal("media",gallery);
        File file=File.createTempFile("detail-editor-",".jpg",app.getCacheDir());
        Bitmap source=Bitmap.createBitmap(1067,673,Bitmap.Config.ARGB_8888);
        source.eraseColor(Color.rgb(166,112,90));
        try(FileOutputStream stream=new FileOutputStream(file)){assertTrue(source.compress(Bitmap.CompressFormat.JPEG,98,stream));}
        source.recycle();
        byte[] bytes=Files.readAllBytes(file.toPath());
        Bitmap check=DetailPhotoSource.read(app,Uri.fromFile(file),1024);assertNotNull(check);check.recycle();
        Intent open=new Intent(app,DetailEditActivity.class).setData(Uri.fromFile(file));
        try(ActivityController<DetailEditActivity> screen=Robolectric.buildActivity(DetailEditActivity.class,open).setup()){
            DetailEditActivity host=screen.get();idle(host);assertNotNull(org.robolectric.shadows.ShadowLog.getLogsForTag("OjjudaFocus").toString(),ReflectionHelpers.getField(host,"target"));View page=host.getWindow().getDecorView();
            android.window.OnBackInvokedCallback initialBack=exit==Exit.SYSTEM_BACK?systemBack(page):null;
            assertFalse(text(page,"복사본 저장").isEnabled());
            text(page,"체형").performClick();assertNotNull(text(page,"골반 너비"));assertNotNull(text(page,"다리 길이"));
            text(page,"얼굴").performClick();text(page,"피부톤 밝기").performClick();
            DetailFrame frame=ReflectionHelpers.getField(host,"frame");
            if(!frame.isClickable())text(page,"위치·범위").performClick();
            frame.onKeyDown(KeyEvent.KEYCODE_DPAD_CENTER,new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_DPAD_CENTER));
            SeekBar amount=ReflectionHelpers.getField(host,"amount");
            int tone=Arrays.asList(DetailedRetouch.KEYS).indexOf("skin_tone");
            DetailedRetouch.Target target=ReflectionHelpers.getField(host,"target");
            PointF anchor=target.anchor(tone);assertNotNull(anchor);
            assertTrue(amount.isEnabled());
            if(useLook){
                TextView look=text(page,"맑은 얼굴");assertTrue(look.isEnabled());look.performClick();
            }
            if(manual==Manual.FLAT_SHAPE){
                text(page,"코 너비").performClick();
                KeyEvent left=new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_DPAD_LEFT);
                for(int i=0;i<23;i++)frame.onKeyDown(KeyEvent.KEYCODE_DPAD_LEFT,left);
            }
            if(manual!=Manual.NONE){
                amount.setKeyProgressIncrement(75);
                amount.onKeyDown(KeyEvent.KEYCODE_DPAD_RIGHT,new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_DPAD_RIGHT));
            }
            assertTrue(text(page,"복사본 저장").isEnabled());
            if(exit==Exit.SYSTEM_BACK){
                android.window.OnBackInvokedCallback callback=systemBack(page);
                assertNotSame("Dirty edits need their own Back callback above system navigation",initialBack,callback);
                assertNotNull("The system must deliver Back to the editor while changes are unsaved",callback);
                callback.onBackInvoked();
                AlertDialog confirm=ShadowAlertDialog.getLatestAlertDialog();
                assertNotNull("Unsaved adjustments should offer a choice",confirm);
                assertTrue(confirm.isShowing());
                confirm.getButton(DialogInterface.BUTTON_NEGATIVE).performClick();
                shadowOf(Looper.getMainLooper()).idle();assertFalse(host.isFinishing());
                assertTrue(text(page,"복사본 저장").isEnabled());
            }
            if(exit==Exit.REMEMBER){
                android.content.SharedPreferences prefs=CommunityLearning.preferences(app);
                assertFalse(PersonalRetouch.remembered(prefs));assertFalse(DetailReviewClient.hasChoice(app));
                text(page,"이 정도로 기억").performClick();
                assertEquals(75,PersonalRetouch.snapshot(prefs).values[tone]);
                assertTrue(gallery.rows.isEmpty());assertFalse(DetailReviewClient.hasChoice(app));
                assertArrayEquals(bytes,Files.readAllBytes(file.toPath()));
                File[] queued=new File(app.getNoBackupFilesDir(),"detail-review").listFiles();
                assertTrue(queued==null||queued.length==0);
                try(ActivityController<FocusSettingsActivity> options=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
                    View root=options.get().getWindow().getDecorView();
                    text(root,"촬영·저장").performClick();text(root,"화면·인물 보정").performClick();
                    View dialog=ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
                    text(dialog,"기억한 보정 강도 초기화").performClick();
                    assertNull(PersonalRetouch.snapshot(prefs));
                }
                return;
            }
            if(exit==Exit.RECREATE){
                ExecutorService worker=ReflectionHelpers.getField(host,"work");
                CountDownLatch release=new CountDownLatch(1);
                worker.submit(()->{release.await(20,TimeUnit.SECONDS);return null;});
                text(page,"복사본 저장").performClick();
                Bundle state=new Bundle();
                try{screen.pause().saveInstanceState(state).stop().destroy();}
                finally{release.countDown();}
                assertTrue(worker.awaitTermination(30,TimeUnit.SECONDS));
                shadowOf(Looper.getMainLooper()).idle();
                assertEquals("An accepted save must finish after the editor leaves",1,gallery.rows.size());
                try(ActivityController<DetailEditActivity> restored=Robolectric.buildActivity(DetailEditActivity.class,open)
                        .create(state).start().restoreInstanceState(state).resume().visible()){
                    idle(restored.get());idle(restored.get());
                    assertNotNull(text(restored.get().getWindow().getDecorView(),"갤러리에 저장됨"));
                    assertEquals(1,gallery.rows.size());
                }
                return;
            }
            text(page,"복사본 저장").performClick();idle(host);
            assertEquals(1,gallery.rows.size());assertFalse(gallery.rows.get(0).pending);
            Bitmap result=BitmapFactory.decodeFile(gallery.rows.get(0).file.toString());
            assertEquals(1067,result.getWidth());assertEquals(673,result.getHeight());
            int pixel=result.getPixel(Math.round(anchor.x*1066),Math.round(anchor.y*672));
            assertTrue(Color.red(pixel)>166);result.recycle();
            assertArrayEquals(bytes,Files.readAllBytes(file.toPath()));
            assertFalse(text(page,"갤러리에 저장됨").isEnabled());
            if(exit==Exit.SYSTEM_BACK)assertSame(initialBack,systemBack(page));
            File[] queue=new File(app.getNoBackupFilesDir(),"detail-review").listFiles();
            if(!participate||manual!=Manual.TONE){
                assertTrue(queue==null||queue.length==0);
                assertEquals(View.GONE,text(page,"검토용 사진 다시 보내기").getVisibility());
                return;
            }
            assertNotNull(queue);assertEquals(1,queue.length);
            org.json.JSONObject payload=new org.json.JSONObject(new String(Files.readAllBytes(queue[0].toPath()),java.nio.charset.StandardCharsets.UTF_8));
            assertEquals("manual",payload.getString("p_source"));assertEquals(75,payload.getJSONObject("p_settings").getInt("skin_tone"));
            byte[] pre=android.util.Base64.decode(payload.getString("p_before"),android.util.Base64.DEFAULT);
            byte[] post=android.util.Base64.decode(payload.getString("p_photo"),android.util.Base64.DEFAULT);
            Bitmap before=BitmapFactory.decodeByteArray(pre,0,pre.length),after=BitmapFactory.decodeByteArray(post,0,post.length);
            assertEquals(before.getWidth(),after.getWidth());assertEquals(before.getHeight(),after.getHeight());
            int x=Math.round(anchor.x*(before.getWidth()-1)),y=Math.round(anchor.y*(before.getHeight()-1));
            if(useLook)assertTrue("Preset must already appear in the before photo",Color.red(before.getPixel(x,y))>166);
            assertTrue(Color.red(after.getPixel(x,y))>Color.red(before.getPixel(x,y)));before.recycle();after.recycle();
        }
    }
}
