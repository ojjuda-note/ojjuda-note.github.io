package kr.framenote.camera;

import static org.junit.Assert.*;
import android.graphics.Bitmap;
import android.graphics.Color;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class FaceDetailProtectionTest {
    private static final int W=256, H=260;
    private static final int SKIN=0xffb1856c, RIM=0xff7f5742;

    private static Bitmap plain(int color) {
        Bitmap image=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        image.eraseColor(color);return image;
    }
    private static int[] value(DetailControl control,int strength) {
        int[] values=new int[DetailControl.ALL.length];values[control.ordinal()]=strength;return values;
    }
    private static DetailedRetouch.Target manual(DetailControl control) {
        return DetailedRetouch.Target.empty(W/(float)H).at(control.ordinal(),.5f,.5f,.32f);
    }
    private static int shift(int a,int b) {
        return Math.max(Math.abs(Color.red(a)-Color.red(b)),
                Math.max(Math.abs(Color.green(a)-Color.green(b)),Math.abs(Color.blue(a)-Color.blue(b))));
    }

    @Test public void matchedBrownRimsRemainTheirOriginalColorAcrossLightingAndSliderDirections() {
        for(DetailControl control:new DetailControl[]{DetailControl.SKIN_TONE,DetailControl.SKIN_WARMTH,DetailControl.UNDER_EYE_LIGHT}) {
            // Both eye zones are placed by a manual paired slider. Stripes cross its left region.
            int x=control==DetailControl.UNDER_EYE_LIGHT?94:128;
            for(int sign:new int[]{-1,1}) {
                Bitmap source=plain(SKIN);
                for(int y=80;y<=180;y++)for(int dx=-1;dx<=1;dx++)source.setPixel(x+dx,y,RIM);
                for(int y=122;y<=123;y++)for(int i=x-19;i<x-7;i++)source.setPixel(i,y,RIM);
                Bitmap out=DetailedRetouch.render(source,manual(control),value(control,100*sign));
                int drift=0;
                for(int y=115;y<=143;y++)drift=Math.max(drift,shift(RIM,out.getPixel(x,y)));
                drift=Math.max(drift,shift(RIM,out.getPixel(x-12,123)));
                assertEquals(control+" tint on source rim",0,drift);
                assertTrue(control+" adjacent skin still changes",shift(SKIN,out.getPixel(x+9,130))>=3);
                assertEquals(RIM,source.getPixel(x,128));
                if(out!=source)out.recycle();source.recycle();
            }
        }
    }

    @Test public void warmToothEnamelKeepsItsMeasuredColorWhilePigmentedLipStillResponds() {
        int lip=Color.rgb(184,120,112), tooth=Color.rgb(197,179,151);
        Bitmap source=plain(lip);
        for(int y=127;y<=133;y++)for(int x=100;x<=152;x++)source.setPixel(x,y,tooth);
        for(int sign:new int[]{-1,1}) {
            Bitmap out=DetailedRetouch.render(source,manual(DetailControl.LIP_VIBRANCE),value(DetailControl.LIP_VIBRANCE,95*sign));
            assertEquals("amber-lit enamel",tooth,out.getPixel(125,130));
            int now=out.getPixel(128,120);
            assertTrue("colored lip stays responsive",sign*(Color.red(now)-Color.red(lip))>=6);
            if(out!=source)out.recycle();
        }
        source.recycle();
    }

    @Test public void lightingGradientsRemainSmoothWhenBrushCrossesStripBoundaries() {
        Bitmap source=plain(SKIN);
        for(int y=0;y<H;y++) {
            int shade=y/4;
            for(int x=0;x<W;x++)source.setPixel(x,y,Color.rgb(130+shade,88+shade,67+shade));
        }
        Bitmap out=DetailedRetouch.render(source,manual(DetailControl.SKIN_WARMTH),value(DetailControl.SKIN_WARMTH,78));
        int previous=0, max=0;
        for(int y=48;y<200;y++) {
            int gain=Color.red(out.getPixel(128,y))-Color.red(source.getPixel(128,y));max=Math.max(max,gain);
            if(y>48)assertTrue("strip seam at "+y,Math.abs(gain-previous)<=1);
            previous=gain;
        }
        assertTrue(max>=8);out.recycle();source.recycle();
    }
}
