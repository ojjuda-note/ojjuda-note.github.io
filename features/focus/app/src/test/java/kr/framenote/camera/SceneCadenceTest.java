package kr.framenote.camera;

import java.util.Random;
import org.junit.Test;
import static org.junit.Assert.*;

public class SceneCadenceTest {
    private static final int W=24,H=32;

    private static int[] image(int seed){
        Random random=new Random(seed);
        int[] pixels=new int[W*H];
        for(int i=0;i<pixels.length;i++){
            int v=20+random.nextInt(85);
            pixels[i]=0xff000000|(v+10)<<16|v<<8|v+20;
        }
        return pixels;
    }
    private static int[] adjust(int[] pixels,float gain,int offset){
        int[] copy=pixels.clone();
        for(int i=0;i<copy.length;i++){
            int packed=0xff000000;
            for(int shift=0;shift<=16;shift+=8){
                int channel=(pixels[i]>>>shift)&255;
                packed|=Math.min(255,Math.round(channel*gain)+offset)<<shift;
            }
            copy[i]=packed;
        }
        return copy;
    }
    @Test public void exposureChangeReusesPoseWhileShutterWaitsForStability(){
        for(int seed=0;seed<64;seed++){
            SceneCadence c=new SceneCadence();
            int[] scene=image(seed);
            c.observe(scene,W,H);c.didPose(100);c.didScene(100);
            c.observe(adjust(scene,1.25f,18),W,H);
            assertTrue(c.changed);
            assertTrue(c.exposureOnly);
            assertFalse(c.cut);
            assertFalse(c.needPose(350,false,true,false));
            assertTrue(c.needPose(350,true,true,false));
            assertTrue(c.needPose(900,false,true,false));
        }
    }
    @Test public void aStaticBrightWindowCanClipAndRecoverWithoutLosingThePose(){
        int[] scene=image(7);
        for(int p=0;p<scene.length;p+=3)scene[p]=0xffe8effa;
        int[] brighter=adjust(scene,1.20f,25);
        SceneCadence c=new SceneCadence();
        c.observe(scene,W,H);c.didPose(100);
        c.observe(brighter,W,H);assertTrue(c.exposureOnly);assertFalse(c.cut);
        c.observe(scene,W,H);assertTrue(c.exposureOnly);assertFalse(c.cut);
        assertFalse(c.needPose(310,false,true,false));
    }
    @Test public void differentSceneRequestsFreshRecognitionAfterDebounce(){
        SceneCadence c=new SceneCadence();
        c.observe(image(0),W,H);c.didPose(100);c.didScene(100);
        int[] next=adjust(image(2),1.3f,30);c.observe(next,W,H);
        assertTrue(c.cut);assertTrue(c.needPose(260,false,false,false));
        assertFalse(c.needScene(260,false,false,false));
        c.observe(next,W,H);
        assertFalse(c.cut);assertTrue(c.needScene(550,false,false,false));
        c.didScene(550);
        assertFalse(c.needScene(560,false,false,false));
    }
    @Test public void movingSubjectDuringExposureChangeStillRunsPose(){
        int[] scene=image(11),next=adjust(scene,1,30);
        for(int i=195;i<210;i++)next[i]=0xff084ab0;
        SceneCadence c=new SceneCadence();c.observe(scene,W,H);c.didPose(100);
        c.observe(next,W,H);
        assertFalse(c.exposureOnly);assertTrue(c.needPose(135,false,true,false));
    }
    @Test public void blankCoverAndColorChangesCannotMasqueradeAsStableTexture(){
        int[] scene=image(2),blank=new int[W*H];
        java.util.Arrays.fill(blank,0xffeeeeee);
        SceneCadence c=new SceneCadence();c.observe(scene,W,H);c.observe(blank,W,H);
        assertTrue(c.cut);assertFalse(c.exposureOnly);
        c.observe(scene,W,H);
        int[] colored=adjust(scene,1,35);
        for(int i=0;i<colored.length;i++)colored[i]^=0x66;
        c.observe(colored,W,H);assertFalse(c.exposureOnly);
        c.reset();c.observe(scene,W,H);assertTrue(c.cut);assertTrue(c.needScene(8,false,false,true));
    }
}
