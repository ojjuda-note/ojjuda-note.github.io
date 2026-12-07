package kr.framenote.camera;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.os.Process;
import android.util.Log;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

/** Captures real PCM on an audio-priority thread, independently of camera frame delivery. */
final class MicrophoneTrack {
    private static final String TAG="OjjudaFocus";
    private static final String AAC="audio/mp4a-latm";
    private final int rate,channels;
    private final File movie;
    private final MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
    private MicrophoneInput input;
    private MediaCodec codec;
    private MediaMuxer muxer;
    private int track=-1;
    private boolean muxing,wrote,done;
    private Thread thread;
    private Runnable completion;

    private MicrophoneTrack(File movie,int rate,int channels){
        this.movie=movie;this.rate=rate;this.channels=channels;
    }

    static MicrophoneTrack open(File movie,int rate,int channels,int bitRate,int preferredSource){
        MicrophoneTrack m=new MicrophoneTrack(movie,rate,channels);
        try{
            m.input=new MicrophoneInput(rate,channels,preferredSource);
            MediaFormat format=MediaFormat.createAudioFormat(AAC,rate,channels);
            format.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            format.setInteger(MediaFormat.KEY_BIT_RATE,bitRate);
            m.codec=MediaCodec.createEncoderByType(AAC);
            m.codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
            m.codec.start();
            m.muxer=new MediaMuxer(MovieAudioFiles.workingAudio(movie).getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            return m;
        }catch(IOException|RuntimeException unavailable){
            Log.w(TAG,"Dedicated microphone unavailable; using device recorder",unavailable);
            m.release();
            return null;
        }
    }

    synchronized void start(long originUs){
        if(thread!=null||done)throw new IllegalStateException("Microphone already started");
        input.start(originUs);
        thread=new Thread(this::encode,"Focus-AAC");
        thread.start();
    }

    void requestStop(){if(input!=null)input.stop();}

    synchronized void finish(Runnable after){
        requestStop();
        if(thread==null&&!done){release();done=true;}
        if(done)after.run();else completion=after;
    }

    private void encode(){
        MicrophoneInput.Block block=null;
        long lastEndUs=0,slotWaitSince=0;
        int offset=0,slot=-1;
        boolean gap=false,first=true;
        try{
            try{Process.setThreadPriority(Process.THREAD_PRIORITY_MORE_FAVORABLE);}catch(SecurityException ignored){}
            while(block!=null||!input.ended()){
                drain(false);
                if(block==null){
                    block=input.next();offset=0;
                    if(block==null)continue;
                    if(first){MovieAudioFiles.storeOffset(movie,block.ptsUs);first=false;}
                }
                if(slot<0)slot=codec.dequeueInputBuffer(10_000);
                if(slot<0){
                    long now=MicrophoneInput.clockUs();
                    if(slotWaitSince==0)slotWaitSince=now;
                    else if(now-slotWaitSince>5_000_000L)throw new IOException("Audio encoder stopped accepting samples");
                    continue;
                }
                slotWaitSince=0;
                ByteBuffer buffer=codec.getInputBuffer(slot);
                if(buffer==null)throw new IOException("Audio encoder has no input buffer");
                buffer.clear();
                int frameBytes=2*channels;
                int count=Math.min(buffer.capacity()/frameBytes*frameBytes,block.length-offset);
                if(count<=0)throw new IOException("Audio encoder cannot accept a PCM frame");
                buffer.put(block.pcm,offset,count);
                long stamp=block.ptsUs+(offset/frameBytes)*1_000_000L/rate;
                codec.queueInputBuffer(slot,0,count,stamp,0);
                slot=-1;offset+=count;
                lastEndUs=block.ptsUs+(offset/frameBytes)*1_000_000L/rate;
                if(offset==block.length){input.recycle(block);block=null;}
            }
            long deadline=MicrophoneInput.clockUs()+2_000_000L;
            while(slot<0&&MicrophoneInput.clockUs()<deadline){drain(false);slot=codec.dequeueInputBuffer(10_000);}
            boolean eos=false;
            if(slot>=0){
                codec.queueInputBuffer(slot,0,0,lastEndUs,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                while(!eos&&MicrophoneInput.clockUs()<deadline)eos=drain(true);
            }
            gap=!eos;
        }catch(InterruptedException e){Thread.currentThread().interrupt();gap=true;}
        catch(IOException|RuntimeException e){gap=true;Log.w(TAG,"AAC capture interrupted",e);}
        finally{
            input.abort();gap|=input.gap;
            release();
            if(gap)MovieAudioFiles.markGap(movie);
            Runnable after;
            synchronized(this){done=true;after=completion;completion=null;}
            if(after!=null)after.run();
        }
    }

    private boolean drain(boolean wait){
        for(;;){
            int out=codec.dequeueOutputBuffer(info,wait?10_000:0);
            if(out==MediaCodec.INFO_TRY_AGAIN_LATER)return false;
            if(out==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                track=muxer.addTrack(codec.getOutputFormat());muxer.start();muxing=true;continue;
            }
            if(out<0)return false;
            boolean end=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
            try{
                if(info.size>0 && (info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                    ByteBuffer data=codec.getOutputBuffer(out);
                    if(data==null||!muxing)throw new IllegalStateException("Missing encoded audio");
                    muxer.writeSampleData(track,data,info);wrote=true;
                }
            }finally{codec.releaseOutputBuffer(out,false);}
            if(end)return true;
        }
    }

    private void release(){
        if(input!=null&&thread==null)input.releaseUnstarted();
        if(codec!=null){
            try{codec.stop();}catch(RuntimeException ignored){}
            try{codec.release();}catch(RuntimeException ignored){}
            codec=null;
        }
        if(muxer!=null){
            if(muxing)try{muxer.stop();}catch(RuntimeException e){wrote=false;}
            try{muxer.release();}catch(RuntimeException ignored){}
            muxer=null;
        }
        if(wrote){
            if(!MovieAudioFiles.workingAudio(movie).renameTo(MovieAudioFiles.audio(movie)))
                Log.w(TAG,"Audio file will be recovered on save");
        }else MovieAudioFiles.removeAudio(movie);
    }
}
