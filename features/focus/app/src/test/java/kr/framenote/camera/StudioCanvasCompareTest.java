package kr.framenote.camera;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StudioCanvasCompareTest {
    @Test public void holdingShowsOnlyOriginalAndReleaseRestoresTheExactSplitPixels(){
        try(ActivityController<Activity> host=Robolectric.buildActivity(Activity.class).setup()){
            StudioCanvas image=attach(host.get());
            int[] notifications={0},editChanges={0};
            image.comparisonChanged=()->notifications[0]++;
            image.onChange=()->editChanges[0]++;
            image.setSplit(.37f);
            Bitmap before=render(image);
            assertEquals(Color.BLUE,before.getPixel(12,72));
            assertEquals(Color.RED,before.getPixel(140,72));
            int initial=notifications[0];
            assertTrue(touch(image,MotionEvent.ACTION_DOWN,80,70));
            waitForHold();
            assertTrue(image.showingOriginal());
            assertEquals(Color.RED,render(image).getPixel(12,72));
            assertTrue(touch(image,MotionEvent.ACTION_UP,80,70));
            assertFalse(image.showingOriginal());
            assertEquals(.37f,image.split,0);
            assertTrue(before.sameAs(render(image)));
            assertEquals(initial+2,notifications[0]);
            assertEquals(0,editChanges[0]);
        }
    }

    @Test public void scrollTapLetterboxAndInterruptedHoldsLeaveTheComparisonInPlace(){
        try(ActivityController<Activity> host=Robolectric.buildActivity(Activity.class).setup()){
            StudioCanvas image=attach(host.get());
            image.setSplit(.4f);
            assertFalse(touch(image,MotionEvent.ACTION_DOWN,40,2));
            touch(image,MotionEvent.ACTION_DOWN,30,70);touch(image,MotionEvent.ACTION_UP,30,70);
            waitForHold();assertFalse(image.showingOriginal());
            touch(image,MotionEvent.ACTION_DOWN,30,70);touch(image,MotionEvent.ACTION_MOVE,30,140);
            waitForHold();assertFalse(image.showingOriginal());
            touch(image,MotionEvent.ACTION_CANCEL,30,140);
            touch(image,MotionEvent.ACTION_DOWN,40,70);waitForHold();
            assertTrue(image.showingOriginal());touch(image,MotionEvent.ACTION_CANCEL,40,70);
            assertFalse(image.showingOriginal());
            touch(image,MotionEvent.ACTION_DOWN,40,70);waitForHold();
            image.onWindowFocusChanged(false);assertFalse(image.showingOriginal());
            touch(image,MotionEvent.ACTION_DOWN,40,70);waitForHold();
            image.setVisibility(View.GONE);assertFalse(image.showingOriginal());
            assertEquals(.4f,image.split,0);
        }
    }

    @Test public void accessibleClickAndKeyboardCanCompareWithoutHolding(){
        try(ActivityController<Activity> host=Robolectric.buildActivity(Activity.class).setup()){
            StudioCanvas image=attach(host.get());
            image.setSplit(.5f);
            AccessibilityNodeInfo info=image.createAccessibilityNodeInfo();
            assertTrue(info.isClickable());
            assertEquals("android.widget.Button",info.getClassName());
            assertEquals("원본과 편집본 비교",info.getStateDescription());
            boolean named=false;
            for(AccessibilityNodeInfo.AccessibilityAction action:info.getActionList()){
                if(action.getId()==AccessibilityNodeInfo.ACTION_CLICK && "원본 보기".contentEquals(String.valueOf(action.getLabel())))named=true;
            }
            assertTrue(named);
            assertTrue(image.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,null));
            assertTrue(image.showingOriginal());
            assertEquals("원본",image.createAccessibilityNodeInfo().getStateDescription());
            image.setFocusableInTouchMode(true);assertTrue(image.requestFocus());
            image.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_ENTER));
            image.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP,KeyEvent.KEYCODE_ENTER));
            shadowOf(Looper.getMainLooper()).idle();
            assertFalse(image.showingOriginal());
            assertEquals(.5f,image.split,0);
            image.setSplit(0);
            assertTrue(image.showingOriginal());
            image.performClick();assertEquals(Color.BLUE,render(image).getPixel(140,72));
            image.performClick();assertTrue(image.showingOriginal());
        }
    }

    @Test public void replacingTheResultCancelsAHoldAndBrushInputRemainsIndependent(){
        try(ActivityController<Activity> host=Robolectric.buildActivity(Activity.class).setup()){
            StudioCanvas image=attach(host.get());
            touch(image,MotionEvent.ACTION_DOWN,60,70);
            Bitmap next=solid(Color.GRAY);image.photos(next,null);image.editing=true;
            waitForHold();assertFalse(image.showingOriginal());assertFalse(image.isClickable());
            touch(image,MotionEvent.ACTION_DOWN,50,70);waitForHold();
            touch(image,MotionEvent.ACTION_UP,90,70);
            assertTrue(image.canUndo());assertTrue(image.hasApplyRegion());assertFalse(image.showingOriginal());
        }
    }

    private static StudioCanvas attach(Activity activity){
        StudioCanvas image=new StudioCanvas(activity);
        FrameLayout parent=new FrameLayout(activity);
        parent.addView(image,new FrameLayout.LayoutParams(180,160));
        activity.setContentView(parent);
        image.photos(solid(Color.RED),solid(Color.BLUE));
        shadowOf(Looper.getMainLooper()).idle();
        image.layout(0,0,180,160);
        return image;
    }
    private static Bitmap solid(int color){
        Bitmap image=Bitmap.createBitmap(60,30,Bitmap.Config.ARGB_8888);image.eraseColor(color);return image;
    }
    private static Bitmap render(StudioCanvas image){
        Bitmap pixels=Bitmap.createBitmap(image.getWidth(),image.getHeight(),Bitmap.Config.ARGB_8888);
        image.draw(new Canvas(pixels));return pixels;
    }
    private static boolean touch(StudioCanvas image,int action,float x,float y){
        long now=SystemClock.uptimeMillis();
        MotionEvent event=MotionEvent.obtain(now,now,action,x,y,0);
        try{return image.onTouchEvent(event);}finally{event.recycle();}
    }
    private static void waitForHold(){
        shadowOf(Looper.getMainLooper()).idleFor(ViewConfiguration.getLongPressTimeout()+1L,TimeUnit.MILLISECONDS);
    }
}
