package kr.framenote.camera;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Process;
import android.widget.Toast;
import java.util.ArrayList;

/** Accept only explicitly shared images, then hand the temporary read grant to the editor. */
public final class FocusShareActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Intent incoming = getIntent();
        ArrayList<Uri> candidates = new ArrayList<>();
        Bundle extras = incoming.getExtras();
        Object stream = extras == null ? null : extras.get(Intent.EXTRA_STREAM);
        if (Intent.ACTION_SEND.equals(incoming.getAction()) && stream instanceof Uri) {
            candidates.add((Uri) stream);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(incoming.getAction()) && stream instanceof ArrayList<?>) {
            for (Object entry : (ArrayList<?>) stream) {
                if (candidates.size() == 24) break;
                if (entry instanceof Uri) candidates.add((Uri) entry);
            }
        }
        ClipData clip = incoming.getClipData();
        if (candidates.isEmpty() && clip != null) {
            for (int i = 0; i < Math.min(clip.getItemCount(), 24); i++) candidates.add(clip.getItemAt(i).getUri());
        }
        ArrayList<String> photos = new ArrayList<>();
        ClipData grants = null;
        for (Uri image : candidates) {
            if (photos.size() >= 24) break;
            if (image == null || !"content".equals(image.getScheme()) || photos.contains(image.toString())) continue;
            if (checkUriPermission(image, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) continue;
            try {
                String type = getContentResolver().getType(image);
                if (type == null || !type.startsWith("image/")) continue;
            } catch (RuntimeException e) { continue; }
            photos.add(image.toString());
            if (grants == null) grants = ClipData.newRawUri("사진", image);
            else grants.addItem(new ClipData.Item(image));
        }
        if (!photos.isEmpty()) {
            Intent open = new Intent(this, FocusAiEditorActivity.class).setData(Uri.parse(photos.get(0)));
            open.setClipData(grants);
            open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            open.putStringArrayListExtra("photos", photos);
            open.putExtra("batch", photos.size() > 1);
            startActivity(open);
        } else {
            Toast.makeText(this, "공유된 사진을 열 수 없어요.", Toast.LENGTH_SHORT).show();
        }
        finish();
    }
}
