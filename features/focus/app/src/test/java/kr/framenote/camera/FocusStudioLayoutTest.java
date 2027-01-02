package kr.framenote.camera;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33, qualifiers="w320dp-h640dp")
public class FocusStudioLayoutTest {
    @Test public void compactGalleryKeepsToolsHiddenUntilSelection() {
        try (ActivityController<FocusGalleryActivity> host = Robolectric.buildActivity(FocusGalleryActivity.class).setup()) {
            FocusGalleryActivity gallery=host.get();
            View bottom=ReflectionHelpers.getField(gallery,"bottom");
            // An empty library may offer a two-photo picker immediately.
            // Selection-only actions must remain hidden in either state.
            if(bottom.getVisibility()==View.VISIBLE){
                assertTrue((boolean)ReflectionHelpers.getField(gallery,"loaded"));
                assertTrue(((java.util.List<?>)ReflectionHelpers.getField(gallery,"items")).isEmpty());
                assertEquals(View.GONE,((View)ReflectionHelpers.getField(gallery,"edit")).getVisibility());
                assertEquals(View.GONE,((View)ReflectionHelpers.getField(gallery,"more")).getVisibility());
                TextView picker=ReflectionHelpers.getField(gallery,"quickAction");
                assertEquals(View.VISIBLE,picker.getVisibility());
                assertEquals("색감·조명 복사",picker.getText().toString());
            }else assertEquals(View.GONE,bottom.getVisibility());
            gallery.onNewIntent(new Intent().putExtra("section","내작업"));
            TextView title=ReflectionHelpers.getField(gallery,"title");
            assertEquals("갤러리",title.getText().toString());
            TextView edits=ReflectionHelpers.getField(gallery,"editedFilter");
            assertEquals("편집본",edits.getText());
            assertFalse(edits.isSelected());
            assertEquals("all", ReflectionHelpers.getField(gallery,"group"));
        }
    }

    @Test public void legacyAiLaunchShowsGalleryAndOnlyTheTwoCurrentTabs() {
        Intent legacy = new Intent().putExtra("section", "AI편집");
        try (ActivityController<FocusGalleryActivity> host =
                     Robolectric.buildActivity(FocusGalleryActivity.class, legacy).setup()) {
            FocusGalleryActivity gallery = host.get();
            TextView title = ReflectionHelpers.getField(gallery, "title");
            assertEquals("갤러리", title.getText());
            ViewGroup nav = ReflectionHelpers.getField(gallery, "nav");
            String[] labels = {"촬영", "갤러리"};
            assertEquals(labels.length, nav.getChildCount());
            for (int i = 0; i < labels.length; i++) {
                TextView tab = (TextView) nav.getChildAt(i);
                assertEquals(labels[i], tab.getText());
                assertEquals(labels[i], tab.getContentDescription());
                assertEquals(i == 1, tab.isSelected());
            }
            assertNull(org.robolectric.Shadows.shadowOf(gallery).getNextStartedActivity());
        }
    }

    @Test public void systemSharePassesPhotoAndGrantToEditor() {
        android.app.Application app=org.robolectric.RuntimeEnvironment.getApplication();
        Uri uri=Uri.parse("content://focus.test.photos/picture");
        StudioUpgradeTest.Gallery provider=new StudioUpgradeTest.Gallery();
        android.content.pm.ProviderInfo info=new android.content.pm.ProviderInfo();
        info.authority="focus.test.photos";provider.attachInfo(app,info);
        org.robolectric.shadows.ShadowContentResolver.registerProviderInternal(info.authority,provider);
        app.grantUriPermission(app.getPackageName(),uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent input=new Intent(Intent.ACTION_SEND).setType("image/jpeg")
            .putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try (ActivityController<FocusShareActivity> host=Robolectric.buildActivity(FocusShareActivity.class,input).create()) {
            Intent next=org.robolectric.Shadows.shadowOf(host.get()).getNextStartedActivity();
            assertNotNull(next);
            assertEquals(FocusAiEditorActivity.class.getName(),next.getComponent().getClassName());
            assertEquals(uri,next.getClipData().getItemAt(0).getUri());
            assertTrue((next.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION)!=0);
        }
    }

    @Test public void shareRejectsAnUnsupportedScheme() {
        Intent input=new Intent(Intent.ACTION_SEND).setType("image/jpeg")
                .putExtra(Intent.EXTRA_STREAM,Uri.parse("file:///unsupported.jpg"));
        try (ActivityController<FocusShareActivity> host = Robolectric.buildActivity(FocusShareActivity.class,input).create()) {
            Activity activity=host.get();
            assertTrue(activity.isFinishing());
            assertNull(org.robolectric.Shadows.shadowOf(activity).getNextStartedActivity());
        }
    }
}
