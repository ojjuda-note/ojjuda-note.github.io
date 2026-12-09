package kr.framenote.camera;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.RectF;
import android.net.Uri;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** An on-device index. Full-resolution photos stay in the gallery. */
final class BurstAlbum extends SQLiteOpenHelper {
    private static BurstAlbum instance;
    static synchronized BurstAlbum get(Context context){
        if(instance==null)instance=new BurstAlbum(context.getApplicationContext());
        return instance;
    }

    BurstAlbum(Context context){super(context,"burst-album.db",null,2);}
    @Override public void onCreate(SQLiteDatabase db){
        db.execSQL("CREATE TABLE frames (id INTEGER PRIMARY KEY, batch TEXT NOT NULL, uri TEXT NOT NULL UNIQUE, score REAL NOT NULL, taken INTEGER NOT NULL, faces INTEGER NOT NULL DEFAULT -1, opened INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE INDEX frame_order ON frames(batch,id)");
        db.execSQL("CREATE INDEX frame_quality ON frames(batch,score DESC,id)");
    }
    @Override public void onUpgrade(SQLiteDatabase db,int oldVersion,int newVersion){
        if(oldVersion<2){
            db.execSQL("ALTER TABLE frames ADD COLUMN faces INTEGER NOT NULL DEFAULT -1");
            db.execSQL("ALTER TABLE frames ADD COLUMN opened INTEGER NOT NULL DEFAULT 0");
        }
    }
    void forget(Uri uri){getWritableDatabase().delete("frames","uri=?",new String[]{uri.toString()});}
    List<Uri> unrated(String batch){
        List<Uri> pending=new ArrayList<>();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT uri FROM frames WHERE batch=? AND faces<0 ORDER BY score DESC",new String[]{batch})){
            while(c.moveToNext())pending.add(Uri.parse(c.getString(0)));
        }
        return pending;
    }
    void rate(Uri uri,int faces,int opened){
        ContentValues values=new ContentValues();values.put("faces",faces);values.put("opened",opened);
        getWritableDatabase().update("frames",values,"uri=?",new String[]{uri.toString()});
    }

    /** One writer per activity; a new camera session never joins an old run. */
    static final class Run {
        private long lastTime,lastSequence;
        private String scene,batch;
        private int[] anchor;

        String group(String sceneKey,long sequence,long time,int[] colors){
            if(batch==null||time<=lastTime||time-lastTime>3000||sequence!=lastSequence+1
                    ||!sceneKey.equals(scene)||!matches(anchor,colors)){
                batch=UUID.randomUUID().toString();anchor=colors;
            }
            lastTime=time;lastSequence=sequence;scene=sceneKey;
            return batch;
        }

        private static boolean matches(int[] a,int[] b){
            int diff=0;
            for(int i=0;i<a.length;i++)for(int shift=0;shift<=16;shift+=8)
                diff+=Math.abs((a[i]>>shift&255)-(b[i]>>shift&255));
            return diff<=a.length*3*36;
        }
    }

    static final class Measure {
        final int[] colors=new int[16];
        float quality;
    }

    static RectF[] eyes(Vision.Result frame,RectF selected,boolean reflect){
        ArrayList<RectF> regions=new ArrayList<>();
        if(selected!=null){
            // The selected rectangle is already in saved-photo coordinates.
            regions.add(eyeBand(selected,false));
        }else if(frame!=null&&frame.group!=null){
            for(GroupSelfie.Face face:frame.group.faces)regions.add(eyeBand(face.bounds,reflect));
        }else if(frame!=null&&frame.p!=null&&frame.p.person&&(frame.p.has(1)||frame.p.has(2))){
            Guide.Pose pose=frame.p;
            float x=reflect?1-pose.faceX:pose.faceX;
            float radius=Math.max(.035f,Math.min(.19f,Portrait.eyeSpan(pose)*.9f));
            regions.add(new RectF(x-radius,pose.eyeY-radius*.40f,x+radius,pose.eyeY+radius*.40f));
        }
        return regions.toArray(new RectF[0]);
    }

    private static RectF eyeBand(RectF face,boolean reflect){
        float left=reflect?1-face.right:face.left;
        return new RectF(left+face.width()*.15f,face.top+face.height()*.22f,
                left+face.width()*.85f,face.top+face.height()*.56f);
    }

    /** Reuses the saved preview, reads at most 192×192 pixels, never runs another vision model. */
    static Measure measure(Bitmap image,RectF[] eyes,float shake){
        float scale=Math.min(1,192f/Math.max(image.getWidth(),image.getHeight()));
        int width=Math.max(1,Math.round(image.getWidth()*scale));
        int height=Math.max(1,Math.round(image.getHeight()*scale));
        Bitmap sample=Bitmap.createScaledBitmap(image,width,height,true);
        int[] pixels=new int[width*height];
        try{sample.getPixels(pixels,0,width,0,0,width,height);}
        finally{if(sample!=image)sample.recycle();}
        Measure result=new Measure();
        int[] reds=new int[16],greens=new int[16],blues=new int[16],counts=new int[16];
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            int p=y*width+x,cell=(y*4/height)*4+x*4/width,color=pixels[p];
            reds[cell]+=color>>16&255;greens[cell]+=color>>8&255;blues[cell]+=color&255;counts[cell]++;
            pixels[p]=Portrait.luminance(color);
        }
        for(int i=0;i<16;i++)if(counts[i]>0)
            result.colors[i]=(reds[i]/counts[i]<<16)|(greens[i]/counts[i]<<8)|blues[i]/counts[i];
        double quality=detail(pixels,width,height,new RectF(.05f,.05f,.95f,.95f));
        if(eyes!=null&&eyes.length>0){
            double sum=0;int measured=0;
            for(RectF region:eyes){
                double score=detail(pixels,width,height,region);
                if(score>=0){sum+=score;measured++;}
            }
            if(measured>0)quality=quality*.40+sum/measured*.60;
        }
        result.quality=(float)quality-(Float.isFinite(shake)&&shake>=0?Math.min(shake,1)*5:0);
        return result;
    }

    private static double detail(int[] p,int w,int h,RectF rect){
        int left=Math.max(1,(int)(rect.left*w)),right=Math.min(w-1,(int)Math.ceil(rect.right*w));
        int top=Math.max(1,(int)(rect.top*h)),bottom=Math.min(h-1,(int)Math.ceil(rect.bottom*h));
        if(right-left<3||bottom-top<3)return -1;
        double edges=0;int clipped=0,count=0;
        for(int y=top;y<bottom;y++)for(int x=left;x<right;x++){
            int i=y*w+x;
            // Sobel derivatives smooth across neighboring rows/columns to limit isolated noise.
            int gx=p[i-w+1]+2*p[i+1]+p[i+w+1]-p[i-w-1]-2*p[i-1]-p[i+w-1];
            int gy=p[i+w-1]+2*p[i+w]+p[i+w+1]-p[i-w-1]-2*p[i-w]-p[i-w+1];
            edges+=Math.min(120,(Math.abs(gx)+Math.abs(gy))/4.0);
            if(p[i]<6||p[i]>249)clipped++;
            count++;
        }
        return (edges-10.0*clipped)/count;
    }

    boolean add(String batch,Uri uri,float score,long taken){
        SQLiteDatabase db=getWritableDatabase();
        ContentValues row=new ContentValues();
        row.put("batch",batch);row.put("uri",uri.toString());row.put("score",score);row.put("taken",taken);
        db.insertWithOnConflict("frames",null,row,SQLiteDatabase.CONFLICT_IGNORE);
        try(Cursor members=db.rawQuery("SELECT 1 FROM frames WHERE batch=? LIMIT 1 OFFSET 1",new String[]{batch})){
            return members.moveToFirst();
        }
    }

    static final class Frame {
        final Uri uri;final int number,count;final boolean best; int allOpenFaces;
        Frame(Uri uri,int number,int count,boolean best){this.uri=uri;this.number=number;this.count=count;this.best=best;}
    }

    Frame frame(String batch,int index){
        SQLiteDatabase db=getReadableDatabase();
        long best; int allOpen;
        // Compare confirmed eyes only for the full group and reasonably sharp alternatives.
        // A very blurry open-eyed shot should not displace the best usable frame.
        String ranked = "SELECT id, CASE WHEN faces>0 AND faces=most AND opened=faces THEN faces ELSE 0 END, "
                + "CASE WHEN faces=most AND score>=sharpest-max(30,abs(sharpest)*0.45) THEN opened ELSE 0 END AS usableEyes "
                + "FROM frames CROSS JOIN (SELECT max(faces) AS most,max(score) AS sharpest FROM frames WHERE batch=?) "
                + "WHERE batch=? ORDER BY usableEyes DESC,score DESC,id LIMIT 1";
        try(Cursor c=db.rawQuery(ranked,new String[]{batch,batch})){
            if(!c.moveToFirst())return null;
            best=c.getLong(0);allOpen=c.getInt(1);
        }
        int count,position;
        try(Cursor c=db.rawQuery("SELECT count(*),count(CASE WHEN id<? THEN 1 END) FROM frames WHERE batch=?",
                new String[]{Long.toString(best),batch})){
            c.moveToFirst();count=c.getInt(0);position=index<0?c.getInt(1):Math.min(index,count-1);
        }
        try(Cursor c=db.rawQuery("SELECT id,uri FROM frames WHERE batch=? ORDER BY id LIMIT 1 OFFSET ?",
                new String[]{batch,Integer.toString(position)})){
            if(!c.moveToFirst())return null;
            Frame frame=new Frame(Uri.parse(c.getString(1)),position,count,c.getLong(0)==best);
            frame.allOpenFaces=frame.best?allOpen:0;
            return frame;
        }
    }
    static final class Group {
        final String batch;final int count;final long time;
        Group(Cursor c){batch=c.getString(0);count=c.getInt(1);time=c.getLong(2);}
    }
    List<Group> page(int offset,int limit){
        List<Group> groups=new ArrayList<>();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT batch,count(*),max(taken) AS newest FROM frames GROUP BY batch HAVING count(*)>1 ORDER BY newest DESC,max(id) DESC LIMIT ? OFFSET ?",
                new String[]{Integer.toString(limit),Integer.toString(offset)})){
            while(c.moveToNext())groups.add(new Group(c));
        }
        return groups;
    }
}
