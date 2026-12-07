package kr.framenote.camera;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/** Keep a finalized recording until the gallery confirms it is visible. */
final class MovieStore {
    interface Result { void done(Uri galleryUri, String audioWarning); }
    private static final ScheduledThreadPoolExecutor worker=new ScheduledThreadPoolExecutor(1);
    static {worker.setRemoveOnCancelPolicy(true);}
    private static final int FIRST_RETRY_SECONDS=10, MAX_RETRY_SECONDS=300;
    // Only the single publication worker reads or changes the pending timer.
    private static ScheduledFuture<?> retry;
    private static final Set<File> recording=new HashSet<>();
    private static final String PENDING=MediaStore.Video.Media.IS_PENDING;
    private static final String TAG="OjjudaFocus";
    private static File folder(Context c){return new File(c.getNoBackupFilesDir(),"pending-movies");}

    static SharedPreferences recentPreferences(Context context){
        return context.getSharedPreferences("VideoActivity",Context.MODE_PRIVATE);
    }

    static synchronized File begin(Context c,boolean audio) throws IOException {
        File dir=folder(c);
        if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Movie folder unavailable");
        File part=File.createTempFile((audio?"FocusA_":"FocusV_")+System.currentTimeMillis()+"_",".part",dir);
        recording.add(part);
        return part;
    }

    static synchronized void discard(File part){
        recording.remove(part);
        MovieAudioFiles.cleanup(part);
        if(!part.delete()&&part.exists())Log.w(TAG,"Could not remove an unfinished recording");
    }

    private static File finished(File part){
        String name=part.getName();
        return new File(part.getParentFile(),name.substring(0,name.length()-5)+".mp4");
    }

    static synchronized void finish(Context c,File part,Result result){
        worker.execute(()->{
            File movie=finished(part);
            boolean ready=MovieAudioFiles.combine(part);
            boolean moved;
            synchronized(MovieStore.class){
                moved=ready&&part.renameTo(movie);
                recording.remove(part);
            }
            if(!moved){result.done(null,null);retryLater(c);return;}
            Outcome outcome=publish(c,movie);
            if(outcome.uri==null)retryLater(c);
            result.done(outcome.uri,outcome.warning);
        });
    }

    static void salvage(Context c,File part,Result result){
        worker.execute(()->{
            if(inspect(part).videoUs>0){
                finish(c,part,(uri,warning)->result.done(uri,uri==null?"동영상 원본을 보관했어요. 갤러리 저장을 다시 시도할게요":warning));
            }else{
                discard(part);
                result.done(null,"녹화가 너무 짧거나 중단되어 저장할 수 없어요");
            }
        });
    }

    static void recover(Context c){
        Context app=c.getApplicationContext();
        worker.execute(()->recoverNow(app,FIRST_RETRY_SECONDS));
    }

    private static void recoverNow(Context app,int delaySeconds){
        boolean moviesDone=retryAll(app);
        boolean photosDone=PendingPhotos.retryAll(app);
        if(!moviesDone||!photosDone)scheduleRetry(app,delaySeconds);
        else if(retry!=null){
            retry.cancel(false);
            retry=null;
        }
    }

    private static void retryLater(Context c){
        scheduleRetry(c.getApplicationContext(),FIRST_RETRY_SECONDS);
    }

    private static void scheduleRetry(Context app,int delaySeconds){
        if(retry!=null)return;
        retry=worker.schedule(()->{
            retry=null;
            recoverNow(app,Math.min(MAX_RETRY_SECONDS,delaySeconds*2));
        },delaySeconds,TimeUnit.SECONDS);
    }

    private static File recoverPart(File part){
        synchronized(MovieStore.class){if(recording.contains(part)||!part.exists())return null;}
        Tracks tracks=inspect(part);
        if(tracks.videoUs>0){
            File movie=finished(part);
            if(MovieAudioFiles.combine(part)&&part.renameTo(movie))return movie;
        }else if(System.currentTimeMillis()-part.lastModified()>TimeUnit.DAYS.toMillis(7)){
            discard(part);
        }
        return null;
    }

    static boolean retryAll(Context c){
        File[] files=folder(c).listFiles();
        if(files==null)return true;
        Arrays.sort(files,(a,b)->a.getName().compareTo(b.getName()));
        boolean done=true;
        for(File entry:files){
            File movie=entry.getName().endsWith(".part")?recoverPart(entry):entry;
            if(movie!=null&&movie.getName().endsWith(".mp4")&&movie.exists())
                done &= publish(c,movie).uri!=null;
            else if(movie==null&&MovieAudioFiles.audio(entry).isFile()){
                synchronized(MovieStore.class){if(!recording.contains(entry))done=false;}
            }
        }
        return done;
    }

    static final class Outcome {
        final Uri uri; final String warning;
        Outcome(Uri uri,String warning){this.uri=uri;this.warning=warning;}
    }

    static Outcome publish(Context c,File movie){
        ContentResolver resolver=c.getContentResolver();
        SharedPreferences prefs=c.getSharedPreferences("movie-publishing",Context.MODE_PRIVATE);
        String key=movie.getName();
        Uri item=null;
        try{
            String value=prefs.getString(key,null);
            boolean visible=false;
            if(value!=null){
                item=Uri.parse(value);
                try(Cursor row=resolver.query(item,new String[]{PENDING},null,null,null)){
                    if(row==null)throw new IOException("Gallery temporarily unavailable");
                    if(!row.moveToFirst())item=null;
                    else visible=row.getInt(0)==0;
                }
            }
            if(item==null){
                ContentValues row=new ContentValues();
                row.put(MediaStore.Video.Media.DISPLAY_NAME,"Focus_"+key.substring(7));
                row.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
                row.put(MediaStore.Video.Media.RELATIVE_PATH,"Movies/오쭈다포커스");
                row.put(PENDING,1);
                item=resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,row);
                if(item==null)throw new IOException("Gallery rejected a new video");
                if(!prefs.edit().putString(key,item.toString()).remove(key+".copiedTo").commit()){
                    resolver.delete(item,null,null);
                    throw new IOException("Unable to journal gallery destination");
                }
            }
            if(!visible){
                if(!item.toString().equals(prefs.getString(key+".copiedTo",null))){
                    try(FileInputStream input=new FileInputStream(movie);OutputStream output=resolver.openOutputStream(item,"wt")){
                        if(output==null)throw new IOException("Gallery stream unavailable");
                        byte[] buffer=new byte[128*1024];
                        int read;
                        while((read=input.read(buffer))!=-1)output.write(buffer,0,read);
                    }
                    if(!prefs.edit().putString(key+".copiedTo",item.toString()).commit())
                        throw new IOException("Unable to journal completed copy");
                }
                ContentValues ready=new ContentValues();ready.put(PENDING,0);
                if(resolver.update(item,ready,null,null)!=1)throw new IOException("Gallery has not published this recording");
            }
            String warning=key.startsWith("FocusA_")?inspect(movie).warning():null;
            if(warning==null&&MovieAudioFiles.hasGap(movie))warning="일부 구간의 소리가 끊겼어요";
            SharedPreferences recent=recentPreferences(c);
            long captureTime=movie.lastModified();
            if(captureTime>=recent.getLong("lastVideoTime",0)){
                if(!recent.edit().putString("lastVideo",item.toString()).putString("audioWarning",warning)
                        .putLong("lastVideoTime",captureTime).commit())throw new IOException("Unable to remember recent video");
            }
            if(movie.delete()||!movie.exists()){
                MovieAudioFiles.cleanup(movie);
                prefs.edit().remove(key).remove(key+".copiedTo").apply();
            }
            return new Outcome(item,warning);
        }catch(IOException|RuntimeException ex){
            Log.w(TAG,"Original video retained for gallery retry",ex);
            return new Outcome(null,null);
        }
    }

    static final class Tracks {
        long videoUs=-1,audioUs=-1;
        boolean readable;
        String warning(){
            if(!readable||videoUs<=0)return null;
            if(audioUs<0)return "영상에 녹음된 소리가 없어요";
            if(audioUs==0)return null;
            return videoUs-audioUs>Math.max(350_000L,Math.min(1_000_000L,videoUs/10))
                    ?"영상보다 소리가 먼저 끝났어요":null;
        }
    }

    static Tracks inspect(File file){
        Tracks result=new Tracks();
        MediaExtractor reader=null;
        try{
            reader=new MediaExtractor();
            try(FileInputStream input=new FileInputStream(file)){reader.setDataSource(input.getFD());}
            for(int i=0;i<reader.getTrackCount();i++){
                MediaFormat track=reader.getTrackFormat(i);
                String mime=track.getString(MediaFormat.KEY_MIME);
                if(mime==null)continue;
                long duration=track.containsKey(MediaFormat.KEY_DURATION)?track.getLong(MediaFormat.KEY_DURATION):0;
                if(mime.startsWith("video/"))result.videoUs=duration;
                if(mime.startsWith("audio/"))result.audioUs=duration;
            }
            result.readable=true;
        }catch(IOException|RuntimeException ex){Log.w(TAG,"Unable to inspect recording",ex);}
        finally{if(reader!=null)reader.release();}
        return result;
    }
}
