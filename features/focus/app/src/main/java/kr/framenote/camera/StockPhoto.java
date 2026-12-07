package kr.framenote.camera;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.IOException;
import java.util.UUID;

/** A dedicated one-shot contract; ordinary OEM camera launches stay independent. */
final class StockPhoto {
    static final int REQUEST=2168;
    private static final int GRANTS=Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private static String processing;
    private static String received;

    private static SharedPreferences state(Context app){return app.getSharedPreferences("stock-photo",0);}
    private static File captureFile(Context app,String id){return new File(new File(app.getFilesDir(),"stock-output"),id+".jpg");}
    private static File acceptedFile(Context app,String id){return new File(new File(app.getFilesDir(),"stock-output"),id+".ready.jpg");}
    static File file(Context app,String id){
        File accepted=acceptedFile(app,id);return accepted.isFile()?accepted:captureFile(app,id);
    }
    private static boolean ready(Context app,String id){
        return id!=null&&(id.equals(received)||state(app).getBoolean("ready",false)||acceptedFile(app,id).isFile());
    }
    private static Uri grant(Context app,String id){
        return FileProvider.getUriForFile(app,app.getPackageName()+".stockoutput",captureFile(app,id));
    }
    static synchronized boolean launch(Activity host)throws IOException{
        SharedPreferences prefs=state(host);
        String earlier=prefs.getString("id",null);
        if(processing!=null||ready(host,earlier))return false;
        if(earlier!=null){
            long age=System.currentTimeMillis()-prefs.getLong("launchedAt",0);
            if(age>=0&&age<24*60*60_000L)return false;
            clear(host,earlier);
        }
        String id=UUID.randomUUID().toString();File target=file(host,id);
        File parent=target.getParentFile();
        if((!parent.isDirectory()&&!parent.mkdirs())||!target.createNewFile())throw new IOException("Camera output");
        if(!prefs.edit().putString("id",id).putBoolean("ready",false).putLong("launchedAt",System.currentTimeMillis()).commit()){
            target.delete();prefs.edit().clear().apply();throw new IOException("Camera request");
        }
        try{
            Uri uri=grant(host,id);
            Intent request=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,uri);
            request.setClipData(ClipData.newRawUri("photo",uri));request.addFlags(GRANTS);
            host.startActivityForResult(request,REQUEST);
            return true;
        }catch(RuntimeException e){clear(host,id);throw e;}
    }
    private static void revoke(Context app,String id){
        try{app.revokeUriPermission(grant(app,id),GRANTS);}
        catch(IllegalArgumentException|SecurityException failure){
            android.util.Log.w("OjjudaFocus","Camera output grant unavailable",failure);
        }
    }
    static synchronized boolean awaiting(Context app){
        String id=state(app).getString("id",null);
        return id!=null&&!ready(app,id);
    }
    static synchronized boolean returned(Context host,boolean ok){
        SharedPreferences prefs=state(host);
        String id=prefs.getString("id",null);
        if(id==null||ready(host,id))return false;
        revoke(host,id);
        File capture=captureFile(host,id);
        if(!ok||capture.length()==0){clear(host,id);return false;}
        // Renaming within the directory records acceptance without rewriting the JPEG.
        // Existing installs may also have an accepted receipt in preferences.
        if(!capture.renameTo(acceptedFile(host,id))&&!prefs.edit().putBoolean("ready",true).commit()){
            received=id;
        }
        return true;
    }
    static synchronized String claim(Context app){
        String id=state(app).getString("id",null);
        if(processing!=null||!ready(app,id))return null;
        return processing=id;
    }
    static synchronized void retryLater(String id){if(id.equals(processing))processing=null;}
    static synchronized void clear(Context app,String id){
        if(!id.equals(state(app).getString("id",null)))return;
        revoke(app,id);
        captureFile(app,id).delete();acceptedFile(app,id).delete();
        if(id.equals(received))received=null;
        state(app).edit().clear().commit();
        if(id.equals(processing))processing=null;
    }
}
