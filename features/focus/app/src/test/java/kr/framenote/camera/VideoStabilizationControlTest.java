package kr.framenote.camera;

import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class VideoStabilizationControlTest {
    private void captureState(VideoActivity host,VideoCapture.State state) {
        ReflectionHelpers.callInstanceMethod(host,"showState",ClassParameter.from(VideoCapture.State.class,state),
                ClassParameter.from(long.class,0L),ClassParameter.from(boolean.class,false));
    }

    private void report(VideoActivity host,VideoStabilization.Status state,boolean supported) {
        ReflectionHelpers.callInstanceMethod(host,"showStabilization",
                ClassParameter.from(VideoStabilization.Status.class,state),ClassParameter.from(boolean.class,supported));
    }

    private void flushWorker(VideoActivity host) {
        Handler worker=ReflectionHelpers.getField(host,"worker");
        shadowOf(worker.getLooper()).idle();
        shadowOf(Looper.getMainLooper()).idle();
    }

    @Test public void driverStatusIsDistinctFromPreferenceAndRecordingLocksTheControl() {
        try(ActivityController<VideoActivity> activity=Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity host=activity.get();
            TextView button=ReflectionHelpers.getField(host,"stabilizationToggle");
            assertTrue(VideoCapture.stabilizationEnabled(host));
            captureState(host,VideoCapture.State.OPENING);
            assertEquals("손떨림\n확인 중",button.getText().toString());
            assertFalse(button.isEnabled());
            captureState(host,VideoCapture.State.READY);
            report(host,VideoStabilization.Status.UNAVAILABLE,false);
            assertEquals("손떨림\n미지원",button.getText().toString());
            assertFalse(button.isEnabled());
            report(host,VideoStabilization.Status.UNCONFIRMED,true);
            assertEquals("손떨림\n요청됨",button.getText().toString());
            assertTrue(button.isEnabled());
            report(host,VideoStabilization.Status.OPTICAL,true);
            assertEquals("손떨림\n보정 중",button.getText().toString());
            assertTrue(button.getContentDescription().toString().contains("광학식"));
            assertTrue(button.createAccessibilityNodeInfo().isChecked());
            report(host,VideoStabilization.Status.ELECTRONIC,true);
            assertTrue(button.getContentDescription().toString().contains("전자식"));
            for(VideoCapture.State state:new VideoCapture.State[]{VideoCapture.State.PREPARING, VideoCapture.State.RECORDING, VideoCapture.State.SAVING}) {
                captureState(host,state);
                assertFalse(button.isEnabled());
                button.performClick();
                assertTrue(VideoCapture.stabilizationEnabled(host));
            }
            captureState(host,VideoCapture.State.READY);
            assertTrue(button.isEnabled());
            button.performClick(); flushWorker(host);
            assertFalse(VideoCapture.stabilizationEnabled(host));
            report(host,VideoStabilization.Status.UNCONFIRMED,true);
            assertEquals("손떨림\n해제 요청",button.getText().toString());
            assertTrue(button.getContentDescription().toString().contains("해제 여부"));
            report(host,VideoStabilization.Status.OFF,true);
            assertFalse(button.createAccessibilityNodeInfo().isChecked());
        }
        try(ActivityController<VideoActivity> next=Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity host=next.get();
            captureState(host,VideoCapture.State.READY);
            report(host,VideoStabilization.Status.OFF,true);
            TextView button=ReflectionHelpers.getField(host,"stabilizationToggle");
            AccessibilityNodeInfo node=button.createAccessibilityNodeInfo();
            assertTrue(node.isCheckable());
            assertFalse(node.isChecked());
            assertEquals("android.widget.Switch",node.getClassName());
            button.performClick();flushWorker(host);
            assertTrue(VideoCapture.stabilizationEnabled(host));
        }
    }

    @Test public void buttonKeepsItsTouchTargetAndTheShutterClearAfterRotation() {
        try(ActivityController<VideoActivity> activity=Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity host=activity.get();
            FrameLayout frame=ReflectionHelpers.getField(host,"frame");
            TextView button=ReflectionHelpers.getField(host,"stabilizationToggle");
            View shutter=ReflectionHelpers.getField(host,"record");
            View mode=ReflectionHelpers.getField(host,"modeSwitch");
            for(int[] size:new int[][]{{152,440},{200,480},{240,540},{320,650},{780,360},{480,250},{710,700}}) {
                for(int i=0;i<2;i++) {
                    frame.measure(View.MeasureSpec.makeMeasureSpec(size[0],View.MeasureSpec.EXACTLY),
                            View.MeasureSpec.makeMeasureSpec(size[1],View.MeasureSpec.EXACTLY));
                    frame.layout(0,0,size[0],size[1]);
                }
                assertEquals(View.VISIBLE,button.getVisibility());
                assertTrue(button.getHeight()>=48 && button.getWidth()>=48);
                Rect bounds=inFrame(frame,button);
                assertTrue(new Rect(0,0,size[0],size[1]).contains(bounds));
                assertFalse(size[0]+"px: button "+bounds+", shutter "+inFrame(frame,shutter),Rect.intersects(bounds,inFrame(frame,shutter)));
                assertFalse(Rect.intersects(bounds,inFrame(frame,mode)));
            }
        }
    }

    private Rect inFrame(FrameLayout frame,View child){
        Rect r=new Rect(0,0,child.getWidth(),child.getHeight());
        frame.offsetDescendantRectToMyCoords(child,r);
        return r;
    }
}
