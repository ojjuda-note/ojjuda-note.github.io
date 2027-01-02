package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;

public class PortraitToneTest {
    private static int[] studioChart(int dark,int white,int warm){
        int[] scene=new int[100];
        java.util.Arrays.fill(scene,0x939393);
        java.util.Arrays.fill(scene,0,dark,0x101010);
        java.util.Arrays.fill(scene,dark,dark+white,0xededed);
        java.util.Arrays.fill(scene,dark+white,dark+white+warm,0xb68972);
        return scene;
    }

    @Test public void blackClothAndBrightBackdropDoNotDiluteTheSameMidtonePalette(){
        // One warm swatch in ten midtones, with increasing black and white margins.
        for(int edge:new int[]{20,25,30}){
            int[] scene=studioChart(edge,edge,10-edge/5);
            assertSame("margin "+edge,PortraitTone.SUNLIGHT,PortraitTone.measure(scene,10,10));
        }
    }

    // Keep warm midtones and a sunlit patch fixed while varying either extreme.
    private static int[] backlitChart(int dark,int bright,int warm){
        int[] scene=studioChart(dark,bright,warm);
        java.util.Arrays.fill(scene,80,100,0xdfdfdf);
        return scene;
    }

    @Test public void smallChangesInBrightBackdropOrDarkFabricKeepTheSameGrade(){
        for(int edge:new int[]{9,10,11}){
            assertSame(PortraitTone.SUNLIGHT,PortraitTone.measure(backlitChart(37,edge,5),10,10));
            assertSame(PortraitTone.SUNLIGHT,PortraitTone.measure(backlitChart(edge,37,5),10,10));
        }
    }

    @Test public void oneMeterCellCrossingTheBrightCutoffKeepsThePortraitCurve(){
        int[] cells=new int[64*64];
        java.util.Arrays.fill(cells,0x989898);
        java.util.Arrays.fill(cells,0,1500,0x121212);
        java.util.Arrays.fill(cells,1500,1700,0xb68972);
        java.util.Arrays.fill(cells,1700,2109,0xeaeaea);
        java.util.Arrays.fill(cells,2109,2500,0xe0e0e0);
        PortraitTone first=PortraitTone.measure(cells,64,64);
        assertSame(PortraitTone.SUNLIGHT,first);
        AutoToneCurve before=new AutoToneCurve(cells,true,first);
        cells[2109]=0xe1e1e1; // 409 to 410 bright cells, same skin and exposure.
        PortraitTone next=PortraitTone.measure(cells,64,64);
        assertSame(first,next);
        assertArrayEquals(before.delta,new AutoToneCurve(cells,true,next).delta);
    }

    @Test public void sparseHighlightsAndIsolatedWarmDetailsRemainInsufficient(){
        assertNull(PortraitTone.measure(backlitChart(37,5,6),10,10));
        assertNull(PortraitTone.measure(backlitChart(5,37,6),10,10));
        assertNull(PortraitTone.measure(backlitChart(37,9,3),10,10));
        assertNull(PortraitTone.measure(backlitChart(9,37,3),10,10));
    }

    @Test public void extremeTonesAloneCannotActivateAStudioGrade(){
        for(int[] chart:new int[][]{studioChart(40,40,0),studioChart(40,40,2),
                studioChart(40,0,5),studioChart(0,40,5)})
            assertNull(PortraitTone.measure(chart,10,10));
        int[] clipped=studioChart(25,25,5);
        java.util.Arrays.fill(clipped,25,35,0xffffff);
        assertNull(PortraitTone.measure(clipped,10,10));
        int[] vivid=studioChart(25,25,5);
        java.util.Arrays.fill(vivid,60,85,0xff0000);
        assertNull(PortraitTone.measure(vivid,10,10));
    }

    private static PortraitTone measure(int... bands) {
        int[] pixels=new int[32*32];
        for(int i=0;i<pixels.length;i++)pixels[i]=bands[i%bands.length];
        return PortraitTone.measure(pixels,32,32);
    }

    @Test public void bothPhasesOfAFinePatternContributeToStillPortraitGrade(){
        for(int phase=0;phase<2;phase++){
            int[] scene=new int[64*64];
            for(int y=0;y<64;y++)for(int x=0;x<64;x++){
                scene[y*64+x]=(x+phase)%2==0?0x96765e:(y%4<2?0x393531:0x7c7e7e);
            }
            assertSame(PortraitTone.EVENING,PortraitTone.measure(scene,64,64));
        }
    }

    @Test public void previewRoundingPreservesGradeAcrossBothReflections(){
        int width=130,height=97;
        int[] scene=new int[width*height];
        for(int flip=0;flip<4;flip++){
            for(int y=0;y<height;y++)for(int x=0;x<width;x++){
                int u=(flip&1)==0?x:width-1-x, v=(flip&2)==0?y:height-1-y;
                scene[y*width+x]=u%4==2?0x96765e:(v<24?0x393531:0x7c7e7e);
            }
            // Exactly one quarter of the samples are brown. STREET requires less.
            assertSame(PortraitTone.EVENING,PortraitTone.measure(scene,width,height));
        }
    }

    @Test public void selectsLightFromTheDistributionOfNeutralAndEarthTones() {
        int dark=0x393531, grey=0x7c7e7e, brown=0x96765e, cream=0xcbbea9;
        assertSame(PortraitTone.SUNLIGHT,measure(dark,grey,brown,cream));
        assertSame(PortraitTone.WINDOW,measure(dark,dark,brown,0x77624e,grey));
        assertSame(PortraitTone.STREET,measure(dark,grey,0x969797,0x848587,brown));
        assertSame(PortraitTone.EVENING,measure(dark,brown,brown,grey,0x9e978c));
    }

    @Test public void warmInteriorCanHaveLittleNeutralFabricWhileSolidBrownStaysUnchanged() {
        int[] scene=new int[32*32];
        for(int i=0;i<scene.length;i++)scene[i]=i%2==0?0x524437:0xb19c85;
        java.util.Arrays.fill(scene,0,52,0x888888);
        assertNull(PortraitTone.measure(scene,32,32));
        java.util.Arrays.fill(scene,52,112,0x888888);
        assertSame(PortraitTone.WINDOW,PortraitTone.measure(scene,32,32));
        assertEquals(0,PortraitTone.referenceFill(0),0);
        assertEquals(0,PortraitTone.referenceFill(248),0);
        assertEquals(0,PortraitTone.referenceFill(255),0);
        assertTrue(PortraitTone.referenceFill(112)>0);
    }

    @Test public void excludesFlatMonochromeDarkVividAndClippedScenes() {
        assertNull(measure(0x968069,0x97918d));
        assertNull(measure(0x313131,0xa8a8a8));
        assertNull(measure(0x0e0c09,0x151618,0x46382d));
        assertNull(measure(0x323333,0x95735c,0xed00a4,0x23d640));
        assertNull(measure(0x514d48,0x98745c,0xffffff,0x858585));
    }

    @Test public void preservesWhiteDetailAndTheLuminanceOrderOfSkinAndBrownFabric() {
        for(PortraitTone tone:PortraitTone.values()){
            int[] previous={-1,-1,-1};
            for(int value=0;value<=255;value++){
                for(int c=0;c<3;c++){
                    int out=channel(tone,c,value,value,value);
                    assertTrue(out>=previous[c] && out<=255);
                    previous[c]=out;
                }
            }
            assertTrue(previous[0]-previous[2]<=6);
            assertTrue(channel(tone,2,248,248,248)<previous[2]);
            for(int c=0;c<3;c++)
                assertTrue(channel(tone,c,186,151,128)>channel(tone,c,95,77,64)+45);
            assertTrue(channel(tone,0,118,118,118)>=channel(tone,2,118,118,118));
        }
    }

    @Test public void portraitCurveKeepsTheEveningDimmerAndTheBackgroundLessVivid() throws Exception {
        int[] pixels=new int[256];
        for(int i=0;i<pixels.length;i++){
            int v=48+i/2;
            pixels[i]=0xff000000 | v<<16 | (v+18)<<8 | (v+42);
        }
        AutoToneCurve standard=new AutoToneCurve(pixels);
        AutoToneCurve evening=new AutoToneCurve(pixels,true,PortraitTone.EVENING);
        int sample=0xff607890, a=standard.apply(sample), b=evening.apply(sample);
        assertTrue(((b>>8)&255)<((a>>8)&255));
        assertTrue((b&255)-((b>>16)&255)<(a&255)-((a>>16)&255));
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        evening.write(new java.io.DataOutputStream(bytes),1);
        AutoToneCurve restored=new AutoToneCurve(new java.io.DataInputStream(
                new java.io.ByteArrayInputStream(bytes.toByteArray())));
        for(int pixel:pixels)assertEquals(evening.apply(pixel),restored.apply(pixel));
    }

    private static int channel(PortraitTone tone,int channel,int r,int g,int b){
        float[] m=tone.matrix;
        int row=channel*5;
        return Math.round(m[row]*r+m[row+1]*g+m[row+2]*b+m[row+4]);
    }
}
