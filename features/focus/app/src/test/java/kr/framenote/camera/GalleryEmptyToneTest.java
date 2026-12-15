package kr.framenote.camera;

import android.content.Intent;
import android.os.Looper;
import android.view.View;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33, qualifiers="ko-rKR-w320dp-h568dp")
public class GalleryEmptyToneTest {
    @Test public void startColorTransferWithoutSelectingHiddenControls() throws Exception {
        try (ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()) {
            FocusGalleryActivity gallery=host.get();
            java.util.concurrent.ExecutorService scanner=ReflectionHelpers.getField(gallery,"scan");
            scanner.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            TextView open=ReflectionHelpers.getField(gallery,"emptyAction");
            TextView tone=ReflectionHelpers.getField(gallery,"quickAction");
            View select=ReflectionHelpers.getField(gallery,"selectButton");
            assertTrue(open.isShown());
            assertEquals("사진 열기",open.getText().toString());
            assertFalse(select.isShown());
            assertTrue(tone.isShown());
            assertEquals("색감·조명 복사",tone.getText().toString());
            assertTrue(tone.performClick());
            Intent intent=shadowOf(gallery).getNextStartedActivity();
            assertEquals(FocusAiEditorActivity.class.getName(),intent.getComponent().getClassName());
            assertEquals("tone",intent.getStringExtra("tool"));
            assertTrue(intent.getStringArrayListExtra("photos").isEmpty());
            assertNull(intent.getData());
        }
    }
}
