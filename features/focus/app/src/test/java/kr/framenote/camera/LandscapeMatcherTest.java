package kr.framenote.camera;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import org.junit.Test;
import static org.junit.Assert.*;

public class LandscapeMatcherTest {
    private static final int W=64;
    private static int[] scene(boolean mirrored) {
        int[] pixels=new int[W*W];
        for(int y=0;y<W;y++)for(int x=0;x<W;x++){
            int v=(x<y/2||y>52)?165:38+x;
            pixels[y*W+(mirrored?W-1-x:x)]=0xff000000|v<<16|(v+11)<<8|v/2;
        }
        return pixels;
    }

    private static LandscapeMatcher model(float competingSimilarity) throws Exception {
        float[] feature=LandscapeFeatures.describe(scene(false),W,W);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(bytes)){
            for(int n:new int[]{LandscapeMatcher.MAGIC,72,4,feature.length,512})out.writeInt(n);
            for(int i=0;i<72;i++)for(int sample=0;sample<4;sample++)
                for(float f:feature)out.writeFloat(i==0||i==16?f:2);
            for(int i=0;i<72;i++)for(int k=0;k<512;k++)
                out.writeFloat(k==0?(i==0?.92f:i==16?competingSimilarity:0):0);
        }
        return LandscapeMatcher.read(new ByteArrayInputStream(bytes.toByteArray()));
    }
    private static float[] embedding(){float[] v=new float[512];v[0]=1;return v;}

    @Test public void recoveryChecksRunnerUpEvenBelowRequiredWinningSimilarity()throws Exception {
        LandscapeMatcher m=model(.86f);
        LandscapeMatcher.Frame frame=m.prepare(scene(false),W,W,embedding());
        assertEquals(0,frame.choose(false,false));
        assertEquals(-1,frame.strongMatch()); // A different guide is within the recovery margin.
        assertFalse(m.mirrored());
        assertEquals(0,frame.choose(false,false));
    }
    @Test public void reusingClassDistancesPreservesMirrorAndNewFramesGetFreshScores()throws Exception {
        LandscapeMatcher m=model(.40f);
        int[] pixels=scene(true);
        LandscapeMatcher.Frame frame=m.prepare(pixels,W,W,embedding());
        assertEquals(0,frame.choose(false,false));assertTrue(m.mirrored());
        assertEquals(0,frame.strongMatch());assertTrue(m.mirrored());
        System.arraycopy(scene(false),0,pixels,0,pixels.length);
        LandscapeMatcher.Frame next=m.prepare(pixels,W,W,embedding());
        assertEquals(0,next.strongMatch());assertFalse(m.mirrored());
        assertEquals(-1,next.choose(false,true));
        assertEquals(-1,m.prepare(pixels,W,W,null).strongMatch());
    }
}
