package kr.framenote.camera;

import android.graphics.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PortraitComplexionTest {
    private static final int SKIN=0xffaa806b;
    private static final int LINE=SKIN-40*0x010101;

    private static void checkLine(int size,boolean horizontal,boolean landmarks){
        Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            int c=size/2;
            for(int i=c-size/8;i<=c+size/8;i++)b.setPixel(horizontal?i:c,horizontal?c:i,LINE);
            PointF left=landmarks?new PointF(.29f*size,.64f*size):null;
            PointF right=landmarks?new PointF(.71f*size,.64f*size):null;
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),left,right,0,1,1));
            assertEquals("crease at "+size,LINE,b.getPixel(c,c));
            assertTrue(Portrait.luminance(b.getPixel(c+size/10,c+size/10))>Portrait.luminance(SKIN));
            assertEquals(SKIN,b.getPixel(0,0));
        }finally{b.recycle();}
    }

    @Test public void detectedCheeksKeepFineLinesAcrossBothAxes(){
        for(int size:new int[]{96,512,800})for(boolean horizontal:new boolean[]{false,true})
            checkLine(size,horizontal,true);
    }

    @Test public void galleryBoxesKeepFineLinesAcrossBothAxes(){
        for(int size:new int[]{96,512,800})for(boolean horizontal:new boolean[]{false,true})
            checkLine(size,horizontal,false);
    }

    @Test public void editedRowMustNotTurnASoftShadowIntoAProtectedLine(){
        Bitmap b=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            // The upper neighbour is only 24 levels brighter before the fill.
            for(int x=30;x<65;x++){
                b.setPixel(x,47,SKIN-16*0x010101);
                b.setPixel(x,48,LINE);
            }
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,96,96),null,null,0,1,1));
            assertTrue(Portrait.luminance(b.getPixel(48,48))>Portrait.luminance(LINE));
        }finally{b.recycle();}
    }

    @Test public void rejectedPairKeepsBothFaceFillsWithinFractionalBounds()throws Exception{
        Bitmap photo=Bitmap.createBitmap(400,400,Bitmap.Config.ARGB_8888);
        Bitmap mask=Bitmap.createBitmap(400,400,Bitmap.Config.ARGB_8888);
        try{
            photo.eraseColor(SKIN);
            mask.eraseColor(Color.WHITE); // no safe separation
            RectF a=new RectF(.05f,.0515f,.45f,.4485f);
            RectF b=new RectF(.55f,.0515f,.95f,.4485f);
            assertNull(PairPortrait.plan(photo,mask,java.util.Arrays.asList(
                    new GroupSelfie.Face(a,.99f),new GroupSelfie.Face(b,.99f)),
                    Proportions.BALANCED,crop->{throw new AssertionError();}));
            int[] samples=PreviewPyramid.meter(photo);
            AutoToneCurve curve=new AutoToneCurve(samples,true,PortraitTone.WINDOW,false);
            NativePhoto.applyTone(photo,PortraitTone.WINDOW.matrix,curve);
            int toned=Photo.tonePixel(SKIN,PortraitTone.WINDOW.matrix,curve);
            assertNotEquals(SKIN,toned);
            for(RectF face:new RectF[]{a,b}){
                RectF box=new RectF(face.left*400,face.top*400,face.right*400,face.bottom*400);
                assertTrue(PortraitComplexion.apply(photo,box,null,null,0,1,1));
                assertTrue(Portrait.luminance(photo.getPixel((int)box.centerX(),100))>Portrait.luminance(toned));
            }
            for(int y=0;y<400;y++)for(int x=0;x<400;x++){
                float u=(x+.5f)/400,v=(y+.5f)/400;
                if(!a.contains(u,v)&&!b.contains(u,v))assertEquals(toned,photo.getPixel(x,y));
            }
        }finally{mask.recycle();photo.recycle();}
    }
}
