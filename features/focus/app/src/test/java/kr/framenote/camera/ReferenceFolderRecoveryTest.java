package kr.framenote.camera;

import android.app.Activity;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.view.View;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class ReferenceFolderRecoveryTest {
    private final Context context=RuntimeEnvironment.getApplication();
    private final SharedPreferences prefs=context.getSharedPreferences("reference-folder",Context.MODE_PRIVATE);
    private final Uri tree=DocumentsContract.buildTreeDocumentUri("cloudrefs","folder");
    private final ImportQueue queue=new ImportQueue(ReferenceAlbum.get(context));
    private final ReferenceImport importer=new ReferenceImport();
    private final List<ImportQueue.Item> picked=Collections.singletonList(new ImportQueue.Item(tree,true));
    private boolean loading;
    private boolean providerError;
    private int queries;

    private void installProvider(){
        prefs.edit().putBoolean(CommunityLearning.USE,false).apply();
        ShadowContentResolver.registerProviderInternal("cloudrefs",new ContentProvider(){
            public boolean onCreate(){return true;}
            public Cursor query(Uri uri,String[] columns,String selection,String[] args,String order){
                ++queries;
                MatrixCursor cursor=new MatrixCursor(columns);
                Bundle extras=new Bundle();
                if(loading)extras.putBoolean(DocumentsContract.EXTRA_LOADING,true);
                if(providerError)extras.putString(DocumentsContract.EXTRA_ERROR,"Offline");
                cursor.setExtras(extras);
                return cursor;
            }
            public Uri insert(Uri uri,ContentValues values){return null;}
            public int delete(Uri uri,String selection,String[] args){return 0;}
            public int update(Uri uri,ContentValues values,String selection,String[] args){return 0;}
            public String getType(Uri uri){return null;}
        });
    }

    private void awaitWorker()throws Exception{
        awaitWorker(importer);
    }
    private void awaitWorker(ReferenceImport running)throws Exception{
        ExecutorService worker=ReflectionHelpers.getField(running,"worker");
        worker.submit(()->{}).get(10,TimeUnit.SECONDS);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    @After public void cleanUp(){queue.clear(context.getContentResolver());}

    @Test public void stillLoadingFolderKeepsItsQueueAndCanFinishAfterItBecomesReady()throws Exception{
        installProvider();
        loading=true;
        importer.start(context,prefs,picked);
        awaitWorker();
        assertNotNull("Loading must preserve the selected folder",queue.next());
        assertEquals(tree,queue.next().uri);
        int firstQueries=queries;
        loading=false;
        importer.resume(context,prefs);
        awaitWorker();
        assertTrue(queries>firstQueries);
        assertFalse(queue.exists());
        assertEquals("이 폴더에서 사진을 찾지 못했어요",importer.status);
    }

    @Test public void offlineFolderCanBeRetriedInsteadOfBeingReportedAsEmpty()throws Exception{
        installProvider();
        providerError=true;
        importer.start(context,prefs,picked);
        awaitWorker();
        assertTrue("Cannot discard the offline folder",queue.exists());
        assertTrue(importer.status,importer.status.contains("다시 시도"));
    }

    @Test public void stopWhilePausedReleasesFolderPermissionWithoutQueryingAgain()throws Exception{
        installProvider();
        loading=true;
        importer.start(context,prefs,picked);
        awaitWorker();
        assertTrue(importer.waitingForFolder);
        assertEquals(1,context.getContentResolver().getPersistedUriPermissions().size());
        int previousQueries=queries;
        importer.discardWaiting(context,prefs);
        awaitWorker();
        assertEquals(previousQueries,queries);
        assertTrue(context.getContentResolver().getPersistedUriPermissions().isEmpty());
        assertFalse(queue.exists());
        assertFalse(importer.waitingForFolder);
        assertTrue(importer.status,importer.status.contains("등록 중지"));
    }

    @Test public void settingsCanRetryTheFolderWithoutOpeningAnotherPicker()throws Exception{
        installProvider();
        loading=true;
        Intent launch=new Intent(context,FocusSettingsActivity.class).putExtra("preferences","reference-folder");
        try(org.robolectric.android.controller.ActivityController<FocusSettingsActivity> owner=
                    org.robolectric.Robolectric.buildActivity(FocusSettingsActivity.class,launch).setup()){
            FocusSettingsActivity activity=owner.get();
            View root=activity.getWindow().getDecorView();
            FocusSettingsTest.find(root,"참고 사진").performClick();
            FocusSettingsTest.find(root,"참고 사진 추가").performClick();
            FocusSettingsTest.pick(1);
            int request=Shadows.shadowOf(activity).getNextStartedActivityForResult().requestCode;
            activity.onActivityResult(request,Activity.RESULT_OK,new Intent().setData(tree));
            android.app.AlertDialog consent=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
            assertEquals("내 기기에만 저장",consent.getButton(android.app.AlertDialog.BUTTON_NEGATIVE).getText());
            consent.getButton(android.app.AlertDialog.BUTTON_NEGATIVE).performClick();
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            awaitWorker(ReferenceImport.shared);
            assertNotNull(FocusSettingsTest.find(root,"등록 중지"));
            loading=false;
            FocusSettingsTest.find(root,"등록 다시 시도").performClick();
            awaitWorker(ReferenceImport.shared);
            assertNotNull(FocusSettingsTest.find(root,"참고 사진 추가"));
            assertFalse(queue.exists());
        }
    }
}
