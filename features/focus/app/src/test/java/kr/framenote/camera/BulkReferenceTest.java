package kr.framenote.camera;

import android.content.ClipData;
import android.content.Context;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.provider.DocumentsContract;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowContentResolver;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class BulkReferenceTest {
    private final Context c=RuntimeEnvironment.getApplication();
    @org.junit.After public void releaseTestRows(){
        SQLiteDatabase db=ReferenceAlbum.get(c).getWritableDatabase();
        db.delete("import_items",null,null);
        db.delete("photos",null,null);
    }
    private static Uri photo(String s){return Uri.parse("content://refs/"+s);}
    private static ImportQueue.Item item(String s){return new ImportQueue.Item(photo(s),false);}
    @Test public void pickerReturnsOrderedUniquePhotosAndRejectsLocalPaths(){
        Intent intent=new Intent().setData(photo("a"));
        ClipData clip=ClipData.newRawUri("photo",photo("a"));
        clip.addItem(new ClipData.Item(photo("b")));clip.addItem(new ClipData.Item(Uri.parse("file:///fail")));
        intent.setClipData(clip);
        List<ImportQueue.Item> selection=ReferenceImport.selection(intent,false);
        assertEquals(2,selection.size());assertEquals(photo("b"),selection.get(1).uri);
        assertTrue(ReferenceImport.selection(intent,true).isEmpty());
        assertTrue(ReferenceImport.selection(null,false).isEmpty());
    }
    @Test public void tenThousandPendingPhotosSurviveReopenAndRetry(){
        ReferenceAlbum album=ReferenceAlbum.get(c);ImportQueue q=new ImportQueue(album);
        List<ImportQueue.Item> list=new ArrayList<>();
        for(int i=0;i<10000;i++)list.add(item(""+i));
        q.add(list,true);q.add(Collections.singletonList(list.get(3)),true);
        q.finish(q.next(),ImportQueue.SAVED);q.finish(q.next(),ImportQueue.FAILED);
        album.close();q=new ImportQueue(album);
        assertArrayEquals(new int[]{10000,1,0,1,0},q.progress());
        assertEquals(photo("2"),q.next().uri);
        q.finish(q.next(),ImportQueue.DUPLICATE);assertEquals(1,q.progress()[2]);
    }
    @Test public void folderRegisterSkipsVideosAndWalksNestedFolders()throws Exception{
        ShadowContentResolver.registerProviderInternal("refs",new ContentProvider(){
            @Override public boolean onCreate(){return true;}
            @Override public Cursor query(Uri uri,String[] cols,String sel,String[] args,String order){
                MatrixCursor out=new MatrixCursor(cols);
                String id=DocumentsContract.getDocumentId(uri);
                if(id.equals("root")){
                    out.addRow(new Object[]{"a","image/jpeg"});out.addRow(new Object[]{"b","video/mp4"});
                    out.addRow(new Object[]{"nested",DocumentsContract.Document.MIME_TYPE_DIR});
                }else{out.addRow(new Object[]{"c","image/png"});out.addRow(new Object[]{id,DocumentsContract.Document.MIME_TYPE_DIR});}
                return out;
            }
            public Uri insert(Uri u,ContentValues v){return null;}
            public int delete(Uri u,String s,String[] a){return 0;}
            public int update(Uri u,ContentValues v,String s,String[] a){return 0;}
            public String getType(Uri u){return null;}
        });
        Uri root=DocumentsContract.buildTreeDocumentUri("refs","root");
        List<ImportQueue.Item> selection=ReferenceImport.selection(new Intent().setData(root),true);
        ImportQueue q=new ImportQueue(ReferenceAlbum.get(c));q.add(selection,true);
        List<String> images=new ArrayList<>();ImportQueue.Item current;
        while((current=q.next())!=null){
            if(current.folder){q.children(c,current,()->false);q.finish(current,ImportQueue.SCANNED);}
            else{images.add(DocumentsContract.getDocumentId(current.uri));q.finish(current,ImportQueue.SAVED);}
        }
        assertEquals(Arrays.asList("a","c"),images);
        assertArrayEquals(new int[]{2,2,0,0,0},q.progress());
    }
    private ReferenceAlbum oldAlbum(int version) {
        ReferenceAlbum.get(c).close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
        java.io.File file=new java.io.File(c.getNoBackupFilesDir(),"references.db");
        SQLiteDatabase.deleteDatabase(file);
        try(SQLiteDatabase old=SQLiteDatabase.openOrCreateDatabase(file,null)){
            old.execSQL("CREATE TABLE photos(id INTEGER PRIMARY KEY, digest BLOB NOT NULL UNIQUE ON CONFLICT IGNORE, look TEXT NOT NULL, scene BLOB NOT NULL, people INTEGER NOT NULL, tree INTEGER NOT NULL, label TEXT NOT NULL, preview BLOB NOT NULL)");
            old.execSQL("INSERT INTO photos(digest,look,scene,people,tree,label,preview) VALUES(x'22','old',x'11',0,0,'old',x'11')");
            if(version==2){
                old.execSQL("CREATE TABLE import_items(id INTEGER PRIMARY KEY,uri TEXT NOT NULL UNIQUE,folder INTEGER NOT NULL,root INTEGER NOT NULL,state INTEGER NOT NULL DEFAULT 0)");
                old.execSQL("CREATE INDEX import_next ON import_items(state,id)");
                old.execSQL("INSERT INTO import_items(uri,folder,root) VALUES('content://refs/queued',0,1)");
            }
            old.setVersion(version);
        }
        ReferenceAlbum migrated=ReferenceAlbum.get(c);
        assertEquals(file.getAbsolutePath(),migrated.getWritableDatabase().getPath());
        return migrated;
    }
    @Test public void existingAlbumMigrationKeepsSavedRecipesAndCreatesEmptyQueue(){
        ReferenceAlbum album=oldAlbum(1);
        assertEquals(1,album.count());assertFalse(new ImportQueue(album).exists());
    }
    @Test public void versionTwoMigrationKeepsItsPhotosAndQueuePrivateEvenAfterOptIn() {
        ReferenceAlbum album=oldAlbum(2);SQLiteDatabase db=album.getWritableDatabase();
        assertEquals(1,album.count());assertEquals(photo("queued"),new ImportQueue(album).next().uri);
        assertFalse(CommunityLearning.participating(db));
        CommunityLearning.setParticipation(db,true);
        android.content.SharedPreferences prefs=c.getSharedPreferences("migration",Context.MODE_PRIVATE);
        prefs.edit().putBoolean(CommunityLearning.USE,false).commit();
        CommunityLearning.sync(db,prefs,(method,body)->{throw new AssertionError("Unexpected network call: "+method);},
                System.currentTimeMillis());
        assertEquals(0,android.database.DatabaseUtils.longForQuery(db,"SELECT COUNT(*) FROM community_samples",null));
    }
}
