package kr.framenote.camera;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class CommunityLearning {
    static final String USE="community.use", CACHE="community.recipes", FETCHED="community.fetched";
    static final long DAY=86_400_000L;
    private static final String CHECKED="community.checked";
    private static final ScheduledThreadPoolExecutor worker=new ScheduledThreadPoolExecutor(1);
    private static ScheduledFuture<?> pending;
    static {worker.setRemoveOnCancelPolicy(true);}
    interface Transport {JSONObject call(String method,JSONObject body)throws IOException,JSONException;}

    static SharedPreferences preferences(Context app){
        String owner=new android.content.ComponentName(app,MainActivity.class).getShortClassName();
        return app.getSharedPreferences(owner.startsWith(".")?owner.substring(1):owner,Context.MODE_PRIVATE);
    }
    static void create(SQLiteDatabase db){
        db.execSQL("CREATE TABLE community_owners(token TEXT PRIMARY KEY, active INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0, ack INTEGER NOT NULL DEFAULT 0, attempted INTEGER NOT NULL DEFAULT 0, synced INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE UNIQUE INDEX community_active ON community_owners(active) WHERE active=1");
        db.execSQL("CREATE TABLE community_samples(photo INTEGER PRIMARY KEY, k INTEGER NOT NULL,l INTEGER NOT NULL,r INTEGER NOT NULL,w INTEGER NOT NULL,t INTEGER NOT NULL,s INTEGER NOT NULL,x INTEGER NOT NULL,y INTEGER NOT NULL,z INTEGER NOT NULL)");
    }

    static boolean participating(SQLiteDatabase db){
        try(Cursor row=db.rawQuery("SELECT 1 FROM community_owners WHERE active=1",null)){return row.moveToFirst();}
    }
    static void setParticipation(SQLiteDatabase db,boolean enabled){
        db.beginTransaction();
        try{
            if(enabled&&!participating(db)){
                db.execSQL("INSERT INTO community_owners(token,active) VALUES(?,1)",new Object[]{UUID.randomUUID().toString()});
            }else if(!enabled){
                db.delete("community_samples",null,null);
                db.delete("community_owners","active=1 AND attempted=0",null);
                db.execSQL("UPDATE community_owners SET active=0 WHERE active=1");
            }
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }

    // Both operations run inside the same transaction as the local photo insertion/deletion.
    static void record(SQLiteDatabase db,long photo,ReferenceLook look){
        if(!participating(db))return;
        int[] coarse=CommunityRecipes.coarse(look);
        if(coarse==null)return;
        ContentValues row=new ContentValues();row.put("photo",photo);
        for(int i=0;i<coarse.length;i++)row.put(CommunityRecipes.FIELDS[i],coarse[i]);
        db.insertOrThrow("community_samples",null,row);
        db.execSQL("UPDATE community_owners SET revision=revision+1 WHERE active=1");
    }
    static void forget(SQLiteDatabase db,long photo){
        if(db.delete("community_samples","photo=?",new String[]{Long.toString(photo)})>0)
            db.execSQL("UPDATE community_owners SET revision=revision+1 WHERE active=1");
    }

    static synchronized void schedule(Context context,SharedPreferences prefs){
        Context app=context.getApplicationContext();
        DetailReviewClient.schedule(app);
        ReferenceReviewClient.schedule(app);
        if(pending!=null)pending.cancel(false);
        pending=worker.schedule(()->{
            if(!PhotoLearning.resume(app))return;
            DetailReviewClient.schedule(app);
            ReferenceReviewClient.schedule(app);
            try{sync(ReferenceAlbum.get(app).getWritableDatabase(),prefs,new CommunityTransport(),System.currentTimeMillis());}
            catch(android.database.sqlite.SQLiteException ignored){/* Local camera operation can continue. */}
            ApprovedDetailModel.sync(prefs,new CommunityTransport(),System.currentTimeMillis());
        },1,TimeUnit.SECONDS);
    }

    static void sync(SQLiteDatabase db,SharedPreferences prefs,Transport transport,long now){
        try(Cursor owners=db.rawQuery("SELECT token FROM community_owners WHERE active=0 LIMIT 16",null)){
            while(owners.moveToNext()){
                String token=owners.getString(0);
                JSONObject reply=transport.call("focus_style_withdraw",new JSONObject().put("p_token",token));
                if(reply.getInt("v")==1&&reply.getBoolean("withdrawn"))db.delete("community_owners","active=0 AND token=?",new String[]{token});
            }
        }catch(IOException|JSONException ignored){/* Retry withdrawals on the next sync. */}
        // Do not let re-enrollment count twice if an earlier withdrawal is still offline.
        try(Cursor retired=db.rawQuery("SELECT 1 FROM community_owners WHERE active=0 LIMIT 1",null)){
            if(!retired.moveToFirst())publish(db,transport,now);
        }catch(IOException|JSONException ignored){/* The latest snapshot remains pending. */}
        boolean use=prefs.getBoolean(USE,true)&&prefs.getBoolean(ReferenceAlbum.AUTO,true);
        if(!use || fresh(now,prefs.getLong(FETCHED,0),DAY) || fresh(now,prefs.getLong(CHECKED,0),15*60_000L))return;
        prefs.edit().putLong(CHECKED,now).apply();
        try{
            JSONObject reply=transport.call("focus_style_recipes",new JSONObject());
            CommunityRecipes.decode(reply);
            if(prefs.getBoolean(USE,true)&&prefs.getBoolean(ReferenceAlbum.AUTO,true))
                prefs.edit().putString(CACHE,reply.toString()).putLong(FETCHED,now).apply();
        }catch(IOException|JSONException ignored){/* Keep the last validated recommendations while offline. */}
    }

    private static void publish(SQLiteDatabase db,Transport transport,long now)throws IOException,JSONException{
        String token;long revision;JSONArray samples=new JSONArray();
        db.beginTransactionNonExclusive();
        try{
            try(Cursor owner=db.rawQuery("SELECT token,revision,ack,synced FROM community_owners WHERE active=1",null)){
                if(!owner.moveToFirst())return;
                token=owner.getString(0);revision=owner.getLong(1);
                if(revision==owner.getLong(2)){
                    if(revision==0||fresh(now,owner.getLong(3),30*DAY))return;
                    try(Cursor any=db.rawQuery("SELECT 1 FROM community_samples LIMIT 1",null)){
                        if(!any.moveToFirst())return;
                    }
                    db.execSQL("UPDATE community_owners SET revision=revision+1 WHERE token=?",new Object[]{token});
                    revision++;
                }
            }
            // Equal-weight rows by composition and brightness. The largest snapshot has 15 rows.
            String averages="k,ROUND(AVG(l)),ROUND(AVG(r)),ROUND(AVG(w)),ROUND(AVG(t)),ROUND(AVG(s)),ROUND(AVG(x)),ROUND(AVG(y)),ROUND(AVG(z))";
            try(Cursor groups=db.rawQuery("SELECT "+averages+" FROM community_samples GROUP BY k,l/3 ORDER BY k,l/3",null)){
                while(groups.moveToNext()){
                    JSONObject row=new JSONObject();
                    for(int i=0;i<CommunityRecipes.FIELDS.length;i++)row.put(CommunityRecipes.FIELDS[i],groups.getInt(i));
                    samples.put(row);
                }
            }
            db.execSQL("UPDATE community_owners SET attempted=1 WHERE token=?",new Object[]{token});
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        JSONObject request=new JSONObject().put("p_token",token).put("p_revision",revision).put("p_samples",samples);
        JSONObject reply=transport.call("focus_style_sync",request);
        long accepted=reply.getLong("revision");
        if(reply.getInt("v")==1&&accepted>=revision){
            db.execSQL("UPDATE community_owners SET ack=MAX(ack,?),synced=? WHERE active=1 AND token=?",
                    new Object[]{revision,now,token});
        }
    }
    private static boolean fresh(long now,long last,long duration){return last>0&&now>=last&&now-last<duration;}
    static boolean cacheFresh(SharedPreferences prefs,long now){return fresh(now,prefs.getLong(FETCHED,0),7*DAY);}
    static List<ReferenceLook> cached(SharedPreferences prefs,long now){
        if(!prefs.getBoolean(USE,true)||!prefs.getBoolean(ReferenceAlbum.AUTO,true)||!cacheFresh(prefs,now))return Collections.emptyList();
        try{return CommunityRecipes.decode(new JSONObject(prefs.getString(CACHE,"")));}
        catch(JSONException invalid){return Collections.emptyList();}
    }
}
