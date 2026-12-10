package kr.framenote.camera;

import static org.junit.Assert.*;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.os.Looper;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.util.Base64;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowAlertDialog;
import static org.robolectric.Shadows.shadowOf;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicInteger;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReferenceLearningFlowTest {
    private static final ReferenceLook LOOK=new ReferenceLook(
            new ReferenceLook.Stats(.47f,.56f,.12f,-.01f,.42f),ReferenceLook.PORTRAIT,.62f,.33f,.24f);
    private Context app;
    private SharedPreferences prefs;
    private Bitmap image;
    private long photo;

    @Before public void start() throws Exception {
        app=RuntimeEnvironment.getApplication();
        ReferenceAlbum current=org.robolectric.util.ReflectionHelpers.getStaticField(ReferenceAlbum.class,"instance");
        if(current!=null)current.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
        prefs=CommunityLearning.preferences(app);
        ReferenceReviewClient.setConsent(app,false);
        prefs.edit().clear().commit();
        File dir=new File(app.getNoBackupFilesDir(),"reference-review");
        File[] stale=dir.listFiles();
        if(stale!=null)for(File file:stale)file.delete();
        image=Bitmap.createBitmap(320,420,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(120,132,96));
        new android.graphics.Canvas(image).drawRect(90,60,230,300,fill(Color.rgb(206,178,150)));
        photo=ReferenceAlbum.get(app).save(reference(),ReferenceAlbum.displayCopy(image));
        assertTrue(photo>0);
    }

    @After public void stop() {
        ReferenceReviewClient.setConsent(app,false);
        image.recycle();
        ReferenceAlbum current=org.robolectric.util.ReflectionHelpers.getStaticField(ReferenceAlbum.class,"instance");
        if(current!=null)current.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
    }

    private static android.graphics.Paint fill(int color) {
        android.graphics.Paint paint=new android.graphics.Paint();
        paint.setColor(color);
        return paint;
    }
    private static ReferenceAlbum.Entry reference() {
        float[] vector=new float[ReferenceAlbum.DIMENSIONS];
        vector[3]=1;
        return new ReferenceAlbum.Entry(0,LOOK,ReferenceAlbum.Entry.quantize(vector),1,false,"참고 사진");
    }

    private void queuePhoto() throws Exception {
        ReferenceAlbum.get(app).queueReview(photo,ReferenceReviewClient.prepare(app,image,LOOK));
    }

    @Test public void firstImportWaitsForTheChoiceAndRemembersIt() {
        try (ActivityController<Activity> host =
                     Robolectric.buildActivity(Activity.class).setup()) {
            AtomicInteger imports = new AtomicInteger();
            PhotoLearning.beforeImport(host.get(),imports::incrementAndGet);
            ShadowAlertDialog.getLatestAlertDialog().cancel();
            assertEquals(0,imports.get());
            assertFalse(ReferenceReviewClient.hasChoice(app));
            PhotoLearning.beforeImport(host.get(),imports::incrementAndGet);
            AlertDialog prompt=ShadowAlertDialog.getLatestAlertDialog();
            prompt.getButton(AlertDialog.BUTTON_NEGATIVE).performClick();
            shadowOf(Looper.getMainLooper()).idle();
            assertFalse(ReferenceReviewClient.participating(app));
            assertTrue(ReferenceReviewClient.hasChoice(app));
            PhotoLearning.beforeImport(host.get(),imports::incrementAndGet);
            assertEquals(2,imports.get());
            assertSame(prompt,ShadowAlertDialog.getLatestAlertDialog());
        }
    }

    @Test public void firstPositiveChoiceEnablesTheCurrentlySelectedPhotos() {
        try (ActivityController<Activity> host =
                     Robolectric.buildActivity(Activity.class).setup()) {
            AtomicInteger imports=new AtomicInteger();
            PhotoLearning.beforeImport(host.get(),()->{
                assertTrue(ReferenceReviewClient.participating(app));
                assertTrue(DetailReviewClient.hasChoice(app));
                assertTrue(DetailReviewClient.allowed(app));
                imports.incrementAndGet();
            });
            AlertDialog prompt=ShadowAlertDialog.getLatestAlertDialog();
            prompt.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
            shadowOf(Looper.getMainLooper()).idle();
            assertEquals(1,imports.get());
        }
    }

    @Test public void acknowledgedPhotoCanBeWithdrawnWithoutDeletingTheLocalPhoto() throws Exception {
        ReferenceReviewClient.setConsent(app,true);
        queuePhoto();
        ReferenceAlbum album=ReferenceAlbum.get(app);
        String id=album.reviewRequest(photo);
        assertFalse(new JSONObject(album.nextReview().payload).has("p_photo"));
        album.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_submit",method);
            return new JSONObject().put("id",id).put("status","pending");
        });
        album=ReferenceAlbum.get(app);
        assertNull(album.nextReview());
        assertEquals(id,album.reviewRequest(photo));
        ReferenceReviewClient.setConsent(app,false);
        AtomicInteger calls=new AtomicInteger();
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_withdraw",method);
            assertEquals(id,body.getString("p_request"));
            calls.incrementAndGet();
            return new JSONObject().put("id",id).put("status","withdrawn");
        });
        assertEquals(1,calls.get());
        assertNull(album.reviewRequest(photo));
        assertEquals(1,album.count());
    }

    @Test public void upgradingAnAlbumPreservesStoredPicturesAndPendingLegacyUploads() throws Exception {
        ReferenceReviewClient.setConsent(app,true);
        JSONObject old=ReferenceReviewClient.prepare(app,image,LOOK);
        String id=old.getString("p_request");
        old.put("p_photo",Base64.encodeToString(DetailReviewClient.reviewJpeg(image),Base64.NO_WRAP));
        ReferenceAlbum album=ReferenceAlbum.get(app);
        android.database.sqlite.SQLiteDatabase db=album.getWritableDatabase();
        db.execSQL("DROP TABLE reference_review_outbox");
        db.execSQL("INSERT INTO reference_reviews(photo,request) VALUES(?,?)",new Object[]{photo,id});
        db.setVersion(4);
        album.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
        File directory=new File(app.getNoBackupFilesDir(),"reference-review");
        assertTrue(directory.isDirectory() || directory.mkdirs());
        File file=new File(directory,id+".json");
        java.nio.file.Files.write(file.toPath(),old.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        AtomicInteger calls=new AtomicInteger();
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_submit",method);
            assertEquals(id,body.getString("p_request"));
            calls.incrementAndGet();
            return new JSONObject().put("id",id).put("status","pending");
        });
        assertEquals(1,calls.get());
        assertFalse(file.exists());
        assertEquals(1,ReferenceAlbum.get(app).count());
        assertEquals(id,ReferenceAlbum.get(app).reviewRequest(photo));
    }

    @Test public void nothingIsQueuedBeforeThePersonAnswers() throws Exception {
        assertFalse(ReferenceReviewClient.hasChoice(app));
        assertTrue(ReferenceReviewClient.allowed(app));
        queuePhoto();
        ReferenceReviewClient.drain(app,(method,request)->{throw new AssertionError("No upload expected");});
        assertNull(ReferenceAlbum.get(app).reviewRequest(photo));
        ReferenceReviewClient.setConsent(app,false);
        queuePhoto();
        ReferenceReviewClient.drain(app,(method,request)->{throw new AssertionError("Answer is still 아니요");});
    }

    @Test public void onePreviewAndItsFramingRecipeAreSentOnce() throws Exception {
        ReferenceReviewClient.setConsent(app,true);
        assertTrue(ReferenceReviewClient.hasChoice(app));
        queuePhoto();
        String request=ReferenceAlbum.get(app).reviewRequest(photo);
        assertNotNull(request);
        try {
            ReferenceReviewClient.drain(app,(method,body)->{throw new IOException("offline");});
            fail();
        } catch(IOException expected) {}
        AtomicInteger called=new AtomicInteger();
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_submit",method);
            assertEquals(request,body.getString("p_request"));
            assertTrue(body.getBoolean("p_consent"));
            assertEquals("portrait",body.getString("p_scene"));
            assertFalse(body.has("localGeneration"));
            assertEquals(32,body.getString("p_install").length());
            JSONObject look=body.getJSONObject("p_look");
            assertEquals("portrait",look.getString("kind"));
            assertEquals(0.62,look.getDouble("x"),0.001);
            assertEquals(0.33,look.getDouble("y"),0.001);
            assertEquals(0.24,look.getDouble("size"),0.001);
            assertTrue(body.getInt("p_luma")>=0);
            byte[] jpeg=Base64.decode(body.getString("p_photo"),Base64.DEFAULT);
            assertTrue(jpeg.length<=384*1024);
            Bitmap decoded=android.graphics.BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            assertEquals(320,decoded.getWidth());
            assertEquals(420,decoded.getHeight());
            decoded.recycle();
            String markers=new String(jpeg,java.nio.charset.StandardCharsets.ISO_8859_1);
            assertFalse(markers.contains("JFIF"));
            assertFalse(markers.contains("ICC_PROFILE"));
            assertFalse(markers.contains("Exif\0\0"));
            called.incrementAndGet();
            return new JSONObject().put("id",request).put("status","pending");
        });
        assertEquals(1,called.get());
        ReferenceReviewClient.drain(app,(method,body)->{throw new AssertionError("Already accepted");});
    }

    @Test public void deletingThePhotoWithdrawsTheQueuedReview() throws Exception {
        ReferenceReviewClient.setConsent(app,true);
        queuePhoto();
        String request=ReferenceAlbum.get(app).reviewRequest(photo);
        assertNotNull(request);
        ReferenceReviewClient.withdraw(app,request);
        AtomicInteger calls=new AtomicInteger();
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_withdraw",method);
            assertEquals(request,body.getString("p_request"));
            assertFalse(body.has("p_photo"));
            calls.incrementAndGet();
            return new JSONObject().put("id",request).put("status","withdrawn");
        });
        assertEquals(1,calls.get());
        ReferenceAlbum.get(app).remove(photo);
        assertNull(ReferenceAlbum.get(app).reviewRequest(photo));
    }

    @Test public void acceptedReviewIsWithdrawnWhenTheAnswerBecomesNo() throws Exception {
        ReferenceReviewClient.setConsent(app,true);
        queuePhoto();
        String request=ReferenceAlbum.get(app).reviewRequest(photo);
        assertNotNull(request);
        try {
            ReferenceReviewClient.drain(app,(method,body)->{throw new IOException("Response lost after accepting");});
            fail("Expected the lost response");
        } catch(IOException expected) {}
        ReferenceReviewClient.setConsent(app,false);
        AtomicInteger calls=new AtomicInteger();
        ReferenceReviewClient.drain(app,(method,body)->{
            assertEquals("focus_reference_withdraw",method);
            assertEquals(request,body.getString("p_request"));
            calls.incrementAndGet();
            return new JSONObject().put("id",request).put("status","withdrawn");
        });
        assertEquals(1,calls.get());
        ReferenceReviewClient.setConsent(app,true);
        ReferenceReviewClient.drain(app,(method,body)->{throw new AssertionError("Opted-out request must stay withdrawn");});
    }
}
