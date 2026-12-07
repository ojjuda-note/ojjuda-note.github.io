package kr.framenote.camera;

import java.util.Arrays;
import org.junit.Test;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

public class FireworkSceneTest {
    static final int W=128,H=96;
    private FireworkScene classifier(){
        FireworkScene detector=new FireworkScene();
        float[] weights=new float[513];weights[0]=1f;
        ReflectionHelpers.setField(detector,"weights",weights);
        return detector;
    }
    private float[] embedding(boolean burst){
        float[] v=new float[512];v[0]=burst?1:-1;return v;
    }
    private int[] night(int shift){
        int[] pixels=new int[W*H];Arrays.fill(pixels,0xff0f1320);
        for(int i=0;i<68;i++){
            int x=12+(i*13+shift*5)%103, y=14+(i*17+shift*7)%66;
            for(int dy=0;dy<3;dy++)for(int dx=0;dx<3;dx++)pixels[(y+dy)*W+x+dx]=0xffffbd8a;
        }
        return pixels;
    }
    @Test public void independentBrightChangesAndFreshSceneAreRequired(){
        FireworkScene s=classifier();float[] v=embedding(true);
        assertFalse(s.update(night(0),W,H,1000,v,1000));
        assertFalse(s.update(night(1),W,H,1240,v,1000));
        assertFalse(s.update(night(2),W,H,1240,v,1000));
        assertTrue(s.update(night(2),W,H,1480,v,1000));
        assertTrue(s.update(night(2),W,H,1720,v,1000));
        assertFalse(s.update(night(2),W,H,2750,v,1000));
        assertFalse(s.update(night(3),W,H,5400,v,1000));
        assertFalse(s.update(night(4),W,H,5600,v,5400));
        s.reset();
        assertFalse(s.update(night(5),W,H,5800,v,5400));
    }
    @Test public void staticLightsAnUnmatchedSceneAndGlobalLightChangesAbstain(){
        FireworkScene s=classifier();float[] yes=embedding(true),no=embedding(false);
        int[] same=night(0), white=new int[W*H];Arrays.fill(white,0xffffffff);
        for(int i=0;i<5;i++)assertFalse(s.update(same,W,H,1000+i*220,yes,1000));
        for(int i=0;i<6;i++)assertFalse(s.update(night(i),W,H,2400+i*220,no,2400));
        for(int i=0;i<6;i++)assertFalse(s.update(i%2==0?white:same,W,H,4500+i*220,yes,4500));
    }
    @Test public void anUpdatedNegativeSceneReleasesImmediatelyAndMissingModelIsSafe(){
        FireworkScene s=classifier();float[] yes=embedding(true);
        s.update(night(0),W,H,1000,yes,1000);s.update(night(1),W,H,1250,yes,1000);
        assertTrue(s.update(night(2),W,H,1500,yes,1000));
        assertFalse(s.update(night(3),W,H,1750,embedding(false),1750));
        assertFalse(s.update(night(4),W,H,1900,null,1750));
        assertFalse(new FireworkScene().update(night(4),W,H,1900,yes,1750));
    }
}
