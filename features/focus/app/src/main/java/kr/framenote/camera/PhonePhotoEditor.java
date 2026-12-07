package kr.framenote.camera;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

final class PhonePhotoEditor {
    private static final String SAMSUNG_EDITOR = "com.sec.android.mimage.photoretouching";
    private static final String SAMSUNG_GALLERY = "com.sec.android.gallery3d";

    static Uri makeCopy(Context context, Uri source) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        String type = resolver.getType(source);
        if (type == null || !type.startsWith("image/")) throw new IOException("사진 파일을 선택해 주세요");
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, "Focus_Edit_" + System.currentTimeMillis() + (ext == null ? "" : "." + ext));
        values.put(MediaStore.Images.Media.MIME_TYPE, type);
        values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/" + context.getString(R.string.app_name) + "/편집 사본/");
        values.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri copy = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (copy == null) throw new IOException("편집 사본을 만들 수 없어요");
        boolean ready = false;
        try {
            try (InputStream in = resolver.openInputStream(source);
                 OutputStream out = resolver.openOutputStream(copy, "w")) {
                if (in == null || out == null) throw new IOException("사진을 열 수 없어요");
                byte[] buf = new byte[65536];
                int count;
                while ((count = in.read(buf)) != -1) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("복사를 취소했어요");
                    out.write(buf, 0, count);
                }
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING, 0);
            if (resolver.update(copy, values, null, null) != 1) throw new IOException("사본을 저장할 수 없어요");
            ready = true;
            return copy;
        } finally {
            if (!ready) resolver.delete(copy, null, null);
        }
    }

    static boolean launch(Activity activity, Uri copy) {
        String type = activity.getContentResolver().getType(copy);
        Intent edit = new Intent(Intent.ACTION_EDIT).setDataAndType(copy, type == null ? "image/*" : type);
        edit.setClipData(ClipData.newRawUri("편집 사본", copy));
        edit.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ("samsung".equalsIgnoreCase(Build.MANUFACTURER)) {
            if (open(activity, new Intent(edit).setPackage(SAMSUNG_EDITOR))) return true;
            if (open(activity, new Intent(edit).setPackage(SAMSUNG_GALLERY))) return true;
            Intent gallery = new Intent(Intent.ACTION_VIEW).setPackage(SAMSUNG_GALLERY)
                    .setDataAndType(copy, type == null ? "image/*" : type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (open(activity, gallery)) return true;
        }
        return open(activity, edit);
    }

    private static boolean open(Activity activity, Intent intent) {
        try {
            activity.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }
}
