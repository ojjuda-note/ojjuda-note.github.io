package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.json.*;

/** A small per-install history. A process restart distinguishes interrupted work from active jobs. */
final class StudioWork {
    private static final Set<String> active=Collections.newSetFromMap(new ConcurrentHashMap<>());
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("photo_studio",Context.MODE_PRIVATE);}
    static String start(Context c,String title,Uri source){
        String id=UUID.randomUUID().toString();active.add(id);update(c,id,title,source,null,true);return id;
    }
    static void update(Context c,String id,String title,Uri source,Uri output,boolean running){
        if(!running)active.remove(id);
        try{
            JSONObject j=new JSONObject().put("title",title).put("from",source.toString()).put("time",System.currentTimeMillis()).put("running",running);
            if(output!=null)j.put("output",output.toString());
            c.getSharedPreferences("studio_jobs",0).edit().putString(id,j.toString()).apply();
        }catch(JSONException ignored){}
    }
    static void finishPreview(Context c,String id){
        active.remove(id);
        c.getSharedPreferences("studio_jobs",0).edit().remove(id).apply();
    }
    static List<JSONObject> list(Context c){
        List<JSONObject> rows=new ArrayList<>();
        for(Map.Entry<String,?> e:c.getSharedPreferences("studio_jobs",0).getAll().entrySet())try{
            JSONObject j=new JSONObject(String.valueOf(e.getValue()));
            if(j.optBoolean("running")&&!active.contains(e.getKey()))j.put("running",false).put("title","중단됨 · "+j.optString("title"));
            rows.add(j);
        }catch(JSONException ignored){}
        Collections.sort(rows,(a,b)->Long.compare(b.optLong("time"),a.optLong("time")));return rows;
    }
    static void toggle(Context c,String key,String value){
        SharedPreferences p=prefs(c);Set<String> set=new LinkedHashSet<>(p.getStringSet(key,Collections.emptySet()));
        if(!set.remove(value))set.add(value);p.edit().putStringSet(key,set).apply();
    }
}
