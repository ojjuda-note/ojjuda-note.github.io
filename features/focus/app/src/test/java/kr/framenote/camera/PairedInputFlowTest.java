package kr.framenote.camera;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowActivity.IntentForResult;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "ko-rKR-w320dp-h580dp-port-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PairedInputFlowTest {
    private final Context app = RuntimeEnvironment.getApplication();
    private final StudioUpgradeTest.Gallery provider = new StudioUpgradeTest.Gallery();
    private Uri donor, target, replacement;

    @Before public void registerPictures() throws Exception {
        ProviderInfo info = new ProviderInfo();
        info.authority = "media";
        provider.attachInfo(app, info);
        ShadowContentResolver.registerProviderInternal("media", provider);
        donor = photo("donor", 80, 125, 0xffad7440);
        target = photo("target", 168, 95, 0xff335779);
        replacement = photo("replacement", 124, 96, 0xff424f38);
    }

    private Uri photo(String id, int w, int h, int color) throws Exception {
        File file = File.createTempFile(id, ".jpg", app.getCacheDir());
        Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        bitmap.eraseColor(color);
        try (FileOutputStream stream = new FileOutputStream(file)) {
            assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG, 98, stream));
        } finally {
            bitmap.recycle();
        }
        provider.files.put(id, file);
        return Uri.parse("content://media/external/images/media/" + id);
    }

    private ActivityController<FocusAiEditorActivity> open(String tool, Uri... pictures) {
        Intent intent = new Intent(app, FocusAiEditorActivity.class).putExtra("tool", tool);
        ArrayList<String> strings = new ArrayList<>();
        for (Uri picture : pictures) strings.add(picture.toString());
        intent.putStringArrayListExtra("photos", strings);
        if (pictures.length > 0) intent.setData(pictures[0]);
        return Robolectric.buildActivity(FocusAiEditorActivity.class, intent).setup();
    }

    private void settle(FocusAiEditorActivity editor) throws Exception {
        ExecutorService worker=ReflectionHelpers.getField(editor,"worker");
        for(int phase=0;phase<3;phase++){
            worker.submit(()->{}).get(30, TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idleFor(500,TimeUnit.MILLISECONDS);
        }
    }

    private ViewGroup cards(View view) {
        if ("StudioPhotoPair".equals(view.getClass().getSimpleName())) return (ViewGroup) view;
        if (view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for (int i=0;i<group.getChildCount();i++){
                ViewGroup found=cards(group.getChildAt(i));
                if(found!=null)return found;
            }
        }
        return null;
    }

    private ViewGroup cards(FocusAiEditorActivity editor) {
        View page=ReflectionHelpers.getField(editor,"page");
        ViewGroup pair=cards(page);
        assertNotNull("Pair controls must be present in the real editor",pair);
        assertEquals(2,pair.getChildCount());
        return pair;
    }

    private void choose(FocusAiEditorActivity editor, int index, Uri picture) {
        View card=cards(editor).getChildAt(index);
        assertTrue(card.isEnabled());assertTrue(card.performClick());
        IntentForResult picker=shadowOf(editor).getNextStartedActivityForResult();
        assertNotNull("A card should open the system picker",picker);
        assertTrue(picker.intent.getAction().contains("PICK_IMAGES")||Intent.ACTION_OPEN_DOCUMENT.equals(picker.intent.getAction()));
        editor.onActivityResult(picker.requestCode,picture==null?Activity.RESULT_CANCELED:Activity.RESULT_OK,
                picture==null?null:new Intent().setData(picture));
    }

    private void assertRole(View card,String name,boolean occupied) {
        String label=card.getContentDescription().toString();
        assertTrue(label,label.contains(name));
        assertTrue(label,label.contains(occupied?"변경":"선택"));
    }

    private void assertPairGeometry(FocusAiEditorActivity editor,int width,int height) {
        View page=ReflectionHelpers.getField(editor,"page");
        page.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));
        page.layout(0,0,width,height);
        ViewGroup pair=cards(editor);
        Rect left=new Rect(),right=new Rect();
        assertTrue(pair.getChildAt(0).getGlobalVisibleRect(left));
        assertTrue(pair.getChildAt(1).getGlobalVisibleRect(right));
        assertEquals(left.top,right.top);assertEquals(left.bottom,right.bottom);
        assertTrue(left.right<=right.left);
        assertTrue(Math.min(left.height(),right.height())>=48);
        assertTrue(Math.min(left.width(),right.width())>=48);
    }

    @Test @Config(sdk = {29, 30, 31, 32, 33, 34, 35})
    public void coldPairWaitsForEmptyCardAndThenAppliesToTheChosenTarget() throws Exception {
        try(ActivityController<FocusAiEditorActivity> screen=open("tone",donor)){
            FocusAiEditorActivity editor=screen.get();settle(editor);
            assertNull(shadowOf(editor).getNextStartedActivityForResult());
            assertNull(ReflectionHelpers.getField(editor,"result"));
            ViewGroup pair=cards(editor);
            assertRole(pair.getChildAt(0),"참고할 색감",true);
            assertRole(pair.getChildAt(1),"적용할 사진",false);
            assertPairGeometry(editor,320,580);
            choose(editor,1,null);settle(editor);
            assertRole(pair.getChildAt(1),"적용할 사진",false);
            choose(editor,1,target);settle(editor);
            Bitmap preview=ReflectionHelpers.getField(editor,"result");
            assertNotNull("Ready inputs should automatically render",preview);
            assertEquals(168,preview.getWidth());assertEquals(95,preview.getHeight());
            assertEquals(0,provider.inserts);
        }
    }

    @Test @Config(qualifiers = "ko-rKR-w690dp-h320dp-land-mdpi")
    public void eachCompletedPairSlotCanChangeAndCancelKeepsBothAcrossRecreation() throws Exception {
        try(ActivityController<FocusAiEditorActivity> screen=open("tone",donor,target)){
            FocusAiEditorActivity editor=screen.get();settle(editor);
            assertPairGeometry(editor,690,320);
            Bitmap initial=ReflectionHelpers.getField(editor,"result");assertNotNull(initial);
            Bitmap snapshot=initial.copy(Bitmap.Config.ARGB_8888,false);
            choose(editor,0,null);settle(editor);
            Bitmap unchanged=ReflectionHelpers.getField(editor,"result");
            assertTrue(snapshot.sameAs(unchanged));
            choose(editor,0,replacement);settle(editor);
            Bitmap newReference=ReflectionHelpers.getField(editor,"result");
            assertNotNull(newReference);
            assertEquals(168,newReference.getWidth());
            assertFalse("Only the reference look should have changed",snapshot.sameAs(newReference));
            snapshot.recycle();
            choose(editor,1,donor);settle(editor);
            Bitmap beforeRotation=ReflectionHelpers.getField(editor,"result");assertNotNull(beforeRotation);
            assertEquals(80,beforeRotation.getWidth());assertEquals(125,beforeRotation.getHeight());
            Bitmap compare=beforeRotation.copy(Bitmap.Config.ARGB_8888,false);
            screen.recreate();editor=screen.get();settle(editor);
            Bitmap restored=ReflectionHelpers.getField(editor,"result");assertNotNull(restored);
            assertTrue("Restoring the activity must keep both chosen pictures",compare.sameAs(restored));compare.recycle();
            assertPairGeometry(editor,690,320);assertEquals(0,provider.inserts);
        }
    }

    @Test public void emptyPairCanChooseRightSlotFirstAndCannotSaveFailedFaceSwap() throws Exception {
        try(ActivityController<FocusAiEditorActivity> screen=open("face")){
            FocusAiEditorActivity editor=screen.get();settle(editor);
            choose(editor,1,target);settle(editor);
            ViewGroup pair=cards(editor);
            assertRole(pair.getChildAt(0),"가져올 얼굴",false);
            assertRole(pair.getChildAt(1),"적용할 인물",true);
            assertNull(ReflectionHelpers.getField(editor,"result"));
            choose(editor,0,donor);settle(editor);
            assertRole(pair.getChildAt(0),"가져올 얼굴",true);
            assertRole(pair.getChildAt(1),"적용할 인물",true);
            // These solid-colour fixtures intentionally contain no face to transfer.
            assertNull(ReflectionHelpers.getField(editor,"result"));
            View save=ReflectionHelpers.getField(editor,"save");assertFalse(save.isEnabled());
            assertEquals(0,provider.inserts);
        }
    }

    @Test public void emptyPairSlotsUseOperationSpecificLabels() throws Exception {
        String[][] cases={{"face","가져올 얼굴","적용할 인물"},{"garment","옷을 바꿀 인물","참고할 의상"},
                {"hair","머리를 바꿀 인물","참고할 헤어"},{"pose","포즈를 바꿀 인물","참고할 포즈"},
                {"background","남길 인물","새 배경"},{"couple","추가할 인물","함께 찍을 사진"}};
        for(String[] tool:cases){
            try(ActivityController<FocusAiEditorActivity> screen=open(tool[0])){
                FocusAiEditorActivity editor=screen.get();
                assertFalse(editor.isFinishing());ViewGroup pair=cards(editor);
                assertRole(pair.getChildAt(0),tool[1],false);assertRole(pair.getChildAt(1),tool[2],false);
                assertNull(shadowOf(editor).getNextStartedActivityForResult());
                assertNull(ReflectionHelpers.getField(editor,"result"));
            }
        }
    }
}
