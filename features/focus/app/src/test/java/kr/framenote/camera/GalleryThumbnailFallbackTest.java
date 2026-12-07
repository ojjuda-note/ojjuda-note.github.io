package kr.framenote.camera;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.view.ViewGroup;
import android.widget.GridView;
import android.widget.ImageView;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33, qualifiers = "ko-rKR-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class GalleryThumbnailFallbackTest {
    public static final class OriginalOnly extends ContentProvider {
        private File original;
        public boolean onCreate() { return true; }
        public String getType(Uri uri) { return "image/jpeg"; }
        public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
            return ParcelFileDescriptor.open(original, ParcelFileDescriptor.MODE_READ_ONLY);
        }
        public AssetFileDescriptor openTypedAssetFile(Uri uri, String type, Bundle options,
                CancellationSignal signal) throws FileNotFoundException {
            if (options != null && options.containsKey(android.content.ContentResolver.EXTRA_SIZE)) {
                throw new FileNotFoundException("Thumbnails unavailable");
            }
            return new AssetFileDescriptor(openFile(uri, "r"), 0, original.length());
        }
        public Cursor query(Uri uri, String[] cols, String selection, String[] args, String order) { return null; }
        public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
        public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
        public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    }

    private static Bitmap previewBitmap(ImageView preview) {
        return preview.getDrawable() instanceof BitmapDrawable ?
                ((BitmapDrawable) preview.getDrawable()).getBitmap() : null;
    }

    @Test public void importedDocumentShowsBoundedPreviewWhenProviderHasOnlyOriginal() throws Exception {
        Context app = RuntimeEnvironment.getApplication();
        OriginalOnly provider = new OriginalOnly();
        provider.original = File.createTempFile("original-only-", ".jpg", app.getCacheDir());
        Bitmap input = Bitmap.createBitmap(1440, 900, Bitmap.Config.ARGB_8888);
        input.eraseColor(Color.rgb(50, 150, 200));
        try (FileOutputStream stream = new FileOutputStream(provider.original)) {
            assertTrue(input.compress(Bitmap.CompressFormat.JPEG, 95, stream));
        } finally {
            input.recycle();
        }
        ProviderInfo info = new ProviderInfo();
        info.authority = "kr.framenote.test.original";
        provider.attachInfo(app, info);
        ShadowContentResolver.registerProviderInternal(info.authority, provider);
        Uri photo = Uri.parse("content://" + info.authority + "/pictures/picked.jpg");
        try (ActivityController<FocusGalleryActivity> screen = Robolectric.buildActivity(FocusGalleryActivity.class).setup()) {
            FocusGalleryActivity gallery = screen.get();
            Intent picked = new Intent();
            picked.setClipData(ClipData.newRawUri("사진", photo));
            gallery.onActivityResult(701, android.app.Activity.RESULT_OK, picked);
            GridView grid = ReflectionHelpers.getField(gallery, "grid");
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(8);
            while (grid.getCount() == 0 && System.nanoTime() < deadline) {
                Thread.sleep(10);
                shadowOf(Looper.getMainLooper()).idle();
            }
            assertEquals(1, grid.getCount());
            ViewGroup tile = (ViewGroup) grid.getAdapter().getView(0, null, grid);
            ImageView preview = (ImageView) tile.getChildAt(0);
            while (previewBitmap(preview) == null && System.nanoTime() < deadline) {
                Thread.sleep(10);
                shadowOf(Looper.getMainLooper()).idle();
            }
            Bitmap bitmap = previewBitmap(preview);
            assertNotNull("Missing thumbnails must fall back to a decoded original", bitmap);
            assertTrue(Math.max(bitmap.getWidth(), bitmap.getHeight()) <= 384);
            int middle = bitmap.getPixel(bitmap.getWidth() / 2, bitmap.getHeight() / 2);
            assertTrue(Color.blue(middle) > Color.red(middle) + 100);
        }
    }
}
