package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.ExifInterface;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;
import java.util.Random;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ShadowChromaTest {
    private static int luminance(int c){
        return (54*Color.red(c)+183*Color.green(c)+19*Color.blue(c)+128)>>8;
    }
    private static int noisy(Random random,int level,int spread){
        int red=random.nextInt(2*spread+1)-spread,blue=random.nextInt(2*spread+1)-spread;
        int green=level-Math.round((54*red+19*blue)/256f);
        return Color.rgb(green+red,green,green+blue);
    }
    @Test public void shadowSpecklesAreReducedWithoutErasingLuminanceOrLeavingRowSeams(){
        int w=105,h=105;int[] before=new int[w*h],after=new int[w*h];
        Random r=new Random(795);
        for(int i=0;i<before.length;i++)before[i]=noisy(r,60,8);
        float strength=ShadowChroma.measure(before,w,h);assertTrue(strength>.15f);
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            b.setPixels(before,0,w,0,0,w,h);ShadowChroma.apply(b,strength);
            b.getPixels(after,0,w,0,0,w,h);
            for(int y=1;y<h-1;y++){
                int initial=0,finalVariation=0;
                for(int x=1;x<w-1;x++){
                    int i=y*w+x,a=before[i],c=after[i];
                    assertEquals(luminance(a),luminance(c),1);
                    initial+=Math.abs(Color.red(a)-Color.green(a))+Math.abs(Color.blue(a)-Color.green(a));
                    finalVariation+=Math.abs(Color.red(c)-Color.green(c))+Math.abs(Color.blue(c)-Color.green(c));
                }
                assertTrue("Shadow row "+y+" kept excessive noise",finalVariation<initial*.90);
            }
        }finally{b.recycle();}
    }
    @Test public void cleanFabricEdgesAndBrightPixelsStayIntact(){
        int w=120,h=130;int[] px=new int[w*h],out=new int[px.length];Random r=new Random(41);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            px[y*w+x]=x<w/2?(x/5%2==0?Color.rgb(29,65,74):Color.rgb(102,48,56)):noisy(r,185,12);
        }
        assertEquals(0,ShadowChroma.measure(px,w,h),0);
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            b.setPixels(px,0,w,0,0,w,h);ShadowChroma.apply(b,.55f);
            b.getPixels(out,0,w,0,0,w,h);assertArrayEquals(px,out);
        }finally{b.recycle();}
    }
    @Test public void jpegNeedsBothHighSensitivityAndVisibleShadowChroma()throws Exception{
        File jpeg=File.createTempFile("shadow-sample-", ".jpg",RuntimeEnvironment.getApplication().getCacheDir());
        Bitmap b=Bitmap.createBitmap(384,384,Bitmap.Config.ARGB_8888);int[] px=new int[384*384];
        Random random=new Random(82);
        try{
            for(int y=0;y<384;y+=2)for(int x=0;x<384;x+=2){
                int c=noisy(random,58,44);int i=y*384+x;px[i]=px[i+1]=px[i+384]=px[i+385]=c;
            }
            b.setPixels(px,0,384,0,0,384,384);
            try(FileOutputStream os=new FileOutputStream(jpeg)){assertTrue(b.compress(Bitmap.CompressFormat.JPEG,100,os));}
            assertEquals(0,ShadowChroma.measure(new PhotoEdit.Source(jpeg)),0);
            ExifInterface tags=new ExifInterface(jpeg);tags.setAttribute(ExifInterface.TAG_ISO_SPEED_RATINGS,"1600");tags.saveAttributes();
            assertTrue(ShadowChroma.measure(new PhotoEdit.Source(jpeg))>.1f);
            b.eraseColor(Color.rgb(65,65,65));
            try(FileOutputStream os=new FileOutputStream(jpeg)){assertTrue(b.compress(Bitmap.CompressFormat.JPEG,95,os));}
            tags=new ExifInterface(jpeg);tags.setAttribute(ExifInterface.TAG_ISO_SPEED_RATINGS,"1600");tags.saveAttributes();
            assertEquals(0,ShadowChroma.measure(new PhotoEdit.Source(jpeg)),0);
        }finally{b.recycle();jpeg.delete();}
    }

    @Test public void earlyExitMatchesAllFivePatchesIncludingAnIsolatedOrLateSignal()throws Exception{
        int side=384,patch=96;
        int[] clean=new int[patch*patch],noisyPatch=new int[patch*patch];
        java.util.Arrays.fill(clean,Color.rgb(56,56,56));
        Random random=new Random(931);
        for(int i=0;i<noisyPatch.length;i++)noisyPatch[i]=noisy(random,56,12);
        float measured=ShadowChroma.measure(noisyPatch,patch,patch);
        assertTrue(measured>.1f);
        int[][] centers={{96,96},{288,96},{192,192},{96,288},{288,288}};
        Bitmap image=Bitmap.createBitmap(side,side,Bitmap.Config.ARGB_8888);
        File file=File.createTempFile("iso-patches-",".jpg",RuntimeEnvironment.getApplication().getCacheDir());
        try{
            image.eraseColor(Color.rgb(56,56,56));
            try(FileOutputStream out=new FileOutputStream(file)){assertTrue(image.compress(Bitmap.CompressFormat.JPEG,97,out));}
            ExifInterface exif=new ExifInterface(file);
            exif.setAttribute(ExifInterface.TAG_ISO_SPEED_RATINGS,"1600");exif.saveAttributes();
            Photo.CameraJpeg capture=new Photo.CameraJpeg(Files.readAllBytes(file.toPath()),0,false);
            for(int mask=0;mask<32;mask++){
                for(int j=0;j<centers.length;j++){
                    int[] data=(mask&(1<<j))!=0?noisyPatch:clean;
                    image.setPixels(data,0,patch,centers[j][0]-48,centers[j][1]-48,patch,patch);
                }
                assertEquals("patch mask "+mask,Integer.bitCount(mask)>=2?measured:0,
                        ShadowChroma.measureCapture(capture,image),0);
            }
        }finally{image.recycle();file.delete();}
    }

    @Test public void alternatingFineColourTextureSurvivesWhileIndependentShadowSpeckleFalls(){
        int w=384,h=192;int[] before=new int[w*h],after=new int[w*h];
        Random random=new Random(823);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            if(x<w/2)before[y*w+x]=noisy(random,57,9);
            else{
                boolean light=x<256?x%2==0:x<320?y%2==0:(x+y)%2==0;
                before[y*w+x]=light?Color.rgb(61,58,63):Color.rgb(52,61,54);
            }
        }
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            b.setPixels(before,0,w,0,0,w,h);
            assertTrue(ShadowChroma.apply(b,.55f));b.getPixels(after,0,w,0,0,w,h);
            long initial=0,remaining=0;
            for(int y=2;y<h-2;y++)for(int x=2;x<w-2;x++){
                int i=y*w+x;
                if(x<w/2-2){initial+=chroma(before[i]);remaining+=chroma(after[i]);}
                if(x>w/2+2&&Math.abs(x-256)>2&&Math.abs(x-320)>2)assertEquals(before[i],after[i]);
                assertEquals(luminance(before[i]),luminance(after[i]),1);
            }
            assertTrue(remaining<initial*.75);
        }finally{b.recycle();}
    }

    private static int chroma(int c){
        return Math.abs(Color.red(c)-Color.green(c))+Math.abs(Color.blue(c)-Color.green(c));
    }

    @Test public void autoCaptureUsesActualIsoAndTwoIndependentPatchesRetainingOriginalTags()throws Exception{
        Context context=RuntimeEnvironment.getApplication();
        CommunityLearning.preferences(context).edit().putBoolean("naturalFace",false).commit();
        int w=448,h=320;int[] pixels=new int[w*h];
        Random random=new Random(701);
        for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2){
            int c=x<320?noisy(random,58,28):(x/8%2==0?Color.rgb(32,36,42):Color.rgb(203,177,133));
            int i=y*w+x;pixels[i]=pixels[i+1]=pixels[i+w]=pixels[i+w+1]=c;
        }
        File file=File.createTempFile("capture-iso-",".jpg",context.getCacheDir());
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            b.setPixels(pixels,0,w,0,0,w,h);
            try(FileOutputStream out=new FileOutputStream(file)){assertTrue(b.compress(Bitmap.CompressFormat.JPEG,100,out));}
            for(int iso:new int[]{100,3200}){
                ExifInterface exif=new ExifInterface(file);
                exif.setAttribute(ExifInterface.TAG_ISO_SPEED_RATINGS,String.valueOf(iso));
                exif.setAttribute(ExifInterface.TAG_ORIENTATION,"6");exif.saveAttributes();
                byte[] input=Files.readAllBytes(file.toPath());
                Photo.CameraJpeg capture=new Photo.CameraJpeg(input,0,false);
                EditDraft draft=EditDraft.create(context);
                try{
                    assertEquals(iso,capture.iso);
                    Photo.Saved saved=Photo.finishCapture(context,capture,0,null,14,null,false,false,null,null,null,null,draft);
                    if(iso==100){assertArrayEquals(input,Files.readAllBytes(draft.finished.toPath()));continue;}
                    assertNotNull(saved.originalReview);assertArrayEquals(input,Files.readAllBytes(draft.original.toPath()));
                    ExifInterface kept=new ExifInterface(draft.finished);
                    assertEquals(iso,kept.getAttributeInt(ExifInterface.TAG_ISO_SPEED_RATINGS,0));
                    assertEquals(6,kept.getAttributeInt(ExifInterface.TAG_ORIENTATION,0));
                    Bitmap source=BitmapFactory.decodeFile(file.toString()),result=BitmapFactory.decodeFile(draft.finished.toString());
                    try{
                        assertEquals(w,result.getWidth());assertEquals(h,result.getHeight());
                        long initial=0,remaining=0,edgeDrift=0;int edgeSamples=0;
                        for(int y=2;y<h-2;y+=2)for(int x=2;x<w-2;x++){
                            int c=source.getPixel(x,y),d=result.getPixel(x,y);
                            if(x<315){initial+=chroma(c);remaining+=chroma(d);}
                            if(x>324){edgeDrift+=Math.abs(luminance(c)-luminance(d));edgeSamples++;}
                        }
                        assertTrue("Chroma variation "+remaining+" / "+initial,remaining<initial*.98);
                        assertTrue("High-contrast texture drift",edgeDrift<2*edgeSamples);
                    }finally{source.recycle();result.recycle();}
                    EditDraft original=EditDraft.create(context);
                    try{Photo.finishCapture(context,capture,CameraFilter.ORIGINAL.key,null,-1,null,false,false,null,null,null,null,original);
                        assertArrayEquals(input,Files.readAllBytes(original.finished.toPath()));}
                    finally{original.discard();}
                }finally{draft.discard();}
            }
            for(int i=0;i<pixels.length;i++){
                int x=i%w,y=i/w;
                if(x<80||x>=156||y<48||y>=111)pixels[i]=Color.rgb(64,64,64);
            }
            b.setPixels(pixels,0,w,0,0,w,h);
            assertEquals(0,ShadowChroma.measureCapture(new Photo.CameraJpeg(Files.readAllBytes(file.toPath()),0,false),b),0);
        }finally{b.recycle();file.delete();}
    }
}
