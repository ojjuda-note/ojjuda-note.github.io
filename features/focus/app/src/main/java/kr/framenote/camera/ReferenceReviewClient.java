package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.sqlite.SQLiteDatabase;
import android.graphics.Bitmap;
import android.util.AtomicFile;
import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Reference-photo previews enter this private, retryable queue only after a saved consent choice.
 * The numeric community statistics in CommunityLearning stay separate: nothing here is sent
 * unless the person answers '예' to the reference-photo review question.
 */
final class ReferenceReviewClient {
    static final String QUESTION = "참고 사진 축소본을 AI 학습·검토에 제공할까요?";
    static final String NOTICE = "‘예’를 선택한 뒤 추가하는 참고 사진부터 대상으로 해요.";
    static final String DETAILS = "예를 선택하면 이후 새로 추가하는 참고 사진의 축소본(최대 960px)과 장면 종류·밝기·색감·인물 위치·크기 정보를 검토 담당자에게 보내요. "
            + "위치·촬영 기기 같은 원본 메타데이터는 지운 뒤 보내요. 검토 담당자가 승인한 구도·색감 정보만 공동 참고 사진 학습 자료로 쓰여요. "
            + "사진을 삭제하거나 아니요를 선택하면 서버에 남은 내 사진도 함께 철회해요.";
    private static final String CHOICE = "referenceReview.choice";
    private static final String INSTALL = "referenceReview.install";
    private static final String GENERATION = "referenceReview.generation";
    private static final String ATTEMPTED = "referenceReview.attempted";
    private static final String WITHDRAWALS = "referenceReview.withdrawals";
    private static final String DISCARD_LEGACY = "referenceReview.discardLegacy";
    private static final String LOCAL_GENERATION = "localGeneration";
    private static final String SUBMIT = "focus_reference_submit", WITHDRAW = "focus_reference_withdraw";
    private static final long MAX_QUEUE_BYTES = 32L * 1024 * 1024;
    private static final ScheduledThreadPoolExecutor worker = new ScheduledThreadPoolExecutor(1);
    private static ScheduledFuture<?> pending;
    private static boolean delivering;
    private static volatile boolean consentWriteFailed;
    private static volatile boolean pendingOptOut;
    static { worker.setRemoveOnCancelPolicy(true); }

    // The album owns the photo → request link; only the row is added to the reference database.
    static void create(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS reference_reviews(photo INTEGER PRIMARY KEY, request TEXT NOT NULL)");
    }

    static boolean hasChoice(Context context) {
        return preferences(context).contains(CHOICE);
    }

    static boolean allowed(Context context) {
        return !consentWriteFailed && !needsOptOut(context) && preferences(context).getBoolean(CHOICE, true);
    }

    static boolean participating(Context context) {
        return preferences(context).contains(CHOICE) && allowed(context);
    }

    private static SharedPreferences preferences(Context context) {
        return CommunityLearning.preferences(context);
    }

    private static File directory(Context context) {
        return new File(context.getNoBackupFilesDir(), "reference-review");
    }

    private static File[] queued(Context context) {
        File[] files = directory(context).listFiles((dir, name) -> name.endsWith(".json"));
        return files == null ? new File[0] : files;
    }

    private static Set<String> ids(SharedPreferences prefs, String key) {
        return new HashSet<>(prefs.getStringSet(key, Collections.emptySet()));
    }

    private static File optOutMarker(Context app) {
        return new File(app.getNoBackupFilesDir(), "reference-review-opt-out");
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
        SharedPreferences prefs = preferences(context);
        Set<String> attempts = attempts(prefs);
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

    private static Set<String> attempts(SharedPreferences prefs) {
        return ids(prefs, ATTEMPTED);
    }

    private static synchronized String installation(SharedPreferences prefs) throws IOException {
        String value = prefs.getString(INSTALL, null);
        if (value != null) return value;
        value = UUID.randomUUID().toString().replace("-", "");
        if (!prefs.edit().putString(INSTALL, value).commit()) throw new IOException("기기 설정을 저장할 수 없어요.");
        return value;
    }

    private static boolean uuid(String value) {
        try { return value != null && UUID.fromString(value).toString().equals(value); }
        catch (IllegalArgumentException invalid) { return false; }
    }

    private static String scene(int kind) {
        switch (kind) {
            case ReferenceLook.PORTRAIT: return "portrait";
            case ReferenceLook.FULL: return "full";
            case ReferenceLook.HORIZON: return "horizon";
            case ReferenceLook.LAYOUT: return "layout";
            default: return "color";
        }
    }

    private static double round(float value) {
        return Float.isFinite(value) ? Math.round(value * 1000) / 1000.0 : 0;
    }

    static JSONObject look(ReferenceLook reference) throws JSONException {
        if (reference == null) throw new JSONException("No reference look");
        return new JSONObject().put("kind", scene(reference.kind))
                .put("x", round(reference.x)).put("y", round(reference.y)).put("size", round(reference.size))
                .put("light", round(reference.stats.light)).put("range", round(reference.stats.range))
                .put("warm", round(reference.stats.warm)).put("tint", round(reference.stats.tint))
                .put("saturation", round(reference.stats.saturation))
                .put("shutter_rate", reference.shutterRate).put("f_number", round(reference.fNumber));
    }

    /** Runs on the importer worker after the local photo row is committed; a retry keeps its request ID. */
    static void offer(Context context, long photo, Bitmap image, ReferenceLook reference) {
        Context app = context.getApplicationContext();
        if (photo <= 0 || image == null || reference == null) return;
        long epoch;
        synchronized (ReferenceReviewClient.class) {
            if (!participating(app)) return;
            epoch = preferences(app).getLong(GENERATION, 0);
        }
        JSONObject request;
        String id = UUID.randomUUID().toString();
        try {
            byte[] preview = DetailReviewClient.reviewJpeg(image);
            request = new JSONObject().put(LOCAL_GENERATION, epoch).put("p_request", id)
                    .put("p_install", installation(preferences(app)))
                    .put("p_look", look(reference)).put("p_scene", scene(reference.kind))
                    .put("p_luma", ApprovedDetailModel.light(ReferenceLook.sample(image)))
                    .put("p_consent", true)
                    .put("p_photo", Base64.encodeToString(preview, Base64.NO_WRAP));
        } catch (IOException | JSONException | RuntimeException failed) {
            return; /* The reference photo itself stays usable; only this review copy is skipped. */
        }
        synchronized (ReferenceReviewClient.class) {
            if (!participating(app) || epoch != preferences(app).getLong(GENERATION, 0)) return;
            try {
                File dir = directory(app);
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("검토 대기 사진을 저장할 수 없어요.");
                byte[] data = request.toString().getBytes(StandardCharsets.UTF_8);
                long bytes = data.length;
                for (File item : queued(app)) bytes += item.length();
                if (bytes > MAX_QUEUE_BYTES) throw new IOException("검토 대기 공간이 가득 찼어요.");
                File file = new File(dir, id + ".json");
                // Record the photo link first so deleting the photo always revokes this request.
                ReferenceAlbum.get(app).rememberReview(photo, id);
                AtomicFile atomic = new AtomicFile(file);
                FileOutputStream stream = atomic.startWrite();
                try { stream.write(data); atomic.finishWrite(stream); }
                catch (IOException error) { atomic.failWrite(stream); ReferenceAlbum.get(app).forgetReview(photo); throw error; }
                schedule(app);
            } catch (IOException | android.database.sqlite.SQLiteException unavailable) {
                /* A retry is unnecessary: the person can still add the photo again. */
            }
        }
    }

    /** The person deleted the photo: revoke the queued or already accepted submission. */
    static synchronized void withdraw(Context context, String request) {
        if (!uuid(request)) return;
        Context app = context.getApplicationContext();
        SharedPreferences prefs = preferences(app);
        Set<String> withdrawals = ids(prefs, WITHDRAWALS);
        if (!withdrawals.add(request)) { schedule(app); return; }
        if (!prefs.edit().putStringSet(WITHDRAWALS, withdrawals).commit()) return;
        File file = new File(directory(app), request + ".json");
        if (file.isFile()) new AtomicFile(file).delete();
        Set<String> attempts = attempts(prefs);
        if (attempts.remove(request)) prefs.edit().putStringSet(ATTEMPTED, attempts).apply();
        schedule(app);
    }

    private static boolean hasWork(Context app) {
        return needsOptOut(app) || !ids(preferences(app), WITHDRAWALS).isEmpty()
                || (participating(app) && queued(app).length != 0);
    }

    static synchronized void schedule(Context context) {
        Context app = context.getApplicationContext();
        if (!hasWork(app) || delivering || pending != null && !pending.isDone()) return;
        pending = worker.schedule(() -> deliver(app, 30), 1, TimeUnit.SECONDS);
    }

    private static void deliver(Context app, int retrySeconds) {
        synchronized (ReferenceReviewClient.class) {
            pending = null;
            delivering = true;
        }
        try { drain(app, new CommunityTransport()); }
        catch (IOException | JSONException ignored) { /* Retry with the same request ID. */ }
        finally {
            synchronized (ReferenceReviewClient.class) {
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
            JSONObject result = transport.call(WITHDRAW,
                    new JSONObject().put("p_request", id).put("p_install", install));
            if (!id.equals(result.getString("id")) || !"withdrawn".equals(result.getString("status")))
                throw new IOException("참고 사진 서버의 철회 응답을 확인할 수 없어요.");
            synchronized (ReferenceReviewClient.class) {
                Set<String> remaining = ids(prefs, WITHDRAWALS);
                remaining.remove(id);
                if (!prefs.edit().putStringSet(WITHDRAWALS, remaining).commit())
                    throw new IOException("철회 기록을 저장할 수 없어요.");
            }
        }
    }

    static void drain(Context app, CommunityLearning.Transport transport) throws IOException, JSONException {
        SharedPreferences prefs = preferences(app);
        synchronized (ReferenceReviewClient.class) {
            if (needsOptOut(app) && !persistConsent(app, false))
                throw new IOException("저장 공간이 확보되면 참여 중지를 다시 시도해요.");
        }
        withdrawPending(prefs, transport);
        File[] files = queued(app);
        Arrays.sort(files, Comparator.comparingLong(File::lastModified));
        for (File file : files) {
            JSONObject request;
            long epoch;
            synchronized (ReferenceReviewClient.class) {
                if (!participating(app) || !file.isFile()) continue;
                epoch = prefs.getLong(GENERATION, 0);
                request = new JSONObject(new String(new AtomicFile(file).readFully(), StandardCharsets.UTF_8));
                boolean stale = request.has(LOCAL_GENERATION)
                        ? request.getLong(LOCAL_GENERATION) != epoch : prefs.getBoolean(DISCARD_LEGACY, false);
                if (stale) {
                    new AtomicFile(file).delete();
                    continue;
                }
                request.remove(LOCAL_GENERATION);
                Set<String> attempts = attempts(prefs);
                attempts.add(request.getString("p_request"));
                if (!prefs.edit().putStringSet(ATTEMPTED, attempts).commit())
                    throw new IOException("검토 전송 기록을 저장할 수 없어요.");
            }
            JSONObject result = transport.call(SUBMIT, request);
            String status = result.getString("status");
            if (!request.getString("p_request").equals(result.getString("id"))
                    || !("pending".equals(status) || "approved".equals(status) || "rejected".equals(status) || "withdrawn".equals(status)))
                throw new IOException("참고 사진 서버의 접수 정보를 확인할 수 없어요.");
            boolean revoked;
            synchronized (ReferenceReviewClient.class) {
                revoked = epoch != prefs.getLong(GENERATION, 0) || !participating(app);
                if (!revoked) {
                    new AtomicFile(file).delete();
                    Set<String> attempts = attempts(prefs);
                    attempts.remove(request.getString("p_request"));
                    if (!prefs.edit().putStringSet(ATTEMPTED, attempts).commit())
                        throw new IOException("검토 접수 기록을 저장할 수 없어요.");
                }
            }
            if (revoked) withdrawPending(prefs, transport);
        }
    }
}
