package kr.framenote.camera;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.util.Base64;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DetailLearningFlowTest {
    private Context app;
    private SharedPreferences prefs;
    private Bitmap before, after;
    private final String id = UUID.randomUUID().toString();
    private final int[] settings = new int[DetailedRetouch.KEYS.length];

    @Before public void start() {
        app = RuntimeEnvironment.getApplication();
        prefs = CommunityLearning.preferences(app);
        DetailReviewClient.setConsent(app, false);
        prefs.edit().clear().commit();
        settings[0] = 27; settings[9] = -40;
        before = Bitmap.createBitmap(320, 420, Bitmap.Config.ARGB_8888); before.eraseColor(Color.DKGRAY);
        after = before.copy(Bitmap.Config.ARGB_8888, true);
        new android.graphics.Canvas(after).drawColor(Color.LTGRAY);
    }

    @After public void stop() {
        DetailReviewClient.setConsent(app, false);
        before.recycle(); after.recycle();
    }

    private void enqueue() throws IOException { DetailReviewClient.enqueue(app,id,before,after,settings); }

    @Test public void defaultYesIsVisibleButImagesRequireAnExplicitSavedChoice() throws Exception {
        assertTrue(DetailReviewClient.allowed(app));
        assertFalse(DetailReviewClient.hasChoice(app));
        enqueue();
        DetailReviewClient.setConsent(app, false);
        enqueue();
        DetailReviewClient.drain(app,(method,request)->{throw new AssertionError("No upload expected");});
        DetailReviewClient.setConsent(app,true);
        enqueue();
        DetailReviewClient.setConsent(app,false);
        DetailReviewClient.setConsent(app,true);
        DetailReviewClient.drain(app,(method,request)->{throw new AssertionError("Old pair must stay removed");});
    }

    @Test public void sendsOnlyMatchedManualPairsAndAcknowledgesOnceAfterOfflineRetry() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue(); enqueue();
        try {
            DetailReviewClient.drain(app,(method,request)->{throw new IOException("offline");});
            fail();
        } catch(IOException expected) {}
        AtomicInteger called = new AtomicInteger();
        DetailReviewClient.drain(app,(method,request)->{
            assertEquals("focus_detail_submit",method);
            assertEquals("manual", request.getString("p_source"));
            assertTrue(request.getBoolean("p_consent"));
            assertFalse(request.has("localGeneration"));
            assertEquals(id,request.getString("p_request"));
            assertEquals("mixed",request.getString("p_scene"));
            assertEquals(DetailedRetouch.KEYS.length,request.getJSONObject("p_settings").length());
            assertEquals(-40,request.getJSONObject("p_settings").getInt("waist_width"));
            assertEquals(68,request.getInt("p_luma"),1);
            byte[] original=Base64.decode(request.getString("p_before"), Base64.DEFAULT);
            byte[] edited=Base64.decode(request.getString("p_photo"),Base64.DEFAULT);
            assertFalse(java.util.Arrays.equals(original,edited));
            for(byte[] jpeg:new byte[][]{original,edited}){
                Bitmap b=android.graphics.BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
                assertEquals(320,b.getWidth());assertEquals(420,b.getHeight());b.recycle();
                String markers=new String(jpeg,java.nio.charset.StandardCharsets.ISO_8859_1);
                assertFalse(markers.contains("ICC_PROFILE"));assertFalse(markers.contains("JFIF"));
                assertFalse(markers.contains("Exif\0\0"));assertTrue(jpeg.length<=384*1024);
            }
            called.incrementAndGet();
            return new JSONObject().put("id",id).put("status","pending");
        });
        assertEquals(1,called.get());
        DetailReviewClient.drain(app,(method,request)->{throw new AssertionError("Already accepted");});
    }

    @Test public void withdrawalSurvivesMissingUploadReceiptAndReenrollment() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        try {
            DetailReviewClient.drain(app, (method, request) -> {
                assertEquals("focus_detail_submit", method);
                assertEquals(id, request.getString("p_request"));
                throw new IOException("Response lost after accepting the pair");
            });
            fail("Expected the lost response");
        } catch (IOException expected) {}
        DetailReviewClient.setConsent(app, false);
        DetailReviewClient.setConsent(app, true);
        AtomicInteger calls = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_withdraw", method);
            assertEquals(id, request.getString("p_request"));
            assertFalse(request.has("p_photo"));
            assertFalse(request.has("p_before"));
            calls.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, calls.get());
    }

    @Test public void interruptedWithdrawalRetriesWithoutResendingPhotoWhileOptedOut() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        try {
            DetailReviewClient.drain(app, (method, request) -> {
                if ("focus_detail_submit".equals(method)) {
                    DetailReviewClient.setConsent(app, false);
                    return new JSONObject().put("id", id).put("status", "pending");
                }
                assertEquals("focus_detail_withdraw", method);
                throw new IOException("Offline during withdrawal");
            });
            fail("Expected the interrupted withdrawal");
        } catch (IOException expected) {}
        AtomicInteger attempts = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_withdraw", method);
            assertEquals(2, request.length());
            assertEquals(id, request.getString("p_request"));
            attempts.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, attempts.get());
        DetailReviewClient.drain(app, (m, r) -> { throw new AssertionError("Already withdrawn"); });
    }

    @Test public void unconfirmedWithdrawalOfLegacyQueueSurvivesWrongServerReceipt() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        prefs.edit().remove("detailReview.attempted").commit();
        DetailReviewClient.setConsent(app, false);
        try {
            DetailReviewClient.drain(app, (method, request) -> {
                assertEquals("focus_detail_withdraw", method);
                assertEquals(2, request.length());
                return new JSONObject().put("id", UUID.randomUUID().toString()).put("status", "withdrawn");
            });
            fail("A receipt for a different ID must be retried");
        } catch (IOException expected) {}
        AtomicInteger calls = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_withdraw", method);
            assertEquals(id, request.getString("p_request"));
            assertEquals(2, request.length());
            calls.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, calls.get());
    }

    @Test public void leftoverQueueFileAfterOptOutCannotResendWhenReenrolled() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        java.io.File folder = new java.io.File(app.getNoBackupFilesDir(), "detail-review");
        java.io.File file = new java.io.File(folder, id + ".json");
        byte[] oldBytes = java.nio.file.Files.readAllBytes(file.toPath());
        DetailReviewClient.setConsent(app, false);
        java.nio.file.Files.write(file.toPath(), oldBytes);
        DetailReviewClient.setConsent(app, true);
        DetailReviewClient.drain(app, (method, request) -> { throw new AssertionError("Old photo must stay private"); });
        assertFalse(file.exists());
    }

    @Test public void legacyPairLeftOnDiskCannotResendAfterNewConsent() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        java.io.File folder = new java.io.File(app.getNoBackupFilesDir(), "detail-review");
        java.nio.file.Path path = new java.io.File(folder, id + ".json").toPath();
        JSONObject legacy = new JSONObject(new String(java.nio.file.Files.readAllBytes(path),
                java.nio.charset.StandardCharsets.UTF_8));
        legacy.remove("localGeneration");
        byte[] oldBytes = legacy.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
        java.nio.file.Files.write(path, oldBytes);
        prefs.edit().remove("detailReview.attempted").commit();
        DetailReviewClient.setConsent(app, false);
        java.nio.file.Files.write(path, oldBytes);
        DetailReviewClient.setConsent(app, true);
        AtomicInteger withdrawals = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_withdraw", method);
            assertEquals(2, request.length());
            withdrawals.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, withdrawals.get());
        assertFalse(java.nio.file.Files.exists(path));
    }

    @Test public void serverConfirmedWithdrawalEndsRetriesForThisPair() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        AtomicInteger calls = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_submit", method);
            calls.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, calls.get());
        DetailReviewClient.drain(app, (method, request) -> { throw new AssertionError("Already withdrawn"); });
    }

    @Test public void failedConsentWriteRetainsWithdrawalAndBlocksPhotosThroughRestart() throws Exception {
        DetailReviewClient.setConsent(app, true);
        enqueue();
        try {
            DetailReviewClient.drain(app, (method, request) -> { throw new IOException("Lost receipt"); });
            fail("Upload receipt is missing");
        } catch (IOException expected) {}
        SharedPreferences.Editor failed = (SharedPreferences.Editor) java.lang.reflect.Proxy.newProxyInstance(
                SharedPreferences.Editor.class.getClassLoader(), new Class<?>[]{SharedPreferences.Editor.class},
                (proxy, method, args) -> method.getName().equals("commit") ? false : proxy);
        SharedPreferences unavailable = (SharedPreferences) java.lang.reflect.Proxy.newProxyInstance(
                SharedPreferences.class.getClassLoader(), new Class<?>[]{SharedPreferences.class},
                (proxy, method, args) -> method.getName().equals("edit") ? failed : method.invoke(prefs, args));
        Context fault = new android.content.ContextWrapper(app) {
            @Override public SharedPreferences getSharedPreferences(String name, int mode) { return unavailable; }
            @Override public Context getApplicationContext() { return this; }
        };
        assertFalse(DetailReviewClient.setConsent(fault, false));
        assertFalse(DetailReviewClient.allowed(fault));
        try {
            DetailReviewClient.drain(fault, (method, request) -> { throw new AssertionError("Photo must stay blocked"); });
            fail("Withdrawal must wait until it can be recorded");
        } catch (IOException expected) {}
        for (String field : new String[]{"pendingOptOut", "consentWriteFailed"}) {
            java.lang.reflect.Field memory = DetailReviewClient.class.getDeclaredField(field);
            memory.setAccessible(true);
            memory.setBoolean(null, false);
        }
        assertFalse(DetailReviewClient.allowed(app));
        AtomicInteger count = new AtomicInteger();
        DetailReviewClient.drain(app, (method, request) -> {
            assertEquals("focus_detail_withdraw", method);
            assertEquals(2, request.length());
            count.incrementAndGet();
            return new JSONObject().put("id", id).put("status", "withdrawn");
        });
        assertEquals(1, count.get());
        assertFalse(DetailReviewClient.allowed(app));
    }

    @Test public void noIdenticalUneditedOrUnpairedSubmission() throws Exception {
        DetailReviewClient.setConsent(app,true);
        try { DetailReviewClient.enqueue(app,id,before,before,settings); fail(); } catch(IOException expected) {}
        try { DetailReviewClient.enqueue(app,id,before,after,new int[DetailedRetouch.KEYS.length]); fail(); } catch(IOException expected) {}
        Bitmap odd=Bitmap.createBitmap(80,80,Bitmap.Config.ARGB_8888);
        try { DetailReviewClient.enqueue(app,id,before,odd,settings); fail(); } catch(IOException expected) {} finally { odd.recycle(); }
        DetailReviewClient.drain(app,(method,request)->{throw new AssertionError("No manual pair");});
    }

    private static JSONObject groups(int count, int value) throws Exception {
        JSONObject result = new JSONObject();
        for (String kind:new String[]{"face","body"}) {
            JSONObject settings = new JSONObject();
            boolean face = kind.equals("face");
            for (DetailControl control : DetailControl.ALL) if (control.body != face) settings.put(control.key,value);
            result.put(kind,new JSONObject().put("count",count).put("settings",settings));
        }
        return result;
    }

    @Test public void legacyModelsAndPerControlLightingFallBackIndependently() throws Exception {
        JSONObject old = groups(7,30);
        for (DetailControl control : DetailControl.ALL) if (control.ordinal() >= 13)
            old.getJSONObject(control.body ? "body" : "face").getJSONObject("settings").remove(control.key);
        int[] saved = ApprovedDetailModel.decode(new JSONObject().put("version",1).put("groups",old),128);
        assertEquals(11,saved[0]);
        assertEquals(0,saved[DetailControl.CHIN_LENGTH.ordinal()]);

        JSONObject global = groups(7,30), indoor = groups(4,-60);
        for (JSONObject groups : new JSONObject[]{global,indoor}) {
            for (String name : new String[]{"face","body"}) {
                JSONObject category = groups.getJSONObject(name), observations = new JSONObject();
                for (DetailControl control : DetailControl.ALL) if (control.body == name.equals("body"))
                    observations.put(control.key, category.getInt("count"));
                category.put("observations",observations);
            }
        }
        String chin = DetailControl.CHIN_LENGTH.key;
        global.getJSONObject("face").getJSONObject("observations").put(chin,1);
        indoor.getJSONObject("face").getJSONObject("observations").put(chin,0);
        JSONObject model = new JSONObject().put("version",1).put("groups",global)
                .put("lighting",new JSONObject().put("normal",indoor));
        int[] blended = ApprovedDetailModel.decode(model,128);
        assertEquals(5,blended[DetailControl.CHIN_LENGTH.ordinal()]);
        assertEquals(-22,blended[DetailControl.EYE_TILT.ordinal()]);
        assertEquals(-22,blended[DetailControl.CALF_WIDTH.ordinal()]);
    }

    @Test public void newFaceAndLimbSettingsRouteToTheRightReviewGroup() throws Exception {
        int[] edits = new int[DetailControl.ALL.length];
        edits[DetailControl.SKIN_WARMTH.ordinal()] = 3;
        assertEquals("face",DetailReviewClient.scene(edits));
        edits[DetailControl.THIGH_WIDTH.ordinal()] = -7;
        assertEquals("mixed",DetailReviewClient.scene(edits));
        edits[DetailControl.SKIN_WARMTH.ordinal()] = 0;
        assertEquals("body",DetailReviewClient.scene(edits));
    }

    @Test public void lightingAndSwitchesControlDownloadedAdjustmentsAndOfflineExpiry() throws Exception {
        JSONObject lighting=new JSONObject().put("low",groups(2,60)).put("normal",groups(0,0)).put("bright",groups(5,-80));
        JSONObject model=new JSONObject().put("version",1).put("groups",groups(7,10)).put("lighting",lighting);
        long now=8*CommunityLearning.DAY;
        ApprovedDetailModel.sync(prefs,(method,request)->model,now);
        int[] dark={Color.BLACK},normal={Color.GRAY},bright={Color.WHITE};
        assertEquals(17,ApprovedDetailModel.cached(prefs,now,dark)[0]);
        assertEquals(4,ApprovedDetailModel.cached(prefs,now,normal)[0]);
        assertEquals(-29,ApprovedDetailModel.cached(prefs,now,bright)[0]);
        prefs.edit().putBoolean("naturalProportions",false).apply();
        assertEquals(0,ApprovedDetailModel.cached(prefs,now,bright)[9]);
        prefs.edit().putBoolean(CommunityLearning.USE,false).apply();assertNull(ApprovedDetailModel.cached(prefs,now,dark));
        prefs.edit().putBoolean(CommunityLearning.USE,true).apply();
        assertNull(ApprovedDetailModel.cached(prefs,now+8*CommunityLearning.DAY,dark));
    }
}
