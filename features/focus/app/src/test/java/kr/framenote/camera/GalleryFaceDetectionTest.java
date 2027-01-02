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
    @Test public void sceneFilteringCannotTurnThreePreviewFacesIntoAPair()throws Exception{
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        for(int w:new int[]{195,360}){
            Bitmap image=Bitmap.createBitmap(w,480,Bitmap.Config.ARGB_8888);
            try{
                GroupSelfie.Face left=face(.2f,.97f),right=face(.8f,.94f),third=face(.5f,.93f);
                for(int index=0;index<3;index++){
                    Detector.first=new ArrayList<>(Arrays.asList(left,right));
                    Detector.first.add(index,third);
                    // Ordinary photo detection must still return the group for lighting.
                    assertEquals(3,detector.detectPhoto(image).size());
                    assertTrue(detector.detectPairPreview(image).isEmpty());
                    Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,2,0);
                    assertTrue(detector.detectCapturePreview(image,subjects).isEmpty());
                    assertTrue(subjects.crowded());
                    Detector.first=Arrays.asList(left,right);
                    assertTrue(detector.detectCapturePreview(image,subjects).isEmpty());
                    assertEquals(2,detector.detectPairPreview(image).size());
                }
            }finally{image.recycle();}
        }
    }

    @Test public void rotatedScanCannotLoseEvidenceOfAdditionalPeople()throws Exception{
        Bitmap image=Bitmap.createBitmap(480,320,Bitmap.Config.ARGB_8888);
        try{
            GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
            for(int n=0;n<=3;n++){
                Detector.first=new ArrayList<>();
                for(int i=0;i<n;i++)Detector.first.add(face(.2f+i*.3f,.96f));
                Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,1,0);
                List<GroupSelfie.Face> found=detector.detectRotatedPreview(image,subjects);
                assertEquals(n,found.size());
                assertNull(Detector.region);
                assertEquals(.76f,Detector.threshold,0);
                subjects.observe(1);
                assertEquals(n>1,subjects.multiple());
                assertEquals(n>2,subjects.crowded());
                assertEquals(n,detector.detectRotatedPreview(image,null).size());
            }
        }finally{image.recycle();}
    }

    @Test public void ambiguousSecondPassCanVetoSoloWithoutAuthorizingAWarp()throws Exception{
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        for(boolean capture:new boolean[]{false,true}){
            Bitmap image=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
            try{
                GroupSelfie.Face strong=face(.2f,.97f);
                Detector.first=Arrays.asList(strong,face(.8f,.66f));
                for(int order=0;order<2;order++){
                    GroupSelfie.Face partner=inCrop(.7f,.96f),other=inCrop(.42f,.94f);
                    Detector.second=order==0?Arrays.asList(partner,other):Arrays.asList(other,partner);
                    Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,0,0);
                    List<GroupSelfie.Face> found=capture?detector.detectCapturePreview(image,subjects)
                            :detector.detectPhoto(image,subjects);
                    if(capture)assertTrue(found.isEmpty());
                    else assertEquals(Collections.singletonList(strong),found);
                    assertTrue(subjects.crowded());
                    subjects.observe(2);
                    assertTrue(subjects.crowded());
                    // A later two-face scan cannot authorize a warp for this frame.
                    Detector.first=Arrays.asList(strong,face(.8f,.95f));
                    assertTrue(detector.detectCapturePreview(image,subjects).isEmpty());
                    Detector.first=Arrays.asList(strong,face(.8f,.66f));
                }
                Detector.second=Arrays.asList(inCrop(.7f,.96f),inCrop(.71f,.94f));
                Photo.CaptureSubjects duplicate=new Photo.CaptureSubjects(false,0,0);
                if(capture)detector.detectCapturePreview(image,duplicate);else detector.detectPhoto(image,duplicate);
                assertTrue(duplicate.multiple());
                assertFalse(duplicate.crowded());
                Detector.first=Arrays.asList(face(.4f,.97f),face(.8f,.66f));
                for(List<GroupSelfie.Face> second:Arrays.asList(Collections.<GroupSelfie.Face>emptyList(),
                        Collections.singletonList(inCrop(.1f,.95f)),Collections.singletonList(inCrop(.7f,.89f)))){
                    Detector.second=second;
                    Photo.CaptureSubjects solo=new Photo.CaptureSubjects(false,0,0);
                    if(capture)detector.detectCapturePreview(image,solo);else detector.detectPhoto(image,solo);
                    assertFalse(solo.multiple());
                }
            }finally{image.recycle();}
        }
    }

    @Implements(value=GroupSelfie.class,isInAndroidSdk=false)
    public static class Detector {
        static List<GroupSelfie.Face> first,second;
        static Rect region;
        static float threshold;
        @Implementation protected void __constructor__(AssetManager assets,List<?> retained){}
        @Implementation protected List<GroupSelfie.Face> detectRegion(Bitmap frame,Rect crop,float minScore){
            region=crop;
            threshold=minScore;
            if(crop==null)return first;
            if(second!=null)return second;
            return Collections.singletonList(new GroupSelfie.Face(new RectF(.5f,.25f,.8f,.75f),.96f));
        }
    }

    @org.junit.Before public void reset(){Detector.second=null;Detector.region=null;}

    private static GroupSelfie.Face face(float x,float score){
        return new GroupSelfie.Face(new RectF(x-.05f,.4f,x+.05f,.5f),score);
    }

    // The 2/3 crop is centered vertically on the candidate, not the image.
    private static GroupSelfie.Face inCrop(float x,float score){
        return new GroupSelfie.Face(new RectF(x-.075f,.425f,x+.075f,.575f),score);
    }

    @Test public void oneConfirmedFaceDoesNotHideASeparateSmallPartner()throws Exception{
        Bitmap image=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        for(boolean left:new boolean[]{true,false}){
            GroupSelfie.Face strong=face(left?.8f:.2f,.82f);
            GroupSelfie.Face weak=face(left?.2f:.8f,.66f);
            Detector.first=Arrays.asList(strong,weak);
            float x=left?.3f:.7f;
            Detector.second=Collections.singletonList(inCrop(x,.96f));
            List<GroupSelfie.Face> faces=detector.detectPhoto(image);
            assertEquals(2,faces.size());
            assertSame(strong,faces.get(1));
            assertEquals(.96f,faces.get(0).score,0);
            assertEquals(weak.bounds.centerX(),faces.get(0).bounds.centerX(),.001f);
            assertEquals(.45f,faces.get(0).bounds.centerY(),.002f);
            assertEquals(.90f,Detector.threshold,0);
        }
    }

    @Test public void overlappingRunnerUpDoesNotHidePartnerFromGalleryOrCapture()throws Exception{
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        for(boolean capture:new boolean[]{false,true}){
            Bitmap image=Bitmap.createBitmap(capture?195:600,capture?480:450,Bitmap.Config.ARGB_8888);
            try{
                for(boolean left:new boolean[]{true,false}){
                    GroupSelfie.Face strong=face(left?.2f:.8f,.96f);
                    GroupSelfie.Face duplicate=face(left?.28f:.72f,.73f);
                    GroupSelfie.Face partner=face(left?.8f:.2f,.66f);
                    Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,1,0);
                    Detector.first=Arrays.asList(strong,duplicate);
                    assertEquals(Collections.singletonList(strong),detector.detectPairPreview(image));
                    assertNull(Detector.region);
                    Detector.first=Arrays.asList(strong,duplicate,partner);
                    Detector.second=Collections.singletonList(inCrop(left?.7f:.3f,.95f));
                    List<GroupSelfie.Face> faces=capture?detector.detectCapturePreview(image,subjects)
                            :detector.detectPhoto(image);
                    assertEquals(2,faces.size());
                    assertSame(strong,faces.get(0));
                    assertEquals(partner.bounds.centerX(),faces.get(1).bounds.centerX(),.001f);
                    assertEquals(.90f,Detector.threshold,0);
                    if(capture)assertTrue(subjects.multiple());
                }
            }finally{image.recycle();}
        }
    }

    @Test public void unrelatedOrAmbiguousCropNeverReplacesTheStrongFace()throws Exception{
        Bitmap image=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face strong=face(.2f,.87f);
        Detector.first=Arrays.asList(strong,face(.8f,.66f));
        for(List<GroupSelfie.Face> result:Arrays.asList(Collections.<GroupSelfie.Face>emptyList(),
                Collections.singletonList(inCrop(.4f,.95f)),Collections.singletonList(inCrop(.7f,.89f)),
                Arrays.asList(inCrop(.7f,.96f),inCrop(.42f,.94f)))){
            Detector.region=null;
            Detector.second=result;
            assertEquals(Collections.singletonList(strong),detector.detectPhoto(image));
            assertNotNull(Detector.region);
        }
    }

    @Test public void twoEstablishedFacesDoNotTriggerAnExtraScan()throws Exception{
        Bitmap image=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        Detector.first=Arrays.asList(face(.2f,.89f),face(.5f,.84f),face(.8f,.69f));
        assertEquals(2,detector.detectPhoto(image).size());
        assertNull(Detector.region);
    }

    @Test public void captureRequiresConfirmedPartnerBeforeBlockingSingleTarget()throws Exception{
        Bitmap image=Bitmap.createBitmap(195,480,Bitmap.Config.ARGB_8888);
        try{
            GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
            Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,1,0);
            Detector.first=Arrays.asList(face(.2f,.98f),face(.8f,.71f));
            Detector.second=Collections.emptyList();
            assertEquals(1,detector.detectCapturePreview(image,subjects).size());
            assertFalse(subjects.multiple());
            Detector.second=Collections.singletonList(inCrop(.7f,.96f));
            assertEquals(2,detector.detectCapturePreview(image,subjects).size());
            assertTrue(subjects.multiple());
            Detector.first=Collections.singletonList(face(.2f,.98f));
            assertEquals(1,detector.detectCapturePreview(image,subjects).size());
            assertTrue(subjects.multiple());
        }finally{image.recycle();}
    }

    @Test public void onlyPairPreviewMayRecheckANarrowStill()throws Exception{
        Bitmap image=Bitmap.createBitmap(195,480,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face strong=face(.2f,.98f),weak=face(.8f,.71f);
        Detector.first=Arrays.asList(strong,weak);
        Detector.second=Collections.singletonList(inCrop(.7f,.96f));
        detector.detectPhoto(image);
        assertNull(Detector.region);
        assertEquals(.76f,Detector.threshold,0);
        List<GroupSelfie.Face> pair=detector.detectPairPreview(image);
        assertEquals(2,pair.size());
        assertSame(strong,pair.get(0));
        assertEquals(.90f,Detector.threshold,0);
        Detector.first=Collections.singletonList(weak);
        assertTrue(detector.detectPairPreview(image).isEmpty());
        assertNull(Detector.region);
    }

    @Test public void cropRediscoveryOfFirstFaceCannotCountTwice()throws Exception{
        Bitmap image=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face strong=face(.4f,.97f);
        Detector.first=Arrays.asList(strong,face(.8f,.65f));
        Detector.second=Collections.singletonList(inCrop(.1f,.95f));
        assertEquals(Collections.singletonList(strong),detector.detectPhoto(image));
        Detector.second=Arrays.asList(inCrop(.1f,.95f),inCrop(.7f,.92f));
        List<GroupSelfie.Face> pair=detector.detectPhoto(image);
        assertEquals(2,pair.size());
        assertSame(strong,pair.get(0));
        assertEquals(.8f,pair.get(1).bounds.centerX(),.001f);
    }

    @Test public void cropAloneCannotReplaceTheOnlyCandidateOrInventAPair()throws Exception{
        Bitmap photo=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        try{
            GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
            Detector.first=Collections.singletonList(face(.8f,.65f));
            for(int mode=0;mode<5;mode++){
                GroupSelfie.Face target=inCrop(.7f,.96f),other=inCrop(.22f,.98f);
                Detector.second=mode==0?Collections.singletonList(other)
                        :mode==1?Arrays.asList(target,other)
                        :mode==2?Arrays.asList(other,target)
                        :mode==3?Arrays.asList(target,inCrop(.72f,.92f))
                        :Collections.singletonList(inCrop(.7f,.89f));
                assertTrue("mode "+mode,detector.detectPhoto(photo,new Photo.CaptureSubjects(false,0,0)).isEmpty());
            }
            Detector.first=Arrays.asList(face(.8f,.65f),face(.48f,.61f));
            Detector.second=Arrays.asList(inCrop(.22f,.98f),inCrop(.7f,.96f));
            assertEquals(2,detector.detectPhoto(photo).size());
            Detector.second=Collections.singletonList(inCrop(.22f,.98f));
            assertTrue(detector.detectPhoto(photo).isEmpty());
            Detector.first=Arrays.asList(face(.8f,.65f),face(.82f,.61f));
            Detector.second=Collections.singletonList(inCrop(.7f,.96f));
            assertTrue(detector.detectPhoto(photo).isEmpty());
        }finally{photo.recycle();}
    }

    @Test public void smallCandidateRequiresConfirmationAndUsesFullPhotoCoordinates()throws Exception{
        Bitmap photo=Bitmap.createBitmap(600,450,Bitmap.Config.ARGB_8888);
        GroupSelfie detector=new GroupSelfie(null,new ArrayList<>());
        GroupSelfie.Face small=new GroupSelfie.Face(new RectF(.90f,.88f,.97f,.98f),.60f);
        Detector.first=Collections.singletonList(small);
        // The default crop result is a different face elsewhere in the same crop.
        assertTrue(detector.detectPhoto(photo).isEmpty());
        Detector.second=Collections.singletonList(new GroupSelfie.Face(new RectF(.85f,.82f,.955f,.97f),.96f));
        GroupSelfie.Face face=detector.detectPhoto(photo).get(0);
        assertEquals(new Rect(200,150,600,450),Detector.region);
        assertEquals(.90f,Detector.threshold,0);
        assertEquals(540f/600,face.bounds.left,.0001f);
        assertEquals(582f/600,face.bounds.right,.0001f);
        assertEquals(396f/450,face.bounds.top,.0001f);
        assertEquals(441f/450,face.bounds.bottom,.0001f);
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
