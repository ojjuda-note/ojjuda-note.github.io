package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.util.Base64;
import android.util.AtomicFile;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/** Only deliberately saved detailed edits enter this private, retryable outgoing queue. */
final class DetailReviewClient {
    private static final String CHOICE = "detailReview.choice";
    private static final String INSTALL = "detailReview.install";
    private static final String GENERATION = "detailReview.generation";
    private static final String ATTEMPTED = "detailReview.attempted";
    private static final String WITHDRAWALS = "detailReview.withdrawals";
    private static final String DISCARD_LEGACY = "detailReview.discardLegacy";
    private static final String LOCAL_GENERATION = "localGeneration";
    private static final int MAX_JPEG = 384 * 1024;
    private static final long MAX_QUEUE_BYTES = 32L * 1024 * 1024;
    private static final ScheduledThreadPoolExecutor worker = new ScheduledThreadPoolExecutor(1);
    private static ScheduledFuture<?> pending;
    private static boolean delivering;
    private static volatile boolean consentWriteFailed;
    private static volatile boolean pendingOptOut;
    static { worker.setRemoveOnCancelPolicy(true); }

    static boolean hasChoice(Context context) {
        return CommunityLearning.preferences(context).contains(CHOICE);
    }

    static boolean allowed(Context context) {
        return !consentWriteFailed && !needsOptOut(context)
                && CommunityLearning.preferences(context).getBoolean(CHOICE, true);
    }

    private static boolean participating(Context context) {
        return hasChoice(context) && allowed(context) && !PhotoLearning.changing(context);
    }

    private static File directory(Context context) {
        return new File(context.getNoBackupFilesDir(), "detail-review");
    }

    private static File[] queued(Context context) {
        File[] files = directory(context).listFiles((dir, name) -> name.endsWith(".json"));
        return files == null ? new File[0] : files;
    }

    private static Set<String> ids(SharedPreferences prefs, String key) {
        return new HashSet<>(prefs.getStringSet(key, Collections.emptySet()));
    }

    // Older versions kept the photo pair across a timeout but did not record the send attempt.
    private static Set<String> attempted(Context app, SharedPreferences prefs) {
        if (prefs.contains(ATTEMPTED)) return ids(prefs, ATTEMPTED);
        Set<String> legacy = new HashSet<>();
        for (File file : queued(app)) {
            String name = file.getName();
            String id = name.substring(0, name.length() - ".json".length());
            try {
                if (UUID.fromString(id).toString().equals(id)) legacy.add(id);
            } catch (IllegalArgumentException ignored) { }
        }
        return legacy;
    }

    private static File optOutMarker(Context app) {
        return new File(app.getNoBackupFilesDir(), "detail-review-opt-out");
    }

    private static boolean needsOptOut(Context app) {
        return pendingOptOut || optOutMarker(app).isFile();
    }

    static synchronized boolean setConsent(Context context, boolean yes) {
        if (yes && needsOptOut(context) && !persistConsent(context, false)) return false;
        boolean saved = persistConsent(context, yes);
        schedule(context);
        return saved;
    }

    private static boolean persistConsent(Context context, boolean yes) {
        SharedPreferences prefs = CommunityLearning.preferences(context);
        Set<String> attempts = attempted(context, prefs);
        SharedPreferences.Editor editor = prefs.edit().putBoolean(CHOICE, yes);
        if (!yes) {
            Set<String> withdrawals = ids(prefs, WITHDRAWALS);
            withdrawals.addAll(attempts);
            attempts.clear();
            editor.putBoolean(DISCARD_LEGACY, true).putStringSet(WITHDRAWALS, withdrawals)
                    .putLong(GENERATION, prefs.getLong(GENERATION, 0) + 1);
        }
        if (!editor.putStringSet(ATTEMPTED, attempts).commit()) {
            consentWriteFailed = true;
            if (!yes) {
                pendingOptOut = true;
                try { optOutMarker(context).createNewFile(); }
                catch (IOException ignored) { /* Keep the request in memory until storage recovers. */ }
            }
            return false;
        }
        consentWriteFailed = false;
        if (!yes) {
            File[] files = directory(context).listFiles();
            if (files != null) for (File file : files) file.delete();
            File marker = optOutMarker(context);
            pendingOptOut = marker.exists() && !marker.delete();
            if (pending != null) pending.cancel(false);
            pending = null;
        }
        return !pendingOptOut;
    }

    private static synchronized String installation(SharedPreferences prefs) throws IOException {
        String value = prefs.getString(INSTALL, null);
        if (value != null) return value;
        value = UUID.randomUUID().toString().replace("-", "");
        if (!prefs.edit().putString(INSTALL, value).commit()) throw new IOException("기기 설정을 저장할 수 없어요.");
        return value;
    }

    static byte[] reviewJpeg(Bitmap source) throws IOException {
        int width = source.getWidth(), height = source.getHeight();
        float scale = Math.min(1, 960f / Math.max(width, height));
        int w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
        Bitmap image = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        try {
            // Drawing the pixels into a fresh sRGB image discards original EXIF, GPS, gain map and filename.
            new android.graphics.Canvas(image).drawBitmap(source, null, new android.graphics.Rect(0,0,w,h),
                    new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG));
            for (int quality : new int[]{84, 72, 58, 42}) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                if (!image.compress(Bitmap.CompressFormat.JPEG, quality, out)) break;
                if (out.size() <= MAX_JPEG) return jpegPixels(out.toByteArray());
            }
            throw new IOException("검토용 사진을 만들 수 없어요.");
        } finally {
            image.recycle();
        }
    }

    // Skia can attach an ICC APP2 segment even to a newly drawn sRGB bitmap.
    // The server accepts only pixel data and codec tables. This input is our own baseline encoder's output.
    static byte[] jpegPixels(byte[] jpeg) throws IOException {
        if (jpeg.length < 4 || jpeg[0] != (byte)0xff || jpeg[1] != (byte)0xd8)
            throw new IOException("Invalid preview JPEG");
        ByteArrayOutputStream clean = new ByteArrayOutputStream(jpeg.length);
        clean.write(jpeg,0,2);
        int offset = 2;
        while (offset + 4 <= jpeg.length && jpeg[offset] == (byte)0xff) {
            int marker = jpeg[offset+1] & 255;
            if (marker == 0xda) {
                clean.write(jpeg,offset,jpeg.length-offset);
                return clean.toByteArray();
            }
            int length = (jpeg[offset+2] & 255) * 256 + (jpeg[offset+3] & 255);
            if (length < 2 || length > jpeg.length-offset-2) break;
            if ((marker < 0xe0 || marker > 0xef) && marker != 0xfe) clean.write(jpeg,offset,length+2);
            offset += length+2;
        }
        throw new IOException("Invalid preview header");
    }

    static JSONObject settings(int[] values) throws JSONException {
        if (values == null || values.length != DetailedRetouch.KEYS.length) throw new JSONException("Invalid edits");
        JSONObject result = new JSONObject();
        for (int i = 0; i < values.length; i++) {
            if (values[i] < -100 || values[i] > 100) throw new JSONException("Invalid edit value");
            result.put(DetailedRetouch.KEYS[i], values[i]);
        }
        return result;
    }

    static String scene(int[] values) throws JSONException {
        boolean face = false, body = false;
        for (int i = 0; i < values.length; i++) {
            if (values[i] == 0) continue;
            if (DetailedRetouch.isBody(i)) body = true; else face = true;
        }
        if (!face && !body) throw new JSONException("No edits");
        return face && body ? "mixed" : face ? "face" : "body";
    }

    static final class IdenticalReview extends IOException {
        IdenticalReview(){super("검토용 사진에서 보정 차이가 보이지 않아요.");}
    }

    /** Runs on an editor worker after the local gallery save; a retry carries the same UUID. */
    static void enqueue(Context context, String id, Bitmap before, Bitmap preview, int[] values) throws IOException {
        Context app = context.getApplicationContext();
        if (!UUID.fromString(id).toString().equals(id)) throw new IOException("Invalid photo ID");
        long epoch;
        synchronized (DetailReviewClient.class) {
            if (!participating(app)) return;
            epoch = CommunityLearning.preferences(app).getLong(GENERATION, 0);
        }
        JSONObject request;
        try {
            if (before.getWidth() != preview.getWidth() || before.getHeight() != preview.getHeight())
                throw new IOException("보정 전후 사진 크기가 달라요.");
            byte[] originalPreview = reviewJpeg(before);
            byte[] editedPreview = reviewJpeg(preview);
            if (Arrays.equals(originalPreview, editedPreview))
                throw new IdenticalReview();
            request = new JSONObject().put(LOCAL_GENERATION, epoch).put("p_request", id).put("p_settings", settings(values))
                    .put("p_luma", ApprovedDetailModel.light(ReferenceLook.sample(before)))
                    .put("p_source", "manual").put("p_scene", scene(values)).put("p_consent", true)
                    .put("p_install", installation(CommunityLearning.preferences(app)))
                    .put("p_before", Base64.encodeToString(originalPreview, Base64.NO_WRAP))
                    .put("p_photo", Base64.encodeToString(editedPreview, Base64.NO_WRAP));
        } catch (JSONException error) { throw new IOException(error); }
        synchronized (DetailReviewClient.class) {
            if (!participating(app) || epoch != CommunityLearning.preferences(app).getLong(GENERATION, 0)) return;
            SharedPreferences prefs = CommunityLearning.preferences(app);
            if (!prefs.contains(ATTEMPTED) && !prefs.edit().putStringSet(ATTEMPTED, attempted(app, prefs)).commit())
                throw new IOException("검토 전송 기록을 저장할 수 없어요.");
            File dir = directory(app);
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("검토 대기 사진을 저장할 수 없어요.");
            File file = new File(dir, id + ".json");
            if (!file.exists()) {
                byte[] data = request.toString().getBytes(StandardCharsets.UTF_8);
                long bytes = data.length;
                for (File item : queued(app)) bytes += item.length();
                if (bytes > MAX_QUEUE_BYTES) throw new IOException("검토 대기 공간이 가득 찼어요.");
                AtomicFile atomic = new AtomicFile(file);
                FileOutputStream stream = atomic.startWrite();
                try { stream.write(data); atomic.finishWrite(stream); }
                catch (IOException error) { atomic.failWrite(stream); throw error; }
            }
            schedule(app);
        }
    }

    private static boolean hasWork(Context app) {
        return needsOptOut(app) || !ids(CommunityLearning.preferences(app), WITHDRAWALS).isEmpty()
                || (participating(app) && queued(app).length != 0);
    }

    static synchronized void schedule(Context context) {
        Context app = context.getApplicationContext();
        if (!hasWork(app) || delivering || pending != null && !pending.isDone()) return;
        pending = worker.schedule(() -> deliver(app, 30), 1, TimeUnit.SECONDS);
    }

    private static void deliver(Context app, int retrySeconds) {
        synchronized (DetailReviewClient.class) {
            pending = null;
            delivering = true;
        }
        try { drain(app, new CommunityTransport()); }
        catch (IOException | JSONException ignored) { /* Retry with the same request ID. */ }
        finally {
            synchronized (DetailReviewClient.class) {
                delivering = false;
                if (hasWork(app))
                    pending = worker.schedule(() -> deliver(app, Math.min(3600, retrySeconds * 2)), retrySeconds, TimeUnit.SECONDS);
            }
        }
    }

    private static void withdrawPending(SharedPreferences prefs, CommunityLearning.Transport transport)
            throws IOException, JSONException {
        for (String id : ids(prefs, WITHDRAWALS)) {
            String install = prefs.getString(INSTALL, null);
            if (install == null) throw new IOException("철회 요청의 기기 정보를 찾을 수 없어요.");
            JSONObject result = transport.call("focus_detail_withdraw",
                    new JSONObject().put("p_request", id).put("p_install", install));
            if (!id.equals(result.getString("id")) || !"withdrawn".equals(result.getString("status")))
                throw new IOException("검토 서버의 철회 응답을 확인할 수 없어요.");
            synchronized (DetailReviewClient.class) {
                Set<String> remaining = ids(prefs, WITHDRAWALS);
                remaining.remove(id);
                if (!prefs.edit().putStringSet(WITHDRAWALS, remaining).commit())
                    throw new IOException("철회 기록을 저장할 수 없어요.");
            }
        }
    }

    static void drain(Context app, CommunityLearning.Transport transport) throws IOException, JSONException {
        SharedPreferences prefs = CommunityLearning.preferences(app);
        synchronized (DetailReviewClient.class) {
            if (needsOptOut(app) && !persistConsent(app, false))
                throw new IOException("저장 공간이 확보되면 참여 중지를 다시 시도해요.");
        }
        withdrawPending(prefs, transport);
        File[] files = queued(app);
        Arrays.sort(files, Comparator.comparingLong(File::lastModified));
        for (File file : files) {
            JSONObject request;
            long epoch;
            synchronized (DetailReviewClient.class) {
                if (!participating(app) || !file.isFile()) continue;
                epoch = CommunityLearning.preferences(app).getLong(GENERATION, 0);
                request = new JSONObject(new String(new AtomicFile(file).readFully(), StandardCharsets.UTF_8));
                boolean stale = request.has(LOCAL_GENERATION)
                        ? request.getLong(LOCAL_GENERATION) != epoch : prefs.getBoolean(DISCARD_LEGACY, false);
                if (stale) {
                    new AtomicFile(file).delete();
                    continue;
                }
                request.remove(LOCAL_GENERATION);
                Set<String> attempts = attempted(app, prefs);
                attempts.add(request.getString("p_request"));
                if (!prefs.edit().putStringSet(ATTEMPTED, attempts).commit())
                    throw new IOException("검토 전송 기록을 저장할 수 없어요.");
            }
            JSONObject result = transport.call("focus_detail_submit", request);
            String status = result.getString("status");
            if (!request.getString("p_request").equals(result.getString("id"))
                    || !("pending".equals(status) || "approved".equals(status) || "rejected".equals(status) || "withdrawn".equals(status)))
                throw new IOException("검토 서버의 접수 정보를 확인할 수 없어요.");
            boolean revoked;
            synchronized (DetailReviewClient.class) {
                revoked = epoch != prefs.getLong(GENERATION, 0) || !participating(app);
                if (!revoked) {
                    new AtomicFile(file).delete();
                    Set<String> attempts = ids(prefs, ATTEMPTED);
                    // Keep accepted IDs so a later opt-out can withdraw acknowledged photos too.
                    if ("rejected".equals(status) || "withdrawn".equals(status)) attempts.remove(request.getString("p_request"));
                    if (!prefs.edit().putStringSet(ATTEMPTED, attempts).commit())
                        throw new IOException("검토 접수 기록을 저장할 수 없어요.");
                }
            }
            if (revoked) withdrawPending(prefs, transport);
        }
    }
}
