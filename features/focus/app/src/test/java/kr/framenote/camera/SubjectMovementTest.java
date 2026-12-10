package kr.framenote.camera;

import android.graphics.RectF;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class SubjectMovementTest {
    private static Vision.Result standing(long when,float ankleX,float confidence){
        Vision.Result result=new Vision.Result();
        result.subjectAt=result.frameTime=when;
        result.frameZoom=1;
        float[][] pose=new float[17][3];
        pose[0]=new float[]{.22f,.47f,.95f};
        pose[5]=new float[]{.32f,.40f,.96f};
        pose[6]=new float[]{.32f,.54f,.96f};
        pose[11]=new float[]{.53f,.42f,.95f};
        pose[13]=new float[]{.68f,.45f,.92f};
        pose[15]=new float[]{.84f,ankleX,confidence};
        result.p=new Guide.Pose(pose);
        return result;
    }
    private static RectF face(float x,float width,float height){
        return new RectF(x-width/2,.48f-height/2,x+width/2,.48f+height/2);
    }
    private static void group(Vision.Result r,RectF active){
        r.group=new GroupSelfie.Frame(Arrays.asList(new GroupSelfie.Face(active,.95f),
                new GroupSelfie.Face(face(.82f,.14f,.19f),.95f)),Collections.emptyList());
    }
    private static int rate(Vision.Result a,Vision.Result b){
        Shutter.Movement motion=new Shutter.Movement();motion.update(a,b);
        return Shutter.targetRate(b.group!=null?2:1,motion.speed(b.subjectAt),0,1,true);
    }
    @Test public void movingFootInAStationaryFullLengthPortraitGetsAFasterShutter(){
        Vision.Result a=standing(1000,.40f,.92f);
        assertEquals(125,rate(a,standing(1300,.40f,.92f)));
        assertEquals(500,rate(a,standing(1300,.53f,.92f)));
        assertEquals(125,rate(a,standing(1300,.53f,.49f)));
        assertEquals(125,rate(a,standing(1300,.96f,.91f)));
    }
    @Test public void approachingFaceWorksInTouchTrackingAndGroupMode(){
        Vision.Result a=standing(1000,.4f,.94f),b=standing(1300,.4f,.94f);
        a.tracking=b.tracking=true;
        a.target=face(.45f,.19f,.24f);b.target=face(.45f,.33f,.42f);
        assertEquals(250,rate(a,b));
        b.target=face(.45f,.36f,.46f);
        assertEquals(500,rate(a,b));
        b.target=face(.45f,.33f,.24f);assertEquals(125,rate(a,b));
        b.target=face(.45f,.20f,.25f);assertEquals(125,rate(a,b));
        a.tracking=b.tracking=false;
        group(a,a.target);group(b,face(.45f,.36f,.46f));
        assertEquals(500,rate(a,b));
        b.sceneCut=true;assertEquals(160,rate(a,b));
    }
    @Test public void compositionChangesDoNotBecomeSubjectMotion(){
        Vision.Result a=standing(1100,.40f,.96f),b=standing(1380,.56f,.96f);
        Shutter.Movement m=new Shutter.Movement();m.update(a,b);assertTrue(m.speed(1380)>.26f);
        Vision.Result next=standing(1620,.41f,.95f);next.sceneCut=true;
        m.update(b,next);assertEquals(0,m.speed(1620),0);
        b.tracking=true;b.target=face(.5f,.3f,.4f);
        assertEquals(125,rate(a,b));
        b.tracking=false;group(a,face(.25f,.12f,.18f));
        b.group=new GroupSelfie.Frame(Collections.singletonList(
                new GroupSelfie.Face(face(.6f,.2f,.4f),.98f)),Collections.emptyList());
        Shutter.Movement groupMotion=new Shutter.Movement();groupMotion.update(a,b);
        assertEquals(0,groupMotion.speed(b.subjectAt),0);
    }
}
