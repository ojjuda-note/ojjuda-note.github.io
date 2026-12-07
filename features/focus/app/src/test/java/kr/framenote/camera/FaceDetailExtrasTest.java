package kr.framenote.camera;

import static org.junit.Assert.*;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class FaceDetailExtrasTest {
    private static final int W=200,H=240;
    private static PointF p(float x,float y){return new PointF(x,y);}
    private static int[] value(int control,int amount){
        int[] values=new int[DetailedRetouch.KEYS.length];values[control]=amount;return values;
    }
    private static DetailedRetouch.Target landmarks(){
        NaturalFaceFinish.Features f=new NaturalFaceFinish.Features(new RectF(35,18,161,192),
                new PointF[]{p(38,56),p(99,187),p(157,62)},
                new PointF[]{p(56,82),p(68,80),p(80,84)},new PointF[]{p(110,85),p(123,80),p(136,81)},
                new PointF[]{p(98,107),p(100,119)},
                new PointF[]{p(75,149),p(85,144),p(97,142),p(109,144),p(119,149),p(96,155)},
                p(64,109),p(128,110),0,0,0);
        return DetailedRetouch.Target.from(new NaturalFaceFinish.Plan(W,H,Collections.singletonList(f)),null);
    }
    private static Bitmap image(int color){
        Bitmap b=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        b.eraseColor(color);return b;
    }
    @Test public void measuredCornersAndNoseFollowTheSignedSlider(){
        DetailedRetouch.Target t=landmarks();
        for(int control:new int[]{FaceDetailExtras.EYE_TILT,FaceDetailExtras.NOSE_LENGTH,
                FaceDetailExtras.MOUTH_CORNERS,FaceDetailExtras.CHIN_LENGTH}){
            int x,y,sign;
            if(control==FaceDetailExtras.EYE_TILT){x=56;y=82;sign=-1;}
            else if(control==FaceDetailExtras.NOSE_LENGTH){x=100;y=119;sign=1;}
            else if(control==FaceDetailExtras.MOUTH_CORNERS){x=75;y=149;sign=-1;}
            else{x=99;y=187;sign=1;}
            Bitmap input=image(Color.BLACK);
            for(int dy=-2;dy<=2;dy++)for(int dx=-2;dx<=2;dx++)input.setPixel(x+dx,y+dy,Color.WHITE);
            for(int direction:new int[]{-1,1}){
                Bitmap output=DetailedRetouch.render(input,t,value(control,direction*95));
                double mass=0,ins=0;
                for(int j=y-20;j<=y+20;j++)for(int i=x-16;i<=x+16;i++){
                    int v=Color.red(output.getPixel(i,j));ins+=v*j;mass+=v;
                }
                assertTrue(DetailedRetouch.LABELS[control],mass>0&&sign*direction*(ins/mass-y)>1);
                output.recycle();
            }
            assertEquals(Color.WHITE,input.getPixel(x,y));input.recycle();
        }
    }
    @Test public void manualWarmthPreservesLuminanceAcrossSkinTonesAndLeavesGlareAndGlasses(){
        int control=FaceDetailExtras.WARMTH;
        DetailedRetouch.Target t=DetailedRetouch.Target.empty(W/(float)H).at(control,.5f,.5f,.30f);
        for(int base:new int[]{40,110,170})for(int direction:new int[]{-1,1}){
            Bitmap src=image(Color.rgb(base+21,base+5,base));
            int x=W/2,y=H/2,c=src.getPixel(x,y);
            src.setPixel(x+8,y,Color.WHITE);src.setPixel(x-8,y,Color.rgb(14,15,19));
            Bitmap dst=DetailedRetouch.render(src,t,value(control,100*direction));
            int d=dst.getPixel(x,y),gain=(Color.red(d)-Color.blue(d))-(Color.red(c)-Color.blue(c));
            assertTrue(gain*direction>15);
            assertTrue(Math.abs(luma(c)-luma(d))<=2);
            assertEquals(Color.WHITE,dst.getPixel(x+8,y));assertEquals(src.getPixel(x-8,y),dst.getPixel(x-8,y));
            assertEquals(src.getPixel(0,0),dst.getPixel(0,0));dst.recycle();src.recycle();
        }
    }
    @Test public void lipColorFollowsMeasuredMouthAndProtectsNeutralTeeth(){
        int control=FaceDetailExtras.LIP_VIBRANCE;
        Bitmap src=image(Color.rgb(187,147,126));
        for(int y=143;y<154;y++)for(int x=82;x<113;x++)src.setPixel(x,y,Color.rgb(156,62,75));
        src.setPixel(96,149,Color.rgb(211,210,208));
        int c=src.getPixel(94,149);
        for(int sign:new int[]{-1,1}){
            Bitmap dst=DetailedRetouch.render(src,landmarks(),value(control,sign*100));
            int d=dst.getPixel(94,149);
            assertTrue(sign*((Color.red(d)-Color.green(d))-(Color.red(c)-Color.green(c)))>6);
            assertEquals(src.getPixel(96,149),dst.getPixel(96,149));
            assertTrue(Math.abs(luma(c)-luma(d))<=1);
            assertEquals(src.getPixel(94,135),dst.getPixel(94,135));
            dst.recycle();
        }
        src.recycle();
    }
    private static int luma(int pixel){return (54*Color.red(pixel)+183*Color.green(pixel)+19*Color.blue(pixel))>>8;}
    @Test public void underEyeLiftPreservesHighContrastAndDoesNotBorrowMissingEye(){
        NaturalFaceFinish.Features f=new NaturalFaceFinish.Features(new RectF(35,18,161,192),
                null,new PointF[]{p(61,80)},null,null,null,p(66,110),null,49,0,0);
        DetailedRetouch.Target t=DetailedRetouch.Target.from(new NaturalFaceFinish.Plan(W,H,Collections.singletonList(f)),null);
        PointF anchor=t.anchor(FaceDetailExtras.UNDER_EYE);assertNotNull(anchor);
        assertNull(t.anchor(FaceDetailExtras.MOUTH_CORNERS));assertNull(t.anchor(FaceDetailExtras.NOSE_LENGTH));
        int x=Math.round(anchor.x*W),y=Math.round(anchor.y*H);
        Bitmap src=image(Color.rgb(161,117,95));
        src.setPixel(x-1,y,Color.rgb(162,118,96));src.setPixel(x+6,y,Color.BLACK);
        Bitmap dst=DetailedRetouch.render(src,t,value(FaceDetailExtras.UNDER_EYE,100));
        int c=src.getPixel(x,y),d=dst.getPixel(x,y);
        assertTrue(luma(d)>luma(c)+4);
        assertEquals(Color.red(d)-Color.green(d),Color.red(c)-Color.green(c));
        assertEquals(Color.BLACK,dst.getPixel(x+6,y));assertEquals(c,dst.getPixel(135,y));
        assertEquals(1,Color.red(dst.getPixel(x-1,y))-Color.red(d));
        dst.recycle();src.recycle();
    }
}
