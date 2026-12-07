package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewConfiguration;
import android.view.MotionEvent;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.util.ReflectionHelpers;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "ko-rKR-w320dp-h640dp-port-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class AutomaticEditorFlowTest {
    private final Context app = RuntimeEnvironment.getApplication();
    private final StudioUpgradeTest.Gallery gallery = new StudioUpgradeTest.Gallery();
    private final Uri photo = Uri.parse("content://media/external/images/media/original");

    @Before public void registerGallery() {
        ProviderInfo info = new ProviderInfo();
        info.authority = "media";
        gallery.attachInfo(app, info);
        ShadowContentResolver.registerProviderInternal("media", gallery);
    }

    private File supplyPhoto(boolean flat) throws Exception {
        int width = 160, height = 120;
        Bitmap picture = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                // Add genuine backlighting so the measured correction has a reason to change pixels.
                int light = flat ? 120 : x >= width * 3 / 4 ? 205 + y % 25 : 22 + x % 61 + y % 13;
                picture.setPixel(x, y, Color.rgb(light, light, light));
            }
        }
        File file = File.createTempFile("focus-auto-source-", ".jpg", app.getCacheDir());
        try (FileOutputStream out = new FileOutputStream(file)) {
            assertTrue(picture.compress(Bitmap.CompressFormat.JPEG, 98, out));
        } finally {
            picture.recycle();
        }
        gallery.files.put(photo.getLastPathSegment(), file);
        return file;
    }

    private ActivityController<FocusAiEditorActivity> open(String tool) {
        Intent intent = new Intent(app, FocusAiEditorActivity.class).setData(photo);
        if (tool != null) intent.putExtra("tool", tool);
        return Robolectric.buildActivity(FocusAiEditorActivity.class, intent).setup();
    }

    private void finishPreview(FocusAiEditorActivity editor) throws Exception {
        ExecutorService worker = ReflectionHelpers.getField(editor, "worker");
        for (int stage = 0; stage < 3; stage++) {
            worker.submit(() -> {}).get(25, TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
        }
    }

    @Test public void openingThePhotoStartsASuggestionAndWaitsToSave() throws Exception {
        File file = supplyPhoto(false);
        byte[] original = Files.readAllBytes(file.toPath());
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            AiEditOperation tool = ReflectionHelpers.getField(editor, "op");
            assertEquals("suggest", tool.id);
            Bitmap preview = ReflectionHelpers.getField(editor, "result");
            Bitmap source = ReflectionHelpers.getField(editor, "original");
            assertNotNull("Opening the image should produce a preview", preview);
            assertFalse(source.sameAs(preview));
            assertEquals(0, gallery.inserts);
            assertTrue("Preview alone should leave the work history empty", StudioWork.list(app).isEmpty());
            TextView save = ReflectionHelpers.getField(editor, "save");
            assertTrue(save.isEnabled());
            save.performClick();
            finishPreview(editor);
            assertEquals(1, gallery.completed);
            assertArrayEquals(original, Files.readAllBytes(file.toPath()));
            assertFalse(save.isEnabled());
        }
    }

    @Test public void noCleanTargetLeavesOriginalAndOffersManualBrush() throws Exception {
        File file = supplyPhoto(true);
        byte[] original = Files.readAllBytes(file.toPath());
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            View page = ReflectionHelpers.getField(editor, "page");
            AiEditOperation suggestion = ReflectionHelpers.getField(editor, "op");
            assertEquals("suggest", suggestion.id);
            assertNull(ReflectionHelpers.getField(editor, "result"));
            View save = ReflectionHelpers.getField(editor, "save");
            assertFalse(save.isEnabled());
            TextView status = ReflectionHelpers.getField(editor, "status");
            String explanation = status.getText().toString();
            assertTrue(explanation, explanation.contains("원본") || explanation.contains("뚜렷하지"));
            action(page, "직접 칠하기").performClick();
            finishPreview(editor);
            AiEditOperation chosen = ReflectionHelpers.getField(editor, "op");
            assertEquals("repair", chosen.id);
            StudioCanvas canvas = ReflectionHelpers.getField(editor, "frame");
            assertTrue("The brush should be ready for the first stroke", canvas.editing);
            View apply = action(page, "칠한 곳 적용");
            assertFalse("An empty brush cannot be applied", apply.isEnabled());
            canvas.layout(0, 0, 160, 120);
            MotionEvent down = MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, 62, 55, 0);
            MotionEvent up = MotionEvent.obtain(0, 1, MotionEvent.ACTION_UP, 70, 57, 0);
            try {
                assertTrue(canvas.onTouchEvent(down));
                assertTrue(canvas.onTouchEvent(up));
            } finally {
                down.recycle();
                up.recycle();
            }
            assertTrue(apply.isEnabled());
            assertEquals(0, gallery.inserts);
            assertArrayEquals(original, Files.readAllBytes(file.toPath()));
        }
    }

    private View action(View page, String label) {
        ArrayList<View> matches = new ArrayList<>();
        page.findViewsWithText(matches, label, View.FIND_VIEWS_WITH_TEXT);
        for (View candidate : matches) {
            if (candidate.isShown() && candidate.isClickable()) return candidate;
        }
        throw new AssertionError("Expected a visible action: " + label);
    }

    @Test public void batchWithUnchangedFirstPhotoCanSaveTheOtherPhotoOnce() throws Exception {
        File balanced = supplyPhoto(true);
        Uri second = Uri.parse("content://media/external/images/media/backlit");
        File backlit = supplyPhoto(false);
        gallery.files.put(photo.getLastPathSegment(), balanced);
        gallery.files.put(second.getLastPathSegment(), backlit);
        byte[] beforeFirst = Files.readAllBytes(balanced.toPath());
        byte[] beforeSecond = Files.readAllBytes(backlit.toPath());
        ArrayList<String> inputs = new ArrayList<>();
        inputs.add(photo.toString());
        inputs.add(second.toString());
        Intent launch = new Intent(app, FocusAiEditorActivity.class).setData(photo)
                .putStringArrayListExtra("photos", inputs).putExtra("tool", "suggest").putExtra("batch", true);
        try (ActivityController<FocusAiEditorActivity> host =
                     Robolectric.buildActivity(FocusAiEditorActivity.class, launch).setup()) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            assertNull(ReflectionHelpers.getField(editor, "result"));
            assertEquals(0, gallery.inserts);
            TextView save = ReflectionHelpers.getField(editor, "save");
            assertTrue(save.isEnabled());
            save.performClick();
            finishPreview(editor);
            assertEquals(1, gallery.completed);
            assertFalse(save.isEnabled());
            assertArrayEquals(beforeFirst, Files.readAllBytes(balanced.toPath()));
            assertArrayEquals(beforeSecond, Files.readAllBytes(backlit.toPath()));
        }
    }

    @Test public void explicitCleanCanStillOpenManualRepairForAFlatImage() throws Exception {
        supplyPhoto(true);
        try (ActivityController<FocusAiEditorActivity> host = open("clean")) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            View page = ReflectionHelpers.getField(editor, "page");
            assertNull(ReflectionHelpers.getField(editor, "result"));
            action(page, "직접 칠하기").performClick();
            AiEditOperation tool = ReflectionHelpers.getField(editor, "op");
            assertEquals("repair", tool.id);
            assertEquals(0, gallery.inserts);
        }
    }

    @Test public void holdingPhotoShowsOriginalAndReleaseOrCancelRestoresEditedPixels() throws Exception {
        supplyPhoto(false);
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            StudioCanvas frame = ReflectionHelpers.getField(editor, "frame");
            Bitmap original = ReflectionHelpers.getField(editor, "original");
            Bitmap expected = ReflectionHelpers.getField(editor, "result");
            assertNotNull(expected);
            View page = ReflectionHelpers.getField(editor, "page");
            page.measure(View.MeasureSpec.makeMeasureSpec(320, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(570, View.MeasureSpec.EXACTLY));
            page.layout(0, 0, 320, 570);
            int w = frame.getWidth(), h = frame.getHeight();
            Bitmap edited = draw(frame);
            Bitmap editedReference = fittedPicture(expected, w, h);
            assertTrue("Displayed picture should be the accepted preview", edited.sameAs(editedReference));
            editedReference.recycle();
            for (int end : new int[]{MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL}) {
                touch(frame, MotionEvent.ACTION_DOWN, 0);
                shadowOf(Looper.getMainLooper()).idleFor(ViewConfiguration.getLongPressTimeout() + 100,
                        TimeUnit.MILLISECONDS);
                Bitmap held = draw(frame);
                Bitmap originalReference = fittedPicture(original, frame.getWidth(), frame.getHeight());
                assertTrue("Holding must reveal the original pixels", held.sameAs(originalReference));
                assertFalse("The original and changed photo must be visually distinct", held.sameAs(edited));
                originalReference.recycle();
                held.recycle();
                touch(frame, end, ViewConfiguration.getLongPressTimeout() + 120);
                Bitmap released = draw(frame);
                Bitmap restoredReference = fittedPicture(expected, frame.getWidth(), frame.getHeight());
                assertTrue("Releasing or losing touch restores the accepted preview", released.sameAs(restoredReference));
                restoredReference.recycle();
                released.recycle();
            }
            edited.recycle();
            View slider = ReflectionHelpers.getField(editor, "compare");
            assertFalse(slider.isShown());
            action(page, "세부 조정").performClick();
            assertTrue(slider.isShown());
            assertEquals(0, gallery.inserts);
        }
    }

    private Bitmap fittedPicture(Bitmap image, int width, int height) {
        StudioCanvas reference = new StudioCanvas(app);
        reference.photos(image, null);
        reference.layout(0, 0, width, height);
        return draw(reference);
    }

    private Bitmap draw(View view) {
        Bitmap pixels = Bitmap.createBitmap(view.getWidth(), view.getHeight(), Bitmap.Config.ARGB_8888);
        view.draw(new Canvas(pixels));
        return pixels;
    }

    private void touch(View view, int action, long offset) {
        MotionEvent event = MotionEvent.obtain(0, offset, action, view.getWidth() / 2f, view.getHeight() / 2f, 0);
        try {
            assertTrue(view.dispatchTouchEvent(event));
        } finally {
            event.recycle();
        }
    }

    @Test public void externallySharedPhotoOpensASuggestedPreviewWithoutChoosingATool() throws Exception {
        supplyPhoto(false);
        app.grantUriPermission(app.getPackageName(), photo, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent share = new Intent(Intent.ACTION_SEND).setType("image/jpeg")
                .putExtra(Intent.EXTRA_STREAM, photo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try (ActivityController<FocusShareActivity> sender =
                     Robolectric.buildActivity(FocusShareActivity.class, share).create()) {
            Intent launch = shadowOf(sender.get()).getNextStartedActivity();
            assertNotNull(launch);
            assertEquals(FocusAiEditorActivity.class.getName(), launch.getComponent().getClassName());
            try (ActivityController<FocusAiEditorActivity> host =
                         Robolectric.buildActivity(FocusAiEditorActivity.class, launch).setup()) {
                FocusAiEditorActivity editor = host.get();
                finishPreview(editor);
                AiEditOperation op = ReflectionHelpers.getField(editor, "op");
                assertEquals("suggest", op.id);
                assertNotNull(ReflectionHelpers.getField(editor, "result"));
                assertEquals(0, gallery.inserts);
            }
        }
    }

    @Test public void selectedGalleryTabInEditorReturnsToGalleryList() throws Exception {
        supplyPhoto(false);
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            View page = ReflectionHelpers.getField(editor, "page");
            View galleryTab = action(page, "갤러리");
            assertTrue(galleryTab.isSelected());
            galleryTab.performClick();
            Intent list = shadowOf(editor).getNextStartedActivity();
            assertNotNull(list);
            assertEquals(FocusGalleryActivity.class.getName(), list.getComponent().getClassName());
            assertEquals("갤러리", list.getStringExtra("section"));
            assertTrue((list.getFlags() & Intent.FLAG_ACTIVITY_CLEAR_TOP) != 0);
            assertTrue(editor.isFinishing());
        }
    }

    @Test public void nearbyToolsOpenAStyleOrEraseWithoutReturningToGallery() throws Exception {
        supplyPhoto(true);
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor=host.get();finishPreview(editor);
            View page=ReflectionHelpers.getField(editor,"page");
            assertTrue(exactAction(page,"추천").isSelected());
            exactAction(page,"스타일").performClick();
            AlertDialog styles=ShadowAlertDialog.getLatestAlertDialog();
            assertNotNull(styles);assertTrue(styles.isShowing());
            int webtoon=-1;
            for(int i=0;i<styles.getListView().getCount();i++){
                if(styles.getListView().getItemAtPosition(i).toString().contains("웹툰"))webtoon=i;
            }
            assertTrue(webtoon>=0);
            shadowOf(styles).clickOnItem(webtoon);finishPreview(editor);
            AiEditOperation selected=ReflectionHelpers.getField(editor,"op");
            assertEquals("webtoon",selected.id);assertTrue(exactAction(page,"스타일").isSelected());
            exactAction(page,"지우기").performClick();finishPreview(editor);
            AiEditOperation erased=ReflectionHelpers.getField(editor,"op");
            assertEquals("clean",erased.id);assertTrue(exactAction(page,"지우기").isSelected());
            exactAction(page,"추천").performClick();finishPreview(editor);
            AiEditOperation recommended=ReflectionHelpers.getField(editor,"op");
            assertEquals("suggest",recommended.id);
            assertEquals(0,gallery.inserts);
        }
    }

    @Test public void compactPortraitKeepsPreviewAndSaveVisible() throws Exception {
        verifyVisibleEditor(320, 570);
    }

    @Test @Config(qualifiers = "ko-rKR-w690dp-h360dp-land-mdpi")
    public void shortLandscapeKeepsPreviewAndSaveVisible() throws Exception {
        verifyVisibleEditor(690, 320);
    }

    @Test @Config(qualifiers = "ko-rKR-w674dp-h827dp-port-mdpi")
    public void unfoldedScreenKeepsPhotoAndEditingToolsAdjacent() throws Exception {
        verifyVisibleEditor(674, 827);
    }

    private static View exactAction(View view, String caption) {
        boolean hasCaption = view instanceof TextView && caption.contentEquals(((TextView) view).getText());
        if (view.isClickable() && (hasCaption || caption.equals(view.getContentDescription()))) return view;
        if (view instanceof ViewGroup) {
            ViewGroup parent = (ViewGroup) view;
            for (int i = 0; i < parent.getChildCount(); i++) {
                View match = exactAction(parent.getChildAt(i), caption);
                if (match != null) return match;
            }
        }
        return null;
    }

    private void verifyPhotoToolRail(View page, Rect picture, int screenWidth, int screenHeight,
                                     FocusAiEditorActivity editor) {
        String[] labels = {"추천", "지우기", "스타일", "인물", "자르기", "더보기"};
        int rowTop = -1;
        Rect toolBounds = new Rect();
        for (String text : labels) {
            View tool = exactAction(page, text);
            assertNotNull("Missing editing action " + text, tool);
            // On compact widths a horizontal rail may scroll some of its commands offscreen.
            tool.requestRectangleOnScreen(new Rect(0, 0, tool.getWidth(), tool.getHeight()), true);
            assertTrue(text + " must be reachable", tool.getGlobalVisibleRect(toolBounds));
            if (rowTop < 0) rowTop = toolBounds.top;
            assertEquals("All commands should share the same row", rowTop, toolBounds.top);
            assertTrue("Editing commands belong immediately beneath the photo", toolBounds.top >= picture.bottom
                    && toolBounds.top - picture.bottom <= 20);
        }
        View summary = ReflectionHelpers.getField(editor, "status");
        Rect summaryRect = new Rect();
        assertTrue(summary.getGlobalVisibleRect(summaryRect));
        if (screenWidth < screenHeight) {
            assertTrue("Photo, commands and status should appear in that order", toolBounds.bottom <= summaryRect.top);
        } else {
            assertFalse("In split view the status must not cover the photo commands", Rect.intersects(summaryRect, toolBounds));
        }
    }

    private void verifyVisibleEditor(int width, int height) throws Exception {
        supplyPhoto(false);
        try (ActivityController<FocusAiEditorActivity> host = open(null)) {
            FocusAiEditorActivity editor = host.get();
            finishPreview(editor);
            View page = ReflectionHelpers.getField(editor, "page");
            page.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
            page.layout(0, 0, width, height);
            View preview = ReflectionHelpers.getField(editor, "frame");
            View save = ReflectionHelpers.getField(editor, "save");
            Rect previewRect = new Rect(), saveRect = new Rect();
            assertTrue(preview.getGlobalVisibleRect(previewRect));
            assertTrue(save.getGlobalVisibleRect(saveRect));
            assertTrue(previewRect.height() > height / 4);
            assertTrue(previewRect.width() >= width / 3);
            assertTrue(saveRect.height() >= 32);
            assertFalse(Rect.intersects(previewRect, saveRect));
            verifyPhotoToolRail(page, previewRect, width, height, editor);
        }
    }
}
