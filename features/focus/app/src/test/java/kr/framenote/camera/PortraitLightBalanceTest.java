package kr.framenote.camera;

import static org.junit.Assert.*;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PortraitLightBalanceTest {
    private static final int W=182,H=207,LEFT=57,RIGHT=118,CHEEK_Y=119;
    private static final int EYE_Y=72,SHADOW_Y=91;
    private static final int SHADOW=DetailControl.UNDER_EYE_LIGHT.ordinal(),WARMTH=DetailControl.SKIN_WARMTH.ordinal();
    private static final RectF BOUNDS=new RectF(30,18,150,178);
    private static PointF p(float x,float y){return new PointF(x,y);}
    private static NaturalFaceFinish.Features face(float yaw,PointF rightCheek,PointF[] rightEye){
        return new NaturalFaceFinish.Features(BOUNDS,null,new PointF[]{p(LEFT,EYE_Y)},rightEye,null,null,
                p(LEFT,CHEEK_Y),rightCheek,yaw,0,0);
    }
    private static NaturalFaceFinish.Features face(){
        return face(0,p(RIGHT,CHEEK_Y),new PointF[]{p(RIGHT,EYE_Y)});
    }
    private static NaturalFaceFinish.Plan plan(NaturalFaceFinish.Features f){
        return new NaturalFaceFinish.Plan(W,H,Collections.singletonList(f));
    }
    private static int gray(int light){return Color.rgb(light,light,light);}
    private static int[] meter(int light,int cast){
        int[] samples=new int[64];Arrays.fill(samples,Color.rgb(light-cast/2,light,light+(cast-cast/2)));
        return samples;
    }
    private static void patch(Bitmap frame,int x,int y,int light){
        int color=gray(Math.max(0,light));
        for(int dy=-6;dy<=6;dy++)for(int dx=-6;dx<=6;dx++)frame.setPixel(x+dx,y+dy,color);
    }

    @Test public void localizedStrongTintDoesNotOvercorrectWholeFace(){
        int[] cool=meter(145,8), warm=meter(145,-12);
        Arrays.fill(cool,0,15,Color.rgb(129,145,161));
        Arrays.fill(warm,0,15,Color.rgb(161,145,129));
        assertEquals(4,PortraitLightBalance.illumination(cool));
        assertEquals(-6,PortraitLightBalance.illumination(warm));
    }

    @Test public void adaptsTo120LightingCombinationsAndOnlyAdjustsTwoMeasuredControls(){
        NaturalFaceFinish.Plan plan=plan(face());
        Bitmap frame=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        int[][] shadows={{0,0},{27,27},{27,0},{68,68}};
        for(int exposure:new int[]{39,84,132,186,239})for(int cast:new int[]{-15,-5,0,8,18,28}){
            for(int[] pair:shadows){
                frame.eraseColor(gray(exposure));
                patch(frame,LEFT,SHADOW_Y,exposure-pair[0]);patch(frame,RIGHT,SHADOW_Y,exposure-pair[1]);
                int[] result=PortraitLightBalance.apply(frame,plan,meter(exposure,cast),null);
                boolean midtone=exposure>=84 && exposure<=186;
                int expectedWarmth=midtone&&cast>=7?Math.min(16,cast-4):0;
                int expectedShadow=midtone&&pair[0]==27&&pair[1]==27?20:0;
                if(expectedWarmth+expectedShadow==0){assertNull(result);continue;}
                assertEquals(expectedWarmth,result[WARMTH]);assertEquals(expectedShadow,result[SHADOW]);
                for(int i=0;i<result.length;i++)if(i!=WARMTH&&i!=SHADOW)assertEquals(0,result[i]);
            }
        }
        frame.recycle();
    }

    @Test public void oneColdObjectOrAHighlySaturatedSceneDoesNotTriggerFacialWarmth(){
        int cool=Color.rgb(110,120,132),warm=Color.rgb(137,123,112),blue=Color.rgb(35,110,231);
        int[] samples=new int[64];Arrays.fill(samples,blue);
        Arrays.fill(samples,0,7,cool);
        assertEquals(0,PortraitLightBalance.illumination(samples));
        Arrays.fill(samples,warm);Arrays.fill(samples,0,24,cool);
        assertEquals(0,PortraitLightBalance.illumination(samples));
        Arrays.fill(samples,0,48,cool);assertEquals(16,PortraitLightBalance.illumination(samples));
    }

    @Test public void missingMeasurementsSideViewsGroupsAndExplicitStylesKeepTheFallback(){
        Bitmap frame=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        frame.eraseColor(gray(150));
        int[] meter=meter(150,18),fallback=new int[DetailControl.ALL.length];
        fallback[DetailControl.NOSE_WIDTH.ordinal()]=-9;
        NaturalFaceFinish.Features f=face();
        NaturalFaceFinish.Plan[] unsupported={
                null,new NaturalFaceFinish.Plan(W,H,Collections.emptyList()),
                new NaturalFaceFinish.Plan(W,H,Arrays.asList(f,f)),
                new NaturalFaceFinish.Plan(W,H,Collections.singletonList(f),NaturalFaceFinish.FEMININE),
                plan(face(32,p(RIGHT,CHEEK_Y),new PointF[]{p(RIGHT,EYE_Y)})),plan(face(0,null,null))};
        for(NaturalFaceFinish.Plan plan:unsupported)assertSame(fallback,PortraitLightBalance.apply(frame,plan,meter,fallback));
        patch(frame,LEFT,SHADOW_Y,125);patch(frame,RIGHT,SHADOW_Y,125);
        assertSame(fallback,PortraitLightBalance.apply(frame,plan(face(0,p(RIGHT,CHEEK_Y),null)),meter(150,0),fallback));
        frame.recycle();
    }

    @Test public void reviewedValuesArePreservedWhenTheOtherControlIsAdaptedAndRendered(){
        Bitmap frame=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        frame.eraseColor(Color.rgb(150,139,130));
        patch(frame,LEFT,SHADOW_Y,114);patch(frame,RIGHT,SHADOW_Y,114);
        NaturalFaceFinish.Plan plan=plan(face());
        for(int protectedKey:new int[]{WARMTH,SHADOW}){
            int[] learned=new int[DetailControl.ALL.length];
            learned[protectedKey]=-11;learned[DetailControl.NOSE_WIDTH.ordinal()]=5;
            int[] orig=learned.clone();
            int[] result=PortraitLightBalance.apply(frame,plan,meter(140,17),learned);
            assertEquals(-11,result[protectedKey]);assertArrayEquals(orig,learned);
            assertEquals(5,result[DetailControl.NOSE_WIDTH.ordinal()]);
            assertTrue(result[protectedKey==WARMTH?SHADOW:WARMTH]>0);
            ApprovedDetailModel chosen=ApprovedDetailModel.forPhoto(result,plan,frame,null);
            assertNotNull(chosen);
            Bitmap edited=DetailedRetouch.render(frame,chosen.target,chosen.values);
            assertEquals(frame.getPixel(0,0),edited.getPixel(0,0));
            assertEquals(114,Color.red(frame.getPixel(LEFT,SHADOW_Y)));
            int before=Portrait.luminance(frame.getPixel(LEFT,SHADOW_Y)),after=Portrait.luminance(edited.getPixel(LEFT,SHADOW_Y));
            assertTrue(protectedKey==WARMTH?after>before:after<before);
            edited.recycle();
        }
        frame.recycle();
    }

    @Test public void indoorAmberRequiresBothCheeksAndDoesNotColourTheRoom(){
        Bitmap frame=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        try {
            int amber=Color.rgb(178,143,113);
            frame.eraseColor(amber);
            int[] light=meter(140,-24);
            int[] result=PortraitLightBalance.apply(frame,plan(face()),light,null);
            assertTrue(result[WARMTH]<0 && result[WARMTH]>=-16);
            ApprovedDetailModel chosen=ApprovedDetailModel.forPhoto(result,plan(face()),frame,null);
            Bitmap finished=DetailedRetouch.render(frame,chosen.target,chosen.values);
            try {
                int after=finished.getPixel(LEFT,CHEEK_Y);
                assertTrue(Color.red(after)-Color.blue(after)<Color.red(amber)-Color.blue(amber));
                assertEquals(amber,finished.getPixel(0,0));
            } finally {finished.recycle();}
            patch(frame,RIGHT,CHEEK_Y,150);
            assertNull(PortraitLightBalance.apply(frame,plan(face()),light,null));
        } finally {frame.recycle();}
    }
}
