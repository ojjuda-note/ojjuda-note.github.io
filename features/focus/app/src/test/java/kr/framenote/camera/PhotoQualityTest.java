package kr.framenote.camera;

import java.util.Arrays;
import org.junit.Test;
import static org.junit.Assert.*;

public class PhotoQualityTest {
    @Test public void mutedDaylightSeparatesColoursAndRecoversTheSameSavedRecipe() throws java.io.IOException {
        int[] chart = new int[256];
        for (int i=0;i<chart.length;i++) {
            int v=60+i/2;
            chart[i]=i%2==0 ? 0xff000000 | v<<16 | (v+22)<<8 | v+44
                    : 0xff000000 | v<<16 | (v+44)<<8 | v+10;
        }
        AutoToneCurve curve = new AutoToneCurve(chart, false);
        int blue=0xff788ea4, green=0xff78a482;
        assertTrue(curve.changes);
        assertTrue((curve.apply(blue)&255)-((curve.apply(blue)>>16)&255)>=57);
        assertTrue(((curve.apply(green)>>8)&255)-((curve.apply(green)>>16)&255)>=57);
        for(int value:new int[]{0xff976f57,0xff694833,0xffd2ac91,0xff888888,0xff7af928,
                0xff001832,0xffc6e5ff,0xffffffff}){
            int result=curve.apply(value);
            // The existing highlight shoulder may change brightness, but not the colour.
            int delta=(result&255)-(value&255);
            assertEquals(delta,((result>>8)&255)-((value>>8)&255));
            assertEquals(delta,((result>>16)&255)-((value>>16)&255));
        }

        java.io.ByteArrayOutputStream data=new java.io.ByteArrayOutputStream();
        curve.write(new java.io.DataOutputStream(data),1f);
        AutoToneCurve recovered=new AutoToneCurve(new java.io.DataInputStream(
                new java.io.ByteArrayInputStream(data.toByteArray())));
        int[] strip=chart.clone();
        assertTrue(recovered.applyStrip(strip,strip.length));
        for(int i=0;i<chart.length;i++)assertEquals(curve.apply(chart[i]),strip[i]);
    }

    @Test public void darkBackgroundKeepsItsDepthWhileALitSubjectGainsColor(){
        int[] sample=new int[100];
        Arrays.fill(sample,0,55,0xff303030);
        Arrays.fill(sample,55,78,0xff7da8b9);
        Arrays.fill(sample,78,95,0xffb4c5ad);
        Arrays.fill(sample,95,100,0xfff4ede3);
        AutoToneCurve curve=new AutoToneCurve(sample,false);
        assertTrue(curve.changes);
        int blue=curve.apply(0xff7da8b9);
        assertTrue((blue&255)-(blue>>16&255)>=69);
        assertEquals(0xff303030,curve.apply(0xff303030));
        assertEquals(0xff976f57,curve.apply(0xff976f57));
    }

    @Test public void dimInteriorAndBrightRinkRecoverMidtonesWithoutTintingSkinOrWhites() {
        int[] interior = new int[100], rink = new int[100];
        Arrays.fill(interior, 0, 48, 0xff302e2b);
        Arrays.fill(interior, 48, 76, 0xff38363b);
        Arrays.fill(interior, 76, 94, 0xff4e7692);
        Arrays.fill(interior, 94, 100, 0xffc8aa99);
        Arrays.fill(rink, 0, 8, 0xff101016);
        Arrays.fill(rink, 8, 66, 0xff5edbf1);
        Arrays.fill(rink, 66, 100, 0xfff5f5f5);
        for (int[] scene : new int[][]{interior, rink}) {
            AutoToneCurve curve = new AutoToneCurve(scene);
            int skin = 0xff705447, corrected = curve.apply(skin);
            int lift = (corrected & 255) - (skin & 255);
            assertTrue("skin shadow lift " + lift, lift >= 12 && lift <= 34);
            assertEquals(lift, ((corrected >> 8) & 255) - ((skin >> 8) & 255));
            assertEquals(lift, ((corrected >> 16) & 255) - ((skin >> 16) & 255));
            assertEquals(0xff000000, curve.apply(0xff000000));
            assertEquals(0xffffffff, curve.apply(0xffffffff));
            assertEquals(skin, new AutoToneCurve(scene, false).apply(skin));
        }
    }

    @Test public void liftingShadowsKeepsNearSaturatedColorsDistinct() {
        int[] sample = new int[100];
        Arrays.fill(sample, 0, 65, 0xff404040);
        Arrays.fill(sample, 65, 100, 0xffeeeeee);
        AutoToneCurve curve = new AutoToneCurve(sample);
        int deepRed = curve.apply(0xfff6050c);
        int brighterRed = curve.apply(0xfffa050c);
        int a = (deepRed >> 16) & 255, b = (brighterRed >> 16) & 255;
        assertTrue(a > 246 && b > a && b < 255);
        assertEquals(a - 246, (deepRed & 255) - 12);
    }

    @Test public void standardCameraOutputsKeepTheirFullSize() {
        assertEquals(1, Photo.editSampleSize(4032, 3024));
        assertEquals(1, Photo.editSampleSize(4000, 3000));
        assertEquals(1, Photo.editSampleSize(3024, 4032));
        assertEquals(2, Photo.editSampleSize(8000, 6000));
    }

    @Test public void balancedFramesAreUnchangedAndBacklightingProtectsEndpointsAndHue() {
        int[] balanced = new int[256];
        for (int i = 0; i < balanced.length; i++) balanced[i] = 0xff000000 | 0x010101*i;
        assertFalse(new AutoToneCurve(balanced).changes);

        int[] sample = new int[100];
        Arrays.fill(sample, 0xff383838);
        Arrays.fill(sample, 72, 100, 0xffeaeaea);
        AutoToneCurve curve = new AutoToneCurve(sample);
        int amber = 0xff674830;
        int result = curve.apply(amber);
        int dr = ((result>>16)&255) - 103;
        assertTrue(dr > 0 && dr <= 11);
        assertEquals(dr, ((result>>8)&255)-72);
        assertEquals(dr, (result&255)-48);
        assertEquals(0xff000000,curve.apply(0xff000000));
        assertEquals(0xfffffff0,curve.apply(0xfffffff0));
    }

    @Test public void daylightSoftensBrightTonesAndStrongColorsWhilePreservingSkin() {
        int[] colors=new int[100];
        Arrays.fill(colors,0,52,0xff9d7864);
        Arrays.fill(colors,52,80,0xff2ecc30);
        Arrays.fill(colors,80,100,0xffeee4e2);
        AutoToneCurve curve=new AutoToneCurve(colors,false);
        assertTrue(curve.changes);
        // Deep and medium skin, neutral white and black keep their original value.
        for(int color : new int[]{0xff7b5543,0xff9d7864,0xffffffff,0xff000000})
            assertEquals(color,curve.apply(color));
        int before=0xff2ecc30,after=curve.apply(before);
        assertTrue(((after>>8)&255)<204 && ((after>>8)&255)>=194);
        assertTrue(((after>>16)&255)>46 && ((after>>16)&255)<=56);
        assertEquals((after&255)-((after>>16)&255),2,1);
        int last=-1;
        for(int v=0;v<256;v++){
            int result=curve.apply(0xff000000|v*0x010101)&255;
            assertTrue(result>=last && v-result<=7);
            if(v==216)assertTrue(result<v);
            last=result;
        }
    }

    @Test public void nightColorsAndSunsetSilhouettesKeepTheirOwnLight() {
        int[] night=new int[100];
        Arrays.fill(night,0,85,0xff25212b);
        Arrays.fill(night,85,100,0xffffab32);
        assertFalse(new AutoToneCurve(night,false).changes);
        assertEquals(32,Photo.toneKey(0,new Guide.Light(),14,false));
        assertNotEquals(32,Photo.toneKey(2,new Guide.Light(),14,false));
    }

    @Test public void backlitMeteringKeepsSkinAndSurroundingsWithinExposureHeadroom() {
        Guide.Light light=new Guide.Light();
        light.face=.44f;light.sky=.75f;light.mean=.60f;light.clipped=.008f;
        assertEquals(.33f,Portrait.exposure(light,0,0,.33f),.001f);
        light.clipped=.075f;assertEquals(0,Portrait.exposure(light,0,0,.33f),0);
        assertEquals(0,Portrait.exposure(light,0,.33f,.33f),0);
        light.face=.25f;light.sky=.22f;light.mean=.23f;light.clipped=0;
        assertEquals(.33f,Portrait.exposure(light,0,.33f,.33f),.001f);
        assertEquals(-.7f,Portrait.exposure(light,14,0,.33f),0);
    }

    @Test public void steadyDimLightDoesNotForceLargeIsoIncreases() {
        Shutter plan=Shutter.choose(125,33_000_000,640,100_000,1_000_000_000,50,6400,3200,0);
        assertNotNull(plan);
        assertTrue(plan.iso<=900);
        assertNull(Shutter.choose(125,33_000_000,1200,100_000,1_000_000_000,50,6400,3200,0));
    }
}
