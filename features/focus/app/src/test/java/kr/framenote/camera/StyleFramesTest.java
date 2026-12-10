package kr.framenote.camera;
import android.graphics.*;
import java.io.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StyleFramesTest {
    @Test public void keepsSaturatedDecorAndRespondsToLostHighlights()throws Exception{
        StyleFrames frames=new StyleFrames();
        try(DataInputStream in=new DataInputStream(RuntimeEnvironment.getApplication().getAssets().open("reference_frames.bin"))){
            for(float[] row:frames.rows)for(int i=0;i<row.length;i++)row[i]=Float.intBitsToFloat(Integer.reverseBytes(in.readInt()));
            assertEquals(-1,in.read());
        }
        float[] red=frames.rows[5],m=java.util.Arrays.copyOfRange(red,3,13);
        assertTrue(Float.isNaN(StyleFrames.exposure(red,m)));
        m[9]=.087f;assertTrue(StyleFrames.exposure(red,m)<0);
        m[9]=0;m[1]-=.16f;m[2]-=.16f;assertTrue(StyleFrames.exposure(red,m)>0);
        StyleFrames.Grade g=StyleFrames.Grade.fit(red,m,new RectF(.3f,.2f,.7f,.8f));
        assertTrue(g.mid>0);assertEquals(0,g.tone()[0]);assertEquals(0,g.tone()[255]);
        assertEquals(0,g.background(.5f,.5f),.0001);assertEquals(1,g.background(.1f,.5f),.0001);
    }
}
