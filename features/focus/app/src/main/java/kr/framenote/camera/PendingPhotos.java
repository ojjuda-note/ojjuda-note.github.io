package kr.framenote.camera;

import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.provider.MediaStore;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Set;
import java.util.TreeSet;

/** Completed camera JPEGs waiting for MediaStore. Old queues contain only the oriented original. */
final class PendingPhotos {
    private static File folder(Context c){return new File(c.getNoBackupFilesDir(),"pending-photos");}

    interface Write {void to(File file)throws IOException;}

    private static final Set<String> developing=new java.util.HashSet<>();

    static synchronized File begin(Context c,String id,long takenAt,byte[] jpeg,PendingPhotoRecipe settings)throws IOException{
        try{keep(c,id,takenAt,".recipe",settings::write);}
        catch(IOException problem){Log.w("OjjudaFocus","Could not save interrupted development settings",problem);}
        File original=keep(c,id,takenAt,".jpg",file->Files.write(file.toPath(),jpeg));
        developing.add(takenAt+"_"+id);
        return original;
    }

    static synchronized void track(Context c,String id,long takenAt,PendingPhotoRecipe settings)throws IOException{
        keep(c,id,takenAt,".recipe",settings::write);
        developing.add(takenAt+"_"+id);
    }

    static synchronized void startCorrection(String id,long takenAt){developing.add(takenAt+"_"+id);}

    static synchronized boolean finish(Context c,String id,long takenAt,boolean completed){
        String stem=takenAt+"_"+id;
        boolean tracked=developing.remove(stem);
        if(tracked&&completed)new File(folder(c),stem+".recipe").delete();
        return tracked;
    }

    static File keepCorrected(Context c,String id,long takenAt,Bitmap bitmap,byte[] jpeg)throws IOException{
        return keep(c,id,takenAt,".corrected",file->{
            if(jpeg!=null){Files.write(file.toPath(),jpeg);return;}
            try(FileOutputStream out=new FileOutputStream(file)){
                if(!bitmap.compress(Bitmap.CompressFormat.JPEG,97,out))throw new IOException("Corrected JPEG encoding failed");
            }
        });
    }

    static synchronized File keep(Context c,String id,long takenAt,String suffix,Write write)throws IOException{
        File dir=folder(c);
        if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Photo folder unavailable");
        File ready=new File(dir,takenAt+"_"+id+suffix);
        if(ready.isFile())return ready;
        File staging=File.createTempFile("capture-",".part",dir);
        try{
            write.to(staging);
            try(FileOutputStream sync=new FileOutputStream(staging,true)){sync.getFD().sync();}
            Files.move(staging.toPath(),ready.toPath(),StandardCopyOption.ATOMIC_MOVE);
            return ready;
        }finally{staging.delete();}
    }

    private static Uri published(Context c,String id,String variant)throws IOException{
        try(Cursor rows=EditDraft.galleryRows(c,EditDraft.galleryName(id,variant))){
            return rows.moveToFirst()&&rows.getInt(1)==0
                    ?ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,rows.getLong(0)):null;
        }
    }

    private static Uri recoverGalleryOriginal(Context c,File recipe,String id,long takenAt)throws Exception{
        Uri original;
        boolean pending;
        try(Cursor rows=EditDraft.galleryRows(c,EditDraft.galleryName(id,"original"))){
            if(!rows.moveToFirst())return null; // Never recreate a deleted photo from a recipe alone.
            original=ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,rows.getLong(0));
            pending=rows.getInt(1)!=0;
        }
        PendingPhotoRecipe settings=new PendingPhotoRecipe(recipe);
        File readable=File.createTempFile("recovery-",".part",recipe.getParentFile());
        try{
            try(InputStream source=c.getContentResolver().openInputStream(original)){
                if(source==null)throw new IOException("Gallery original unavailable");
                Files.copy(source,readable.toPath(),StandardCopyOption.REPLACE_EXISTING);
            }
            if(pending){
                // A process can exit between writing its last byte and clearing MediaStore's pending flag.
                // Match the exact capture including HDR/EXIF and require a complete JPEG decode before publishing.
                if(!settings.matchesOriginal(readable))return null;
                try{
                    Bitmap checked=DetailPhotoSource.read(c,Uri.fromFile(readable),128);
                    checked.recycle();
                }catch(ImageDecoder.DecodeException malformed){
                    if(malformed.getError()==ImageDecoder.DecodeException.SOURCE_EXCEPTION)throw malformed;
                    return null;
                }
                ContentValues ready=new ContentValues();
                ready.put(MediaStore.Images.Media.IS_PENDING,0);
                ready.put(MediaStore.Images.Media.DATE_TAKEN,takenAt);
                String ownedPending="is_pending=1 AND owner_package_name=?";
                if(android.os.Build.VERSION.SDK_INT>=30)ownedPending+=" AND is_trashed=0";
                int changed=c.getContentResolver().update(original,ready,ownedPending,new String[]{c.getPackageName()});
                if(changed!=1)return null;
            }
            settings.develop(c,readable,id,takenAt);
            return original;
        }finally{readable.delete();}
    }

    static synchronized boolean retryAll(Context c){
        File dir=folder(c);
        if(!dir.exists())return true;
        File[] files=dir.listFiles();
        if(files==null)return false;
        Set<String> captures=new TreeSet<>();
        for(File file:files){
            String name=file.getName();
            if(name.endsWith(".part"))file.delete();
            else if(name.endsWith(".recipe")||name.endsWith(".jpg")||name.endsWith(".corrected"))
                captures.add(name.substring(0,name.lastIndexOf('.')));
        }
        boolean done=true;
        for(String stem:captures){
            if(developing.contains(stem)){done=false;continue;}
            int split=stem.indexOf('_');
            if(split<=0)continue;
            try{
                long takenAt=Long.parseLong(stem.substring(0,split));
                String id=stem.substring(split+1);
                File original=new File(dir,stem+".jpg"),corrected=new File(dir,stem+".corrected");
                boolean hasOriginal=original.isFile();
                File recipe=new File(dir,stem+".recipe");
                Uri saved=hasOriginal?Photo.publishStoredOriginal(c,original,id,takenAt):null;
                Uri edited=null;
                if(!corrected.isFile()&&recipe.isFile()){
                    edited=published(c,id,"보정");
                    if(edited==null){
                        if(hasOriginal)new PendingPhotoRecipe(recipe).develop(c,original,id,takenAt);
                        else saved=recoverGalleryOriginal(c,recipe,id,takenAt);
                    }
                }
                boolean hasCorrection=corrected.isFile();
                if(hasCorrection){
                    edited=Photo.publishStoredCorrection(c,corrected,id,takenAt);
                    ReviewEdits.published(c,Uri.fromFile(corrected),edited);
                }
                if(edited!=null)MainActivity.recoveredPhoto(c,edited,takenAt,id,true);
                else if(saved!=null)MainActivity.recoveredPhoto(c,saved,takenAt,id,false);
                if(recipe.exists()&&!recipe.delete()){done=false;continue;}
                if(hasOriginal&&!original.delete()){done=false;continue;}
                if(hasCorrection&&!corrected.delete())done=false;
            }catch(Exception|OutOfMemoryError problem){
                Log.w("OjjudaFocus","Photo retained for gallery retry",problem);
                done=false;
            }
        }
        return done;
    }
}
