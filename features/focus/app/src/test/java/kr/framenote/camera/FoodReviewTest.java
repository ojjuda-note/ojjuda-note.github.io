package kr.framenote.camera;

import android.graphics.*;
import java.util.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class FoodReviewTest {
    private static Bitmap solid(int color){
        Bitmap image=Bitmap.createBitmap(96,128,Bitmap.Config.ARGB_8888);image.eraseColor(color);return image;
    }
    private static Food.Frame sample(int color){
        int[] pixels=new int[96*96];Arrays.fill(pixels,color);
        return Food.sample(pixels,96,96,Food.DIAGONAL,true);
    }
    private static int filter(int c,int key){
        Bitmap out=solid(Color.BLACK);
        Paint paint=new Paint();paint.setColorFilter(Photo.color(key));
        new Canvas(out).drawBitmap(solid(c),0,0,paint);return out.getPixel(35,35);
    }
    @Test public void ambiguousDishUses45AndCameraCannotPointUpForOverhead(){
        Food.Angles choices=new Food.Angles();choices.observe(.37f,.27f,.31f);
        assertEquals(Food.DIAGONAL,choices.choice);choices.observe(.37f,.27f,.31f);
        assertEquals(Food.OVERHEAD,choices.choice);
        choices.observe(.32f,.34f,.335f);choices.observe(.32f,.34f,.335f);assertEquals(Food.DIAGONAL,choices.choice);
        assertTrue(Food.aligned(Food.OVERHEAD,89));assertFalse(Food.aligned(Food.OVERHEAD,-88));
        assertTrue(Food.aligned(Food.SIDE,6));assertTrue(Food.aligned(Food.DIAGONAL,43));assertFalse(Food.aligned(Food.DIAGONAL,Float.NaN));
    }
    @Test public void whiteBalanceReducesCastWithoutNeutralizingIngredients(){
        int warm=Color.rgb(218,199,181),cool=Color.rgb(183,202,219);
        for(int input:new int[]{warm,cool}){
            Food.Frame f=sample(input);assertTrue(f.cast);
            int output=filter(input,f.tone);
            assertTrue(Math.abs(Color.red(output)-Color.blue(output))<Math.abs(Color.red(input)-Color.blue(input)));
        }
        int red=Color.rgb(218,42,24);Food.Frame rich=sample(red);assertFalse(rich.cast);
        assertEquals(Color.red(red),Color.red(filter(red,rich.tone)),2);
        Guide.Light l=new Guide.Light();l.foodTone=rich.tone;
        assertEquals(rich.tone,Photo.toneKey(0,l,Food.SIDE,false));
        assertTrue(Photo.toneKey(2,l,Food.SIDE,false)<Food.TONE_BASE);
        assertTrue(Photo.toneKey(0,l,0,false)<Food.TONE_BASE);
    }
    @Test public void actualStillDeterminesLightAndGroupEdges(){
        Bitmap bright=solid(Color.WHITE),dark=solid(Color.rgb(25,22,21));
        assertTrue(CaptureReview.analyze(bright,Food.OVERHEAD,false,32,null,null).next.contains("바로 위"));
        assertTrue(CaptureReview.analyze(bright,Food.OVERHEAD,false,90,null,null).light.contains("반사"));
        assertTrue(CaptureReview.analyze(dark,Food.SIDE,false,0,null,null).light.contains("어두워요"));
        List<GroupSelfie.Face> group=Arrays.asList(new GroupSelfie.Face(new RectF(.01f,.2f,.20f,.39f),1),
            new GroupSelfie.Face(new RectF(.66f,.20f,.85f,.43f),1));
        assertTrue(CaptureReview.analyze(bright,16,true,0,null,group).next.contains("바깥쪽"));
        assertTrue(CaptureReview.analyze(bright,14,false,0,null,null).light.contains("실루엣"));
    }
    @Test public void wristNearBorderGetsPoseSuggestionAndMissingBodyGetsGeneralAdvice(){
        float[][] joints=new float[17][3];for(int i:new int[]{0,1,2,5,6,9})joints[i]=new float[]{.40f,.45f,.92f};
        joints[9][1]=.982f;Guide.Pose pose=new Guide.Pose(joints);
        Bitmap im=solid(Color.GRAY);assertTrue(pose.person);
        assertTrue(CaptureReview.analyze(im,0,false,0,pose,null).next.contains("손목"));
        assertTrue(CaptureReview.analyze(im,-1,false,0,null,null).next.contains("여백"));
    }
}
