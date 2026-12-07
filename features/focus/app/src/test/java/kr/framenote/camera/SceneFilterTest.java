package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;

public class SceneFilterTest {
    private static Vision.Result scene(){
        Vision.Result r=new Vision.Result();
        r.light=new Guide.Light();r.light.samplesAvailable=true;r.light.mean=.48f;r.light.chroma=.1f;
        r.advice=new Guide.Advice();r.advice.id=-1;return r;
    }

    @Test public void distinctScenesUseNaturalLooksAndProtectSpecialLighting(){
        Vision.Result r=scene();r.light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.CITY);
        assertEquals(SceneFilter.CITY,SceneFilter.recommend(r));
        r.light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.SEA);
        assertEquals(SceneFilter.FRESH_COLOR,SceneFilter.recommend(r));
        r.food=new Food.Frame(Food.GRILL);
        assertEquals(SceneFilter.WARM_FOOD,SceneFilter.recommend(r));
        r.food=new Food.Frame(Food.SASHIMI);assertNull(SceneFilter.recommend(r));
        r.p=new Guide.Pose(new float[17][3]);r.p.person=true;r.light.face=.55f;
        assertEquals(SceneFilter.PORTRAIT,SceneFilter.recommend(r));
        r.light.face=.37f;assertEquals(SceneFilter.SOFT_DAY,SceneFilter.recommend(r));
        r.light.chroma=.21f;assertNull(SceneFilter.recommend(r));
        r.light.chroma=.10f;r.light.faceBlown=.15f;assertNull(SceneFilter.recommend(r));
        r=scene();r.light.mean=.21f;r.light.peaks=.10f;r.scenic=true;
        assertEquals(SceneFilter.NIGHT,SceneFilter.recommend(r));
        r.light.holiday=true;assertNull(SceneFilter.recommend(r));
        r.light.holiday=false;r.advice.id=14;assertNull(SceneFilter.recommend(r));
        r.advice.id=-1;r.light.mean=.06f;assertNull(SceneFilter.recommend(r));
    }

    @Test public void choiceWaitsForConsistentFramesAndDropsStaleOrUnsafeLook(){
        SceneFilter.Choice choice=new SceneFilter.Choice();Vision.Result r=scene();
        r.food=new Food.Frame(Food.FRIED);r.frameTime=100;choice.update(r);assertNull(choice.active);
        r.frameTime=350;choice.update(r);assertNull(choice.active);
        r.frameTime=450;choice.update(r);assertSame(SceneFilter.WARM_FOOD,choice.active);
        r.food=null;r.light.subjectFrame=new SubjectStyle.Frame(SubjectStyle.CITY);r.frameTime=610;
        choice.update(r);assertNull(choice.active);
        r.frameTime=1050;choice.update(r);assertSame(SceneFilter.CITY,choice.active);
        r.frameTime=4000;choice.update(r);assertNull(choice.active);
        r.frameTime=4380;choice.update(r);assertSame(SceneFilter.CITY,choice.active);
        r.light.clipped=.20f;r.frameTime=4490;choice.update(r);assertNull(choice.active);
    }
}
