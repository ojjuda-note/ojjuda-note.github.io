package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

final class StudioExternalEdit {
    private StudioExternalEdit() {}

    static byte[] render(Context context, String provider, String key, String prompt, Uri first, Uri second) throws Exception {
        boolean gemini = "gemini".equals(provider);
        byte[] primary = jpeg(context, first);
        byte[] reference = second == null ? null : jpeg(context, second);
        String endpoint = gemini
                ? "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent"
                : "https://api.openai.com/v1/images/edits";
        HttpsURLConnection connection = (HttpsURLConnection)new URL(endpoint).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(180_000);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        try {
            if (gemini) {
                connection.setRequestProperty("x-goog-api-key", key);
                connection.setRequestProperty("Content-Type", "application/json");
                JSONArray parts = new JSONArray().put(new JSONObject().put("text", prompt)).put(part(primary));
                if (reference != null) parts.put(part(reference));
                JSONObject body = new JSONObject().put("contents", new JSONArray().put(new JSONObject().put("parts", parts)))
                        .put("generationConfig", new JSONObject().put("responseModalities", new JSONArray().put("IMAGE")));
                try (OutputStream out = connection.getOutputStream()) { write(out, body.toString()); }
            } else {
                String boundary = "Focus-" + UUID.randomUUID();
                connection.setRequestProperty("Authorization", "Bearer " + key);
                connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                try (OutputStream out = connection.getOutputStream()) {
                    field(out,boundary,"model","gpt-image-2.6-sunburst");
                    field(out,boundary,"prompt",prompt);
                    field(out,boundary,"quality","high");
                    field(out,boundary,"output_format","png");
                    photo(out,boundary,"primary.jpg",primary);
                    if (reference != null) photo(out,boundary,"reference.jpg",reference);
                    write(out,"--"+boundary+"--\r\n");
                }
            }
            if (connection.getResponseCode() != 200) throw new IOException("AI 제공업체 요청이 실패했어요");
            JSONObject response;
            try (InputStream input = connection.getInputStream()) {
                ByteArrayOutputStream json = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int count;
                while ((count = input.read(chunk)) != -1) {
                    if (json.size() + count > AiQualityRules.MAX_OUTPUT_BYTES * 2) {
                        throw new IOException("AI 응답이 너무 커요");
                    }
                    json.write(chunk, 0, count);
                }
                response = new JSONObject(new String(json.toByteArray(), StandardCharsets.UTF_8));
            }
            String encoded = null;
            if (gemini) {
                JSONArray parts = response.getJSONArray("candidates").getJSONObject(0).getJSONObject("content").getJSONArray("parts");
                for (int i=0; i<parts.length(); i++) {
                    JSONObject data = parts.getJSONObject(i).optJSONObject("inlineData");
                    if (data != null) { encoded = data.getString("data"); break; }
                }
            } else encoded = response.getJSONArray("data").getJSONObject(0).getString("b64_json");
            if (encoded == null) throw new IOException("AI 응답에 사진이 없어요");
            byte[] image = Base64.decode(encoded, Base64.DEFAULT);
            AiPhotoFiles.result(image);
            return image;
        } finally { connection.disconnect(); }
    }

    private static byte[] jpeg(Context context, Uri uri) throws IOException {
        Bitmap bitmap = AiPhotoFiles.decode(context, uri, 2048);
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 94, output)) throw new IOException("사진을 준비할 수 없어요");
            return output.toByteArray();
        } finally { bitmap.recycle(); }
    }

    private static JSONObject part(byte[] image) throws Exception {
        return new JSONObject().put("inlineData", new JSONObject().put("mimeType","image/jpeg")
                .put("data",Base64.encodeToString(image,Base64.NO_WRAP)));
    }

    private static void write(OutputStream out, String value) throws IOException {
        out.write(value.getBytes(StandardCharsets.UTF_8));
    }

    private static void field(OutputStream out, String b, String name, String value) throws IOException {
        write(out,"--"+b+"\r\nContent-Disposition: form-data; name=\""+name+"\"\r\n\r\n"+value+"\r\n");
    }

    private static void photo(OutputStream out, String b, String file, byte[] image) throws IOException {
        write(out,"--"+b+"\r\nContent-Disposition: form-data; name=\"image[]\"; filename=\""+file+"\"\r\nContent-Type: image/jpeg\r\n\r\n");
        out.write(image);
        write(out,"\r\n");
    }
}
