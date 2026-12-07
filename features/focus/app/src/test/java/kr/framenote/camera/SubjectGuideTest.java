package kr.framenote.camera;

import android.graphics.*;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class SubjectGuideTest {
    @Test public void styleConfidenceAndBackgrounds(){
        for(SubjectStyle s:SubjectStyle.STYLES){
            float[] scores=new float[SubjectStyle.STYLES.length+3];scores[s.ordinal()]=.35f;
            assertEquals(s,SubjectStyle.fromSubject(SubjectStyle.choose(scores,-1,.30f)));
            assertEquals(0,SubjectStyle.choose(scores,0,.34f));
            scores[scores.length-1]=.346f;
            assertEquals(-1,SubjectStyle.choose(scores,-1,.30f));
        }
    }
    @Test public void framesProductsWithoutClippingHandlesOrZoomingIntoAnEdge(){
        int n=180;int[] pixels=new int[n*n];Arrays.fill(pixels,0xffdddddd);
        for(int y=52;y<130;y++)for(int x=48;x<132;x++)pixels[y*n+x]=0xff292623;
        for(int y=41;y<56;y++)for(int x=72;x<108;x++)pixels[y*n+x]=0xff282626;
        SubjectStyle.Frame bag=SubjectStyle.BAG.sample(pixels,n,n);
        assertTrue(bag.targetZoom(1)>1.15f);assertTrue(bag.targetZoom(1)<=1.4f);
        for(int y=52;y<130;y++)for(int x=3;x<48;x++)pixels[y*n+x]=0xff292623;
        assertEquals(1f,SubjectStyle.BAG.sample(pixels,n,n).targetZoom(1),.05f);
        Arrays.fill(pixels,0xffdddddd);
        assertEquals(1f,SubjectStyle.BAG.sample(pixels,n,n).targetZoom(1),0);
    }
    @Test public void aSoftPoolOfLightDoesNotMakeTheSubjectLookClipped(){
        int w=320,h=240;int[] pixels=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            float spread=Math.max(0,1-Math.abs(x-w*.5f)/(w*.42f));
            int glow=(int)(70*spread*Math.max(0,(y-h*.30f)/(h*.70f)));
            pixels[y*w+x]=Color.rgb(30+glow,32+glow/3,38);
            if(x>w*.33f&&x<w*.68f&&y>h*.23f&&y<h*.69f)pixels[y*w+x]=0xffae8840;
        }
        assertTrue(SubjectStyle.OBJECT.sample(pixels,w,h).extent<.99f);
        for(int y=h/2;y<h;y++)for(int x=w/3;x<2*w/3;x++)pixels[y*w+x]=0xffae8840;
        assertTrue(SubjectStyle.OBJECT.sample(pixels,w,h).extent>.99f);
    }
    @Test public void horizonCorrectionRequiresAgreementAcrossTheFrame(){
        int w=240,h=160;int[] pixels=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++)pixels[y*w+x]=y<58+.04f*x?0xffbbddff:0xff386676;
        SubjectStyle.Frame sea=SubjectStyle.SEA.sample(pixels,w,h);
        assertTrue(sea.horizon>.30f&&sea.horizon<.48f);assertTrue(sea.slopeDegrees>.5f&&sea.slopeDegrees<4);
        Arrays.fill(pixels,0xff666666);
        assertTrue(Float.isNaN(SubjectStyle.FIELD.sample(pixels,w,h).horizon));
        Guide.Light light=new Guide.Light();light.subjectFrame=sea;
        assertEquals(SubjectStyle.SEA.toneKey(),Photo.toneKey(0,light,-1,false));
        assertNotEquals(SubjectStyle.SEA.toneKey(),Photo.toneKey(2,light,-1,false));
    }
    @Test public void staticTreeCanTriggerAndLongerExposureLowersIso(){
        Guide.Pose noPerson=new Guide.Pose(new float[17][3]);Guide.Light l=new Guide.Light();
        assertFalse(Holiday.frame(noPerson,l,true).ready);
        l.bulbs=.03f;assertTrue(Holiday.frame(noPerson,l,true).ready);assertFalse(Holiday.frame(noPerson,l,false).ready);
        Shutter plan=Shutter.choose(15,15_000_000,400,1000,100_000_000,60,3200,1600,50);
        assertNotNull(plan);assertTrue(plan.exposureNs<=66_666_667);assertTrue(plan.exposureNs>=30_000_000);assertTrue(plan.iso<=200);
        assertEquals(6_000_000_000d,plan.iso*(double)plan.exposureNs,35_000_000);
    }
}
