package kr.framenote.camera;

import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.util.Log;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** Sidecars use a shared stem so a process restart can finish a recording without re-encoding video. */
final class MovieAudioFiles {
    private static File side(File video,String suffix){
        String name=video.getName();
        int dot=name.lastIndexOf('.');
        return new File(video.getParentFile(),name.substring(0,dot)+suffix);
    }
    static File audio(File video){return side(video,".m4a");}
    static File workingAudio(File video){return side(video,".m4a.tmp");}
    static boolean hasGap(File video){return side(video,".audio-gap").exists();}
    static void markGap(File video){
        try{side(video,".audio-gap").createNewFile();}
        catch(IOException e){Log.w("OjjudaFocus","Unable to store audio status",e);}
    }
    static void storeOffset(File video,long offsetUs) throws IOException{
        File destination=side(video,".offset"),temp=side(video,".offset.tmp");
        try(DataOutputStream out=new DataOutputStream(new FileOutputStream(temp))){out.writeLong(offsetUs);}
        Files.move(temp.toPath(),destination.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
    }
    private static long offset(File file) throws IOException{
        File offset=side(file,".offset");
        if(!offset.exists())return 0;
        try(DataInputStream in=new DataInputStream(new FileInputStream(offset))){return Math.max(0,in.readLong());}
    }
    static void removeAudio(File video){
        erase(workingAudio(video));erase(audio(video));erase(side(video,".offset"));erase(side(video,".offset.tmp"));erase(side(video,".joining"));
    }
    static void cleanup(File video){removeAudio(video);erase(side(video,".audio-gap"));}
    private static void erase(File f){if(f.exists()&&!f.delete())Log.w("OjjudaFocus","Could not clear movie sidecar");}

    private static int select(MediaExtractor extractor,String prefix){
        for(int i=0;i<extractor.getTrackCount();i++){
            String mime=extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
            if(mime!=null&&mime.startsWith(prefix))return i;
        }
        return -1;
    }

    private static void preserveLastSample(MediaMuxer mux,int track,MediaFormat format,long startUs,
                                           long lastUs,ByteBuffer buffer,MediaCodec.BufferInfo info){
        if(!format.containsKey(MediaFormat.KEY_DURATION)||lastUs<0)return;
        long endUs=startUs+format.getLong(MediaFormat.KEY_DURATION);
        if(endUs<=lastUs)return;
        info.set(0,0,endUs,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
        mux.writeSampleData(track,buffer,info);
    }

    static boolean combine(File video){
        File sound=audio(video),tempAudio=workingAudio(video),result=side(video,".joining");
        if(!sound.exists()&&tempAudio.exists()){
            if(MovieStore.inspect(tempAudio).audioUs>0){
                if(!tempAudio.renameTo(sound))return false;
            }else{
                // Interrupted audio-only MP4 has no sample table. The finished video is still usable.
                markGap(video);removeAudio(video);return true;
            }
        }
        if(!sound.exists())return true;
        MediaExtractor pictures=null,audio=null;
        MediaMuxer mux=null;
        try{
            pictures=new MediaExtractor();audio=new MediaExtractor();
            try(FileInputStream in=new FileInputStream(video)){pictures.setDataSource(in.getFD());}
            if(select(pictures,"audio/")>=0){removeAudio(video);return true;}
            try(FileInputStream in=new FileInputStream(sound)){audio.setDataSource(in.getFD());}
            int v=select(pictures,"video/"),a=select(audio,"audio/");
            if(v<0||a<0)throw new IOException("Capture did not contain the expected tracks");
            MediaFormat vf=pictures.getTrackFormat(v),af=audio.getTrackFormat(a);
            pictures.selectTrack(v);audio.selectTrack(a);
            long audioStart=audio.getSampleTime(),offset=offset(video);
            if(audio.getSampleTrackIndex()<0)throw new IOException("Audio contains no samples");
            mux=new MediaMuxer(result.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            if(vf.containsKey(MediaFormat.KEY_ROTATION))mux.setOrientationHint(vf.getInteger(MediaFormat.KEY_ROTATION));
            int videoOut=mux.addTrack(vf),audioOut=mux.addTrack(af);
            mux.start();
            ByteBuffer buffer=ByteBuffer.allocateDirect(128*1024);
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            long lastVideo=-1,lastAudio=-1,firstVideo=pictures.getSampleTime();
            while(pictures.getSampleTrackIndex()>=0||audio.getSampleTrackIndex()>=0){
                long audioPts=audio.getSampleTime()-audioStart+offset;
                boolean takeAudio=audio.getSampleTrackIndex()>=0 && (pictures.getSampleTrackIndex()<0||audioPts<=pictures.getSampleTime());
                MediaExtractor from=takeAudio?audio:pictures;
                long size=from.getSampleSize();
                if(size<0||size>Integer.MAX_VALUE)throw new IOException("Invalid encoded packet size");
                if(size>buffer.capacity())buffer=ByteBuffer.allocateDirect((int)size);
                buffer.clear();
                int n=from.readSampleData(buffer,0);
                if(n!=size)throw new IOException("Incomplete encoded packet");
                int flags=(from.getSampleFlags()&MediaExtractor.SAMPLE_FLAG_SYNC)!=0?MediaCodec.BUFFER_FLAG_KEY_FRAME:0;
                info.set(0,n,takeAudio?audioPts:from.getSampleTime(),flags);
                mux.writeSampleData(takeAudio?audioOut:videoOut,buffer,info);
                if(takeAudio)lastAudio=info.presentationTimeUs;else lastVideo=Math.max(lastVideo,info.presentationTimeUs);
                from.advance();
            }
            preserveLastSample(mux,videoOut,vf,firstVideo,lastVideo,buffer,info);
            preserveLastSample(mux,audioOut,af,offset,lastAudio,buffer,info);
            mux.stop();mux.release();mux=null;
            try(FileOutputStream output=new FileOutputStream(result,true)){output.getFD().sync();}
            Files.move(result.toPath(),video.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
            removeAudio(video);
            return true;
        }catch(IOException|RuntimeException e){
            Log.w("OjjudaFocus","Original audio and video retained for retry",e);
            return false;
        }finally{
            if(mux!=null)try{mux.release();}catch(RuntimeException ignored){}
            if(pictures!=null)pictures.release();
            if(audio!=null)audio.release();
            erase(result);
        }
    }
}
