package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.GridView;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.util.ReflectionHelpers;
import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=33, qualifiers="ko-rKR-w320dp-h640dp")
public class GalleryAutoFlowTest {
    private static final String FIRST="content://focus.flow/photo-1";
    private static void importPhotos(FocusGalleryActivity gallery,int count) throws Exception {
        ClipData clip=ClipData.newRawUri("사진",Uri.parse(FIRST));
        for(int i=2;i<=count;i++)clip.addItem(new ClipData.Item(Uri.parse("content://focus.flow/photo-"+i)));
        Intent picked=new Intent();picked.setClipData(clip);
        gallery.onActivityResult(701,Activity.RESULT_OK,picked);
        GridView grid=ReflectionHelpers.getField(gallery,"grid");
        long deadline=System.nanoTime()+5_000_000_000L;
        while(System.nanoTime()<deadline && grid.getCount()<count){
            Thread.sleep(15);shadowOf(Looper.getMainLooper()).idle();
        }
        assertEquals(count,grid.getCount());
    }
    private static TextView button(FocusGalleryActivity gallery,String field){return ReflectionHelpers.getField(gallery,field);}
    private static TextView label(View view,String text){
        if(view instanceof TextView && text.contentEquals(((TextView)view).getText()))return (TextView)view;
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){
                TextView hit=label(group.getChildAt(i),text);if(hit!=null)return hit;
            }
        }
        return null;
    }
    private static Intent next(FocusGalleryActivity gallery,String tool){
        Intent intent=shadowOf(gallery).getNextStartedActivity();assertNotNull(intent);
        assertEquals(tool,intent.getStringExtra("tool"));return intent;
    }

    @Test public void singleImportAndGalleryTapOpenRecommendationWithoutSelection() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();importPhotos(gallery,1);
            assertEquals(FIRST,next(gallery,"suggest").getDataString());
            GridView grid=ReflectionHelpers.getField(gallery,"grid");
            View actions=ReflectionHelpers.getField(gallery,"bottom");
            assertEquals(View.GONE,actions.getVisibility());
            grid.performItemClick(null,0,0);assertEquals(FIRST,next(gallery,"suggest").getDataString());
        }
    }

    @Test public void explicitSelectionOffersRecommendationEraseAndDedicatedToneAndFavorite() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();importPhotos(gallery,1);next(gallery,"suggest");
            GridView grid=ReflectionHelpers.getField(gallery,"grid");
            assertEquals("선택",button(gallery,"selectButton").getText());
            button(gallery,"selectButton").performClick();grid.performItemClick(null,0,0);
            assertNull(shadowOf(gallery).getNextStartedActivity());
            assertEquals("추천 편집",button(gallery,"edit").getText());
            button(gallery,"edit").performClick();next(gallery,"suggest");
            button(gallery,"quickAction").performClick();Intent clean=next(gallery,"clean");
            assertFalse(clean.getBooleanExtra("batch",true));assertEquals(FIRST,clean.getDataString());
            assertNull(ShadowAlertDialog.getLatestAlertDialog());
            button(gallery,"more").performClick();
            View menu=ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
            TextView tone=label(menu,"밝기·색감만 보정");assertNotNull(tone);tone.performClick();
            Intent adjustment=next(gallery,"auto");assertFalse(adjustment.getBooleanExtra("batch",true));
            button(gallery,"more").performClick();
            menu=ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
            TextView favorite=label(menu,"즐겨찾기에 추가");assertNotNull(favorite);favorite.performClick();
            assertTrue(StudioWork.prefs(gallery).getStringSet("photos",Collections.emptySet()).contains(FIRST));
            gallery.onBackPressed();assertFalse(gallery.isFinishing());assertEquals("선택",button(gallery,"selectButton").getText());
            grid.performItemClick(null,0,0);next(gallery,"suggest");
        }
    }

    @Test public void reverseOrderedSelectionSupportsBatchAndColorTransfer() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();importPhotos(gallery,2);
            GridView grid=ReflectionHelpers.getField(gallery,"grid");
            gallery.onBackPressed();button(gallery,"selectButton").performClick();
            grid.performItemClick(null,1,1);grid.performItemClick(null,0,0);
            assertEquals("2장 추천 편집",button(gallery,"edit").getText());
            button(gallery,"edit").performClick();Intent batch=next(gallery,"suggest");
            assertTrue(batch.getBooleanExtra("batch",false));
            assertEquals("색감·조명 복사",button(gallery,"quickAction").getText());
            button(gallery,"quickAction").performClick();
            Intent tone=next(gallery,"tone");
            assertFalse(tone.getBooleanExtra("batch",true));
            View second=grid.getAdapter().getView(1,null,grid),first=grid.getAdapter().getView(0,null,grid);
            String[] expected={(String)((ViewGroup)second).getChildAt(0).getTag(),(String)((ViewGroup)first).getChildAt(0).getTag()};
            assertEquals(Arrays.asList(expected),tone.getStringArrayListExtra("photos"));
            assertEquals(Arrays.asList(expected),batch.getStringArrayListExtra("photos"));
            button(gallery,"more").performClick();
            View menu=ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
            TextView add=label(menu,"촬영 참고 앨범에 추가");assertNotNull(add);add.performClick();
            AlertDialog consent=ShadowAlertDialog.getLatestAlertDialog();
            assertEquals("관리자에게 보내기",consent.getButton(AlertDialog.BUTTON_POSITIVE).getText());
            consent.cancel();
            assertFalse(ReferenceReviewClient.hasChoice(gallery));
        }
    }

    @Test public void oldAiSectionReturnsToGalleryWithSelectedPhotosStillInOrder() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();importPhotos(gallery,2);
            GridView grid=ReflectionHelpers.getField(gallery,"grid");
            gallery.onBackPressed();button(gallery,"selectButton").performClick();
            grid.performItemClick(null,1,1);grid.performItemClick(null,0,0);
            String first=(String)((ViewGroup)grid.getAdapter().getView(1,null,grid)).getChildAt(0).getTag();
            String second=(String)((ViewGroup)grid.getAdapter().getView(0,null,grid)).getChildAt(0).getTag();
            gallery.onNewIntent(new Intent().putExtra("section","AI편집"));
            assertNull(shadowOf(gallery).getNextStartedActivity());
            assertEquals("갤러리",button(gallery,"title").getText());
            View nav=ReflectionHelpers.getField(gallery,"nav");
            assertTrue(label(nav,"갤러리").isSelected());
            assertNull(label(nav,"AI 편집"));
            button(gallery,"edit").performClick();
            Intent suggestions=next(gallery,"suggest");
            assertEquals(Arrays.asList(first,second),suggestions.getStringArrayListExtra("photos"));
            assertEquals(first,suggestions.getDataString());
            assertTrue(suggestions.getBooleanExtra("batch",false));
            grid.performItemClick(null,0,0);label(nav,"갤러리").performClick();
            assertNull(shadowOf(gallery).getNextStartedActivity());
            button(gallery,"edit").performClick();
            Intent single=next(gallery,"suggest");
            assertEquals(Collections.singletonList(first),single.getStringArrayListExtra("photos"));
            assertFalse(single.getBooleanExtra("batch",true));
        }
    }

    @Test public void longPressEntersSelectionAndBackCancelsEvenWhenEmpty() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();importPhotos(gallery,1);next(gallery,"suggest");
            GridView grid=ReflectionHelpers.getField(gallery,"grid");
            grid.getOnItemLongClickListener().onItemLongClick(grid,null,0,0);
            assertEquals("취소",button(gallery,"selectButton").getText());
            grid.performItemClick(null,0,0);gallery.onBackPressed();
            assertFalse(gallery.isFinishing());assertEquals("선택",button(gallery,"selectButton").getText());
            grid.performItemClick(null,0,0);next(gallery,"suggest");
        }
    }

    @Test public void canEnterTwoPhotoEditingFromEmptyGallery() throws Exception {
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();
            java.util.concurrent.ExecutorService scanner=ReflectionHelpers.getField(gallery,"scan");
            scanner.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            button(gallery,"selectButton").performClick();
            TextView pair=button(gallery,"quickAction");
            assertTrue(pair.isShown());assertEquals("색감·조명 복사",pair.getText());
            pair.performClick();
            Intent editor=next(gallery,"tone");
            assertNull(editor.getData());assertTrue(editor.getStringArrayListExtra("photos").isEmpty());
        }
    }

    @Test public void editedPhotosUseTheGalleryFilter(){
        try(ActivityController<FocusGalleryActivity> host=Robolectric.buildActivity(FocusGalleryActivity.class).setup()){
            FocusGalleryActivity gallery=host.get();
            TextView edited=button(gallery,"editedFilter");
            assertEquals("갤러리",button(gallery,"title").getText());
            assertFalse(edited.isSelected());
            edited.performClick();
            assertTrue(edited.isSelected());
            edited.performClick();
            assertFalse(edited.isSelected());
        }
    }
}
