package kr.framenote.camera;

import android.Manifest;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.net.Uri;
import android.util.Size;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class VideoAndZoomTest {
    @Test public void voiceGradeAndInvalidCameraAudioProfilesUseStandardAac(){
        assertFalse(VideoCapture.usableAudioProfile(8000,1,12000));
        assertFalse(VideoCapture.usableAudioProfile(44100,0,96000));
        assertTrue(VideoCapture.usableAudioProfile(44100,1,96000));
        assertTrue(VideoCapture.usableAudioProfile(48000,2,192000));
    }
    private void layout(View frame, int w, int h) {
        frame.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        frame.layout(0, 0, w, h);
    }

    private void touch(View target, int action, float x, float y) {
        MotionEvent event = MotionEvent.obtain(0, 100, action, x, y, 0);
        try { target.dispatchTouchEvent(event); } finally { event.recycle(); }
    }

    @Test public void zoomOpensUpwardAndSupportsPresetTapDragAndReset() {
        ZoomRange range = new ZoomRange(.6f, 5f, true);
        float[] requested = {1};
        int[] resets = {0};
        android.app.Activity host = Robolectric.buildActivity(android.app.Activity.class).setup().get();
        FrameLayout frame = new FrameLayout(host);
        host.setContentView(frame);
        shadowOf(android.os.Looper.getMainLooper()).idle();
        ZoomBar bar = new ZoomBar(frame.getContext(), r -> requested[0] = r, () -> resets[0]++, "자동 줌");
        bar.attach(frame, 56, 77);
        bar.show(1, range, 2.0f);
        layout(frame, 360, 590);
        ViewGroup panel = (ViewGroup) bar.getChildAt(0);
        Button toggle = (Button) bar.getChildAt(1);
        assertEquals(View.GONE, panel.getVisibility());
        int anchor = bar.getTop() + toggle.getTop();
        assertTrue(toggle.performClick());
        layout(frame, 360, 590);
        assertEquals(View.VISIBLE, panel.getVisibility());
        assertEquals(anchor, bar.getTop() + toggle.getTop());
        assertTrue(panel.getBottom() <= toggle.getTop());
        assertEquals(1, requested[0], 0);
        assertEquals(0, resets[0]);

        View two = panel.findViewWithTag(2f);
        float x = two.getLeft() + two.getWidth() / 2f;
        float y = two.getTop() + two.getHeight() / 2f;
        touch(panel, MotionEvent.ACTION_DOWN, x, y);
        touch(panel, MotionEvent.ACTION_UP, x, y);
        shadowOf(android.os.Looper.getMainLooper()).idle();
        assertEquals(2f, requested[0], 0);
        bar.show(2f, range, 2.0f);
        assertTrue(two.isSelected());

        touch(panel, MotionEvent.ACTION_DOWN, x, y);
        touch(panel, MotionEvent.ACTION_MOVE, x, y - 20);
        touch(panel, MotionEvent.ACTION_UP, x, y - 47);
        assertTrue(requested[0] > 2f && requested[0] < 5f);
        float intermediate = requested[0];
        bar.show(intermediate, range, 0);
        assertFalse(two.isSelected());
        toggle.performClick();
        assertEquals(View.GONE, panel.getVisibility());
        assertEquals(intermediate, requested[0], 0);
        assertEquals(0, resets[0]);
        toggle.performClick();
        layout(frame, 360, 590);

        float railX = panel.getWidth() - 8;
        touch(panel, MotionEvent.ACTION_DOWN, railX, 0);
        touch(panel, MotionEvent.ACTION_UP, railX, 0);
        assertEquals(5f, requested[0], 0);
        bar.show(5f, range, 0);
        touch(panel, MotionEvent.ACTION_DOWN, railX, panel.getHeight());
        touch(panel, MotionEvent.ACTION_UP, railX, panel.getHeight());
        assertEquals(.6f, requested[0], 0);
        bar.show(.6f, range, 0);
        touch(panel, MotionEvent.ACTION_DOWN, x, y);
        touch(panel, MotionEvent.ACTION_MOVE, x, y - 33);
        touch(panel, MotionEvent.ACTION_CANCEL, x, y - 33);
        shadowOf(android.os.Looper.getMainLooper()).idle();
        assertEquals(.6f, requested[0], 0);
        panel.getChildAt(panel.getChildCount() - 1).performClick();
        assertEquals(1, resets[0]);

        Bundle args = new Bundle();
        args.putFloat(android.view.accessibility.AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, 2.75f);
        assertTrue(panel.performAccessibilityAction(android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId(), args));
        assertEquals(2.75f, requested[0], 0);
        bar.show(1, ZoomRange.FIXED, 0);
        assertEquals(View.GONE, panel.getVisibility());
        assertFalse(toggle.isEnabled());
    }

    @Test public void zoomPresetsFitShortPreviewsAndFollowTheLensRange() {
        FrameLayout frame = new FrameLayout(RuntimeEnvironment.getApplication());
        ZoomBar bar = new ZoomBar(frame.getContext(), r -> {}, () -> {}, "기본 배율");
        bar.attach(frame, 55, 138);
        bar.show(1, new ZoomRange(1, 3, false), 0);
        bar.getChildAt(1).performClick();
        ViewGroup panel = (ViewGroup) bar.getChildAt(0);
        assertNull(panel.findViewWithTag(.6f));
        assertNull(panel.findViewWithTag(5f));
        for (int[] bounds : new int[][]{{680, 330}, {280, 520}, {640, 720}}) {
            layout(frame, bounds[0], bounds[1]);
            assertTrue(bar.getTop() >= 55);
            assertEquals(bounds[1] - 138, bar.getBottom());
            for (int i = 0; i < panel.getChildCount(); i++) {
                View child = panel.getChildAt(i);
                assertTrue(child.getHeight() >= 36 && child.getWidth() >= 44);
                assertTrue(child.getRight() <= panel.getWidth() && child.getBottom() <= panel.getHeight());
            }
        }
        bar.show(2, new ZoomRange(.5f, 8, true), 0);
        assertNotNull(panel.findViewWithTag(.5f));
        assertNotNull(panel.findViewWithTag(8f));
    }

    @Test public void stepsRespectUltrawideAndReportedLimits(){
        ZoomRange range=new ZoomRange(.6f,4f,true);
        assertEquals(.6f,range.step(1,false),0);
        assertEquals(1,range.step(.6f,true),0);
        assertEquals(1.5f,range.step(1.35f,true),0);
        assertEquals(4f,range.step(3,true),0);
        assertEquals(4f,range.clamp(16),0);
        assertEquals(1,ZoomRange.FIXED.step(1,false),0);
        assertEquals(new Rect(1016,758,3016,2258),ZoomRange.crop(new Rect(16,8,4016,3008),2));
    }

    @Test public void manualZoomSurvivesFilterToggleAndAutomaticZoomResumes(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            Lens lens=owner.get().lens;
            lens.zoom=2f;lens.manualZoom=true;
            lens.setFilterCapture(true);assertEquals(2,lens.zoom,0);
            lens.setFilterCapture(false);assertEquals(2,lens.zoom,0);
            lens.manualZoom=false;lens.setFilterCapture(true);assertEquals(2,lens.zoom,0);
        }
    }

    @Test public void pendingAnalysisStillProvidesCameraReturn(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            camera.latest=Uri.parse("content://media/external/images/media/17");
            camera.reviewPreview=Bitmap.createBitmap(8,6,Bitmap.Config.ARGB_8888);
            camera.recentReview=null;camera.openLatest();
            AlertDialog review=ShadowAlertDialog.getLatestAlertDialog();
            assertTrue(review.isShowing());
            assertEquals("카메라로 돌아가기",review.getButton(DialogInterface.BUTTON_POSITIVE).getText());
            review.getButton(DialogInterface.BUTTON_POSITIVE).performClick();
            shadowOf(android.os.Looper.getMainLooper()).idle();
            assertFalse(review.isShowing());
            assertFalse(camera.dialogOpen);
        }
    }

    @Test public void videoEntryUsesSameCameraAndInitialFraming(){
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            camera.connected=true;camera.lens.front=true;camera.lens.zoom=2;
            camera.updateControls();assertTrue(camera.videoMode.performClick());
            Intent next=shadowOf(camera).getNextStartedActivity();
            assertEquals(VideoActivity.class.getName(),next.getComponent().getClassName());
            assertFalse(next.getBooleanExtra(VideoActivity.RECORD_ON_OPEN,false));
            assertTrue(next.getBooleanExtra("front",false));assertEquals(2,next.getFloatExtra("zoom",0),0);
        }
    }

    @Test public void visibleVideoEntryWorksWhilePhotoPreviewIsUnavailable(){
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            camera.connected=false;
            camera.failed("사진 카메라를 열 수 없어요");
            assertSame(camera.videoMode,FocusSettingsTest.find(camera.root,"동영상"));
            assertTrue(camera.videoMode.isEnabled());
            camera.videoMode.performClick();
            Intent next=shadowOf(camera).getNextStartedActivity();
            assertEquals(VideoActivity.class.getName(),next.getComponent().getClassName());
            assertFalse(next.getBooleanExtra(VideoActivity.RECORD_ON_OPEN,true));
            camera.videoMode.performClick();
            assertNull(shadowOf(camera).getNextStartedActivity());
            owner.pause().resume();
            assertTrue(camera.videoMode.isEnabled());
            camera.videoMode.performClick();
            assertNotNull(shadowOf(camera).getNextStartedActivity());
        }
    }

    @Test public void longPressOpensRecordingOnceWithSameZoom(){
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(android.Manifest.permission.CAMERA);
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            camera.connected=true;camera.lens.zoom=1.5f;
            assertTrue(camera.shutter.performLongClick());
            Intent next=shadowOf(camera).getNextStartedActivity();
            assertTrue(next.getBooleanExtra(VideoActivity.RECORD_ON_OPEN,false));
            assertEquals(1.5f,next.getFloatExtra("zoom",0),0);
            camera.shutter.performLongClick();
            assertNull(shadowOf(camera).getNextStartedActivity());
        }
    }

    private Intent quickVideo(){
        return new Intent(RuntimeEnvironment.getApplication(),VideoActivity.class).putExtra(VideoActivity.RECORD_ON_OPEN,true);
    }

    private void cameraReady(VideoActivity video){
        shadowOf(video.getPackageManager()).setSystemFeature(PackageManager.FEATURE_MICROPHONE,true);
        ReflectionHelpers.callInstanceMethod(video,"showState",
                ClassParameter.from(VideoCapture.State.class,VideoCapture.State.READY),
                ClassParameter.from(long.class,0L),ClassParameter.from(boolean.class,false));
    }

    @Test public void videoSharesPhotoFramingAndCanSwitchWithoutMovingControls(){
        try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
            FocusSettingsActivity host=settings.get();
            FocusSettingsTest.find(host.getWindow().getDecorView(),"촬영·저장").performClick();
            View row=FocusSettingsTest.find(host.getWindow().getDecorView(),"미리보기 표시 · 화면 채우기");
            row.performClick();
            android.widget.ListView options=ShadowAlertDialog.getLatestAlertDialog().getListView();
            options.performItemClick(options.getAdapter().getView(1,null,options),1,options.getItemIdAtPosition(1));
            assertEquals("미리보기 표시 · 원본 비율",((android.widget.TextView)row).getText());
        }
        try(ActivityController<VideoActivity> owner=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity video=owner.get();
            FrameLayout frame=ReflectionHelpers.getField(video,"frame");
            View preview=ReflectionHelpers.getField(video,"preview");
            View controls=ReflectionHelpers.getField(video,"shutterBar");
            ReflectionHelpers.setField(video,"stream",new Size(1920,1080));
            layout(frame,800,360); layout(frame,800,360);
            assertEquals(640,preview.getWidth());
            assertEquals(360,preview.getHeight());
            assertSame(preview,frame.getChildAt(0));
            assertSame(ReflectionHelpers.getField(video,"status"),frame.getChildAt(1));
            int shutterTop=controls.getTop();
            cameraReady(video);
            View status=ReflectionHelpers.getField(video,"status");
            status.performClick();
            android.widget.ListView list=ShadowAlertDialog.getLatestAlertDialog().getListView();
            assertEquals(1,list.getCheckedItemPosition());
            list.performItemClick(list.getAdapter().getView(0,null,list),0,list.getItemIdAtPosition(0));
            layout(frame,800,360);
            assertEquals(800,preview.getWidth());
            assertEquals(450,preview.getHeight());
            assertEquals(shutterTop,controls.getTop());
            assertEquals(PreviewFraming.FILL,PreviewFraming.saved(video));
        }
    }

    @Test @Config(sdk=35)
    public void systemBackWaitsForVideoCameraReleaseBeforeReturningToPhotos() {
        ReflectionHelpers.callStaticMethod(org.robolectric.shadows.ShadowWindowOnBackInvokedDispatcher.class,
                "setEnablePredictiveBack",ClassParameter.from(boolean.class,true));
        try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity video=screen.get();
            android.os.Handler original=ReflectionHelpers.getField(video,"worker");
            VideoCapture capture=ReflectionHelpers.getField(video,"capture");
            // Hold the camera work on a paused looper so the order of teardown and finish is observable.
            ReflectionHelpers.setField(video,"worker",new android.os.Handler(android.os.Looper.getMainLooper()));
            try{
                ReflectionHelpers.setField(capture,"state",VideoCapture.State.RECORDING);
                Object window=ReflectionHelpers.callInstanceMethod(video.getWindow().getDecorView(),"getViewRootImpl");
                Object dispatcher=ReflectionHelpers.callInstanceMethod(window,"getOnBackInvokedDispatcher");
                android.window.OnBackInvokedCallback back=ReflectionHelpers.callInstanceMethod(dispatcher,"getTopCallback");
                assertNotNull("The system must route Back through video camera release",back);
                back.onBackInvoked();
                assertTrue((boolean)ReflectionHelpers.getField(video,"leaving"));
                assertFalse(video.isFinishing());
                assertEquals(VideoCapture.State.RECORDING,ReflectionHelpers.getField(capture,"state"));
                shadowOf(android.os.Looper.getMainLooper()).idle();
                assertTrue(video.isFinishing());
                assertEquals(VideoCapture.State.CLOSED,ReflectionHelpers.getField(capture,"state"));
            }finally{
                ReflectionHelpers.setField(video,"worker",original);
            }
        }
    }

    @Test public void duplicateTapDuringMicPermissionCannotBeginSilentRecording() {
        try(ActivityController<VideoActivity> screen=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity activity=screen.get();
            cameraReady(activity);
            View button=ReflectionHelpers.getField(activity,"record");
            button.performClick();
            assertNotNull(shadowOf(activity).getLastRequestedPermission());
            button.performClick();
            assertNotEquals("소리 없이 녹화해요",org.robolectric.shadows.ShadowToast.getTextOfLatestToast());
        }
    }

    @Test public void quickStartChecksMicrophonePermissionBeforeRecording(){
        try(ActivityController<VideoActivity> owner=Robolectric.buildActivity(VideoActivity.class,quickVideo()).setup()){
            VideoActivity video=owner.get();
            assertNull(shadowOf(video).getLastRequestedPermission());
            cameraReady(video);
            assertArrayEquals(new String[]{Manifest.permission.RECORD_AUDIO},shadowOf(video).getLastRequestedPermission().requestedPermissions);
        }
    }

    @Test public void latePermissionResultAfterLeavingCannotArmRecording(){
        try(ActivityController<VideoActivity> owner=Robolectric.buildActivity(VideoActivity.class,quickVideo()).setup()){
            VideoActivity video=owner.get();cameraReady(video);
            int request=shadowOf(video).getLastRequestedPermission().requestCode;
            owner.pause().stop();
            video.onRequestPermissionsResult(request,new String[]{Manifest.permission.RECORD_AUDIO},new int[]{PackageManager.PERMISSION_GRANTED});
            assertFalse((boolean)ReflectionHelpers.getField(video,"startWhenReady"));
        }
    }

    @Test public void quickStartIsCancelledAfterHomeOrProcessRestoration(){
        try(ActivityController<VideoActivity> owner=Robolectric.buildActivity(VideoActivity.class,quickVideo()).setup()){
            owner.pause().resume();
            cameraReady(owner.get());
            assertNull(shadowOf(owner.get()).getLastRequestedPermission());
        }
        try(ActivityController<VideoActivity> owner=Robolectric.buildActivity(VideoActivity.class,quickVideo()).create(new Bundle()).start().resume()){
            cameraReady(owner.get());
            assertNull(shadowOf(owner.get()).getLastRequestedPermission());
        }
    }

    @Test public void gradingUsesRealPixelsAfterCroppingAtTheRecordingFrameRate() {
        Size hd=new Size(1280,720), full=new Size(1920,1080), fourThree=new Size(1920,1440);
        Size uhd=new Size(3840,2160);
        assertEquals(fourThree,VideoCapture.chooseColorSource(Arrays.asList(hd,uhd,fourThree),full,30,s->33_333_334L));
        assertEquals(full,VideoCapture.chooseColorSource(Arrays.asList(hd,fourThree,full),full,30,s->0L));
        assertEquals(hd,VideoCapture.chooseColorSource(Arrays.asList(fourThree,hd),full,30,
                s->s.equals(fourThree)?66_666_667L:33_333_333L));
        assertEquals(hd,VideoCapture.chooseColorSource(Arrays.asList(new Size(640,480),hd),full,30,s->0L));
    }

    @Test public void gradedPreviewPreservesFullHdDetailOnTallDisplays() {
        Size full=new Size(1920,1080);
        assertEquals(full,VideoCapture.displayBuffer(full,1080,2316));
        assertEquals(full,VideoCapture.displayBuffer(full,2316,1080));
        assertEquals(new Size(1280,720),VideoCapture.displayBuffer(full,720,1280));
    }

    @Test public void recordingPreviewPrefersMatchingAspectAndSupportedSize(){
        Size hd=new Size(1280,720),full=new Size(1920,1080);
        assertEquals(hd,VideoCapture.choose(Arrays.asList(new Size(1440,1080),full,hd),full,1280L*720));
        Size fallback=new Size(640,480);
        assertEquals(fallback,VideoCapture.choose(Arrays.asList(fallback),full,1280L*720));
    }
}
