package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Looper;
import android.os.SystemClock;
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
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class NightShowScreenTest {
    private static void state(VideoActivity video,VideoCapture.State state){
        ReflectionHelpers.callInstanceMethod(video,"showState",from(VideoCapture.State.class,state),
                from(long.class,SystemClock.elapsedRealtime()),from(boolean.class,false));
    }
    private static void signal(VideoActivity video,boolean active){
        VideoCapture capture=ReflectionHelpers.getField(video,"capture");
        VideoCapture.Events events=ReflectionHelpers.getField(capture,"events");
        events.nightShow(active);
        shadowOf(Looper.getMainLooper()).idle();
    }
    @Test public void rearPreviewOpensTheReferenceForTheDetectedSceneAndRestoresOrdinaryControls() throws Exception {
        try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity video=screen.get();
            state(video,VideoCapture.State.READY);
            TextView status=ReflectionHelpers.getField(video,"status");
            assertEquals("동영상",status.getText());
            signal(video,true);
            assertEquals("야간 조명",status.getText());
            assertTrue(status.performClick());
            AlertDialog options=ShadowAlertDialog.getLatestAlertDialog();
            assertEquals("야간 촬영 팁",options.getButton(DialogInterface.BUTTON_NEUTRAL).getText());
            options.getButton(DialogInterface.BUTTON_NEUTRAL).performClick();
            shadowOf(Looper.getMainLooper()).idle();
            Intent target=shadowOf(video).getNextStartedActivity();
            assertEquals(TipsActivity.class.getName(),target.getComponent().getClassName());
            FieldTips.Item item=new FieldTips(video).byKey.get(target.getStringExtra("key"));
            assertTrue(item.body.contains("5000K"));assertTrue(item.body.contains("1/60초"));
            assertTrue(item.body.contains("LOG"));assertTrue(item.body.contains("LUT"));
            signal(video,false);assertEquals("동영상",status.getText());
            signal(video,true);state(video,VideoCapture.State.RECORDING);
            assertFalse(status.isEnabled());assertTrue(status.getText().toString().contains("00:00"));
            state(video,VideoCapture.State.CLOSED);state(video,VideoCapture.State.READY);
            assertEquals("동영상",status.getText());
        }
    }
}
