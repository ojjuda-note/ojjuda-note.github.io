package kr.framenote.camera;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowBuild;
import java.util.ArrayList;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
public class PhonePhotoEditorTest {
    public static class Host extends Activity {
        final ArrayList<Intent> attempts = new ArrayList<>();
        int available;
        @Override public void startActivity(Intent intent) {
            attempts.add(intent);
            if (attempts.size() != available) throw new ActivityNotFoundException();
        }
    }
    private final Uri copy = Uri.parse("content://media/external/images/media/21");

    @Test public void samsungPrefersItsEditorWithAccessToCopy() {
        ShadowBuild.setManufacturer("samsung");
        Host host = Robolectric.buildActivity(Host.class).setup().get();
        host.available = 1;
        assertTrue(PhonePhotoEditor.launch(host, copy));
        Intent edit = host.attempts.get(0);
        assertEquals(Intent.ACTION_EDIT, edit.getAction());
        assertEquals("com.sec.android.mimage.photoretouching", edit.getPackage());
        assertEquals(copy, edit.getData());
        assertEquals(copy, edit.getClipData().getItemAt(0).getUri());
        assertTrue((edit.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0);
    }

    @Test public void samsungCanOpenGalleryOrFallBackToSystemEditor() {
        ShadowBuild.setManufacturer("samsung");
        Host host = Robolectric.buildActivity(Host.class).setup().get();
        host.available = 4;
        assertTrue(PhonePhotoEditor.launch(host, copy));
        assertEquals("com.sec.android.gallery3d", host.attempts.get(1).getPackage());
        Intent gallery = host.attempts.get(2);
        assertEquals(Intent.ACTION_VIEW, gallery.getAction());
        assertEquals(copy, gallery.getData());
        assertEquals(0, gallery.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        assertNull(host.attempts.get(3).getPackage());
    }

    @Test public void otherPhonesHandleMissingEditor() {
        ShadowBuild.setManufacturer("other");
        Host host = Robolectric.buildActivity(Host.class).setup().get();
        assertFalse(PhonePhotoEditor.launch(host, copy));
        assertEquals(1, host.attempts.size());
        assertNull(host.attempts.get(0).getPackage());
    }
}
