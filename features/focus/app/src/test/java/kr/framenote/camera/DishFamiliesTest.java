package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DishFamiliesTest {
    @Test public void dishNeedsARepeatAndAmbiguityReturnsToGeneralComposition(){
        Food.Angles a=new Food.Angles();float[] scores=new float[3+Food.FAMILIES.length];
        for(Food.Family f:Food.FAMILIES){
            a.reset();Arrays.fill(scores,.21f);scores[f.id-Food.OVERHEAD]=.38f;
            a.observe(scores);assertEquals(Food.DIAGONAL,a.choice);
            a.observe(scores);assertEquals(f.id,a.choice);
            scores[0]=.377f;a.observe(scores);a.observe(scores);assertEquals(Food.DIAGONAL,a.choice);
            assertFalse(Food.strongDish(scores,.25f));
        }
        Arrays.fill(scores,.16f);scores[4]=.39f;
        assertTrue(Food.strongDish(scores,.27f));assertFalse(Food.strongDish(scores,.38f));
    }
    @Test public void eachFamilySuppliesAViewfinderFocusAndPostCaptureReview(){
        Bitmap img=Bitmap.createBitmap(96,100,Bitmap.Config.ARGB_8888);img.eraseColor(Color.rgb(103,103,103));
        int[] p=new int[96*100];img.getPixels(p,0,96,0,0,96,100);
        for(Food.Family f:Food.FAMILIES){
            Food.Frame sample=Food.sample(p,96,100,f.id,true);
            assertEquals(f.key,sample.tip());assertEquals(f.cue,FieldTips.cue(f.key));
            assertEquals(f.focusY,sample.advice(f.pitch).aimY,.0001f);
            assertTrue(sample.advice(f.pitch).ready);assertFalse(sample.advice(Float.NaN).ready);
            CaptureReview review=CaptureReview.analyze(img,f.id,false,f.pitch,null,null);
            assertEquals(f.composition,review.next);assertEquals(f.lighting,review.light);
        }
        assertEquals(90,Food.target(Food.SPREAD));assertTrue(Food.target(Food.SASHIMI)<Food.target(Food.FRIED));
    }
    @Test public void sashimiPreservesColourAndSetsUseOuterDishesForMetering(){
        int[] p=new int[100*100];Arrays.fill(p,Color.rgb(120,91,84));
        Food.Frame sashimi=Food.sample(p,100,100,Food.SASHIMI,true);
        Food.Frame basic=Food.sample(p,100,100,Food.DIAGONAL,true);
        assertEquals(0,((sashimi.tone-Food.TONE_BASE)/2)%3);
        assertNotEquals(basic.tone,sashimi.tone);
        for(int y=0;y<100;y++)for(int x=0;x<100;x++)if(x<15||x>85||y<16||y>84)p[y*100+x]=Color.WHITE;
        assertTrue(Food.sample(p,100,100,Food.SPREAD,true).clipped>Food.sample(p,100,100,Food.GRILL,true).clipped);
    }
}
