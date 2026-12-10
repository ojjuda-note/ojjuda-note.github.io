package kr.framenote.camera;

import android.content.SharedPreferences;
import android.graphics.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PhotoPipelineTest {
    @Test public void fineClothKeepsItsMeanColourAtEveryOffsetAndNativeCropsKeepDetail(){
        Bitmap cloth=Bitmap.createBitmap(512,512,Bitmap.Config.ARGB_8888);
        int dark=Color.rgb(32,40,16),light=Color.rgb(224,200,144),mid=Color.rgb(128,120,80);
        try{
            int[] strips=new int[512*8];
            for(int offset=0;offset<4;offset++){
                for(int i=0;i<strips.length;i++)strips[i]=(i+offset)%4<2?dark:light;
                for(int y=0;y<512;y+=8)cloth.setPixels(strips,0,512,0,y,512,8);
                try(PreviewPyramid levels=new PreviewPyramid(cloth)){
                    int[] samples=levels.sample();assertArrayEquals(ReferenceLook.sample(cloth),samples);
                    for(int y=2;y<62;y+=9)for(int x=2;x<62;x+=5)assertEquals(mid,samples[y*64+x]);
                    Bitmap small=levels.crop(new Rect(0,0,512,512),64,64);
                    assertEquals(mid,small.getPixel(33,33));small.recycle();
                    Bitmap nativeCrop=levels.crop(new Rect(17,39,57,79),40,40);
                    for(int x=0;x<40;x++)assertEquals(cloth.getPixel(17+x,40),nativeCrop.getPixel(x,1));
                    nativeCrop.recycle();
                }
            }
        }finally{cloth.recycle();}
    }
    @Test public void previewsCanCancelAndReopenWithoutRecyclingBorrowedImages(){
        Bitmap frame=Bitmap.createBitmap(503,661,Bitmap.Config.ARGB_8888);frame.eraseColor(Color.LTGRAY);
        try{
            PhotoEdit.Plan p=PhotoEdit.plan(frame,null,503,661,true);
            try(EditSession.Previews grid=new EditSession.Previews(frame,frame,frame)){
                Bitmap first=grid.thumbnail(p,0,140);
                assertTrue(first.getWidth()>0);first.recycle();
            }
            try(EditSession.Previews reopened=new EditSession.Previews(frame,frame,frame)){
                for(int i=0;i<p.looks.size();i++){
                    Bitmap result=reopened.thumbnail(p,i,140);
                    Bitmap single=PhotoEdit.preview(frame,p,p.looks.get(i),140);
                    assertTrue(single.sameAs(result));single.recycle();result.recycle();
                }
            }
            assertFalse(frame.isRecycled());
        }finally{frame.recycle();}
    }
    @Test public void neuralInputsPreserveEveryChannelAndTheFinalPartialBlock(){
        Bitmap swatch=Bitmap.createBitmap(17,17,Bitmap.Config.ARGB_8888);
        try{
            for(boolean integer:new boolean[]{true,false}){
                Vision.Input input=new Vision.Input(17,integer);
                for(int rgb:new int[]{Color.rgb(24,17,233),Color.rgb(120,207,12)}){
                    swatch.eraseColor(rgb);input.prepare(swatch,false);int[] expected={Color.red(rgb),Color.green(rgb),Color.blue(rgb)};
                    if(integer){
                        java.nio.IntBuffer ints=input.packed.duplicate();assertEquals(17*17*3,ints.remaining());
                        for(int i=0;i<17*17;i++)for(int value:expected)assertEquals(value,ints.get());
                    }else{
                        java.nio.FloatBuffer floats=input.planes.duplicate();assertEquals(17*17*3,floats.remaining());
                        for(int value:expected)for(int i=0;i<17*17;i++)assertEquals(value/255f,floats.get(),0);
                    }
                }
                input.image.recycle();
            }
        }finally{swatch.recycle();}
    }
    @Test public void npuBytePackingKeepsCpuFallbackInputAndTrimsTheReusedOutput(){
        java.nio.IntBuffer in=java.nio.ByteBuffer.allocateDirect(16388*4).order(java.nio.ByteOrder.nativeOrder()).asIntBuffer();
        for(int i=0;i<in.capacity();i++)in.put(i,i%256);
        java.nio.ByteBuffer dst=java.nio.ByteBuffer.allocateDirect(in.capacity());
        int[] scratch=new int[4096];byte[] bytes=new byte[4096];
        for(int length:new int[]{16383,1,0,4101}){
            in.clear();in.position(3);in.limit(3+length);
            NeuralDevice.packRgb(in,dst,scratch,bytes);
            assertEquals(3,in.position());assertEquals(3+length,in.limit());assertEquals(length,dst.remaining());
            for(int i=0;i<length;i++)assertEquals((i+3)%256,dst.get()&255);
        }
    }
    @Test public void previousSceneOrZoomCannotDriveCurrentExposureAndPortraitSettings(){
        Vision.Result r=new Vision.Result();r.frameTime=1000;r.frameZoom=1;
        assertTrue(MainActivity.usableCaptureFrame(r,2500,1.03f));
        assertFalse(MainActivity.usableCaptureFrame(r,2501,1));
        assertFalse(MainActivity.usableCaptureFrame(r,999,1));
        assertFalse(MainActivity.usableCaptureFrame(r,1050,1.1f));
        assertFalse(MainActivity.usableCaptureFrame(r,1050,Float.NaN));
        assertFalse(MainActivity.usableCaptureFrame(null,1050,1));
    }
    @Test public void timingKeepsFirstCompletedGridForTheMatchingCaptureOnly(){
        SharedPreferences prefs=RuntimeEnvironment.getApplication().getSharedPreferences("capture-timing-test",0);
        SharedPreferences.Editor first=prefs.edit().clear();CaptureTiming.record(first,"first",100,170,280);first.commit();
        CaptureTiming.grid(prefs,"other",999);assertTrue(CaptureTiming.read(prefs).contains("측정 전"));
        CaptureTiming.grid(prefs,"first",47);CaptureTiming.grid(prefs,"first",68);
        String firstRead=CaptureTiming.read(prefs);for(int n:new int[]{70,110,47})assertTrue(firstRead.contains(n+" ms"));
        SharedPreferences.Editor second=prefs.edit();CaptureTiming.record(second,"second",350,380,400);second.commit();
        CaptureTiming.grid(prefs,"first",88);CaptureTiming.grid(prefs,"second",-3);assertTrue(CaptureTiming.read(prefs).contains("측정 전"));
        SharedPreferences.Editor bad=prefs.edit();CaptureTiming.record(bad,"bad",500,490,510);bad.commit();
        assertFalse(CaptureTiming.read(prefs).contains(" ms"));
    }
}
