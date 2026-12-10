package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.ByteArrayInputStream;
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
public class SceneryToneTest {
    @Test public void dimNeutralSurfacesGainLightInTheGalleryAndTheSavedJpeg() throws Exception {
        Context context=RuntimeEnvironment.getApplication();
        int width=240, height=160;
        int[] samples=new int[width*height];
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            int v=66+x/2+(y/8)%2*5;
            samples[y*width+x]=Color.rgb(v+3,v,v-11);
        }
        Bitmap original=Bitmap.createBitmap(samples,width,height,Bitmap.Config.ARGB_8888);
        EditDraft draft=EditDraft.create(context);
        try {
            Bitmap gallery=StudioAuto.enhance(context,original,100);
            try {
                int source=Color.green(original.getPixel(100,40));
                assertEquals(Color.green(samples[40*width+100]),source);
                assertTrue(Color.green(gallery.getPixel(100,40))>=source+28);
                assertTrue(Color.green(gallery.getPixel(100,40))>Color.green(gallery.getPixel(100,32)));
                ByteArrayOutputStream output=new ByteArrayOutputStream();
                assertTrue(original.compress(Bitmap.CompressFormat.JPEG,98,output));
                byte[] jpeg=output.toByteArray();
                Photo.save(context,jpeg,0,0,null,-1,null,false,false,false,null,null,null,null,draft);
                assertArrayEquals(jpeg,Files.readAllBytes(draft.source().toPath()));
                Bitmap saved=BitmapFactory.decodeFile(draft.finished.toString());
                try {
                    assertEquals(width,saved.getWidth());
                    assertTrue(Color.green(saved.getPixel(100,40))>=source+25);
                } finally {saved.recycle();}
            } finally {gallery.recycle();}
        } finally {original.recycle();draft.discard();}
    }

    @Test public void shadedDaylightKeepsColourBlacksAndHighlightDetailAcrossRecipeReload() throws Exception {
        int[] scene=new int[100];
        Arrays.fill(scene,0,20,0xff0e1112);
        Arrays.fill(scene,20,55,0xff304632);
        Arrays.fill(scene,55,75,0xff606257);
        Arrays.fill(scene,75,100,0xff738fbb);
        AutoToneCurve adjustment=new AutoToneCurve(scene,false,null,true);
        int sky=0xff53799b,green=0xff304632;
        assertTrue(Color.green(adjustment.apply(green))>=Color.green(green)+27);
        assertTrue(Color.blue(adjustment.apply(sky))-Color.red(adjustment.apply(sky))>Color.blue(sky)-Color.red(sky));
        assertEquals(Color.BLACK,adjustment.apply(Color.BLACK));
        assertEquals(Color.WHITE,adjustment.apply(Color.WHITE));
        assertTrue(Color.red(adjustment.apply(0xfff8f8f8))<Color.red(adjustment.apply(0xfffdfdfd)));
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        adjustment.write(new DataOutputStream(bytes),1f);
        AutoToneCurve restored=new AutoToneCurve(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())));
        for(int color:scene)assertEquals(adjustment.apply(color),restored.apply(color));
    }

    @Test public void avoidsWashingOutBrightStillLifeOrRecoveringNightPointLights(){
        int[] bright=new int[100];
        Arrays.fill(bright,0,20,0xffa30c22); // Red fruit.
        Arrays.fill(bright,20,65,0xffa8a6a2);
        Arrays.fill(bright,65,96,0xffebe8e2);
        Arrays.fill(bright,96,100,Color.WHITE);
        AutoToneCurve adjustment=new AutoToneCurve(bright,true,null,true);
        int linen=bright[50];
        assertEquals(Color.green(linen),Color.green(adjustment.apply(linen)),5);
        assertTrue(Color.red(adjustment.apply(bright[0]))-Color.green(adjustment.apply(bright[0]))>125);

        int[] night=new int[100];
        Arrays.fill(night,0,92,0xff131a20);
        Arrays.fill(night,92,100,0xffdfe0e3);
        AutoToneCurve baseline=new AutoToneCurve(night);
        AutoToneCurve recovered=new AutoToneCurve(night,true,null,true);
        for(int color:night)assertEquals(baseline.apply(color),recovered.apply(color));
    }
}
