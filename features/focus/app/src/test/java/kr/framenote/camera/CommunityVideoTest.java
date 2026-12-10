package kr.framenote.camera;

import java.nio.ByteBuffer;
import java.util.Collections;
import org.junit.Test;
import static org.junit.Assert.*;

public class CommunityVideoTest {
    private static final long FRAME=31_250_000L;
    private static final ByteBuffer MID=patch(122,128,134);
    private static ByteBuffer patch(int r,int g,int b){
        return ByteBuffer.wrap(new byte[]{(byte)r,(byte)g,(byte)b,(byte)255});
    }
    private static ReferenceLook recipe(int kind,float light,float warm,float saturation){
        return new ReferenceLook(new ReferenceLook.Stats(light,.5f,warm,0,saturation),kind,.5f,.5f,.25f);
    }
    private static void frames(VideoColor color,ByteBuffer image,int first,int last){
        for(int f=first;f<=last;f++){
            if(f%8==0)color.measure(image,1);
            color.advance(1+f*FRAME);
        }
    }
    private static float distance(float[] a,float[] b){
        return Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])+Math.abs(a[4]-b[4]);
    }

    @Test public void enablingAndDisablingTheMatchedLookNeverCutsToTheNewGrade() {
        VideoColor current=new VideoColor(),control=new VideoColor();
        frames(current,MID,0,95);frames(control,MID,0,95);
        float[] initial=current.current.clone();
        current.setCommunityRecipes(Collections.singletonList(recipe(ReferenceLook.COLOR,.5f,.25f,.375f)));
        assertArrayEquals(initial,current.current,0);
        for(int f=96;f<=287;f++){
            float[] before=current.current.clone();
            frames(current,MID,f,f);frames(control,MID,f,f);
            if(f<104)assertArrayEquals("one meter reading cannot change the look",control.current,current.current,1e-6f);
            for(int i=0;i<5;i++)assertTrue("abrupt channel "+i,Math.abs(current.current[i]-before[i])<.003f);
            assertEquals(control.current[2],current.current[2],0);
            assertEquals(control.current[3],current.current[3],0);
        }
        assertTrue("matched aggregate should change colour",distance(current.current,control.current)>.001f);
        float[] matched=current.current.clone();
        current.setCommunityRecipes(Collections.emptyList());
        assertArrayEquals(matched,current.current,0);
        for(int f=288;f<=511;f++){
            float[] before=current.current.clone();
            frames(current,MID,f,f);frames(control,MID,f,f);
            for(int i=0;i<5;i++)assertTrue(Math.abs(current.current[i]-before[i])<.003f);
        }
        assertArrayEquals("normal auto colour restored",control.current,current.current,.0002f);
    }

    @Test public void portraitAndDifferentLightRecipesDoNotAffectVideo(){
        for(ReferenceLook other : new ReferenceLook[]{recipe(ReferenceLook.PORTRAIT,.5f,.25f,.375f),
                recipe(ReferenceLook.COLOR,0,.25f,.375f)}){
            VideoColor actual=new VideoColor(),control=new VideoColor();
            actual.setCommunityRecipes(Collections.singletonList(other));
            frames(actual,MID,0,159);frames(control,MID,0,159);
            assertArrayEquals(control.current,actual.current,1e-6f);
        }
    }

    @Test public void extremesAndStrongStageLightingRetainTheNormalAutomaticGrade(){
        for(ByteBuffer image:new ByteBuffer[]{patch(3,3,3),patch(250,250,250),patch(30,90,235)}){
            VideoColor actual=new VideoColor(),control=new VideoColor();
            float light=((image.get(0)&255)*.213f+(image.get(1)&255)*.715f+(image.get(2)&255)*.072f)/255f;
            actual.setCommunityRecipes(Collections.singletonList(recipe(ReferenceLook.COLOR,light,.25f,.375f)));
            frames(actual,image,0,159);frames(control,image,0,159);
            assertArrayEquals(control.current,actual.current,.0001f);
        }
    }
}
