package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ListView;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.util.ReflectionHelpers;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class CaptureShortcutTest {
    @Test public void compositionPickerKeepsAutomaticFirstAndEveryManualAngleReachable(){
        try(ActivityController<MainActivity> host=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=host.get();
            camera.modes();
            ListView root=ShadowAlertDialog.getLatestAlertDialog().getListView();
            assertEquals(4,root.getCount());
            choose(root,2);
            choose(ShadowAlertDialog.getLatestAlertDialog().getListView(),3);
            assertEquals(Food.DIAGONAL,camera.locked);
            camera.modes();
            choose(ShadowAlertDialog.getLatestAlertDialog().getListView(),1);
            ListView guides=ShadowAlertDialog.getLatestAlertDialog().getListView();
            assertEquals(Guide.NAMES.length,guides.getCount());
            choose(guides,guides.getCount()-1);
            assertEquals(Guide.NAMES.length-1,camera.locked);
            camera.modes();
            choose(ShadowAlertDialog.getLatestAlertDialog().getListView(),0);
            assertEquals(-1,camera.locked);
        }
    }

    @Test public void latestOpensGalleryWhenEmptyAndPassesTheShotStraightToAutomaticEditing(){
        try(ActivityController<MainActivity> host=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=host.get();
            camera.openLatest();
            Intent gallery=shadowOf(camera).getNextStartedActivity();
            assertEquals(FocusGalleryActivity.class.getName(),gallery.getComponent().getClassName());
            Uri shot=Uri.parse("content://media/external/images/media/15");
            camera.latest=shot;
            camera.reviewPreview=Bitmap.createBitmap(4,3,Bitmap.Config.ARGB_8888);
            camera.openLatest();
            AlertDialog review=ShadowAlertDialog.getLatestAlertDialog();
            TextView automatic=named(review.getWindow().getDecorView(),"자동 편집");
            assertNotNull(automatic);
            automatic.performClick();
            Intent editor=shadowOf(camera).getNextStartedActivity();
            assertEquals(FocusAiEditorActivity.class.getName(),editor.getComponent().getClassName());
            assertEquals(shot,editor.getData());
            assertEquals("suggest",editor.getStringExtra("tool"));
        }
    }

    @Test public void cameraSettingsFitLandscapeAndRecentVideoStaysBesideTheShutter(){
        try(ActivityController<MainActivity> host=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=host.get();
            layout(camera.root,800,360);
            CaptureLayout.Toolbar toolbar=(CaptureLayout.Toolbar)camera.gridKey.getParent();
            View settings=toolbar.getChildAt(toolbar.getChildCount()-1);
            assertEquals("촬영 설정",settings.getContentDescription());
            assertTrue(settings.getHeight()>=48);
            assertTrue(settings.getBottom()<=toolbar.getHeight());
        }
        try(ActivityController<VideoActivity> host=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity video=host.get();
            View recent=ReflectionHelpers.getField(video,"lastVideo");
            View bar=ReflectionHelpers.getField(video,"shutterBar");
            View status=ReflectionHelpers.getField(video,"status");
            ViewGroup frame=ReflectionHelpers.getField(video,"frame");
            recent.setVisibility(View.VISIBLE);
            layout(frame,320,580);
            assertSame(bar,recent.getParent());
            Rect target=new Rect(),state=new Rect();
            recent.getDrawingRect(target);status.getDrawingRect(state);
            frame.offsetDescendantRectToMyCoords(recent,target);
            frame.offsetDescendantRectToMyCoords(status,state);
            assertTrue(target.width()>=48 && target.height()>=48);
            assertTrue(new Rect(0,0,frame.getWidth(),frame.getHeight()).contains(target));
            assertFalse(Rect.intersects(target,state));
        }
    }

    private static void layout(View view,int width,int height){
        view.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));
        view.layout(0,0,width,height);
    }

    private static void choose(ListView list,int index){
        list.performItemClick(list.getAdapter().getView(index,null,list),index,list.getItemIdAtPosition(index));
        shadowOf(Looper.getMainLooper()).idle();
    }
    private static TextView named(View view,String label){
        if(view instanceof TextView && label.contentEquals(((TextView)view).getText()))return (TextView)view;
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){
                TextView found=named(group.getChildAt(i),label);
                if(found!=null)return found;
            }
        }
        return null;
    }
}
