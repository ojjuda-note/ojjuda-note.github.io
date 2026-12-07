package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class BodyDetailExtrasTest {
    private static Guide.Pose person(){
        float[][] p=new float[17][3];
        int[] ids={0,5,6,7,8,9,10,11,12,13,14,15,16};
        float[][] yx={{.14f,.5f},{.27f,.35f},{.27f,.65f},{.40f,.30f},{.40f,.70f},
                {.51f,.24f},{.51f,.76f},{.52f,.39f},{.52f,.61f},{.71f,.40f},{.71f,.59f},{.93f,.39f},{.93f,.60f}};
        for(int i=0;i<ids.length;i++)p[ids[i]]=new float[]{yx[i][0],yx[i][1],.96f};
        return new Guide.Pose(p);
    }

    @Test public void limbsAreDistinctAndOnlyMeasuredSidesAreAvailable(){
        Guide.Pose p=person();
        DetailedRetouch.Zone[][] zones=BodyDetailExtras.regions(p,.75f);
        for(DetailedRetouch.Zone[] pair:zones)assertEquals(2,pair.length);
        for(int i=0;i<3;i++)assertTrue(zones[i][0].y<zones[i+1][0].y);
        assertEquals(.27f,zones[4][0].y,.0001);
        p.p[9][2]=.33f;p.p[15][2]=.12f;
        zones=BodyDetailExtras.regions(p,.75f);
        assertEquals(2,zones[0].length);assertEquals(1,zones[1].length);
        assertEquals(2,zones[2].length);assertEquals(1,zones[3].length);
        assertEquals(0,BodyDetailExtras.regions(null,1)[0].length);
    }

    @Test public void signedLocalizedEffectsPreserveJointEndpointsAndUnrelatedLimbs(){
        int w=300,h=400;
        Bitmap original=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);int[] pixels=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++)pixels[y*w+x]=Color.rgb((x*7+y)%256,(y*9+x)%256,(x*3+y*5)%256);
        original.setPixels(pixels,0,w,0,0,w,h);
        DetailedRetouch.Target target=DetailedRetouch.Target.from(new NaturalFaceFinish.Plan(w,h,Collections.emptyList()),person());
        for(DetailControl control:new DetailControl[]{DetailControl.UPPER_ARM_WIDTH,DetailControl.FOREARM_WIDTH,
                DetailControl.THIGH_WIDTH,DetailControl.CALF_WIDTH,DetailControl.SHOULDER_SLOPE}){
            int[] vals=new int[DetailControl.ALL.length];vals[control.ordinal()]=75;
            Bitmap plus=DetailedRetouch.render(original,target,vals);
            vals[control.ordinal()]=-75;Bitmap minus=DetailedRetouch.render(original,target,vals);
            assertNotSame(control.key,original,plus);assertNotSame(control.key,original,minus);
            assertFalse(control.key,plus.sameAs(minus));
            for(int[] spot:new int[][]{{5,5},{295,395},{150,190}}){
                assertEquals(control.key,original.getPixel(spot[0],spot[1]),plus.getPixel(spot[0],spot[1]));
            }
            if(control!=DetailControl.SHOULDER_SLOPE){
                assertEquals(control.key,original.getPixel(120,284),plus.getPixel(120,284)); // knee joint
                assertEquals(control.key,original.getPixel(90,160),plus.getPixel(90,160));   // elbow joint
            }
            plus.recycle();minus.recycle();
        }
        original.recycle();
    }

    @Test public void lookAdaptsToCheekLightAndManualDeltaExcludesTheStyle(){
        Bitmap dark=Bitmap.createBitmap(180,200,Bitmap.Config.ARGB_8888), bright=dark.copy(Bitmap.Config.ARGB_8888,true);
        dark.eraseColor(Color.rgb(67,55,60));bright.eraseColor(Color.rgb(239,221,195));
        int tone=DetailControl.SKIN_TONE.ordinal();
        DetailedRetouch.Target target=DetailedRetouch.Target.empty(.9f).at(tone,.5f,.5f,.28f);
        int[] low=DetailLook.CLEAR.recipe(target,dark),high=DetailLook.CLEAR.recipe(target,bright);
        assertTrue(low[tone]>high[tone]);assertTrue(low[tone]<=24);
        assertEquals(0,low[DetailControl.LIP_VIBRANCE.ordinal()]);
        int[] manual=new int[DetailControl.ALL.length];manual[tone]=97;
        int[] finalValues=DetailLook.combine(low,manual);
        assertEquals(100,finalValues[tone]);
        assertEquals(100-low[tone],DetailLook.delta(finalValues,low)[tone]);
        assertFalse(DetailLook.any(DetailLook.delta(low,low)));
        dark.recycle();bright.recycle();
    }
}
