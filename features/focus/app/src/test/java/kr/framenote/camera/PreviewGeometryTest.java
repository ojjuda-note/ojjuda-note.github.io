package kr.framenote.camera;

import android.graphics.Matrix;
import android.util.Size;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PreviewGeometryTest {
    @Test public void aRoundSubjectStaysRoundOnInnerAndOuterDisplaysAtEveryQuarterTurn(){
        for(Size stream:new Size[]{new Size(1280,960),new Size(1920,1080)}){
            for(Size window:new Size[]{new Size(420,830),new Size(790,610),new Size(610,610)}){
                for(int sensor:new int[]{0,90,180,270})for(int display:new int[]{0,90,180,270}){
                    int w=window.getWidth(),h=window.getHeight();
                    float cameraW=sensor%180==0?stream.getWidth():stream.getHeight();
                    float cameraH=sensor%180==0?stream.getHeight():stream.getWidth();
                    Matrix m=Lens.previewTransform(w,h,stream,sensor,display);
                    float[] probes={w*.5f,h*.5f,w*.5f+64*w/cameraW,h*.5f,w*.5f,h*.5f+64*h/cameraH};
                    m.mapPoints(probes);
                    assertEquals(w*.5f,probes[0],.01f);assertEquals(h*.5f,probes[1],.01f);
                    double dx=probes[2]-probes[0],dy=probes[3]-probes[1],ex=probes[4]-probes[0],ey=probes[5]-probes[1];
                    assertEquals(Math.hypot(dx,dy),Math.hypot(ex,ey),.01);
                    assertEquals(0,dx*ex+dy*ey,.1);
                }
            }
        }
    }
}
