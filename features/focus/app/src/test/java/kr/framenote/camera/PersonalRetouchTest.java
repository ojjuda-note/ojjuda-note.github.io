package kr.framenote.camera;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PersonalRetouchTest {
    private final SharedPreferences prefs=RuntimeEnvironment.getApplication().getSharedPreferences("retouchTest",Context.MODE_PRIVATE);
    private static final int TONE=DetailControl.SKIN_TONE.ordinal(),WAIST=DetailControl.WAIST_WIDTH.ordinal();
    private static int[] settings(int tone,int waist){
        int[] result=new int[DetailControl.ALL.length];result[TONE]=tone;result[WAIST]=waist;return result;
    }

    @Test public void onlyPlacedControlsPersistAndNeverChangeTheApprovedRecipeOrAnEarlierShot(){
        int[] automatic=settings(5,8);
        assertNull(PersonalRetouch.snapshot(prefs));
        DetailedRetouch.Target face=DetailedRetouch.Target.empty().at(TONE,.3f,.5f,.2f);
        assertFalse(PersonalRetouch.remember(prefs,DetailedRetouch.Target.empty(),settings(44,-31),null));
        assertTrue(PersonalRetouch.remember(prefs,face,settings(44,-31),null));
        PersonalRetouch firstShot=PersonalRetouch.snapshot(prefs);
        assertArrayEquals(settings(44,0),firstShot.values);
        assertArrayEquals(settings(44,8),PersonalRetouch.forScene(automatic,firstShot,0,0,null));
        assertArrayEquals(settings(5,8),automatic);
        DetailedRetouch.Target both=face.at(WAIST,.6f,.1f,.1f);
        assertTrue(PersonalRetouch.remember(prefs,both,settings(-13,32),null));
        assertArrayEquals(settings(-13,32),PersonalRetouch.snapshot(prefs).values);
        prefs.edit().putBoolean("naturalFace",false).apply();
        assertArrayEquals(settings(0,32),PersonalRetouch.snapshot(prefs).values);
        prefs.edit().putBoolean("naturalProportions",false).apply();
        assertNull(PersonalRetouch.snapshot(prefs));
        PersonalRetouch.reset(prefs);
        assertFalse(PersonalRetouch.remembered(prefs));
        assertArrayEquals(settings(44,0),firstShot.values);
    }

    private static NaturalFaceFinish.Plan facePlan(){
        NaturalFaceFinish.Features features=new NaturalFaceFinish.Features(new RectF(30,18,150,178),null,
                new PointF[]{new PointF(57,72)},new PointF[]{new PointF(118,72)},null,null,
                new PointF(57,119),new PointF(118,119),0,0,0);
        return new NaturalFaceFinish.Plan(182,207,Collections.singletonList(features));
    }

    @org.robolectric.annotation.Implements(value=NaturalFaceFinish.class,isInAndroidSdk=false)
    public static class FixedLandmarks {
        static int observedPeople;
        @org.robolectric.annotation.Implementation
        protected static NaturalFaceFinish.Plan detect(Bitmap image,int style,boolean expected,int previewPeople){
            NaturalFaceFinish.Plan plan=facePlan();
            plan.observeScan(observedPeople);
            return plan;
        }
    }

    @Test @Config(shadows=FixedLandmarks.class)
    public void publishingTheNextPortraitUsesTheShutterSnapshotEvenIfThePreferenceWasReset()throws Exception{
        Context app=RuntimeEnvironment.getApplication();
        SharedPreferences personal=CommunityLearning.preferences(app);
        PostCaptureAutoTest.Gallery gallery=new PostCaptureAutoTest.Gallery();
        android.content.pm.ProviderInfo meta=new android.content.pm.ProviderInfo();meta.authority="media";
        gallery.attachInfo(app,meta);org.robolectric.shadows.ShadowContentResolver.registerProviderInternal("media",gallery);
        Bitmap image=Bitmap.createBitmap(182,207,Bitmap.Config.ARGB_8888);image.eraseColor(Color.rgb(166,112,90));
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        assertTrue(image.compress(Bitmap.CompressFormat.JPEG,98,bytes));image.recycle();
        byte[] jpeg=bytes.toByteArray();
        DetailedRetouch.Target target=DetailedRetouch.Target.from(facePlan(),null);
        assertTrue(PersonalRetouch.remember(personal,target,settings(75,0),null));
        PersonalRetouch shutter=PersonalRetouch.snapshot(personal);PersonalRetouch.reset(personal);
        Photo.Saved defaultPhoto=Photo.save(app,jpeg,0,0,null,-1,null,false,false,false,null);
        Photo.Saved captured=Photo.finishCapture(app,new Photo.CameraJpeg(jpeg,0,false),0,null,-1,null,false,false,
                null,null,null,null,null,shutter,1);
        PointF anchor=target.anchor(TONE);
        int x=(int)(182*anchor.x),y=(int)(207*anchor.y);
        assertTrue(Color.red(captured.review.getPixel(x,y))>Color.red(defaultPhoto.review.getPixel(x,y)));
        assertEquals(defaultPhoto.review.getPixel(0,0),captured.review.getPixel(0,0));
        try(java.io.InputStream saved=app.getContentResolver().openInputStream(captured.uri)){
            Bitmap decoded=android.graphics.BitmapFactory.decodeStream(saved);
            assertEquals(Color.red(captured.review.getPixel(x,y)),Color.red(decoded.getPixel(x,y)),3);
            decoded.recycle();
        }
        // If only one face survives in the saved pair, the solo preference must stay off.
        Photo.Saved pair=Photo.finishCapture(app,new Photo.CameraJpeg(jpeg,0,false),0,null,-1,null,false,false,
                null,null,null,null,null,shutter,2);
        assertEquals(defaultPhoto.review.getPixel(x,y),pair.review.getPixel(x,y));
        // Stock camera JPEG: no metered preview, two detections, one usable face.
        FixedLandmarks.observedPeople=2;
        try{
            Photo.Saved stock=Photo.finishCapture(app,new Photo.CameraJpeg(jpeg,0,false),0,null,-1,null,false,false,
                    null,null,null,null,null,shutter,0);
            assertTrue(pair.review.sameAs(stock.review));
            stock.review.recycle();
        }finally{
            FixedLandmarks.observedPeople=0;
            pair.review.recycle();
        }
    }

    @Test public void savedStrengthChangesOnlyMeasuredPixelsOfTheNextAutomaticPortrait(){
        NaturalFaceFinish.Plan plan=facePlan();
        DetailedRetouch.Target editor=DetailedRetouch.Target.empty().at(TONE,.89f,.1f,.08f);
        assertTrue(PersonalRetouch.remember(prefs,editor,settings(70,0),null));
        PersonalRetouch remembered=PersonalRetouch.snapshot(prefs);
        for(int[] combination:new int[][]{{0,Food.AUTO},{0,14},{1,0}})
            assertNull(PersonalRetouch.forScene(null,remembered,combination[0],combination[1],null));
        Bitmap image=Bitmap.createBitmap(182,207,Bitmap.Config.ARGB_8888);image.eraseColor(Color.rgb(166,112,90));
        int[] selected=PersonalRetouch.forScene(null,remembered,0,-1,null);
        assertNull(ApprovedDetailModel.forPhoto(selected,null,image,null));
        ApprovedDetailModel proposal=ApprovedDetailModel.forPhoto(selected,plan,image,null);
        assertNotNull(proposal);
        Bitmap output=DetailedRetouch.render(image,proposal.target,proposal.values);
        PointF currentFace=proposal.target.anchor(TONE);
        int x=(int)(currentFace.x*image.getWidth()),y=(int)(currentFace.y*image.getHeight());
        assertTrue(Color.red(output.getPixel(x,y))>Color.red(image.getPixel(x,y)));
        assertEquals(image.getPixel(162,20),output.getPixel(162,20));
        PersonalRetouch.reset(prefs);
        assertNull(PersonalRetouch.forScene(null,PersonalRetouch.snapshot(prefs),0,0,null));
        output.recycle();image.recycle();
    }

    @Test public void toneFollowsSimilarLightAndSurvivesDeferredDevelopment() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        int warmth=DetailControl.SKIN_WARMTH.ordinal();
        DetailedRetouch.Target target=DetailedRetouch.Target.empty().at(TONE,.3f,.5f,.1f)
                .at(warmth,.5f,.5f,.1f).at(WAIST,.4f,.7f,.1f);
        int[] choices=settings(65,-10);choices[warmth]=-18;
        Bitmap source=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);
        java.io.File file=java.io.File.createTempFile("lighting",".recipe",app.getCacheDir());
        try {
            source.eraseColor(Color.rgb(155,140,130));
            assertTrue(PersonalRetouch.remember(prefs,target,choices,source));
            MainActivity.Shot shot=new MainActivity.Shot();shot.personalRetouch=PersonalRetouch.snapshot(prefs);
            new PendingPhotoRecipe(app,shot).write(file);
            PersonalRetouch.reset(prefs);
            PersonalRetouch recovered=new PendingPhotoRecipe(file).shot.personalRetouch;
            source.eraseColor(Color.rgb(160,145,135));
            assertArrayEquals(choices,PersonalRetouch.forScene(null,recovered,0,-1,ReferenceLook.sample(source)));
            for(int other:new int[]{Color.rgb(65,50,40), Color.rgb(125,140,155)}){
                source.eraseColor(other);
                assertArrayEquals(settings(4,-10),PersonalRetouch.forScene(settings(4,0),recovered,0,-1,ReferenceLook.sample(source)));
            }
        } finally { file.delete();source.recycle(); }
    }
}
