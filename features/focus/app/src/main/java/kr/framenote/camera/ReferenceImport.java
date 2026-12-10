package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.ColorSpace;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.concurrent.*;
import java.util.*;
import android.content.Intent;
import android.content.ClipData;
import android.os.SystemClock;

/** Processes one image at a time. A restarted settings screen picks up the durable queue. */
final class ReferenceImport {
    interface Listener { void changed(boolean failed); }
    private final Handler main=new Handler(Looper.getMainLooper());
    static final ReferenceImport shared=new ReferenceImport();
    private final ThreadPoolExecutor worker=new ThreadPoolExecutor(0,1,8,TimeUnit.SECONDS,new LinkedBlockingQueue<>());
    Listener listener;
    boolean busy;
    boolean waitingForFolder;
    String status="";
    private volatile boolean stopping;

    static List<ImportQueue.Item> selection(Intent data,boolean folder){
        Set<Uri> unique=new LinkedHashSet<>();
        if(data!=null){
            if(data.getData()!=null)unique.add(data.getData());
            ClipData clip=data.getClipData();
            if(!folder && clip!=null)for(int i=0;i<clip.getItemCount();i++)unique.add(clip.getItemAt(i).getUri());
        }
        List<ImportQueue.Item> result=new ArrayList<>(unique.size());
        for(Uri u:unique)if(u!=null && "content".equals(u.getScheme()) && (!folder||android.provider.DocumentsContract.isTreeUri(u)))
            result.add(new ImportQueue.Item(u,folder));
        return result;
    }

    void resume(Context c,SharedPreferences prefs){
        if(busy)return;
        try{if(new ImportQueue(ReferenceAlbum.get(c)).exists())start(c,prefs,Collections.emptyList());}
        catch(android.database.sqlite.SQLiteException e){status="등록 목록을 열 수 없어요";changed(true);}
    }
    void cancel(){if(busy){stopping=true;status="현재 사진을 마친 뒤 중지해요";changed(false);}}
    private void changed(boolean failed){if(listener!=null)listener.changed(failed);}
    void start(Context context,SharedPreferences prefs,List<ImportQueue.Item> picked){
        start(context,prefs,picked,false);
    }
    void discardWaiting(Context context,SharedPreferences prefs){
        if(waitingForFolder)start(context,prefs,Collections.emptyList(),true);
    }
    private void start(Context context,SharedPreferences prefs,List<ImportQueue.Item> picked,boolean discard){
        if(busy)return;
        busy=true;stopping=discard;waitingForFolder=false;
        status=discard?"등록을 중지하고 있어요":"사진 목록을 준비하고 있어요";changed(false);
        worker.execute(()->run(context,prefs,picked));
    }
    private void run(Context c,SharedPreferences prefs,List<ImportQueue.Item> picked){
        String result; boolean failed=false,waiting=false;
        Vision vision=null;
        try{
            ReferenceAlbum album=ReferenceAlbum.get(c);
            ImportQueue q=new ImportQueue(album);
            if(!picked.isEmpty()){
                q.add(picked,true);
                for(ImportQueue.Item item:picked){
                    try{c.getContentResolver().takePersistableUriPermission(item.uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);}
                    catch(SecurityException|IllegalArgumentException ignored){/* The current temporary read grant can still be used. */}
                }
            }
            long last=0;
            ImportQueue.Item item;
            while(!stopping && (item=q.next())!=null){
                long now=SystemClock.elapsedRealtime();
                if(last==0||now-last>=500){
                    String text=progress(q.progress());last=now;
                    main.post(()->{if(!stopping){status=text;changed(false);}});
                }
                if(item.folder){
                    try{q.children(c,item,()->stopping);q.finish(item,ImportQueue.SCANNED);}
                    catch(ImportQueue.FolderUnavailable e){if(!stopping)throw e;}
                    catch(SecurityException|IllegalArgumentException e){q.finish(item,ImportQueue.FAILED);}
                    continue;
                }
                Bitmap image=null;
                try{
                    Optics optics=new Optics();
                    image=read(c,item.uri,optics);
                    byte[] preview=ReferenceAlbum.displayCopy(image);
                    if(album.containsPreview(preview)){q.finish(item,ImportQueue.DUPLICATE);continue;}
                    if(vision==null)vision=new Vision(c);
                    ReferenceAlbum.Entry entry=vision.readReference(image,optics);
                    org.json.JSONObject review=ReferenceReviewClient.prepare(c,image,entry.look);
                    long saved;
                    q.db.beginTransaction();
                    try{
                        saved=album.save(entry,preview);
                        album.queueReview(saved,review);
                        q.finish(item,ImportQueue.SAVED);
                        q.db.setTransactionSuccessful();
                    }finally{q.db.endTransaction();}
                    if(saved>0 && review!=null)ReferenceReviewClient.schedule(c);
                }catch(android.database.sqlite.SQLiteException e){throw e;}
                catch(Exception e){q.finish(item,ImportQueue.FAILED);}
                finally{if(image!=null)image.recycle();}
            }
            int[] counts=q.progress();
            result=(stopping?"등록 중지 · ":"")+"등록 "+counts[1]+"장 · 중복 "+counts[2]+"장 · 실패 "+counts[3]+"건";
            if(!stopping && counts[0]==0 && counts[3]==0)result="이 폴더에서 사진을 찾지 못했어요";
            if(counts[1]>0 && prefs.contains(ReferenceLook.KEY))prefs.edit().remove(ReferenceLook.KEY).commit();
            q.clear(c.getContentResolver());
        }catch(ImportQueue.FolderUnavailable e){
            result="폴더 목록을 불러올 수 없어 등록을 잠시 멈췄어요. 잠시 후 다시 시도해 주세요.";waiting=true;
        }catch(Exception|LinkageError|OutOfMemoryError e){
            result="등록이 중단됐어요. 저장 공간을 확인한 뒤 설정을 다시 열면 이어서 등록해요.";failed=true;
        }finally{if(vision!=null)vision.close();}
        CommunityLearning.schedule(c,prefs);
        final String message=result;final boolean error=failed,paused=waiting;
        main.post(()->{
            notifyChanged(prefs);
            busy=false;waitingForFolder=paused;
            if(paused && stopping){discardWaiting(c,prefs);return;}
            stopping=false;status=message;changed(error);
        });
    }
    private static String progress(int[] n){
        if(n[4]>0)return "폴더 확인 중 · 찾은 사진 "+n[0]+"장";
        return "참고 사진 등록 중 · "+Math.min(n[0],n[1]+n[2]+n[3])+" / "+n[0]+"장";
    }
    static void notifyChanged(SharedPreferences prefs){
        prefs.edit().putLong(ReferenceAlbum.CHANGED,prefs.getLong(ReferenceAlbum.CHANGED,0)+1).apply();
    }
    static final class Optics {
        double seconds,aperture;
    }
    static Bitmap read(Context context,Uri uri)throws IOException{return read(context,uri,null);}
    static Bitmap read(Context context,Uri uri,Optics optics)throws IOException{
        if(uri==null||!"content".equals(uri.getScheme()))throw new IOException("Invalid photo");
        // Bounded, disk-backed input. Unlink while open so a crash cannot leave a reference copy.
        File temp=File.createTempFile("ref-",".tmp",context.getCacheDir());
        try(RandomAccessFile file=new RandomAccessFile(temp,"rw")){
            if(!temp.delete())throw new IOException("Temporary photo");
            try(InputStream in=context.getContentResolver().openInputStream(uri)){
                if(in==null)throw new IOException("Empty photo");
                byte[] buffer=new byte[32*1024];int n;long total=0;
                while((n=in.read(buffer))!=-1){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                    total+=n;if(total>48L*1024*1024)throw new IOException("Photo too large");
                    file.write(buffer,0,n);
                }
                if(total==0)throw new IOException("Empty photo");
                if(optics!=null){
                    try{
                        file.seek(0);
                        // Bound optional metadata parsing even for very large or malformed photos.
                        byte[] header=new byte[(int)Math.min(total,256*1024L)];file.readFully(header);
                        android.media.ExifInterface exif=new android.media.ExifInterface(new ByteArrayInputStream(header));
                        optics.seconds=exif.getAttributeDouble(android.media.ExifInterface.TAG_EXPOSURE_TIME,0);
                        optics.aperture=exif.getAttributeDouble(android.media.ExifInterface.TAG_F_NUMBER,0);
                    }catch(IOException|RuntimeException ignored){/* Screenshots and many shared photos have no capture settings. */}
                }
                ByteBuffer bytes=file.getChannel().map(FileChannel.MapMode.READ_ONLY,0,total);
                return ImageDecoder.decodeBitmap(ImageDecoder.createSource(bytes),(decoder,info,source)->{
                    int w=info.getSize().getWidth(),h=info.getSize().getHeight();
                    if(w<2||h<2||Math.max(w,h)>32768||(long)w*h>220_000_000L)throw new IllegalArgumentException("Photo dimensions");
                    float scale=Math.min(1,480f/Math.max(w,h));
                    decoder.setTargetSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
                    decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
                });
            }
        }finally{if(temp.exists())temp.delete();}
    }
}
