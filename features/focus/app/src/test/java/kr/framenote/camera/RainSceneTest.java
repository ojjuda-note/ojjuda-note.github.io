package kr.framenote.camera;

import java.util.Arrays;
import java.util.Random;
import org.junit.Test;
import static org.junit.Assert.*;

public class RainSceneTest {
    private static final int W=128,H=96;
    private static int[] still(){
        int[] pixels=new int[W*H];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++)
            pixels[y*W+x]=(40+(x/15+y/27)%3*10)*0x10101;
        return pixels;
    }
    private static int[] rain(int seed){
        int[] frame=still();Random random=new Random(seed);
        for(int i=0;i<64;i++){
            int x=random.nextInt(W-4),y=random.nextInt(H-12);
            for(int j=0;j<11;j++) frame[(y+j)*W+x+j/4]=0x9e9e9e;
        }
        return frame;
    }
    @Test public void repeatedChangingStreaksConfirmAndFrozenPreviewClears(){
        RainScene scene=new RainScene();
        assertFalse(scene.update(rain(1),W,H,0));
        assertFalse(scene.update(rain(2),W,H,250));
        int[] last=rain(3);
        assertTrue(scene.update(last,W,H,500));
        assertFalse(scene.update(last,W,H,750));
    }
    @Test public void sceneAndClockResetsRequireFreshEvidence(){
        RainScene scene=new RainScene();
        for(int k=0;k<3;k++)scene.update(rain(k),W,H,250*k);
        assertFalse(scene.update(rain(4),W,H,2600));
        assertFalse(scene.update(rain(5),W,H,2850));
        assertTrue(scene.update(rain(6),W,H,3100));
        scene.reset();
        assertFalse(scene.update(rain(7),W,H,3350));
        assertFalse(scene.update(rain(8),W,H,3600));
        assertTrue(scene.update(rain(9),W,H,3850));
        assertFalse(scene.update(rain(10),W,H,250));
    }
    @Test public void movingFenceSnowAndExposureChangesAbstain(){
        for(int kind=0;kind<3;kind++){
            RainScene scene=new RainScene();
            for(int t=0;t<8;t++){
                int[] frame=still();
                if(kind==0)for(int y=0;y<H;y++)for(int x=t%5;x<W;x+=5)frame[y*W+x]=0xffffff;
                else if(kind==1){
                    Random r=new Random(42+t);
                    for(int i=0;i<400;i++)frame[r.nextInt(frame.length)]=0xffffff;
                }else Arrays.fill(frame,t%2==0?0xffffff:0x404040);
                assertFalse(scene.update(frame,W,H,t*200L));
            }
        }
    }
}
