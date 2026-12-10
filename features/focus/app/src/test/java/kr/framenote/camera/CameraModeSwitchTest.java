package kr.framenote.camera;

import android.content.Context;
import android.view.MotionEvent;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30,qualifiers="mdpi")
public class CameraModeSwitchTest {
    private final Context c=RuntimeEnvironment.getApplication();
    private void layout(View v,int w,int h){
        v.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
        v.layout(0,0,w,h);
    }
    @Test public void switchFitsBetweenShutterAndFlipIncludingNarrowAndOpenFold(){
        for(int w:new int[]{152,200,238,280,344,425,720}){
            CaptureLayout.ShutterBar bar=new CaptureLayout.ShutterBar(c);
            for(int i=0;i<4;i++)bar.addView(new View(c));
            layout(bar,w,bar.desiredHeight(w));
            View shutter=bar.getChildAt(0),gallery=bar.getChildAt(1),flip=bar.getChildAt(2),mode=bar.getChildAt(3);
            assertTrue(mode.getWidth()>=48&&mode.getHeight()>=48);
            assertTrue(mode.getLeft()>=gallery.getRight()&&mode.getRight()<=flip.getLeft());
            if(w>=238)assertTrue(mode.getLeft()>=shutter.getRight());
            else assertTrue(mode.getTop()>=shutter.getBottom());
        }
    }
    @Test public void dragSwitchesOnceAndAnnouncesCurrentMode(){
        AtomicInteger clicks=new AtomicInteger();CameraModeSwitch s=new CameraModeSwitch(c,false,clicks::incrementAndGet);
        layout(s,64,48);
        for(int a:new int[]{0,2,1}){
            MotionEvent e=MotionEvent.obtain(1,2,a,a==0?10:55,22,0);s.onTouchEvent(e);e.recycle();
        }
        assertEquals(1,clicks.get());AccessibilityNodeInfo info=s.createAccessibilityNodeInfo();
        assertTrue(info.isCheckable());assertFalse(info.isChecked());
        assertTrue(new CameraModeSwitch(c,true,()->{}).createAccessibilityNodeInfo().isChecked());
    }
    @Test public void rightRailKeepsTheTopAndBottomControlsClear(){
        FrameLayout frame=new FrameLayout(c);ZoomBar zoom=new ZoomBar(c,z->{},()->{},"자동 줌");zoom.attach(frame,56,77);
        layout(frame,360,480);frame.requestLayout();layout(frame,360,480);
        assertTrue(zoom.getRight()==354 && zoom.getWidth()<=68);
        assertTrue(zoom.getTop()>=56 && zoom.getBottom()<=403);
    }
}
