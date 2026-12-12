package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class EditorialToneTest {
    @Test public void mutedFoodStudyRespectsExposureAndSceneGuards(){
        Guide.Light light = new Guide.Light();
        SceneMeter.Reading meal = new SceneMeter.Reading(0,0,0,0,0,120,21,true);
        assertEquals(6, meal.forScene(light, Food.SIDE).lift);
        assertEquals(3, EditorialTone.FOOD.lightAdjustment(142,18));
        assertEquals(0, EditorialTone.FOOD.lightAdjustment(160,18));
        assertEquals(0, EditorialTone.FOOD.lightAdjustment(120,45));
        assertEquals(0, meal.forScene(light, 4).lift);
        SceneMeter.Reading clipped = new SceneMeter.Reading(.12f,0,0,0,0,120,21,false);
        assertSame(clipped, clipped.forScene(light, Food.SIDE));
    }
    @Test public void portraitMeterCarriesTheWindowToneThroughJpegSaving() throws Exception {
        int w=240,h=160;
        int[] bands={0xff393531,0xff393531,0xff96765e,0xff77624e,0xff7c7e7e};
        int[] pixels=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++)pixels[y*w+x]=bands[x/(w/bands.length)];
        Vision.Result frame=new Vision.Result();
        frame.p=new Guide.Pose(new float[17][3]);frame.p.person=true;
        frame.p.faceX=.50f;frame.p.eyeY=.50f;
        frame.light=Vision.light(pixels,w,h,frame.p);
        assertSame(PortraitTone.WINDOW,frame.light.portraitTone);
        SceneFilter look=SceneFilter.recommend(frame);
        assertSame(SceneFilter.WINDOW_PORTRAIT,look);
        Bitmap chart=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
        ByteArrayOutputStream output=new ByteArrayOutputStream();
        chart.compress(Bitmap.CompressFormat.JPEG,98,output);chart.recycle();
        byte[] jpeg=output.toByteArray();
        Context ctx=RuntimeEnvironment.getApplication();
        EditDraft draft=EditDraft.create(ctx);
        try{
            Photo.save(ctx,jpeg,0,0,frame.light,-1,null,false,false,false,null,null,null,look,draft);
            assertArrayEquals(jpeg,Files.readAllBytes(draft.source().toPath()));
            Bitmap before=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            Bitmap after=BitmapFactory.decodeFile(draft.finished.toString());
            try{
                int a=before.getPixel(w/2,h/2), b=after.getPixel(w/2,h/2);
                assertTrue(Color.green(b)>Color.green(a));
                assertTrue(Color.red(b)>Color.green(b) && Color.green(b)>Color.blue(b));
                assertTrue(Color.green(b)>Color.green(after.getPixel(16,h/2))+25);
            }finally{before.recycle();after.recycle();}
        }finally{draft.discard();}
    }

    @Test public void mutedCityWarmsInPreviewAndSavedJpegAndGalleryKeepsTheSource() throws Exception {
        int width=256,height=192;
        int[] pixels=new int[width*height];
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            int v=55+x/2;
            pixels[y*width+x]=y<64?Color.rgb(v,v+18,v+34):y<128?Color.rgb(v,v,v):Color.rgb(v+8,v+34,v);
        }
        Vision.Result frame=new Vision.Result();
        frame.light=new Guide.Light();
        frame.light.samplesAvailable=true;frame.light.mean=.5f;frame.light.chroma=.08f;
        frame.light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.CITY);
        frame.light.meter=SceneMeter.measure(pixels,width,height);
        SceneFilter choice=SceneFilter.recommend(frame);
        assertSame(SceneFilter.OVERCAST_CITY,choice);
        android.graphics.ColorMatrix matrix=new android.graphics.ColorMatrix();
        frame.light.meter.forScene(frame.light,-1).apply(choice.color()).getColorMatrix(matrix);
        int middle=pixels[96*width+140];
        int preview=Photo.tonePixel(middle,matrix.getArray(),null);
        assertTrue(Color.red(preview)-Color.blue(preview)>=5);

        Context ctx=RuntimeEnvironment.getApplication();
        EditDraft draft=EditDraft.create(ctx);
        Bitmap source=Bitmap.createBitmap(pixels,width,height,Bitmap.Config.ARGB_8888);
        try{
            Bitmap gallery=StudioAuto.enhance(ctx,source,100);
            try{
                int sky=gallery.getPixel(140,24),before=source.getPixel(140,24);
                assertEquals(pixels[24*width+140],before);
                assertTrue(Color.blue(sky)-Color.red(sky)>Color.blue(before)-Color.red(before));
            }finally{gallery.recycle();}
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            source.compress(Bitmap.CompressFormat.JPEG,98,out);byte[] raw=out.toByteArray();
            Photo.save(ctx,raw,0,0,frame.light,-1,null,false,false,false,null,null,null,choice,draft);
            assertArrayEquals(raw,Files.readAllBytes(draft.source().toPath()));
            Bitmap finished=BitmapFactory.decodeFile(draft.finished.toString());
            try{
                int saved=finished.getPixel(140,96);
                assertEquals(Color.red(preview)-Color.blue(preview),Color.red(saved)-Color.blue(saved),3);
            }finally{finished.recycle();}
        }finally{source.recycle();draft.discard();}
    }

    @Test public void usesSceneEvidenceAndSkipsNightSilhouetteAndUnknown(){
        Guide.Light light=new Guide.Light();
        assertNull(EditorialTone.forScene(light,-1));
        light.outfit=true;
        assertSame(EditorialTone.OUTFIT,EditorialTone.forScene(light,-1));
        light.faceBlown=.15f;assertNull(EditorialTone.forScene(light,-1));
        light.faceBlown=0;light.outfit=false;
        assertSame(EditorialTone.FOOD,EditorialTone.forScene(light,Food.GRILL));
        assertSame(EditorialTone.OUTFIT,EditorialTone.forScene(light,4));
        light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.MOUNTAIN);
        assertSame(EditorialTone.LANDSCAPE,EditorialTone.forScene(light,-1));
        assertNull(EditorialTone.forScene(light,14));
        light.holiday=true;assertNull(EditorialTone.forScene(light,4));
        assertEquals(0,EditorialTone.OUTFIT.chromaAdjustment(15));
        int[] dark=new int[96*96];Arrays.fill(dark,0xff111111);
        SceneMeter.Reading night=SceneMeter.measure(dark,96,96);
        light.holiday=false;assertSame(night,night.forScene(light,-1));
    }
    @Test public void automaticDevelopmentChangesSavedJpegPixelsAndPreservesSource()throws Exception{
        Context ctx=RuntimeEnvironment.getApplication();EditDraft draft=EditDraft.create(ctx);
        Guide.Light light=new Guide.Light();light.samplesAvailable=true;
        light.mean=.31f;light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.MOUNTAIN);
        Bitmap input=Bitmap.createBitmap(360,480,Bitmap.Config.ARGB_8888);
        input.eraseColor(Color.rgb(89,69,57));ByteArrayOutputStream out=new ByteArrayOutputStream();
        input.compress(Bitmap.CompressFormat.JPEG,98,out);input.recycle();byte[] raw=out.toByteArray();
        try{
            Photo.save(ctx,raw,0,0,light,-1,null,false,false,false,null,null,null,null,draft);
            assertArrayEquals(raw,Files.readAllBytes(draft.source().toPath()));
            Bitmap before=BitmapFactory.decodeByteArray(raw,0,raw.length);
            Bitmap after=BitmapFactory.decodeFile(draft.finished.toString());
            try{
                assertEquals(before.getWidth(),after.getWidth());assertEquals(before.getHeight(),after.getHeight());
                int original=before.getPixel(80,130),finished=after.getPixel(80,130);
                assertTrue("Saved green channel should rise",Color.green(finished)>=Color.green(original)+2);
            }finally{before.recycle();after.recycle();}
        }finally{draft.discard();}
    }
}
