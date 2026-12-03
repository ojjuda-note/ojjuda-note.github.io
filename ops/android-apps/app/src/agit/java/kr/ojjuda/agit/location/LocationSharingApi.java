package kr.ojjuda.agit.location;

import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Only this fixed, scoped endpoint is available to the native location feature. */
final class LocationSharingApi {
    private static final String ENDPOINT = "https://ziezbdjofcugznowiuda.supabase.co/rest/v1/rpc/doori_location_background";
    // Public publishable API key; no member access/refresh token is ever sent to the app.
    private static final String PUBLIC_KEY = "sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo";
    static final ExecutorService IO = Executors.newFixedThreadPool(2);

    private LocationSharingApi() {}

    static final class Failure extends IOException {
        final boolean terminal;
        Failure(boolean terminal) { super("Location sharing request failed"); this.terminal = terminal; }
    }

    static final class Grant {
        final String token;
        final long expiresAt;
        final String ownerName;
        final String partnerName;
        Grant(String token, long expiresAt, String ownerName, String partnerName) {
            this.token = token; this.expiresAt = expiresAt;
            this.ownerName = ownerName; this.partnerName = partnerName;
        }
    }

    static Grant claim(String code) throws IOException {
        if (!LocationSharePolicy.validSecret(code)) throw new Failure(true);
        JSONObject response = call("claim", object("handoff_code", code));
        String token = response.optString("upload_token", "");
        long expires = response.optLong("expires_at", 0);
        if (!LocationSharePolicy.validSecret(token) || !LocationSharePolicy.validExpiry(expires, System.currentTimeMillis())
                || response.optInt("interval_seconds", 0) != 600) {
            stopLater(token);
            throw new Failure(true);
        }
        return new Grant(token, expires, safeName(response.optString("owner_name"), "내 계정"),
                safeName(response.optString("partner_name"), "연결한 상대"));
    }

    static void start(Grant grant) throws IOException {
        JSONObject response = call("start", object("upload_token", grant.token));
        if (!response.optBoolean("ok") || response.optLong("expires_at", 0) != grant.expiresAt) throw new Failure(true);
    }

    static void status(Grant grant) throws IOException {
        JSONObject response = call("status", object("upload_token", grant.token));
        if (!response.optBoolean("ok") || response.optLong("expires_at", 0) != grant.expiresAt) throw new Failure(true);
    }

    static boolean point(Grant grant, double lat, double lng, float accuracy, long sampledAt) throws IOException {
        JSONObject payload = object("upload_token", grant.token);
        try {
            payload.put("lat", lat).put("lng", lng).put("accuracy", accuracy).put("sampled_at", sampledAt);
        } catch (JSONException ignored) { throw new Failure(true); }
        JSONObject response = call("point", payload);
        if (!response.optBoolean("ok") || response.optLong("expires_at", 0) != grant.expiresAt) throw new Failure(true);
        return response.optBoolean("accepted", false);
    }

    static void stopLater(String token) {
        if (!LocationSharePolicy.validSecret(token)) return;
        IO.execute(() -> {
            try { call("stop", object("upload_token", token)); }
            catch (IOException ignored) { /* Local stop is immediate; the server lease expires independently. */ }
        });
    }

    private static JSONObject object(String key, String value) throws Failure {
        try { return new JSONObject().put(key, value); }
        catch (JSONException ignored) { throw new Failure(true); }
    }

    private static String safeName(String value, String fallback) {
        if (value == null) return fallback;
        String clean = value.replaceAll("[\\p{Cntrl}\\p{Cf}]", "").trim();
        if (clean.isEmpty()) return fallback;
        return clean.length() <= 80 ? clean : clean.substring(0, 80);
    }

    private static JSONObject call(String action, JSONObject payload) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(ENDPOINT).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(10_000);
        connection.setReadTimeout(10_000);
        connection.setRequestMethod("POST");
        connection.setRequestProperty("apikey", PUBLIC_KEY);
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setRequestProperty("Accept", "application/json");
        connection.setDoOutput(true);
        try {
            byte[] body = new JSONObject().put("action", action).put("payload", payload)
                    .toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(body.length);
            try (java.io.OutputStream output = connection.getOutputStream()) { output.write(body); }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new Failure(status >= 300 && status < 500);
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[1024];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (output.size() + count > 8192) throw new Failure(true);
                    output.write(buffer, 0, count);
                }
                return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            }
        } catch (JSONException ignored) {
            throw new Failure(true);
        } finally {
            connection.disconnect();
        }
    }
}
