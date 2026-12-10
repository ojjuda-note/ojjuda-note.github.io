package kr.framenote.camera;

import static org.junit.Assert.*;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.graphics.RectF;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,instrumentedPackages={"kr.framenote.camera"},shadows=GalleryFaceDetectionTest.Detector.class)
public class GalleryFaceDetectionTest {
    @Implements(value=GroupSelfie.class,isInAndroidSdk=false)
    public static class Detector {
        static List<GroupSelfie.Face> first;
        static Rect region;
        static float threshold;
        @Implementation protected void __constructor__(AssetManager assets,List<?> retained){}
        @Implementation protected List<GroupSelfie.Face> detectRegion(Bitmap frame,Rect crop,float minScore){
            region=crop;
            threshold=minScore;
            if(crop==null)return first;
            return Collections.singletonList(new GroupSelfie.Face(new RectF(.5f,.25f,.8f,.75f),.96f));
        }
    }

    @Test public void smallCandidateRequiresConfirmationAndUsesFullPhotoCoordinates()throws Exception{
        Bitmap photo=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face small=new GroupSelfie.Face(new RectF(.90f,.88f,.97f,.98f),.60f);
        Detector.first=Collections.singletonList(small);
        GroupSelfie.Face face=detector.detectPhoto(photo).get(0);
        assertEquals(new Rect(200,150,600,450),Detector.region);
        assertEquals(.90f,Detector.threshold,0);
        assertEquals(400f/600,face.bounds.left,.0001f);
        assertEquals(520f/600,face.bounds.right,.0001f);
        assertEquals(.5f,face.bounds.top,.0001f);
        assertEquals(375f/450,face.bounds.bottom,.0001f);
    }

    @Test public void confidentFacesEmptyScenesAndLiveAnalysisNeedNoSecondPass()throws Exception{
        Bitmap photo=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face face=new GroupSelfie.Face(new RectF(.2f,.2f,.5f,.7f),.85f);
        GroupSelfie.Face weak=new GroupSelfie.Face(new RectF(.5f,.4f,.6f,.5f),.62f);
        Detector.first=Arrays.asList(face,weak);
        assertEquals(Collections.singletonList(face),detector.detectPhoto(photo));
        assertNull(Detector.region);
        Detector.first=Collections.emptyList();
        assertTrue(detector.detectPhoto(photo).isEmpty());
        assertNull(Detector.region);
        detector.detect(photo);
        assertNull(Detector.region);
        assertEquals(.76f,Detector.threshold,0);
    }
}
