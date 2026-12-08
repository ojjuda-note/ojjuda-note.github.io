package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StudioAutoTest {
    private Bitmap image(int color){
        Bitmap photo=Bitmap.createBitmap(160,120,Bitmap.Config.ARGB_8888);
        photo.eraseColor(color);
        return photo;
    }
    private void rect(Bitmap photo,int x,int y,int w,int h,int color){
        Paint brush=new Paint();brush.setColor(color);
        new Canvas(photo).drawRect(x,y,x+w,y+h,brush);
    }

    @Test public void brightBacklightLiftsMidtonesWithoutClippingBlackWhiteOrChangingOriginal()throws Exception{
        Bitmap photo=image(Color.rgb(65,65,65));
        rect(photo,110,0,50,120,Color.WHITE);
        rect(photo,0,0,20,120,Color.BLACK);
        Bitmap full=StudioAuto.enhance(RuntimeEnvironment.getApplication(),photo,100),half=StudioAuto.enhance(RuntimeEnvironment.getApplication(),photo,50);
        assertEquals(Color.BLACK,full.getPixel(2,5));
        assertEquals(Color.WHITE,full.getPixel(150,50));
        assertEquals(65,Color.red(photo.getPixel(60,50)));
        assertTrue(Color.red(full.getPixel(60,50))>Color.red(half.getPixel(60,50)));
        assertTrue(Color.red(half.getPixel(60,50))>65);
    }

    @Test public void balancedNeutralPhotoDoesNotInventAnEdit()throws Exception{
        Bitmap neutral=image(Color.GRAY);
        try{StudioAuto.enhance(RuntimeEnvironment.getApplication(),neutral,100);fail("Expected unchanged");}
        catch(StudioAuto.NoChange expected){assertTrue(expected.getMessage().contains("원본"));}
        try{StudioAuto.clean(RuntimeEnvironment.getApplication(),neutral,100);fail("Expected no target");}
        catch(StudioAuto.NoChange expected){assertTrue(expected.getMessage().contains("대상"));}
    }

    @Test public void detectsPeripheralPersonAndSpotWhileProtectingMainPersonAndCompanion()throws Exception{
        Bitmap matte=image(Color.TRANSPARENT),photo=image(Color.LTGRAY);
        rect(matte,65,12,23,85,Color.WHITE);
        rect(matte,36,25,18,65,Color.WHITE);
        rect(matte,132,43,9,30,Color.WHITE);
        rect(photo,13,56,3,3,Color.DKGRAY);
        rect(photo,73,28,3,3,Color.DKGRAY);
        Bitmap target=StudioAuto.targets(photo,matte);assertNotNull(target);
        assertEquals(255,Color.alpha(target.getPixel(136,54)));
        assertEquals(255,Color.alpha(target.getPixel(14,57)));
        assertEquals(0,Color.alpha(target.getPixel(74,29)));
        assertEquals(0,Color.alpha(target.getPixel(42,44)));
        assertEquals(0,Color.alpha(target.getPixel(64,90)));
    }
    @Test public void keepsFinePatternsBrightPointsTheCentreAndSubjectsAgainstTheBackground()throws Exception{
        Bitmap photo=image(Color.LTGRAY),matte=image(Color.TRANSPARENT);
        rect(matte,20,17,19,73,Color.WHITE);rect(matte,39,52,9,27,Color.WHITE);
        rect(photo,22,40,3,3,Color.BLACK);
        rect(photo,81,50,3,3,Color.BLACK);
        rect(photo,136,28,3,3,Color.WHITE);
        rect(photo,15,98,3,3,Color.BLACK);rect(photo,20,98,3,3,Color.BLACK);
        assertNull(StudioAuto.targets(photo,matte));
        Bitmap closeUp=image(Color.LTGRAY);rect(closeUp,13,29,3,3,Color.DKGRAY);
        assertNull(StudioAuto.targets(closeUp,image(Color.WHITE)));
    }
    @Test public void smallBackgroundBlemishCanBeSelectedWithNoManualSelection()throws Exception{
        Bitmap clean=image(Color.LTGRAY),marked=clean.copy(Bitmap.Config.ARGB_8888,true);
        rect(marked,20,64,3,3,Color.DKGRAY);
        Bitmap selection=StudioAuto.targets(marked,null);assertNotNull(selection);
        assertTrue(Color.alpha(selection.getPixel(21,65))>0);
        assertEquals(Color.DKGRAY,marked.getPixel(21,65));
    }

    @Test public void faceGetsFillAndEvenSkinWhileFrecklesEyesAndBackgroundStayDistinct(){
        Bitmap frame=image(Color.rgb(52,64,82));
        android.graphics.RectF face=new android.graphics.RectF(36,12,124,112);
        int skin=Color.rgb(152,114,97),eye=Color.rgb(38,26,22);
        rect(frame,36,12,88,100,skin);
        rect(frame,64,74,4,4,Color.rgb(162,110,94));
        rect(frame,78,50,8,4,eye);
        frame.setPixel(70,80,Color.rgb(76,44,37));
        Bitmap half=frame.copy(Bitmap.Config.ARGB_8888,true);
        try {
            assertTrue(PortraitComplexion.apply(half,face,null,null,0,1,.5f));
            assertTrue(PortraitComplexion.apply(frame,face,null,null,0,1,1f));
            int base=Portrait.luminance(skin),after=Portrait.luminance(frame.getPixel(76,73));
            assertTrue(after-base>=20);
            assertEquals((base+after)/2,Portrait.luminance(half.getPixel(76,73)),1);
            int patch=frame.getPixel(65,75),cheek=frame.getPixel(76,73);
            assertTrue(Math.abs((Color.red(patch)-Color.green(patch))-(Color.red(cheek)-Color.green(cheek)))<14);
            assertEquals(eye,frame.getPixel(80,51));
            assertEquals(Color.rgb(76,44,37),frame.getPixel(70,80));
            assertEquals(Color.rgb(52,64,82),frame.getPixel(16,65));
        } finally { frame.recycle();half.recycle(); }
    }

    @Test public void cheekFillPreservesFineLuminanceTexture() {
        Bitmap frame = image(Color.rgb(55,65,80));
        android.graphics.RectF face = new android.graphics.RectF(36,12,124,112);
        for (int y=12;y<112;y++) for (int x=36;x<124;x++) {
            int shade = ((x+y)%2==0) ? 4 : -4;
            frame.setPixel(x,y,Color.rgb(152+shade,114+shade,97+shade));
        }
        try {
            int before = Portrait.luminance(frame.getPixel(72,68));
            int contrast = before-Portrait.luminance(frame.getPixel(73,68));
            assertTrue(PortraitComplexion.apply(frame,face,null,null,0,1,1f));
            int after = Portrait.luminance(frame.getPixel(72,68));
            assertTrue(after >= before+20);
            assertEquals(contrast,after-Portrait.luminance(frame.getPixel(73,68)),1);
        } finally { frame.recycle(); }
    }
}
