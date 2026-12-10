package kr.framenote.camera;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Local, resumable queue. The result of a photo and its queue state commit together. */
final class ImportQueue {
    final SQLiteDatabase db;
    static final int PENDING=0, SAVED=1, DUPLICATE=2, FAILED=3, SCANNED=4;
    ImportQueue(ReferenceAlbum album){db=album.getWritableDatabase();}
    static void create(SQLiteDatabase db){
        db.execSQL("CREATE TABLE import_items (id INTEGER PRIMARY KEY,uri TEXT NOT NULL UNIQUE,folder INTEGER NOT NULL,root INTEGER NOT NULL,state INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE INDEX import_next ON import_items(state,id)");
    }
    boolean exists(){return DatabaseUtils.longForQuery(db,"SELECT EXISTS(SELECT 1 FROM import_items)",null)!=0;}
    static final class Item {
        final Uri uri;
        final boolean folder;
        Item(Uri uri,boolean folder){this.uri=uri;this.folder=folder;}
    }
    void add(List<Item> items,boolean root){
        db.beginTransaction();
        try(SQLiteStatement q=db.compileStatement("INSERT OR IGNORE INTO import_items(uri,folder,root) VALUES(?,?,?)")){
            for(Item i:items){
                q.bindString(1,i.uri.toString());q.bindLong(2,i.folder?1:0);q.bindLong(3,root?1:0);q.executeInsert();
            }
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    Item next(){
        try(Cursor c=db.rawQuery("SELECT uri,folder FROM import_items WHERE state=0 ORDER BY id LIMIT 1",null)){
            return c.moveToFirst()?new Item(Uri.parse(c.getString(0)),c.getInt(1)!=0):null;
        }
    }
    void finish(Item item,int state){db.execSQL("UPDATE import_items SET state=? WHERE uri=?",new Object[]{state,item.uri.toString()});}
    int[] progress(){
        int[] counts=new int[5]; // total photos, saved, duplicates, failures (including folders), pending folders
        try(Cursor c=db.rawQuery("SELECT folder,state,COUNT(*) FROM import_items GROUP BY folder,state",null)){
            while(c.moveToNext()){
                boolean folder=c.getInt(0)!=0;int state=c.getInt(1),n=c.getInt(2);
                if(!folder)counts[0]+=n;
                if(state>=SAVED && state<=FAILED)counts[state]+=n;
                if(folder&&state==PENDING)counts[4]+=n;
            }
        }
        return counts;
    }
    static final class FolderUnavailable extends IOException {}
    void children(Context ctx,Item parent,java.util.function.BooleanSupplier stop)throws FolderUnavailable{
        String id=parent.uri.getPathSegments().size()==2?DocumentsContract.getTreeDocumentId(parent.uri):DocumentsContract.getDocumentId(parent.uri);
        Uri list=DocumentsContract.buildChildDocumentsUriUsingTree(parent.uri,id);
        String[] cols={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_MIME_TYPE};
        try(Cursor c=ctx.getContentResolver().query(list,cols,null,null,null)){
            if(c==null)throw new FolderUnavailable();
            Bundle extras=c.getExtras();
            if(extras.getBoolean(DocumentsContract.EXTRA_LOADING) || extras.getString(DocumentsContract.EXTRA_ERROR)!=null)
                throw new FolderUnavailable();
            List<Item> group=new ArrayList<>(128);
            while(!stop.getAsBoolean() && c.moveToNext()){
                String mime=c.getString(1),child=c.getString(0);
                boolean dir=DocumentsContract.Document.MIME_TYPE_DIR.equals(mime);
                if(child==null || child.equals(id) || !dir && (mime==null||!mime.startsWith("image/")))continue;
                group.add(new Item(DocumentsContract.buildDocumentUriUsingTree(parent.uri,child),dir));
                if(group.size()==128){add(group,false);group.clear();}
            }
            if(!group.isEmpty())add(group,false);
        }
    }
    void clear(ContentResolver resolver){
        try(Cursor c=db.rawQuery("SELECT uri FROM import_items WHERE root=1",null)){
            while(c.moveToNext())try{resolver.releasePersistableUriPermission(Uri.parse(c.getString(0)),Intent.FLAG_GRANT_READ_URI_PERMISSION);}
                catch(SecurityException|IllegalArgumentException ignored){}
        }
        db.delete("import_items",null,null);
    }
}
