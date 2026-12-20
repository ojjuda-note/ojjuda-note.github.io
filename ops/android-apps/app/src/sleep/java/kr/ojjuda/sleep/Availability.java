package kr.ojjuda.sleep;

import androidx.media3.datasource.cache.ContentMetadata;
import androidx.media3.datasource.cache.SimpleCache;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/** Check a bounded prefix, never a full download for the library. */
@androidx.media3.common.util.UnstableApi
final class Availability {
    private Availability() {}

    static boolean check(SimpleCache cache, Theme item) {
        return item.canProbe() && item.playable(file(cache,item.video,true),file(cache,item.audio,false));
    }

    private static boolean file(SimpleCache cache, String url, boolean video) {
        long length = ContentMetadata.getContentLength(cache.getContentMetadata(url));
        if (length > 0 && cache.isCached(url,0,length)) return true;
        HttpURLConnection request = null;
        try {
            request = (HttpURLConnection)new URL(url).openConnection();
            request.setConnectTimeout(4000);
            request.setReadTimeout(4000);
            request.setInstanceFollowRedirects(false);
            request.setRequestProperty("Range","bytes=0-31");
            int status = request.getResponseCode();
            if (status!=200 && status!=206) return false;
            String type = request.getContentType();
            if (type==null) return false;
            type = type.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if (video ? !type.equals("video/mp4") :
                    !(type.equals("audio/mp4") || type.equals("audio/x-m4a"))) return false;
            try (DataInputStream in = new DataInputStream(request.getInputStream())) {
                return in.readInt() >= 12 && in.readInt()==0x66747970; // ISO BMFF ftyp
            }
        } catch (IOException | RuntimeException unavailable) {
            return false;
        } finally {
            if (request!=null) request.disconnect();
        }
    }
}
