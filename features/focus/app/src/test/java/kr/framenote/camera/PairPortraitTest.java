package kr.framenote.camera;

import android.graphics.*;
import java.io.*;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PairPortraitTest {
    private Bitmap image,mask;
    private List<GroupSelfie.Face> faces;
    private int calls;

    @Before public void prepare(){
        image=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.GRAY);
        mask=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        fill(24,24,104,230);
        fill(152,24,232,230);
        // The detector orders by score, not x.
        faces=Arrays.asList(new GroupSelfie.Face(new RectF(.70f,.11f,.80f,.23f),.99f),
                new GroupSelfie.Face(new RectF(.20f,.11f,.30f,.23f),.98f));
    }

    @After public void release(){image.recycle();mask.recycle();}

    private void fill(int l,int t,int r,int b){
        Paint paint=new Paint();
        paint.setColor(Color.WHITE);
        new Canvas(mask).drawRect(l,t,r,b,paint);
    }

    private float[][] pose(Bitmap crop){
        calls++;
        assertEquals(128,crop.getWidth());
        float[][] p=new float[17][3];
        p[0]=new float[]{.17f,.50f,.95f};
        for(int i=0;i<2;i++){
            float x=.32f+i*.36f;
            p[5+i]=new float[]{.28f,x,.92f};
            p[7+i]=new float[]{.43f,x,.90f};
            p[9+i]=new float[]{.56f,x,.90f};
            p[11+i]=new float[]{.60f,.40f+i*.20f,.9f};
        }
        return p;
    }

    private Proportions plan(PairPortrait.Joints reader)throws Exception{
        return PairPortrait.plan(image,mask,faces,Proportions.BALANCED,reader);
    }

    private static float shift(Proportions p,float x,float y){
        float[] d=new float[2];p.displacement(x,y,d);
        return (float)Math.hypot(d[0],d[1]);
    }

    @Test public void separatesBothTorsosAndReplaysBothWithoutMovingHandsOrGap()throws Exception{
        Proportions p=plan(this::pose);
        assertNotNull(p);
        assertEquals(2,calls);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        DataOutputStream out=new DataOutputStream(bytes);
        p.write(out);out.writeInt(12345);
        DataInputStream in=new DataInputStream(new ByteArrayInputStream(bytes.toByteArray()));
        Proportions replay=new Proportions(in,true);
        assertTrue(replay.isPair());
        assertEquals(12345,in.readInt());
        for(float cx:new float[]{.25f,.75f}){
            float delta=shift(p,cx+.03f,.38f);
            assertTrue(delta>0);
            assertEquals(delta,shift(replay,cx+.03f,.38f),0);
            assertEquals(0,shift(replay,cx+.09f,.56f),0);
            assertEquals(0,shift(replay,cx-.03f,.17f),0);
            assertEquals(0,shift(replay,cx+.03f,.72f),0);
        }
        assertEquals(0,shift(replay,.50f,.38f),0);
    }

    @Test public void interpolationCannotMoveTheRowAtChinHeight()throws Exception{
        Proportions p=plan(this::pose);
        assertNotNull(p);
        for(int x=0;x<=256;x++)assertEquals(0,shift(p,x/256f,.2296f),0);
    }

    @Test public void thirdFaceNeverStartsPoseInference()throws Exception{
        faces=Arrays.asList(faces.get(0),faces.get(1),
                new GroupSelfie.Face(new RectF(.44f,.10f,.55f,.22f),.95f));
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void truncatedPartnerDoesNotReplayFirstBodyAlone()throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        plan(this::pose).write(new DataOutputStream(bytes));
        byte[] truncated=Arrays.copyOf(bytes.toByteArray(),bytes.size()-1);
        assertThrows(IOException.class,()->new Proportions(new DataInputStream(new ByteArrayInputStream(truncated)),true));
    }

    @Test public void onePixelJoinedHandsBlockBothCrops()throws Exception{
        fill(100,143,156,144);
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void crossingArmsWithoutAContinuousHorizontalBridgeBlockTheSplit()throws Exception{
        fill(100,95,144,103);
        fill(113,110,158,118);
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void wrongNoseOnSecondCropCannotLeaveASinglePersonEdit()throws Exception{
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            if(calls==2)p[0][1]=.72f;
            return p;
        }));
        assertEquals(2,calls);
    }

    @Test public void hiddenWristOrImplausiblyLongArmRejectsThePair()throws Exception{
        assertNull(plan(crop->{float[][] p=pose(crop);p[9][2]=.2f;return p;}));
        assertNull(plan(crop->{float[][] p=pose(crop);p[10][0]=.80f;return p;}));
    }

    @Test public void missingHipCoverageRejectsBothEvenWithAStrongLandmark()throws Exception{
        // A fresh mask excludes the left hip entirely, keeping shoulders and both arms.
        mask.eraseColor(Color.TRANSPARENT);
        fill(24,24,104,149);fill(152,24,232,230);
        assertNull(plan(this::pose));
    }
}
