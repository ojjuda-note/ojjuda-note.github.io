package kr.framenote.camera;

import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class PortraitFinishGuardTest {
    private static final int W=11, H=72, SKIN=0xffac8575;

    private static int[] run(int[] source, byte[] shifts, int strip) {
        int[] result=source.clone();
        for (int y=3; y<H-3; y+=strip) {
            int rows=Math.min(strip,H-3-y), offset=y*W;
            byte[] area=Arrays.copyOfRange(shifts,offset-3*W,offset+(rows+3)*W);
            int[] output=Arrays.copyOfRange(source,offset,offset+rows*W);
            PortraitFinishGuard.apply(source,offset,area,new byte[W*(rows+4)],W,rows,output);
            System.arraycopy(output,0,result,offset,rows*W);
        }
        return result;
    }

    @Test public void faintSkinStructureSurvivesAnOpposingCorrectionAndSmoothLiftKeepsItsStrength() {
        int[] original=new int[W*H]; Arrays.fill(original,SKIN);
        byte[] shifts=new byte[original.length];
        int crease=34*W+5;
        original[crease]-=0x010101;
        shifts[crease]=3;
        for (int y=8; y<18; y++) for (int x=2; x<9; x++) shifts[y*W+x]=3;
        int[] rendered=run(original,shifts,32);
        assertEquals(original[crease],rendered[crease]);
        assertEquals(SKIN+3*0x010101,rendered[12*W+5]);
        assertEquals(SKIN+0x010101,rendered[8*W+2]);
        assertEquals(SKIN,rendered[7*W+2]);
        assertEquals(SKIN-0x010101,original[crease]);
    }

    @Test public void equalPixelsOnACheekHighlightStayTogetherAcrossAStripBoundary() {
        int[] source=new int[W*H]; Arrays.fill(source,SKIN-2*0x010101);
        byte[] shifts=new byte[source.length];
        int first=34*W+4, second=first+W;
        source[first]=source[second]=SKIN;
        shifts[first]=3;
        int[] output=run(source,shifts,32);
        assertEquals(SKIN,output[first]);
        assertEquals(SKIN,output[second]);
    }

    @Test public void diagonalCreaseKeepsItsOriginalContrastInEitherDirection() {
        for (int sign : new int[]{-1,1}) {
            // The axial neighbors are all far enough in tone to allow the requested correction.
            // Only the diagonal pair provides evidence of this low-contrast edge.
            int[] original=new int[W*H]; Arrays.fill(original,SKIN-sign*25*0x010101);
            byte[] shifts=new byte[original.length];
            int tip=34*W+5, adjacent=tip+W-1;
            original[tip]=SKIN; original[adjacent]=SKIN+sign*0x010101;
            shifts[tip]=(byte)(sign*3);
            int[] result=run(original,shifts,32);
            assertEquals(original[tip],result[tip]);
            assertEquals(original[adjacent],result[adjacent]);
            assertArrayEquals(result,run(original,shifts,1));
        }
    }

    @Test public void textureCheckIsIndependentOfStripAndRetainsHueAndAlpha() {
        int[] original=new int[W*H]; byte[] shifts=new byte[original.length];
        for (int i=0;i<original.length;i++) {
            original[i]=SKIN+((i*23%19)-9)*0x010101;
            shifts[i]=(byte)(i*17%7-3);
        }
        int[] result=run(original,shifts,32);
        assertArrayEquals(result,run(original,shifts,1));
        assertArrayEquals(result,run(original,shifts,69));
        for (int i=0;i<result.length;i++) {
            int delta=(result[i]&255)-(original[i]&255);
            assertEquals(original[i]+delta*0x010101,result[i]);
            assertTrue(Math.abs(delta)<=Math.abs(shifts[i]));
            assertTrue(delta*shifts[i]>=0);
        }
    }
}
