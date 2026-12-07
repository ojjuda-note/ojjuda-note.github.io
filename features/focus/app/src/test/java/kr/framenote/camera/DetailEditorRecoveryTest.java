package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.RadioButton;
import android.widget.SeekBar;
import android.widget.TextView;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.junit.Before;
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
public class DetailEditorRecoveryTest {
    private final Context app=RuntimeEnvironment.getApplication();
    private final Uri input=Uri.parse("content://qa.edit.source/images/42");
    private final PostCaptureAutoTest.Gallery gallery=new PostCaptureAutoTest.Gallery();
    private boolean offline;

    @Before public void setup()throws Exception{
        DetailReviewClient.setConsent(app,false);
        CommunityLearning.preferences(app).edit().clear().commit();
        File photo=File.createTempFile("portrait-",".jpg",app.getCacheDir());
        Bitmap bitmap=Bitmap.createBitmap(320,280,Bitmap.Config.ARGB_8888);
        bitmap.eraseColor(Color.rgb(163,119,92));
        try(FileOutputStream stream=new FileOutputStream(photo)){assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG,97,stream));}
        finally{bitmap.recycle();}
        ContentProvider source=new ContentProvider(){
            public boolean onCreate(){return true;}
            public String getType(Uri uri){return "image/jpeg";}
            public Cursor query(Uri u,String[] p,String s,String[] a,String o){return null;}
            public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
            public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
            public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
            public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
                if(offline)throw new FileNotFoundException("Temporarily offline");
                return ParcelFileDescriptor.open(photo,ParcelFileDescriptor.MODE_READ_ONLY);
            }
        };
        register(source,input.getAuthority());register(gallery,"media");
    }

    private void register(ContentProvider provider,String authority){
        ProviderInfo info=new ProviderInfo();info.authority=authority;
        provider.attachInfo(app,info);ShadowContentResolver.registerProviderInternal(authority,provider);
    }
    private static TextView text(View v,String title){
        if(v instanceof TextView&&title.contentEquals(((TextView)v).getText()))return (TextView)v;
        if(v instanceof ViewGroup){
            ViewGroup group=(ViewGroup)v;
            for(int i=0;i<group.getChildCount();i++){
                TextView found=text(group.getChildAt(i),title);if(found!=null)return found;
            }
        }
        return null;
    }
    private static void idle(DetailEditActivity host)throws Exception{
        ExecutorService worker=ReflectionHelpers.getField(host,"work");
        worker.submit(()->{}).get(30,TimeUnit.SECONDS);
        shadowOf(Looper.getMainLooper()).idle();
    }
    private static boolean checked(AlertDialog dialog,String value){
        return ((RadioButton)text(dialog.getWindow().getDecorView(),value)).isChecked();
    }
    private ActivityController<DetailEditActivity> openAndEdit()throws Exception{
        ActivityController<DetailEditActivity> owner=Robolectric.buildActivity(DetailEditActivity.class).setup();
        DetailEditActivity host=owner.get();
        host.onActivityResult(24,Activity.RESULT_OK,new Intent().setData(input));
        idle(host);
        View page=host.getWindow().getDecorView();
        text(page,"피부톤 밝기").performClick();
        DetailFrame frame=ReflectionHelpers.getField(host,"frame");
        if(!frame.isClickable())text(page,"위치·범위").performClick();
        frame.onKeyDown(KeyEvent.KEYCODE_DPAD_CENTER,new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_DPAD_CENTER));
        SeekBar amount=ReflectionHelpers.getField(host,"amount");
        amount.setKeyProgressIncrement(70);
        amount.onKeyDown(KeyEvent.KEYCODE_DPAD_RIGHT,new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_DPAD_RIGHT));
        assertEquals(170,amount.getProgress());
        assertTrue(text(page,"복사본 저장").isEnabled());
        return owner;
    }
    private static Bundle retire(ActivityController<DetailEditActivity> host){
        Bundle state=new Bundle();
        host.pause().saveInstanceState(state).stop().destroy();
        return state;
    }
    private ActivityController<DetailEditActivity> restore(Bundle state){
        return Robolectric.buildActivity(DetailEditActivity.class).create(state).start().restoreInstanceState(state).resume().visible();
    }

    @Test public void selectedNoSurvivesRecreationBeforeFirstSaveIsConfirmed()throws Exception{
        ActivityController<DetailEditActivity> first=openAndEdit();
        text(first.get().getWindow().getDecorView(),"복사본 저장").performClick();
        AlertDialog before=ShadowAlertDialog.getLatestAlertDialog();
        text(before.getWindow().getDecorView(),"아니요").performClick();
        assertTrue(checked(before,"아니요"));
        try(ActivityController<DetailEditActivity> next=restore(retire(first))){
            idle(next.get());
            AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
            assertNotSame("The new editor must restore its pending confirmation",before,dialog);
            assertTrue(dialog.isShowing());assertTrue(checked(dialog,"아니요"));
            assertFalse(DetailReviewClient.hasChoice(app));assertTrue(gallery.rows.isEmpty());
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).performClick();
            shadowOf(Looper.getMainLooper()).idle();idle(next.get());
            assertTrue(DetailReviewClient.hasChoice(app));assertFalse(DetailReviewClient.allowed(app));
            assertEquals(1,gallery.rows.size());
        }
    }

    @Test public void unavailablePickerSourceAfterRecreationRetainsEditsUntilRetry()throws Exception{
        DetailReviewClient.setConsent(app,false);
        Bundle state=retire(openAndEdit());offline=true;
        try(ActivityController<DetailEditActivity> next=restore(state)){
            DetailEditActivity host=next.get();View page=host.getWindow().getDecorView();idle(host);
            assertFalse("A temporary document read failure must not discard the editor",host.isFinishing());
            TextView retry=text(page,"사진 다시 열기");assertNotNull(retry);
            assertTrue(gallery.rows.isEmpty());
            offline=false;retry.performClick();idle(host);idle(host);
            SeekBar amount=ReflectionHelpers.getField(host,"amount");assertEquals(170,amount.getProgress());
            assertTrue(text(page,"복사본 저장").isEnabled());
            text(page,"복사본 저장").performClick();idle(host);
            assertEquals(1,gallery.rows.size());
        }
    }
}
