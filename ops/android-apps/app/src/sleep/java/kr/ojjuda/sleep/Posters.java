package kr.ojjuda.sleep;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.LruCache;
import android.widget.ImageView;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

final class Posters {
    private static final LruCache<String,Bitmap> cache = new LruCache<String,Bitmap>(12*1024*1024) {
        @Override protected int sizeOf(String key, Bitmap image) { return image.getByteCount(); }
    };
    private final ExecutorService workers = Executors.newFixedThreadPool(2);

    void close() { workers.shutdownNow(); }

    void show(Theme item, ImageView target) {
        String url=item.poster;
        if (!url.equals("https://ojjuda.kr/sleep/posters/"+item.id+".webp")) return;
        Bitmap hit=cache.get(url);
        if (hit!=null) {
            target.setImageBitmap(hit);
            return;
        }
        WeakReference<ImageView> ref=new WeakReference<>(target);
        workers.execute(() -> {
            if (ref.get()==null) return;
            Bitmap image=load(url);
            ImageView view=ref.get();
            if (image!=null && view!=null && !workers.isShutdown()) {
                view.post(() -> view.setImageBitmap(image));
            }
        });
    }

    private static Bitmap load(String url) {
        Bitmap hit=cache.get(url);
        if (hit!=null) return hit;
        HttpsURLConnection connection=null;
        try {
            connection=(HttpsURLConnection)new URL(url).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            if (connection.getResponseCode()!=200) return null;
            try (InputStream in=connection.getInputStream()) {
                Bitmap image=BitmapFactory.decodeStream(in);
                if (image!=null) cache.put(url,image);
                return image;
            }
        } catch (IOException ignored) {
            return null;
        } finally {
            if (connection!=null) connection.disconnect();
        }
    }
}
