package kr.framenote.camera;

import android.opengl.GLES20;
import android.opengl.GLES30;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import java.nio.Buffer;
import java.nio.ByteBuffer;
import static android.opengl.GLES30.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,shadows={VideoMeterReadbackTest.GL2.class,VideoMeterReadbackTest.GL3.class})
public class VideoMeterReadbackTest {
    private static final int BYTES=32*18*4;
    private static final long T=1_000_000_000L;

    @Implements(GLES20.class)
    public static class GL2 {
        static int bound,deleted,error;
        @Implementation protected static void glGenBuffers(int n,int[] ids,int offset){ids[offset]=19;}
        @Implementation protected static void glBindBuffer(int target,int id){assertEquals(GL_PIXEL_PACK_BUFFER,target);bound=id;}
        @Implementation protected static void glBufferData(int target,int bytes,Buffer source,int usage){
            assertEquals(19,bound);assertEquals(BYTES,bytes);assertEquals(GL_STREAM_READ,usage);
        }
        @Implementation protected static int glGetError(){int value=error;error=0;return value;}
        @Implementation protected static void glDeleteBuffers(int n,int[] ids,int offset){assertEquals(19,ids[offset]);deleted++;}
    }
    @Implements(GLES30.class)
    public static class GL3 {
        static long fenceId;
        static int status,reads,waits,maps;
        static boolean goodMap;
        static ByteBuffer gpu;
        @Implementation protected static void glReadPixels(int x,int y,int w,int h,int format,int type,int offset){
            assertEquals(19,GL2.bound);assertEquals(0,offset);
            assertEquals(BYTES,w*h*4);reads++;
        }
        @Implementation protected static long glFenceSync(int condition,int flags){return fenceId;}
        @Implementation protected static int glClientWaitSync(long sync,int flags,long timeout){
            assertEquals(0,timeout);assertEquals(0,flags);waits++;return status;
        }
        @Implementation protected static void glDeleteSync(long sync){assertEquals(fenceId,sync);}
        @Implementation protected static Buffer glMapBufferRange(int target,int offset,int size,int access){
            assertEquals(GL_MAP_READ_BIT,access);assertEquals(19,GL2.bound);maps++;return gpu;
        }
        @Implementation protected static boolean glUnmapBuffer(int target){return goodMap;}
    }
    private VideoMeterReadback open(){
        GL2.bound=GL2.deleted=GL2.error=GL3.reads=GL3.maps=GL3.waits=0;
        GL3.status=GL_TIMEOUT_EXPIRED;GL3.fenceId=200;GL3.goodMap=true;
        GL3.gpu=ByteBuffer.allocateDirect(BYTES);
        for(int i=0;i<BYTES;i++)GL3.gpu.put(i,(byte)(i*19));
        VideoMeterReadback reader=new VideoMeterReadback();reader.open();assertTrue(reader.available());return reader;
    }

    @Test public void neverWaitForAnUnreadyGpuAndDeliverTheExactRgbaOnlyOnce(){
        VideoMeterReadback reader=open();ByteBuffer sample=ByteBuffer.allocateDirect(BYTES);
        assertTrue(reader.submit(T));assertEquals(0,GL2.bound);
        assertFalse(reader.submit(T+10));assertEquals(1,GL3.reads);
        assertFalse(reader.collect(T+33_000_000,sample));assertEquals(0,GL3.maps);assertTrue(reader.pending());
        GL3.status=GL_CONDITION_SATISFIED;
        assertTrue(reader.collect(T+66_000_000,sample));assertEquals(0,GL2.bound);
        assertEquals(BYTES,sample.remaining());for(int i=0;i<BYTES;i++)assertEquals((byte)(i*19),sample.get(i));
        assertFalse(reader.collect(T+80_000_000,sample));assertEquals(1,GL3.maps);
        assertTrue(reader.submit(T+250_000_000));assertEquals(2,GL3.reads);
    }
    @Test public void lateAndRegressedFramesDiscardTheMeterAndReleaseGpuStorage(){
        for(long stamp:new long[]{T+121_000_000,T-1}){
            VideoMeterReadback reader=open();assertTrue(reader.submit(T));GL3.status=GL_ALREADY_SIGNALED;
            assertFalse(reader.collect(stamp,ByteBuffer.allocateDirect(BYTES)));
            assertEquals(0,GL3.waits);assertEquals(0,GL3.maps);assertEquals(1,GL2.deleted);
            assertFalse(reader.pending());assertFalse(reader.available());assertFalse(reader.submit(T));
        }
    }
    @Test public void driverFailuresSelectSynchronousPathWithoutLeakingBoundBuffers(){
        for(int i=0;i<5;i++){
            VideoMeterReadback reader=open();
            if(i==0)GL3.fenceId=0;
            if(i==1)GL2.error=GL_INVALID_OPERATION;
            if(i<2)assertFalse(reader.submit(T));
            else{
                assertTrue(reader.submit(T));GL3.status=i==2?GL_WAIT_FAILED:GL_ALREADY_SIGNALED;
                if(i==3)GL3.gpu=null;
                if(i==4)GL3.goodMap=false;
                assertFalse(reader.collect(T+30_000_000,ByteBuffer.allocateDirect(BYTES)));
            }
            assertFalse(reader.available());assertFalse(reader.pending());assertEquals(1,GL2.deleted);assertEquals(0,GL2.bound);
        }
    }
}
