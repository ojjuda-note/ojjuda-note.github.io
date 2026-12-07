package kr.framenote.camera;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.*;
import java.nio.file.Files;
import java.util.*;

/** Private working files for optional edits. The camera original is published independently. */
final class EditDraft {
    final File directory, finished, original;
    private EditDraft(File directory){
        this.directory=directory;
        finished=new File(directory,"photo.jpg");original=new File(directory,"original.jpg");
    }
    private static File root(Context c){return new File(c.getFilesDir(),"edit-drafts");}
    static String captureId(){return System.currentTimeMillis()+"-"+UUID.randomUUID();}
    static String galleryName(String captureId,String variant){return "Focus_"+captureId+"_"+variant+".jpg";}
    static EditDraft create(Context c)throws IOException{return create(c,captureId());}
    static EditDraft create(Context c,String captureId)throws IOException{
        File dir=new File(root(c),captureId);
        if(!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Cannot create capture draft");
        return new EditDraft(dir);
    }
    static Uri finishedUri(Context c,String id){
        File file=new File(new File(root(c),id),"photo.jpg");
        return file.isFile()?Uri.fromFile(file):null;
    }
    static EditDraft from(Context c,Uri uri){
        if(uri==null||!"file".equals(uri.getScheme())||uri.getPath()==null)return null;
        File f=new File(uri.getPath()),dir=f.getParentFile();
        if(dir==null||!root(c).equals(dir.getParentFile())||!"photo.jpg".equals(f.getName()))return null;
        return new EditDraft(dir);
    }
    File source(){return original.isFile()?original:finished;}
    Uri uri(){return Uri.fromFile(finished);}
    Uri write(Bitmap image,byte[] encoded,byte[] raw,boolean rewrite,int direction)throws IOException{
        if(raw!=null){
            byte[] bytes=rewrite?new JpegSource(raw).oriented(direction):raw;
            Files.write(original.toPath(),bytes==null?raw:bytes);
        }
        File pending=new File(directory,"photo.part");
        try(FileOutputStream out=new FileOutputStream(pending)){
            if(encoded!=null)out.write(encoded);
            else if(!image.compress(Bitmap.CompressFormat.JPEG,97,out))throw new IOException("Draft encoding failed");
        }
        if(image!=null&&raw!=null){
            try{PhotoEdit.copyCaptureTags(original,pending,true);}
            catch(IOException problem){android.util.Log.w("OjjudaFocus","Capture tags unavailable",problem);}
        }
        Files.move(pending.toPath(),finished.toPath(),java.nio.file.StandardCopyOption.ATOMIC_MOVE);
        return uri();
    }
    // A large manual-filter capture can have a reduced working JPEG. Persist the recipe before
    // committing photo.jpg so the selected gallery copy can always be rendered from the original.
    void rememberFilter(CameraFilter filter)throws IOException{
        Files.write(new File(directory,"capture-filter").toPath(),new byte[]{(byte)filter.key});
    }
    CameraFilter deferredFilter()throws IOException{
        File recipe=new File(directory,"capture-filter");
        if(!recipe.isFile())return null;
        try(InputStream stream=new FileInputStream(recipe)){
            CameraFilter filter=CameraFilter.fromKey(stream.read());
            if(filter==null||filter==CameraFilter.ORIGINAL)throw new IOException("Invalid saved filter");
            return filter;
        }
    }
    void discard(){
        synchronized(EditDraft.class){
            File[] files=directory.listFiles();
            if(files!=null)for(File f:files)f.delete();
            directory.delete();
        }
    }
    static List<EditDraft> list(Context c){
        File[] dirs=root(c).listFiles(File::isDirectory);
        if(dirs==null)return Collections.emptyList();
        Arrays.sort(dirs,Comparator.comparing(File::getName).reversed());
        List<EditDraft> result=new ArrayList<>();
        for(File dir:dirs){EditDraft draft=new EditDraft(dir);if(draft.finished.isFile())result.add(draft);}
        return result;
    }
    Photo.Saved commitCapture(Context context,Photo.Saved rendered)throws Exception{
        Uri uri=export(context,this,null,new PhotoEdit.Look("camera","촬영 보정",EditSession.FRAME,PhotoEdit.CAMERA));
        return new Photo.Saved(uri,rendered.thumb,rendered.review,rendered.shutterText,rendered.proportions,rendered.originalReview);
    }
    boolean originalInGallery(Context c){return inGallery(c,"original");}
    boolean cameraInGallery(Context c){return inGallery(c,"보정")||inGallery(c,"camera");}
    boolean inGallery(Context c,String variant){
        try(Cursor cur=galleryRows(c,galleryName(directory.getName(),variant))){
            return cur.moveToFirst()&&cur.getInt(1)==0;
        }catch(IOException|RuntimeException unavailable){return false;}
    }
    static Cursor galleryRows(Context c,String name)throws IOException{
        String path="Pictures/"+c.getString(R.string.app_name)+"/";
        Uri collection=MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        String[] columns={MediaStore.Images.Media._ID,MediaStore.Images.Media.IS_PENDING};
        Cursor rows=c.getContentResolver().query(MediaStore.setIncludePending(collection),columns,
                "_display_name=? AND relative_path=?",new String[]{name,path},null);
        if(rows==null)throw new IOException("Gallery lookup unavailable");
        return rows;
    }
    /** One commit per selection. A retry reuses its existing row, including after process death. */
    static Uri export(Context c,EditDraft draft,PhotoEdit.Plan plan,PhotoEdit.Look look)throws Exception{
        return export(c,draft,null,plan,look);
    }
    static Uri export(Context c,EditDraft draft,EditSession session,PhotoEdit.Plan plan,PhotoEdit.Look look)throws Exception{
        return export(c,draft,session,null,plan,look);
    }
    synchronized static Uri export(Context c,EditDraft draft,EditSession session,EditSession.Batch batch,PhotoEdit.Plan plan,PhotoEdit.Look look)throws Exception{
        String album=c.getString(R.string.app_name),path="Pictures/"+album+"/";
        String variant;
        if(look.kind==PhotoEdit.CAMERA){
            try(Cursor legacy=galleryRows(c,galleryName(draft.directory.getName(),"camera"))){
                variant=legacy.moveToFirst()?"camera":"보정";
            }
        }
        else if(look.kind==PhotoEdit.ORIGINAL)variant=look.id;
        else variant="v24_"+EditPlanStore.signature(plan)+"_"+look.id;
        String name=galleryName(draft.directory.getName(),variant);
        ContentResolver resolver=c.getContentResolver();
        Uri collection=MediaStore.Images.Media.EXTERNAL_CONTENT_URI,row=null;
        try(Cursor cur=galleryRows(c,name)){
            if(cur.moveToFirst()){
                row=ContentUris.withAppendedId(collection,cur.getLong(0));
                if(cur.getInt(1)==0)return row;
            }
        }
        File file=look.kind==PhotoEdit.ORIGINAL?draft.source():draft.finished, temp=null;
        try{
            if(look.kind!=PhotoEdit.ORIGINAL){
                if(session==null)session=new EditSession(draft);
                if(look.kind!=PhotoEdit.CAMERA || session.deferred!=null){
                    temp=File.createTempFile("variant-",".jpg",c.getCacheDir());
                    if(batch==null)session.export(temp,plan,look);else batch.export(temp,plan,look);
                    file=temp;
                }
            }
            if(row==null){
                ContentValues cv=new ContentValues();cv.put("_display_name",name);cv.put("mime_type","image/jpeg");
                cv.put("relative_path",path);cv.put("is_pending",1);
                row=resolver.insert(collection,cv);if(row==null)throw new IOException("Cannot create gallery item");
            }
            boolean published=false;
            try{
                try(OutputStream os=resolver.openOutputStream(row,"wt")){
                    if(os==null)throw new IOException("Missing gallery stream");
                    Files.copy(file.toPath(),os);
                }
                ContentValues done=new ContentValues();done.put("is_pending",0);
                if(resolver.update(row,done,null,null)!=1)throw new IOException("Cannot publish selection");
                published=true;
                return row;
            }finally{if(!published)try{resolver.delete(row,null,null);}catch(RuntimeException ignored){}}
        }finally{if(temp!=null)temp.delete();}
    }
}
