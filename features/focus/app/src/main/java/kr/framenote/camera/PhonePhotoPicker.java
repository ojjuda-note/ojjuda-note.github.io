package kr.framenote.camera;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Build;
import android.provider.MediaStore;
import android.widget.Toast;

final class PhonePhotoPicker {
    static void open(Activity activity, int request, boolean pair) {
        open(activity,request,pair?2:1);
    }
    static void open(Activity activity,int request,int max) {
        boolean pair=max>1;
        if (Build.VERSION.SDK_INT >= 33) {
            Intent picker = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
            if (pair) picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(max, MediaStore.getPickImagesMaxLimit()));
            try {
                activity.startActivityForResult(picker, request);
                return;
            } catch (ActivityNotFoundException unavailable) {
                // Fall through to the system document picker.
            }
        }
        Intent document = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*")
                .addCategory(Intent.CATEGORY_OPENABLE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if (pair) document.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            activity.startActivityForResult(document, request);
        } catch (ActivityNotFoundException unavailable) {
            Toast.makeText(activity, "사진 선택기를 열 수 없어요", Toast.LENGTH_LONG).show();
        }
    }
}
