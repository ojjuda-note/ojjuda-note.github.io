package kr.framenote.camera;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
public class PhonePickerIntegrationTest {
    public static class Host extends Activity {
        Intent opened;
        @Override public void startActivityForResult(Intent intent, int request, Bundle options) {opened=intent;}
    }

    @Test @Config(sdk=33) public void galleryCanOpenFromWebAndPickTwoPhotos() {
        Intent launch=new Intent(Intent.ACTION_VIEW,Uri.parse("ojjudafocus://gallery"));
        org.robolectric.android.controller.ActivityController<FocusGalleryActivity> controller=Robolectric.buildActivity(FocusGalleryActivity.class,launch).setup();
        assertNotNull(controller.get().findViewById(android.R.id.content));
        Host host=Robolectric.buildActivity(Host.class).setup().get();
        PhonePhotoPicker.open(host,42,true);
        assertEquals(MediaStore.ACTION_PICK_IMAGES,host.opened.getAction());
        assertEquals(2,host.opened.getIntExtra(MediaStore.EXTRA_PICK_IMAGES_MAX,0));
        controller.pause().stop().destroy();
    }
    @Test @Config(sdk=29) public void olderPhoneUsesDocumentPicker() {
        Host host=Robolectric.buildActivity(Host.class).setup().get();
        PhonePhotoPicker.open(host,42,false);
        assertEquals(Intent.ACTION_OPEN_DOCUMENT,host.opened.getAction());
        assertEquals("image/*",host.opened.getType());
    }
}
