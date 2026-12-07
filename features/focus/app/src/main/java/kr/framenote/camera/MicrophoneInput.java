package kr.framenote.camera;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Drains the hardware ring without waiting for AAC input slots, file writes or camera callbacks. */
final class MicrophoneInput {
    static final class Block {
        final byte[] pcm;
        int length;
        long ptsUs;
        Block(int bytes){pcm=new byte[bytes];}
    }
    private final int rate,channels,frameBytes;
    private final ArrayBlockingQueue<Block> ready=new ArrayBlockingQueue<>(65);
    private final ArrayBlockingQueue<Block> free=new ArrayBlockingQueue<>(64);
    private AudioRecord input;
    private int source;
    private long segmentUs,frames,lastEndUs,lastReadUs;
    private volatile long stopUs;
    private volatile boolean aborted;
    volatile boolean done,gap;
    private boolean running;

    MicrophoneInput(int rate,int channels,int source){
        this.rate=rate;this.channels=channels;this.source=source;frameBytes=channels*2;
        // 64 blocks hold up to 6.4 seconds while video or the encoder is under load.
        for(int i=0;i<64;i++)free.add(new Block((rate/10)*frameBytes));
        input=create(source);
    }

    @SuppressLint("MissingPermission")
    private AudioRecord create(int audioSource){
        int mask=channels==2?AudioFormat.CHANNEL_IN_STEREO:AudioFormat.CHANNEL_IN_MONO;
        int minimum=AudioRecord.getMinBufferSize(rate,mask,AudioFormat.ENCODING_PCM_16BIT);
        if(minimum<=0)throw new IllegalStateException("Unsupported microphone format");
        AudioFormat pcm=new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(rate).setChannelMask(mask).build();
        RuntimeException error=null;
        for(int seconds:new int[]{4,1}){
            try{return new AudioRecord.Builder().setAudioSource(audioSource).setAudioFormat(pcm)
                    .setBufferSizeInBytes(Math.max(minimum*2,rate*frameBytes*seconds)).build();}
            catch(IllegalArgumentException|UnsupportedOperationException e){error=e;}
        }
        throw new IllegalStateException("No supported microphone buffer",error);
    }

    void start(long originUs){new Thread(()->read(originUs),"Focus-Microphone").start();}
    void stop(){if(stopUs==0)stopUs=clockUs();}
    void abort(){aborted=true;stop();}
    void releaseUnstarted(){closeInput();}
    boolean ended(){return done&&ready.isEmpty();}
    Block next() throws InterruptedException{return ready.poll(30,TimeUnit.MILLISECONDS);}
    void recycle(Block block){free.offer(block);}
    static long clockUs(){return System.nanoTime()/1000;}
    private long samplesUs(){return frames*1_000_000L/rate;}

    private void read(long originUs){
        int retries=0,filled=0;
        Block block=null;
        try{
            try{Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);}catch(SecurityException ignored){}
            while(stopUs==0){
                if(!running){
                    try{
                        if(input==null)input=create(source);
                        input.startRecording();
                        if(input.getRecordingState()!=AudioRecord.RECORDSTATE_RECORDING)throw new IllegalStateException("Microphone not started");
                        running=true;frames=0;lastReadUs=clockUs();segmentUs=Math.max(lastEndUs,lastReadUs-originUs);
                    }catch(SecurityException revoked){gap=true;break;}
                    catch(RuntimeException e){
                        gap=true;closeInput();source=MediaRecorder.AudioSource.MIC;backoff(retries++);continue;
                    }
                }
                if(block==null)block=free.poll(30,TimeUnit.MILLISECONDS);
                if(block==null)continue;
                int bytes=input.read(block.pcm,filled,block.pcm.length-filled,AudioRecord.READ_NON_BLOCKING);
                if(bytes>0){
                    filled+=bytes;lastReadUs=clockUs();
                    if(filled==block.pcm.length){deliver(block,filled);block=null;filled=0;}
                    continue;
                }
                if(bytes<0||clockUs()-lastReadUs>2_000_000L){
                    // A quiet room still delivers PCM. Never flush a live input simply because the consumer was delayed.
                    if(filled>0){deliver(block,filled);block=null;filled=0;}
                    gap=true;closeInput();source=MediaRecorder.AudioSource.MIC;backoff(retries++);
                }else SystemClock.sleep(12);
            }
            if(block!=null&&filled>0){deliver(block,filled);block=null;filled=0;}
            if(running&&!aborted&&stopUs>0){
                long expectedFrames=Math.max(0,stopUs-originUs-segmentUs)*rate/1_000_000L;
                long maxTail=Math.min(expectedFrames-frames,input.getBufferSizeInFrames());
                if(maxTail>0&&clockUs()-stopUs<500_000L){
                    // One nonblocking drain captures what was already available; never wait for new samples after stop.
                    Block tail=new Block((int)Math.min(maxTail,4L*rate)*frameBytes);
                    int count=input.read(tail.pcm,0,tail.pcm.length,AudioRecord.READ_NON_BLOCKING);
                    if(count>0)deliver(tail,count);
                }
                if(lostSamples(expectedFrames,frames,rate))gap=true;
            }
        }catch(InterruptedException e){Thread.currentThread().interrupt();gap=true;}
        catch(RuntimeException e){gap=true;Log.w("OjjudaFocus","Microphone input interrupted",e);}
        finally{
            if(block!=null&&filled>0&&!aborted)deliver(block,filled);
            closeInput();done=true;
        }
    }

    static boolean lostSamples(long expectedFrames,long actualFrames,int sampleRate){
        return expectedFrames-actualFrames>sampleRate*3L/4;
    }

    private void deliver(Block block,int bytes){
        block.length=bytes-bytes%frameBytes;
        block.ptsUs=segmentUs+samplesUs();
        frames+=block.length/frameBytes;lastEndUs=segmentUs+samplesUs();
        // 64 pooled blocks plus at most one final drain fit without blocking the microphone.
        ready.add(block);
    }
    private void backoff(int attempts){
        long until=clockUs()+Math.min(2_000_000L,250_000L*(1L+attempts));
        while(stopUs==0&&clockUs()<until)SystemClock.sleep(25);
    }
    private void closeInput(){
        if(input!=null){
            try{input.stop();}catch(RuntimeException ignored){}
            try{input.release();}catch(RuntimeException ignored){}
            input=null;
        }
        running=false;
    }
}
