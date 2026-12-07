package kr.framenote.camera;

import java.nio.Buffer;
import java.nio.ByteBuffer;
import static android.opengl.GLES30.*;

/** One pending meter sample on the renderer's ES3 context. Never wait for a GPU fence. */
final class VideoMeterReadback {
    static final int WIDTH=32,HEIGHT=18;
    private static final int BYTES=WIDTH*HEIGHT*4;
    private static final long STALE_NS=120_000_000L;
    private final int[] buffer=new int[1];
    private long fence,submitted;

    void open(){
        glGenBuffers(1,buffer,0);
        if(!available())return;
        glBindBuffer(GL_PIXEL_PACK_BUFFER,buffer[0]);
        glBufferData(GL_PIXEL_PACK_BUFFER,BYTES,null,GL_STREAM_READ);
        glBindBuffer(GL_PIXEL_PACK_BUFFER,0);
        if(glGetError()!=GL_NO_ERROR)disable();
    }

    boolean available(){return buffer[0]!=0;}
    boolean pending(){return fence!=0;}

    boolean submit(long stamp){
        if(!available()||pending())return false;
        glBindBuffer(GL_PIXEL_PACK_BUFFER,buffer[0]);
        glReadPixels(0,0,WIDTH,HEIGHT,GL_RGBA,GL_UNSIGNED_BYTE,0);
        glBindBuffer(GL_PIXEL_PACK_BUFFER,0);
        fence=glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE,0);
        if(glGetError()!=GL_NO_ERROR||fence==0){disable();return false;}
        submitted=stamp;
        return true;
    }

    boolean collect(long stamp,ByteBuffer sample){
        if(!pending())return false;
        if(stamp<submitted||stamp-submitted>STALE_NS){disable();return false;}
        int status=glClientWaitSync(fence,0,0);
        if(status==GL_TIMEOUT_EXPIRED)return false;
        if(status!=GL_ALREADY_SIGNALED&&status!=GL_CONDITION_SATISFIED){disable();return false;}
        glDeleteSync(fence);fence=0;
        glBindBuffer(GL_PIXEL_PACK_BUFFER,buffer[0]);
        Buffer mapped=glMapBufferRange(GL_PIXEL_PACK_BUFFER,0,BYTES,GL_MAP_READ_BIT);
        boolean copied=false;
        if(mapped!=null){
            if(mapped instanceof ByteBuffer && mapped.capacity()>=BYTES){
                mapped.position(0);mapped.limit(BYTES);
                sample.clear();sample.put((ByteBuffer)mapped);sample.flip();
                copied=true;
            }
            if(!glUnmapBuffer(GL_PIXEL_PACK_BUFFER))copied=false;
        }
        glBindBuffer(GL_PIXEL_PACK_BUFFER,0);
        if(glGetError()!=GL_NO_ERROR||!copied){disable();return false;}
        return true;
    }

    // The context owns these names on normal closure. Explicit release here runs only on
    // the current working context when changing back to synchronous metering.
    private void disable(){
        if(fence!=0){glDeleteSync(fence);fence=0;}
        if(available()){glDeleteBuffers(1,buffer,0);buffer[0]=0;}
    }
}
