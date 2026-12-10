package kr.framenote.camera;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Each transaction owns both the display copy and its scene recipe. No gallery URI is retained. */
final class ReferenceAlbum extends SQLiteOpenHelper {
    static final String CHANGED="referenceAlbum.changed", AUTO="referenceAlbum.auto";
    static final String OVERLAY="referenceAlbum.overlay", PIN="referenceAlbum.guideId";
    static final int DIMENSIONS=512;
    private static ReferenceAlbum instance;

    static synchronized ReferenceAlbum get(Context context){
        if(instance==null)instance=new ReferenceAlbum(context.getApplicationContext());
        return instance;
    }
    private ReferenceAlbum(Context context){
        super(context,new File(context.getNoBackupFilesDir(),"references.db").getAbsolutePath(),null,5);
    }
    @Override public void onCreate(SQLiteDatabase db){
        db.execSQL("CREATE TABLE photos(id INTEGER PRIMARY KEY, digest BLOB NOT NULL UNIQUE ON CONFLICT IGNORE, look TEXT NOT NULL, scene BLOB NOT NULL, people INTEGER NOT NULL, tree INTEGER NOT NULL, label TEXT NOT NULL, preview BLOB NOT NULL)");
        ImportQueue.create(db);
        CommunityLearning.create(db);
        ReferenceReviewClient.create(db);
    }
    @Override public void onUpgrade(SQLiteDatabase db,int from,int to){
        if(from<1||to!=5)throw new IllegalStateException("Unknown reference album version");
        if(from==1)ImportQueue.create(db);
        if(from<3)CommunityLearning.create(db);
        ReferenceReviewClient.create(db);
    }

    int count(){return (int)android.database.DatabaseUtils.longForQuery(getReadableDatabase(),"SELECT COUNT(*) FROM photos",null);}

    boolean containsPreview(byte[] preview)throws Exception{
        try(android.database.sqlite.SQLiteStatement q=getReadableDatabase().compileStatement("SELECT EXISTS(SELECT 1 FROM photos WHERE digest=?)")){
            q.bindBlob(1,MessageDigest.getInstance("SHA-256").digest(preview));
            return q.simpleQueryForLong()!=0;
        }
    }

    static final class Entry {
        final long id;
        final ReferenceLook look;
        final byte[] scene;
        final float inverseLength;
        final int people;
        final boolean tree;
        final String label;
        Entry(long id,ReferenceLook look,byte[] scene,int people,boolean tree,String label){
            this.id=id;this.look=look;this.scene=scene;this.people=people;this.tree=tree;this.label=label;
            int sum=0;for(byte value:scene)sum+=value*value;
            inverseLength=sum==0?0:1f/(float)Math.sqrt(sum);
        }
        static byte[] quantize(float[] vector){
            if(vector==null||vector.length!=DIMENSIONS)throw new IllegalArgumentException("Scene vector");
            float peak=0;for(float value:vector)peak=Math.max(peak,Math.abs(value));
            if(!Float.isFinite(peak)||peak<=0)throw new IllegalArgumentException("Empty scene vector");
            byte[] out=new byte[DIMENSIONS];
            for(int i=0;i<out.length;i++)out[i]=(byte)Math.round(vector[i]*127/peak);
            return out;
        }
    }
    static byte[] displayCopy(Bitmap bitmap)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        if(!bitmap.compress(Bitmap.CompressFormat.JPEG,91,out))throw new IOException("Photo could not be saved");
        return out.toByteArray();
    }
    /** Returns the new row id, or -1 when the same preview is already stored. */
    long save(Entry entry,byte[] preview)throws Exception{
        ContentValues values=new ContentValues();
        values.put("digest",MessageDigest.getInstance("SHA-256").digest(preview));
        values.put("look",entry.look.encode());values.put("scene",entry.scene);values.put("people",entry.people);
        values.put("tree",entry.tree?1:0);values.put("label",entry.label);values.put("preview",preview);
        // Only the duplicate-content constraint uses IGNORE. Other failures reach the caller.
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        long id;
        try{
            id=db.insertOrThrow("photos",null,values);
            if(id>0)CommunityLearning.record(db,id,entry.look);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        return id;
    }

    // One review submission per stored photo. The link survives restarts so a deletion can revoke it.
    void queueReview(long photo,org.json.JSONObject request)throws org.json.JSONException{
        if(photo<=0 || request==null)return;
        SQLiteDatabase db=getWritableDatabase();
        db.execSQL("INSERT INTO reference_reviews(photo,request) VALUES(?,?)",
                new Object[]{photo,request.getString("p_request")});
        db.execSQL("INSERT INTO reference_review_outbox(request,payload) VALUES(?,?)",
                new Object[]{request.getString("p_request"),request.toString()});
    }
    static final class ReviewItem {
        final long photo;
        final String request,payload;
        ReviewItem(long photo,String request,String payload){
            this.photo=photo;this.request=request;this.payload=payload;
        }
    }
    ReviewItem nextReview(){
        String sql="SELECT r.photo,q.request,q.payload FROM reference_review_outbox q "
                +"JOIN reference_reviews r ON r.request=q.request ORDER BY q.rowid LIMIT 1";
        try(Cursor c=getReadableDatabase().rawQuery(sql,null)){
            return c.moveToNext()?new ReviewItem(c.getLong(0),c.getString(1),c.getString(2)):null;
        }
    }
    void finishReview(String request){
        getWritableDatabase().delete("reference_review_outbox","request=?",new String[]{request});
    }
    void collectReviewRequests(java.util.Set<String> requests){
        try(Cursor c=getReadableDatabase().rawQuery("SELECT request FROM reference_reviews",null)){
            while(c.moveToNext())requests.add(c.getString(0));
        }
    }
    void forgetReviewRequest(String request){
        finishReview(request);
        getWritableDatabase().delete("reference_reviews","request=?",new String[]{request});
    }
    String reviewRequest(long photo){
        try(Cursor c=getReadableDatabase().rawQuery("SELECT request FROM reference_reviews WHERE photo=?",new String[]{Long.toString(photo)})){
            return c.moveToFirst()?c.getString(0):null;
        }
    }
    static final class SavedPhoto {
        final long id;
        final String label;
        final boolean hasGuide;
        SavedPhoto(long id,String label,boolean hasGuide){this.id=id;this.label=label;this.hasGuide=hasGuide;}
    }

    // An older or unrecognised analysis recipe must never hide a stored photograph.
    List<SavedPhoto> photos(){
        List<SavedPhoto> photos=new ArrayList<>();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT id,label,look,length(scene) FROM photos ORDER BY id DESC",null)){
            while(c.moveToNext()){
                ReferenceLook look=ReferenceLook.parse(c.getString(2));
                photos.add(new SavedPhoto(c.getLong(0),c.getString(1),
                        look!=null && look.hasGuide() && c.getInt(3)==DIMENSIONS));
            }
        }
        return photos;
    }

    List<Entry> entries(){
        List<Entry> entries=new ArrayList<>();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT id,look,scene,people,tree,label FROM photos ORDER BY id DESC",null)){
            while(c.moveToNext()){
                ReferenceLook look=ReferenceLook.parse(c.getString(1));byte[] scene=c.getBlob(2);
                if(look!=null&&scene.length==DIMENSIONS)entries.add(new Entry(c.getLong(0),look,scene,c.getInt(3),c.getInt(4)!=0,c.getString(5)));
            }
        }
        return entries;
    }
    Bitmap preview(long id,int subsampling){
        try(Cursor c=getReadableDatabase().rawQuery("SELECT preview FROM photos WHERE id=?",new String[]{Long.toString(id)})){
            if(!c.moveToFirst())return null;
            byte[] bytes=c.getBlob(0);
            BitmapFactory.Options options=new BitmapFactory.Options();options.inSampleSize=subsampling;
            return BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
        }
    }
    /** Deletes the local photo and returns the review request it was submitted under, if any. */
    String remove(long id){
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        String request;
        try{
            try(Cursor c=db.rawQuery("SELECT request FROM reference_reviews WHERE photo=?",new String[]{Long.toString(id)})){
                request=c.moveToFirst()?c.getString(0):null;
            }
            if(request!=null)finishReview(request);
            db.delete("photos","id=?",new String[]{Long.toString(id)});
            db.delete("reference_reviews","photo=?",new String[]{Long.toString(id)});
            CommunityLearning.forget(db,id);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        return request;
    }

    static final class Matcher {
        List<Entry> entries=Collections.emptyList();
        Entry active;
        private List<Entry> learnedAlbum;
        private Entry learnedAnchor;
        private ReferenceLook learned;
        ReferenceLook personal(Entry anchor){
            if(anchor==null)return null;
            if(anchor!=learnedAnchor||entries!=learnedAlbum){
                learned=PersonalStyle.fit(anchor,entries);
                learnedAnchor=anchor;learnedAlbum=entries;
            }
            return learned;
        }
        void reset(){active=null;learnedAlbum=null;learnedAnchor=null;learned=null;}
        Entry choose(Vision.Result r){
            if(r.referenceScene==null||r.referenceStats==null||r.light.almostBlack()||r.tracking&&r.target==null){reset();return null;}
            Entry best=null;float bestScore=0;
            for(Entry e:entries){
                if(e.people!=r.referencePeople || e.tree!=r.referenceTree)continue;
                int product=0;
                for(int i=0;i<DIMENSIONS;i++)product+=e.scene[i]*r.referenceScene[i];
                float cosine=product*e.inverseLength*r.referenceInverseLength;
                float distance=Math.abs(e.look.stats.light-r.referenceStats.light);
                float score=cosine-.10f*distance-.045f*Math.abs(e.look.stats.saturation-r.referenceStats.saturation);
                // Preserve the current recipe on near ties, but drop it immediately on a scene cut.
                boolean bundled=e.id < -1;
                if(bundled && r.p!=null && r.p.person &&
                        (e.look.kind==ReferenceLook.FULL || e.look.kind==ReferenceLook.PORTRAIT)){
                    // Two views of the same scene can place the subject on opposite sides.
                    score-=.08f*Math.abs(e.look.x-r.p.faceX)+.06f*Math.abs(e.look.y-r.p.eyeY);
                }
                float min=bundled?(e==active?.76f:.80f):(e==active?.68f:.73f);
                if(score<min)continue;
                if(e==active)score+=.035f;
                if(score>bestScore){bestScore=score;best=e;}
            }
            active=best;return best;
        }
    }
}
