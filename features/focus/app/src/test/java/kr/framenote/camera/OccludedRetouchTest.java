package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.io.*;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class OccludedRetouchTest {
    private static Guide.Pose hide(int... joints){
        float[][] points=ProportionsTest.pose().p;
        for(int joint:joints)points[joint]=new float[]{0,0,0};
        return new Guide.Pose(points);
    }
    @Test public void measuredJointsRemainExactWhenOneOrTwoHiddenAnchorsCanBeEstimated(){
        for(int[] hidden:new int[][]{{5},{6},{11},{12},{13},{14},{11,12}}){
            Guide.Pose source=hide(hidden);PoseCompletion done=PoseCompletion.estimate(source,.75f);
            assertNotNull(Arrays.toString(hidden),done);int bits=0;for(int joint:hidden)bits|=1<<joint;
            assertEquals(bits,done.inferred);assertTrue(done.confidence>0&&done.confidence<1);
            for(int j=0;j<17;j++){
                if((bits&(1<<j))==0)assertArrayEquals(source.p[j],done.pose.p[j],0f);
                else {
                    assertEquals(0,source.p[j][2],0);assertTrue(done.pose.p[j][2]>0);
                    assertTrue(done.pose.p[j][0]>0&&done.pose.p[j][0]<1&&done.pose.p[j][1]>0&&done.pose.p[j][1]<1);
                }
            }
        }
        assertNull(PoseCompletion.estimate(ProportionsTest.pose(),.75f));
        assertNull(PoseCompletion.estimate(new Guide.Pose(new float[17][3]),.75f));
        assertNull(PoseCompletion.estimate(hide(5),0));
        Guide.Pose offscreen=hide(5);offscreen.p[6][1]=.02f;
        assertNull(PoseCompletion.estimate(offscreen,.75f));
    }
    @Test public void straightOccluderCrossingAMeasuredShoulderPinsOnlyThatSide() throws Exception{
        int w=512,h=600;
        float[][] points=new float[17][3];
        points[0]=new float[]{.27f,.50f,.92f};
        points[5]=new float[]{.57f,.75f,.76f};
        points[6]=new float[]{.57f,.25f,.81f};
        Guide.Pose p=new Guide.Pose(points);
        Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);image.eraseColor(Color.rgb(39,44,49));
        Bitmap mask=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);mask.eraseColor(Color.WHITE);
        java.util.List<GroupSelfie.Face> faces=java.util.Collections.singletonList(new GroupSelfie.Face(
                new android.graphics.RectF(.36f,.13f,.64f,.42f),.97f));
        Proportions clear=Proportions.partialTorsoPlan(image,p,faces,mask,Proportions.BALANCED);
        assertNotNull(clear);float[] delta=new float[2];
        clear.displacement(.75f,.58f,delta);assertTrue(Math.abs(delta[0])>.0001f);

        android.graphics.Paint paint=new android.graphics.Paint();paint.setColor(Color.rgb(191,182,167));
        new android.graphics.Canvas(image).drawRect(.75f*w,.39f*h,w,.82f*h,paint);
        Bitmap original=image.copy(Bitmap.Config.ARGB_8888,false);
        Proportions guarded=Proportions.partialTorsoPlan(image,p,faces,mask,Proportions.BALANCED);
        assertNotNull(guarded);
        guarded.displacement(.75f,.58f,delta);assertEquals(0,delta[0],0);
        guarded.displacement(.25f,.58f,delta);assertTrue(Math.abs(delta[0])>.0001f);
        guarded.apply(image);
        for(int y=(int)(.39f*h);y<.82f*h;y++)for(int x=(int)(.75f*w)-2;x<w;x++)
            assertEquals(original.getPixel(x,y),image.getPixel(x,y));
        mask.recycle();image.recycle();original.recycle();
    }

    @Test public void occluderPixelsStayFixedInNativeRenderAndAfterReopeningSavedPlan() throws Exception{
        int w=600,h=900;Guide.Pose source=hide(11);PoseCompletion done=PoseCompletion.estimate(source,(float)w/h);
        assertNotNull(done);float[] joint=done.pose.p[11];int cx=Math.round(w*joint[1]),cy=Math.round(h*joint[0]);
        int[] pixels=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int stripe=(x/4+y/4)%2==0?151:107;
            pixels[y*w+x]=Math.abs(x-cx)<15&&Math.abs(y-cy)<13?Color.rgb(stripe,25,190):Color.rgb(stripe,139,114);
        }
        Bitmap original=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888),mask=ProportionsTest.matte();
        Proportions guarded=Proportions.plan(original,done.pose,ProportionsTest.faces(),mask);
        assertNotNull(guarded);guarded.style(Proportions.CURVE,1).protectInferred(done,(float)w/h);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(DataOutputStream dest=new DataOutputStream(bytes)){guarded.write(dest);}
        Proportions restored=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        for(Proportions plan:new Proportions[]{guarded,restored}){
            float[] shift=new float[2];plan.displacement(joint[1],joint[0],shift);assertArrayEquals(new float[2],shift,0f);
            Bitmap out=original.copy(Bitmap.Config.ARGB_8888,true);assertTrue(plan.apply(out));
            for(int y=cy-12;y<=cy+12;y++)for(int x=cx-14;x<=cx+14;x++)assertEquals(pixels[y*w+x],out.getPixel(x,y));
            assertEquals(original.getPixel(12,45),out.getPixel(12,45));out.recycle();
        }
        int[] sourceAfter=new int[w*h];original.getPixels(sourceAfter,0,w,0,0,w,h);assertArrayEquals(pixels,sourceAfter);
        original.recycle();mask.recycle();
    }
}
