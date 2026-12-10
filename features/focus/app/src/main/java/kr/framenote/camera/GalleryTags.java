package kr.framenote.camera;

import android.content.*;
import android.graphics.Bitmap;
import android.media.ExifInterface;
import android.net.Uri;
import java.io.InputStream;
import java.util.Locale;
import org.json.JSONObject;

/** Derived locally, only on a classification request. No location lookup or upload. */
final class GalleryTags {
    static JSONObject get(Context c, Uri uri, long stamp){
        SharedPreferences db=c.getSharedPreferences("photo_tags_v1",0);String key=uri.toString();
        String cached=db.getString(key,null);
        if(cached!=null)try{JSONObject hit=new JSONObject(cached);if(hit.optLong("stamp")==stamp)return hit;}catch(Exception ignored){}
        JSONObject out=new JSONObject();
        try(InputStream in=c.getContentResolver().openInputStream(uri)){
            if(in!=null){
                ExifInterface exif=new ExifInterface(in);
                String when=exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL);
                if(when!=null&&when.length()>=10)out.put("date",when.substring(0,10).replace(':','-'));
                float[] loc=new float[2];
                if(exif.getLatLong(loc))out.put("place",String.format(Locale.ROOT,"%.2f°, %.2f°",loc[0],loc[1]));
                String lens=exif.getAttribute("LensModel");
                out.put("selfie",lens!=null&&(lens.toLowerCase(Locale.ROOT).contains("front")||lens.toLowerCase(Locale.ROOT).contains("selfie")));
            }
        }catch(Exception ignored){}
        try{if(c.getSharedPreferences("focus_front_captures",0).getBoolean(key,false))out.put("selfie",true);}catch(org.json.JSONException ignored){}
        Bitmap bmp=null;
        try{
            bmp=AiPhotoFiles.decode(c,uri,400);
            out.put("person",NaturalFaceFinish.detect(bmp).hasFaces());
            int[] px=ReferenceLook.sample(bmp);int dark=0,bright=0;
            for(int v:px){int y=StudioEffects.luma(v);if(y<55)dark++;if(y>145)bright++;}
            out.put("night",dark>px.length*.48 && bright>px.length*.015);
            if(!out.has("date")&&stamp==0){
                try(android.database.Cursor media=c.getContentResolver().query(uri,new String[]{android.provider.MediaStore.Images.Media.DATE_TAKEN},null,null,null)){
                    if(media!=null&&media.moveToFirst()&&media.getLong(0)>0)out.put("date",new java.text.SimpleDateFormat("yyyy-MM-dd",Locale.KOREA).format(new java.util.Date(media.getLong(0))));
                }catch(RuntimeException ignored){}
            }
            if(!out.has("date")&&stamp>0)out.put("date",new java.text.SimpleDateFormat("yyyy-MM-dd",Locale.KOREA).format(new java.util.Date(stamp)));
            out.put("stamp",stamp);
            db.edit().putString(key,out.toString()).apply();
        }catch(Exception|LinkageError|OutOfMemoryError ignored){}finally{if(bmp!=null)bmp.recycle();}
        return out;
    }
}
