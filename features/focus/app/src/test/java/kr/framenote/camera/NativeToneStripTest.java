package kr.framenote.camera;

import android.graphics.Bitmap;
import java.io.*;
import java.util.Random;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NativeToneStripTest {
    private static AutoToneCurve curve(boolean mix)throws IOException{
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        DataOutputStream out=new DataOutputStream(data);
        for(int i=0;i<256;i++){
            out.writeByte(i<128?7:-4);
            // A recovered older curve need not have its greatest mix at level 255.
            out.writeByte(mix&&i>8&&i<160?18:0);
        }
        return new AutoToneCurve(new DataInputStream(new ByteArrayInputStream(data.toByteArray())));
    }
    private static int corrected(int color,boolean mix){
        int r=(color>>>16)&255,g=(color>>>8)&255,b=color&255;
        int y=(54*r+183*g+19*b+128)>>8;
        int spread=Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b));
        if(mix&&spread>8&&spread<160){
            r+=((y-r)*18+128)>>8;g+=((y-g)*18+128)>>8;b+=((y-b)*18+128)>>8;
        }
        int delta=y<128?7:-4;
        int room=delta>0?255-Math.max(r,Math.max(g,b)):Math.min(r,Math.min(g,b));
        if(room<32)delta=Integer.signum(delta)*((Math.abs(delta)*room+16)>>5);
        return (color&0xff000000)|((r+delta)<<16)|((g+delta)<<8)|(b+delta);
    }
    @Test public void allTonePathsAndPartialLastStripMatchScalarReference()throws Exception{
        int w=257,h=23;int[] source=new int[w*h],actual=new int[w*h];
        Random random=new Random(3051);
        for(int i=0;i<source.length;i++)source[i]=random.nextInt()|0xff000000;
        float[] separate={1.08f,0,0,0,-8, 0,-.8f,0,0,200, 0,0,.95f,0,4, 0,0,0,1,0};
        float[] cross=separate.clone();cross[1]=.11f;cross[7]=-.14f;
        for(float[] m:new float[][]{null,separate,cross})for(boolean hasMix:new boolean[]{false,true}){
            AutoToneCurve curve=curve(hasMix);
            Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            try{
                b.setPixels(source,0,w,0,0,w,h);NativePhoto.applyTone(b,m,curve);b.getPixels(actual,0,w,0,0,w,h);
                for(int i=0;i<actual.length;i++)assertEquals(corrected(Photo.tonePixel(source[i],m,null),hasMix),actual[i]);
            }finally{b.recycle();}
        }
    }

    @Test public void identityStripReportsNoChangesAndRespectsLength(){
        AutoToneCurve curve=new AutoToneCurve(new int[]{0xff000000,0xff333333});
        int[] pixels={0xff000000,0xff222222,0x7f23d0d0};int[] before=pixels.clone();
        assertFalse(curve.applyStrip(pixels,2));assertArrayEquals(before,pixels);
    }
}
