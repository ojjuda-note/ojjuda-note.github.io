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
