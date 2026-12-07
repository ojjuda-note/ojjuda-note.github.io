package kr.framenote.camera;

import static org.junit.Assert.*;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DetailedRetouchTest {
    private static final int W=256,H=320;
    private static Bitmap grid(){
        int[] paint=new int[W*H];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int d=50+((x/4+y/5)%3)*34;
            paint[y*W+x]=Color.rgb(d+50,d+12,d);
        }
        return Bitmap.createBitmap(paint,W,H,Bitmap.Config.ARGB_8888);
    }
    private static int[] pixels(Bitmap b){
        int[] a=new int[b.getWidth()*b.getHeight()];
        b.getPixels(a,0,b.getWidth(),0,0,b.getWidth(),b.getHeight());
        return a;
    }
    private static int index(String key){return Arrays.asList(DetailedRetouch.KEYS).indexOf(key);}
    private static int[] value(int control,int amount){
        int[] a=new int[DetailedRetouch.KEYS.length];a[control]=amount;return a;
    }
    @Test public void everySliderChangesRenderedPixelsInBothDirectionsAndKeepsSource(){
        Bitmap original=grid();
        int[] before=pixels(original);
        DetailedRetouch.Target blank=DetailedRetouch.Target.empty(W/(float)H);
        assertEquals(26,DetailedRetouch.KEYS.length);
        for(int i=0;i<DetailedRetouch.KEYS.length;i++){
            String label=DetailedRetouch.KEYS[i];
            DetailedRetouch.Target target=blank.at(i,.48f,.49f,.18f);
            assertNull(blank.anchor(i));
            assertSame(original,DetailedRetouch.render(original,blank,value(i,70)));
            Bitmap up=DetailedRetouch.render(original,target,value(i,90));
            Bitmap down=DetailedRetouch.render(original,target,value(i,-90));
            assertNotSame(label,original,up);
            assertEquals(W,up.getWidth());assertEquals(H,up.getHeight());
            int[] plus=pixels(up),minus=pixels(down);
            int changed=0,opposite=0;
            for(int p=0;p<plus.length;p++){
                if(plus[p]!=before[p])changed++;
                if(plus[p]!=minus[p])opposite++;
                if(p%W<16||p%W>W-17)assertEquals(label,before[p],plus[p]);
            }
            assertTrue(label+" changes "+changed,changed>70);
            assertTrue(label+" signed "+opposite,opposite>70);
            up.recycle();down.recycle();
        }
        assertArrayEquals(before,pixels(original));original.recycle();
    }
    @Test public void automaticDetailsStayOnTheMeasuredFaceWhenOneEyeBelongsToTheNextFace(){
        NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(new RectF(20,20,120,160),null,
                new PointF[]{new PointF(55,74)},new PointF[]{new PointF(173,76)},
                null,null,null,null,0,0,0);
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(240,180,Collections.singletonList(face));
        DetailedRetouch.Target target=DetailedRetouch.Target.from(plan,null);
        assertEquals(55/240f,target.anchor(index("eye_size")).x,.0001f);
        assertNull(target.anchor(index("eye_spacing")));
        assertEquals(55/240f,target.anchor(DetailControl.UNDER_EYE_LIGHT.ordinal()).x,.0001f);
    }

    @Test public void aBoxWithNoUsableFacialMeasurementsDoesNotGetAutomaticShapeEdits(){
        NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(new RectF(20,20,120,160),null,
                null,null,new PointF[]{new PointF(Float.NaN,83)},null,null,null,0,0,0);
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(240,180,Collections.singletonList(face));
        int control=DetailControl.FACE_SIZE.ordinal();
        Bitmap photo=Bitmap.createBitmap(240,180,Bitmap.Config.ARGB_8888);
        try {
            assertNull(ApprovedDetailModel.forPhoto(value(control,55),plan,photo,null));
            assertNotNull(DetailedRetouch.Target.from(plan,null).at(control,.4f,.4f,.12f).anchor(control));
        } finally {photo.recycle();}
    }

    @Test public void retargetingOneSliderPreservesOtherPositionsAndNativeOrientation(){
        int tone=index("skin_tone"),nose=index("nose_width");
        DetailedRetouch.Target t=DetailedRetouch.Target.empty(1.5f).at(tone,.20f,.65f,.09f).at(nose,.81f,.29f,.10f);
        DetailedRetouch.Target moved=t.at(nose,.65f,.49f,.14f);
        assertEquals(.20f,moved.anchor(tone).x,.00001);
        assertEquals(.29f,t.anchor(nose).y,.00001);assertEquals(.49f,moved.anchor(nose).y,.00001);
        assertEquals(.14f,moved.radius(nose),.00001);
        Bitmap b=grid();int[] before=pixels(b);
        for(boolean mirror:new boolean[]{false,true})for(int deg:new int[]{0,90,180,270}){
            Bitmap out=DetailedRetouch.renderEncoded(b,t,value(tone,90),deg,mirror);
            float x=mirror?.8f:.2f,y=.65f;
            float cx=deg==90?y:deg==180?1-x:deg==270?1-y:x;
            float cy=deg==90?1-x:deg==180?1-y:deg==270?x:y;
            int ix=Math.round(cx*W),iy=Math.round(cy*H);
            assertTrue(Color.green(out.getPixel(ix,iy))>Color.green(b.getPixel(ix,iy))+10);
            int[] after=pixels(out);
            for(int i=0;i<after.length;i++){
                int delta=Color.red(after[i])-Color.red(before[i]);
                assertEquals(delta,Color.green(after[i])-Color.green(before[i]));
                assertEquals(delta,Color.blue(after[i])-Color.blue(before[i]));
            }
            out.recycle();
        }
        b.recycle();
    }
    @Test public void complexionMatchingLeavesSaturatedColorAndWhiteHighlights(){
        int control=index("skin_tone");
        Bitmap b=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        DetailedRetouch.Target t=DetailedRetouch.Target.empty().at(control,.5f,.5f,.3f);
        for(int base:new int[]{40,110,180}){
            b.eraseColor(Color.rgb(base+18,base+7,base));
            int x=W/2,y=H/2;
            b.setPixel(x-8,y,Color.BLUE);b.setPixel(x+8,y,Color.WHITE);
            Bitmap out=DetailedRetouch.render(b,t,value(control,90));
            assertTrue(Color.green(out.getPixel(x,y))>base+7);
            assertEquals(Color.BLUE,out.getPixel(x-8,y));
            assertEquals(Color.WHITE,out.getPixel(x+8,y));
            out.recycle();
        }
        b.eraseColor(Color.WHITE);assertSame(b,DetailedRetouch.render(b,t,value(control,100)));
        b.recycle();
    }

    @Test public void positiveWidthMovesBothSidesOutAndNegativeWidthMovesThemIn(){
        Bitmap b=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        b.eraseColor(Color.BLACK);
        for(int y=H/2-4;y<H/2+5;y++)for(int x=-4;x<=4;x++){
            b.setPixel(W/2-29+x,y,Color.RED);b.setPixel(W/2+29+x,y,Color.RED);
        }
        int control=index("waist_width");
        DetailedRetouch.Target t=DetailedRetouch.Target.empty().at(control,.5f,.5f,.37f);
        for(int sign:new int[]{-1,1}){
            Bitmap out=DetailedRetouch.render(b,t,value(control,100*sign));
            int[] rgb=pixels(out);long left=0,right=0,lp=0,rp=0;
            for(int i=0;i<rgb.length;i++){
                int intensity=Color.red(rgb[i]),x=i%W;
                if(x<W/2){left+=intensity*x;lp+=intensity;}
                else{right+=intensity*x;rp+=intensity;}
            }
            assertTrue(sign*((W/2-29)-left/(double)lp)>2);
            assertTrue(sign*(right/(double)rp-(W/2+29))>2);
            out.recycle();
        }
        b.recycle();
    }

    private static NaturalFaceFinish.Features face(){
        return new NaturalFaceFinish.Features(new RectF(70,28,135,102),null,
                new PointF[]{new PointF(91,61)},null,null,null,null,null,41,0,0);
    }
    @Test public void uncertainBodyOrMissingLandmarksRequireManualPlacement(){
        NaturalFaceFinish.Plan result=new NaturalFaceFinish.Plan(W,H,Collections.singletonList(face()));
        DetailedRetouch.Target t=DetailedRetouch.Target.from(result,new Guide.Pose(new float[17][3]));
        assertNotNull(t.anchor(index("eye_size")));assertNull(t.anchor(index("eye_spacing")));
        assertNull(t.anchor(index("lip_size")));assertNull(t.anchor(index("nose_width")));
        assertNull(t.anchor(index("leg_length")));assertNull(t.anchor(index("shoulder_width")));
        DetailedRetouch.Target empty=DetailedRetouch.Target.from(new NaturalFaceFinish.Plan(W,H,Collections.emptyList()),null);
        Bitmap b=grid();
        for(int i=0;i<DetailedRetouch.KEYS.length;i++)assertSame(b,DetailedRetouch.render(b,empty,value(i,100)));
        b.recycle();
    }
    @Test public void measuredJawAndFaceKeepNearbyStraightFrameExact(){
        Bitmap b=grid().copy(Bitmap.Config.ARGB_8888,true);
        int x=130;
        for(int y=0;y<H;y++)for(int dx=-3;dx<=3;dx++){
            b.setPixel(x+dx,y,Math.abs(dx)<=1?Color.WHITE:Color.BLACK);
        }
        int[] values=new int[DetailedRetouch.KEYS.length];
        values[index("jaw_width")]=-18;values[index("face_size")]=-16;
        NaturalFaceFinish.Plan observed=new NaturalFaceFinish.Plan(W,H,Collections.singletonList(face()));
        DetailedRetouch.Target target=DetailedRetouch.Target.from(observed,null);
        Bitmap control=DetailedRetouch.render(b,target,values);
        Bitmap guarded=DetailedRetouch.render(b,target.withMask(null,b),values);
        int failedBefore=0,remaining=0;
        for(int y=10;y<140;y++)for(int dx=-2;dx<=2;dx++){
            if(control.getPixel(x+dx,y)!=b.getPixel(x+dx,y))failedBefore++;
            if(guarded.getPixel(x+dx,y)!=b.getPixel(x+dx,y))remaining++;
        }
        assertTrue("Test line must intersect the measured warp",failedBefore>10);
        assertEquals("Nearby door/glass edge must remain fixed",0,remaining);
        assertNotSame(b,guarded);control.recycle();guarded.recycle();b.recycle();
    }

    @Test public void automaticPlacementUsesAnatomicalJointsOnMatchingPerson(){
        float[][] joints=new float[17][3];
        int[] ids={0,1,2,5,6,7,8,9,10,11,12,13,14,15,16};
        float[][] pts={{.20f,.40f},{.18f,.37f},{.18f,.43f},{.35f,.28f},{.35f,.52f},{.48f,.24f},{.49f,.56f},{.59f,.21f},{.60f,.58f},
                {.58f,.31f},{.58f,.49f},{.73f,.32f},{.73f,.48f},{.90f,.30f},{.90f,.50f}};
        for(int i=0;i<ids.length;i++)joints[ids[i]]=new float[]{pts[i][0],pts[i][1],.95f};
        NaturalFaceFinish.Plan result=new NaturalFaceFinish.Plan(W,H,Collections.singletonList(face()));
        DetailedRetouch.Target t=DetailedRetouch.Target.from(result,new Guide.Pose(joints));
        for(int i=0;i<DetailedRetouch.KEYS.length;i++) if(DetailedRetouch.isBody(i))
            assertNotNull(DetailedRetouch.KEYS[i],t.anchor(i));
        assertEquals(.35f,t.anchor(index("shoulder_width")).y,.001f);
        assertEquals(.58f,t.anchor(index("hip_width")).y,.001f);
        // A second face prevents assigning the single pose to the wrong person.
        result=new NaturalFaceFinish.Plan(W,H,Arrays.asList(face(),face()));
        t=DetailedRetouch.Target.from(result,new Guide.Pose(joints));
        assertNull(t.anchor(index("leg_width")));
    }
}
