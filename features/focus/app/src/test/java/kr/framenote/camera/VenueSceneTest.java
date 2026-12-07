package kr.framenote.camera;

import org.junit.Test;
import static org.junit.Assert.*;

public class VenueSceneTest {
    @Test public void requiresAgreementAndAbstainsOnBackgroundAndNearTies(){
        VenueScene.Detector detector=new VenueScene.Detector();
        float[] v=new float[512];v[0]=1;
        detector.weights[0][0]=.7f;
        detector.observe(v,1);assertTrue(detector.pending());assertNull(detector.confirmed());
        detector.observe(v,1);assertEquals(VenueScene.CAFE,detector.confirmed());
        detector.weights[1][0]=.68f;
        detector.observe(v,1);assertNull(detector.confirmed());
        detector.weights[3][0]=1;
        detector.observe(v,1);detector.observe(v,1);assertNull(detector.confirmed());
        detector.weights[3][0]=0;detector.weights[0][0]=0;
        detector.observe(v,1);detector.observe(v,1);assertEquals(VenueScene.ROOM,detector.confirmed());
        detector.reset();assertFalse(detector.pending());assertNull(detector.confirmed());
    }

    @Test public void roomsPreserveNaturalExposuresAndRespectNightAndFood(){
        Guide.Light light=new Guide.Light();light.venue=VenueScene.ROOM;
        assertEquals(EditorialTone.ROOM,EditorialTone.forScene(light,-1));
        assertEquals(0,EditorialTone.ROOM.lightAdjustment(120));
        assertTrue(EditorialTone.ROOM.lightAdjustment(80)>0);
        assertTrue(EditorialTone.ROOM.lightAdjustment(160)<0);
        assertEquals(EditorialTone.FOOD,EditorialTone.forScene(light,Food.GRILL));
        light.holiday=true;assertNull(EditorialTone.forScene(light,-1));
    }
}
