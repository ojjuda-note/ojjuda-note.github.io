package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import java.io.IOException;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StudioGarmentTest {
    private static final int WIDTH=140,HEIGHT=160;
    private static final int BASE=0xff777777, SKIN=0xffb97e64, BG=0xff303030;
    private static Bitmap image(int w,int h,int color){
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);b.eraseColor(color);return b;
    }
    private static Bitmap mask(Rect garment){
        Bitmap mask=image(WIDTH,HEIGHT,0);
        for(int y=garment.top;y<garment.bottom;y++)for(int x=garment.left;x<garment.right;x++)mask.setPixel(x,y,Color.WHITE);
        return mask;
    }
    private static int fabric(int x){return x%12<6?0xff334ea4:0xffdbb354;}
    private static Bitmap reference(){
        Bitmap ref=image(WIDTH,HEIGHT,0xfff9f9f9);
        for(int y=20;y<125;y++)for(int x=28;x<112;x++)ref.setPixel(x,y,fabric(x));
        return ref;
    }
    @Test public void crossedArmsDoNotDragPinstripesAcrossRowsAndShoesAndSleeveGapsRemain(){
        Rect box=new Rect(28,20,112,125);
        Bitmap ref=reference(),source=mask(box),dst=image(WIDTH,HEIGHT,BASE),target=mask(box);
        for(int y=42;y<88;y++)for(int x=28;x<112;x++){
            if(Math.abs(y-(42+.35f*(x-28)))<4 || Math.abs(y-(83-.35f*(x-28)))<3){
                target.setPixel(x,y,0);dst.setPixel(x,y,SKIN);
            }
        }
        for(int y=140;y<145;y++)for(int x=40;x<55;x++){target.setPixel(x,y,Color.WHITE);dst.setPixel(x,y,BG);}
        Bitmap out;
        try{out=StudioGarment.transfer(dst,ref,target,source,null,null,100);}catch(IOException error){throw new AssertionError(error);}
        int correct=0,samples=0;
        for(int y=24;y<120;y+=4)for(int x=32;x<108;x++){
            if(dst.getPixel(x,y)==SKIN){assertEquals(SKIN,out.getPixel(x,y));continue;}
            if(x%6!=2 && x%6!=3)continue;
            int c=out.getPixel(x,y);
            if(Math.abs(Color.red(c)-Color.red(fabric(x)))<24)correct++;
            samples++;
        }
        assertTrue("pinstripe consistency "+correct+"/"+samples,correct>=samples*.92f);
        assertEquals(BG,out.getPixel(46,142));
        assertEquals(BASE,out.getPixel(8,70));
        assertEquals(BASE,dst.getPixel(65,27));
    }
    @Test public void overbroadGarmentMaskStillPreservesHandsAndFeetAtKnownJoints()throws Exception{
        float[][] joints=new float[17][3];
        float[][] points={{0,.14f,.5f},{5,.25f,.32f},{6,.25f,.68f},{7,.48f,.28f},{8,.48f,.72f},
                {9,.46f,.46f},{10,.46f,.54f},{11,.65f,.38f},{12,.65f,.62f},{15,.86f,.38f},{16,.86f,.62f}};
        for(float[] p:points)joints[(int)p[0]]=new float[]{p[1],p[2],.99f};
        Guide.Pose pose=new Guide.Pose(joints);
        Rect rect=new Rect(29,30,111,149);
        Bitmap target=mask(rect),donor=mask(rect),dst=image(WIDTH,HEIGHT,BASE),ref=image(WIDTH,HEIGHT,0xff224499);
        dst.setPixel(65,73,SKIN);dst.setPixel(54,143,BG);
        Bitmap out=StudioGarment.transfer(dst,ref,target,donor,pose,pose,100);
        assertEquals(SKIN,out.getPixel(65,73));assertEquals(BG,out.getPixel(54,143));
        assertNotEquals(BASE,out.getPixel(69,94));
    }
    @Test public void flatProductReferenceAndStrengthUseTheSameFabricCoordinates()throws Exception{
        Bitmap ref=reference(),src=StudioGarment.flatGarment(ref),dst=image(WIDTH,HEIGHT,BASE);
        Bitmap target=mask(new Rect(28,20,112,125));
        assertEquals(0,Color.alpha(src.getPixel(2,4)));
        assertTrue(Color.alpha(src.getPixel(60,40))>200);
        Bitmap full=StudioGarment.transfer(dst,ref,target,src,null,null,100);
        Bitmap half=StudioGarment.transfer(dst,ref,target,src,null,null,50);
        int a=Color.red(full.getPixel(62,42)),b=Color.red(half.getPixel(62,42));
        assertEquals((Color.red(BASE)+a)/2,b,2);
        assertTrue(dst.sameAs(StudioGarment.transfer(dst,ref,null,null,null,null,0)));
        try{StudioGarment.flatGarment(image(WIDTH,HEIGHT,Color.WHITE));fail();}catch(IOException expected){}
    }
    @Test public void isolatedShortSleevedTopFitsTheMatchingPartOfAFullBodyPicture()throws Exception{
        Bitmap target=image(WIDTH,HEIGHT,BG),ref=image(WIDTH,HEIGHT,Color.WHITE);
        Bitmap whole=image(WIDTH,HEIGHT,0),shirt=image(WIDTH,HEIGHT,0);
        int skirt=0xff614478;
        for(int y=21;y<149;y++){
            boolean top=y<85;
            int half=top?(y<36?34:y<62?49:31):32+(y-85)/4;
            for(int x=70-half;x<70+half;x++){
                target.setPixel(x,y,top?BASE:skirt);whole.setPixel(x,y,Color.WHITE);
                if(top){shirt.setPixel(x,y,Color.WHITE);ref.setPixel(x,y,fabric(x));}
            }
        }
        float[][] joints=new float[17][3];
        joints[0]=new float[]{.085f,.50f,.95f};
        joints[5]=new float[]{.19f,.33f,.95f};joints[6]=new float[]{.19f,.67f,.95f};
        joints[11]=new float[]{.53f,.37f,.95f};joints[12]=new float[]{.53f,.63f,.95f};
        Guide.Pose subject=new Guide.Pose(joints);
        Bitmap output=StudioGarment.transferOutfit(target,ref,whole,shirt,subject,null,100);
        assertNotEquals(BASE,output.getPixel(70,62));
        for(int y=85;y<149;y++)for(int x=20;x<120;x++)assertEquals(target.getPixel(x,y),output.getPixel(x,y));
        try{
            StudioGarment.transferOutfit(target,ref,whole,mask(new Rect(38,40,101,68)),subject,null,100);
            fail("unidentified rectangle must not select an arbitrary body region");
        }catch(IOException expected){assertTrue(expected.getMessage().contains("범위"));}
    }
    @Test public void rejectsShapeMismatchAndGapsTooLargeForSuccessfulTransfer(){
        Bitmap src=reference(),dst=image(WIDTH,HEIGHT,BASE),target=mask(new Rect(28,20,112,125));
        Bitmap thin=mask(new Rect(57,20,66,125));
        try{StudioGarment.transfer(dst,src,target,thin,null,null,100);fail("thin strip became clothing");}catch(IOException expected){}
        Bitmap hollow=mask(new Rect(28,20,112,125));
        for(int y=31;y<114;y++)for(int x=38;x<102;x++)hollow.setPixel(x,y,0);
        try{StudioGarment.transfer(dst,src,target,hollow,null,null,100);fail("turned sparse frame into usable fabric");}catch(IOException expected){}
    }
}
