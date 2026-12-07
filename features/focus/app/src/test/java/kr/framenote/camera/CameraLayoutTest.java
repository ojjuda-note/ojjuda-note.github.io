package kr.framenote.camera;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.net.Uri;
import android.graphics.Rect;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.params.MeteringRectangle;
import android.util.Size;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.util.ReflectionHelpers;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class CameraLayoutTest {
    @Test public void viewfinderAndControlsFitNarrowAndUnfoldedWindows() {
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();
            camera.permissionBox.setVisibility(View.GONE);
            camera.aspect(3,4);
            for(int[] size:new int[][]{{320,580},{700,730},{600,600}}){
                layout(camera.root,size[0],size[1]);
                layout(camera.root,size[0],size[1]);
                assertEquals(3.0/4, (double)camera.view.getWidth()/camera.view.getHeight(), .004);
                assertFillsViewport(camera);
                assertEquals(camera.viewport.getHeight(),camera.stage.getBottom());
                assertEquals(View.GONE, camera.filterRail.getVisibility());
                assertEquals(bounds(camera.root),bounds(camera.viewport));
                assertTrue(bounds(camera.stage).contains(bounds(camera.hint)));
                assertTrue(bounds(camera.stage).contains(bounds(camera.shutter)));
                assertTrue(bounds(camera.stage).contains(bounds(camera.gridKey)));
                assertTrue(camera.shutter.isShown());
                assertTrue(camera.hint.getWidth()<camera.viewport.getWidth());
                assertTrue(camera.flipKey.getWidth()>=48);
                assertTrue(camera.gridKey.getHeight()>=48);
                assertEquals(View.VISIBLE,camera.heightBadge.getVisibility());
                assertTrue(camera.heightBadge.getBottom()<=camera.stage.getHeight());
                int[] look=new int[2],auto=new int[2];
                camera.look.getLocationInWindow(look);camera.auto.getLocationInWindow(auto);
                assertTrue(look[0]+camera.look.getWidth()<=auto[0]);
            }
        }
    }

    @Test public void sidewaysWindowExtendsLiveSurfaceBehindStableControls() {
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity c=lifecycle.get();
            c.root.setPadding(10,4,17,8);
            c.chooseLook(CameraFilter.SEPIA.key);
            c.look.performClick();
            View surface=c.view;
            for(int[] size:new int[][]{{800,360},{760,350},{878,670},{580,320},{490,410},{500,255},{320,650}}){
                boolean wide=size[0]>size[1];
                c.aspect(wide?4:3,wide?3:4);
                layout(c.root,size[0],size[1]);
                assertSame(surface,c.view);
                assertSame(c.view,c.stage.getChildAt(0));
                assertSame(c.grid,c.stage.getChildAt(1));
                assertSame(c.stageControls,c.stage.getChildAt(2));
                assertEquals(3,c.stage.getChildCount());
                assertEquals(CameraFilter.SEPIA.key,c.style);
                assertEquals(wide?4.0/3:3.0/4,(double)c.view.getWidth()/c.view.getHeight(),.01);
                assertFillsViewport(c);
                if(wide){
                    assertEquals(size[0]-17,c.viewport.getRight());
                    assertEquals(c.root.getPaddingTop(),c.viewport.getTop());
                    assertEquals(size[1]-12,c.viewport.getHeight());
                    assertEquals(c.viewport.getHeight(),c.stage.getHeight());
                    android.graphics.Rect photo=bounds(c.stage),filter=bounds(c.filterRail);
                    assertTrue(photo.contains(filter));
                    assertTrue(bounds(c.stageControls).right<=filter.left);
                    if(size[0]==800) assertEquals(348,c.stage.getHeight());
                    assertTrue(c.filterRail.scroll.getWidth()>=60);
                    for(View button:new View[]{c.gridKey,c.directionKey,c.shutter,c.flipKey,c.gallery}){
                        android.graphics.Rect area=bounds(button);
                        assertTrue(area.left>=filter.left && area.right<=size[0]-17 && area.bottom<=size[1]-8);
                        assertTrue(area.width()>=48 && area.height()>=48);
                    }
                    assertFalse(android.graphics.Rect.intersects(bounds(c.shutter),bounds(c.gallery)));
                    assertFalse(android.graphics.Rect.intersects(bounds(c.shutter),bounds(c.flipKey)));
                    int[] shutter=new int[2];c.shutter.getLocationInWindow(shutter);
                    assertTrue(bounds(c.viewport).contains(bounds(c.shutter)));
                    assertTrue(shutter[1]+c.shutter.getHeight()<=size[1]-8);
                    assertEquals(c.filterRail.getBottom(),c.hint.getTop());
                }else {
                    assertTrue(c.filterRail.getTop()<c.viewport.getBottom());
                    assertEquals(c.filterRail.getBottom(),c.hint.getBottom());
                }
                assertTrue(c.filterRail.automatic.getWidth()>=48);
            }
        }
    }
    @Test public void nativeWideFramingFillsLandscapeAndKeepsPreviewAndJpegInStep(){
        android.util.Size normal=new android.util.Size(4032,3024);
        android.util.Size wide=new android.util.Size(4032,2268);
        android.util.Size hd=new android.util.Size(1280,720);
        android.util.Size tiny=new android.util.Size(1920,1080);
        java.util.List<android.util.Size> photos=java.util.Arrays.asList(normal,tiny,wide);
        WidePhoto pair=WidePhoto.select(photos,new android.util.Size[]{tiny,hd},normal);
        assertNotNull(pair);assertEquals(wide,pair.jpeg);assertEquals(hd,pair.preview);
        assertNull(WidePhoto.select(java.util.Arrays.asList(normal,tiny),new android.util.Size[]{hd},normal));
        assertNull(WidePhoto.select(photos,new android.util.Size[]{new android.util.Size(1280,960)},normal));
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();
            layout(camera.root,800,360);
            assertTrue(camera.lens.wantWide);
            camera.aspect(pair.preview.getWidth(),pair.preview.getHeight());
            layout(camera.root,800,360);
            assertFillsViewport(camera);
            assertEquals(360,camera.stage.getHeight());
            assertEquals(16.0/9,(double)camera.view.getWidth()/camera.view.getHeight(),.004);
            assertEquals(View.GONE, camera.filterRail.getVisibility());
            assertTrue(bounds(camera.stage).contains(bounds(camera.shutter)));
            assertTrue(bounds(camera.gridKey).right<=bounds(camera.directionKey).left);
            assertFalse(android.graphics.Rect.intersects(bounds(camera.flipKey),bounds(camera.shutter)));
            layout(camera.root,360,800);assertFalse(camera.lens.wantWide);
            camera.getPreferences(0).edit().putBoolean("wideLandscapePhoto",false).apply();
            lifecycle.pause().resume();
            layout(camera.root,800,360);assertFalse(camera.lens.wantWide);
        }
    }

    @Test public void orientationPickerSavesTheChoiceAndRestoresSystemRotation() {
        try(ActivityController<MainActivity> first=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity camera=first.get();
            layout(camera.root,320,640);
            assertTrue(camera.directionKey.getWidth()>=48);
            assertTrue(camera.directionKey.getHeight()>=48);
            assertEquals("화면 방향 · 자동 회전",camera.directionKey.getContentDescription());
            pickDirection(camera,"가로 고정");
            assertEquals(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,camera.getRequestedOrientation());
        }
        try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup();
            ActivityController<TipsActivity> tips=Robolectric.buildActivity(TipsActivity.class).setup()) {
            assertEquals(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,settings.get().getRequestedOrientation());
            assertEquals(settings.get().getRequestedOrientation(),tips.get().getRequestedOrientation());
        }
        try(ActivityController<MainActivity> reopened=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity camera=reopened.get();
            assertEquals("화면 방향 · 가로 고정",camera.directionKey.getContentDescription());
            assertEquals(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,camera.getRequestedOrientation());
            pickDirection(camera,"세로 고정");
            assertEquals(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT,camera.getRequestedOrientation());
            pickDirection(camera,"자동 회전");
            assertEquals(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_USER,camera.getRequestedOrientation());
        }
    }

    @Test public void previewPickerFitsTheFullImageWithoutMovingShutterAndRemembersChoice() {
        try(ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=life.get();
            camera.aspect(4,3);
            layout(camera.root,880,360);
            Rect shutter=bounds(camera.shutter);
            camera.directionKey.performClick();
            ShadowAlertDialog.getLatestAlertDialog().getButton(AlertDialog.BUTTON_POSITIVE).performClick();
            org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            AlertDialog picker=ShadowAlertDialog.getLatestAlertDialog();
            android.widget.ListView list=picker.getListView();
            assertEquals(0,list.getCheckedItemPosition());
            list.performItemClick(list.getAdapter().getView(1,null,list),1,list.getItemIdAtPosition(1));
            layout(camera.root,880,360);
            assertEquals(PreviewFraming.FIT,PreviewFraming.saved(camera));
            assertEquals(480,camera.view.getWidth());
            assertEquals(360,camera.view.getHeight());
            assertEquals(bounds(camera.view),bounds(camera.grid));
            assertEquals(shutter,bounds(camera.shutter));
            camera.aspect(3,4);
            layout(camera.root,360,880);
            assertEquals(360,camera.view.getWidth());
            assertEquals(480,camera.view.getHeight());
        }
        try(ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity reopened=life.get();
            reopened.aspect(4,3);
            layout(reopened.root,880,360);
            assertEquals(480,reopened.view.getWidth());
        }
    }

    private static void pickDirection(MainActivity camera,String label) {
        camera.directionKey.performClick();
        AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
        android.widget.ListView list=dialog.getListView();
        assertEquals(3,list.getCount());
        assertEquals(ScreenDirection.saved(camera).label,list.getItemAtPosition(list.getCheckedItemPosition()));
        int index=0;
        while(index<list.getCount()&&!label.equals(list.getItemAtPosition(index))) index++;
        assertTrue(index<list.getCount());
        list.performItemClick(list.getAdapter().getView(index,null,list),index,list.getItemIdAtPosition(index));
        org.robolectric.shadows.ShadowLooper.idleMainLooper();
        assertFalse(dialog.isShowing());
        assertEquals("화면 방향 · "+label,camera.directionKey.getContentDescription());
    }

    @Test public void openingChoosingAndClosingFiltersNeverMovesTheLiveImageOrTheControls(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity c=owner.get();
            c.permissionBox.setVisibility(View.GONE);
            c.root.setPadding(3,8,4,9);
            for(int[] size:new int[][]{{340,837},{360,760},{700,730},{800,360}}){
                boolean wide=size[0]>size[1];
                c.aspect(wide?4:3,wide?3:4);
                layout(c.root,size[0],size[1]);
                android.graphics.Rect chip=bounds(c.look);
                View[] fixed={c.stage,c.view,c.grid,c.zoomBar,c.heightBadge,c.shutter,c.flipKey};
                android.graphics.Rect[] before=new android.graphics.Rect[fixed.length];
                for(int i=0;i<fixed.length;i++)before[i]=bounds(fixed[i]);
                for(int step=0;step<4;step++){
                    if(step==1)c.filterRail.choices.findViewWithTag(CameraFilter.SEPIA.key).performClick();
                    else if(step==3)c.onBackPressed();
                    else c.look.performClick();
                    layout(c.root,size[0],size[1]);
                    boolean open=step%2==0;
                    assertEquals(open?View.VISIBLE:View.GONE,c.filterRail.getVisibility());
                    assertEquals(open&&!wide?View.INVISIBLE:View.VISIBLE,c.hint.getVisibility());
                    for(int i=0;i<fixed.length;i++)assertEquals(before[i],bounds(fixed[i]));
                    assertEquals(chip.left,bounds(c.look).left);
                    assertEquals(chip.top,bounds(c.look).top);
                    assertFillsViewport(c);
                    if(open){
                        for(View button:new View[]{c.look,c.zoomBar,c.heightBadge,c.shutter}){
                            assertFalse(android.graphics.Rect.intersects(bounds(button),bounds(c.filterRail)));
                        }
                    }
                }
            }
        }
    }

    @Config(shadows={CameraStreamRecoveryTest.Camera.class,CameraStreamRecoveryTest.Session.class})
    @Test public void closingPaletteConsumesTheTapAndNextTapMetersTheVisibleSubject() throws Exception {
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity camera=owner.get();
            camera.permissionBox.setVisibility(View.GONE);
            camera.connected=true;camera.loadError=true;
            Lens lens=camera.lens;
            lens.preview=new Size(4000,3000);
            lens.sensor=new Rect(0,0,4000,3000);
            ReflectionHelpers.setField(lens,"orientation",90);
            // Submit the touch request to an active, touch-capable camera session.
            android.graphics.SurfaceTexture preview = new android.graphics.SurfaceTexture(false);
            lens.surface = new android.view.Surface(preview);
            lens.camera = (android.hardware.camera2.CameraDevice) Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraDeviceImpl"));
            ReflectionHelpers.setField(lens.camera,"mCameraId","back");
            ReflectionHelpers.setField(lens,"afRegions",1);
            ReflectionHelpers.setField(lens,"aeRegions",1);
            lens.session=(CameraCaptureSession)Shadow.newInstanceOf(Class.forName("android.hardware.camera2.impl.CameraCaptureSessionImpl"));
            try{
                camera.aspect(3,4);
                layout(camera.root,340,837);
                float x=camera.stage.getWidth()*.12f,y=camera.stage.getHeight()*.5f;
                for(boolean front:new boolean[]{false,true}){
                    lens.front=front;
                    ReflectionHelpers.setField(lens,"focusMeter",null);
                    camera.look.performClick();layout(camera.root,340,837);
                    tap(camera.stage,x,y);
                    assertEquals(View.GONE,camera.filterRail.getVisibility());
                    assertNull(ReflectionHelpers.getField(lens,"focusMeter"));
                    layout(camera.root,340,837);
                    tap(camera.stage,x,y);
                    MeteringRectangle focus=ReflectionHelpers.getField(lens,"focusMeter");
                    assertNotNull(focus);
                    float streamX=(x-camera.view.getLeft())/camera.view.getWidth();
                    assertTrue(streamX>.12f);
                    assertEquals(2000,focus.getRect().centerX(),3);
                    assertEquals(3000*(front?streamX:1-streamX),focus.getRect().centerY(),3);
                }
            }finally{
                lens.session=null;
                lens.camera=null;
                lens.surface.release();
                lens.surface=null;
                preview.release();
                camera.connected=false;
            }
        }
    }

    private static void tap(View parent,float x,float y){
        for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
            MotionEvent event=MotionEvent.obtain(100,action==MotionEvent.ACTION_DOWN?100:140,action,x,y,0);
            try{assertTrue(parent.dispatchTouchEvent(event));}finally{event.recycle();}
        }
    }

    private static void assertFillsViewport(MainActivity c){
        android.graphics.Rect stage=bounds(c.stage),image=bounds(c.view);
        assertEquals(bounds(c.viewport),stage);
        assertEquals(image,bounds(c.grid));
        assertTrue(image.contains(stage));
        assertEquals(stage.exactCenterX(),image.exactCenterX(),.5f);
        assertEquals(stage.exactCenterY(),image.exactCenterY(),.5f);
        assertTrue(image.width()==stage.width()||image.height()==stage.height());
    }

    @Test public void displayRelativeLevelWorksInBothLandscapeDirections() {
        assertEquals(0,MainActivity.screenRoll(0,9.8f,0),.001);
        assertEquals(0,MainActivity.screenRoll(9.8f,0,1),.001);
        assertEquals(0,MainActivity.screenRoll(0,-9.8f,2),.001);
        assertEquals(0,MainActivity.screenRoll(-9.8f,0,3),.001);
        assertEquals(-5.83f,MainActivity.screenRoll(9.8f,1,1),.1);
        assertEquals(-5.83f,MainActivity.screenRoll(-9.8f,-1,3),.1);
    }

    @Test public void railSelectsDirectlyAndKeepsAutoVisibleAfterScrolling(){
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();FilterRail rail=camera.filterRail;
            layout(camera.root,360,760);
            assertEquals(View.GONE, rail.getVisibility());
            assertFalse(rail.frameDue());
            int closedHeight = camera.viewport.getHeight();
            camera.look.performClick();
            layout(camera.root,360,760);
            assertEquals(View.VISIBLE, rail.getVisibility());
            assertEquals(closedHeight, camera.viewport.getHeight());
            assertTrue(rail.frameDue());
            assertEquals(27,rail.choices.getChildCount());
            assertTrue(rail.automatic.isSelected());
            int[] fixed=new int[2];rail.automatic.getLocationInWindow(fixed);
            Bitmap frame=Bitmap.createBitmap(72,96,Bitmap.Config.ARGB_8888);frame.eraseColor(Color.YELLOW);
            rail.showFrame(frame);frame.recycle();
            FilterRail.Swatch last=rail.choices.findViewWithTag(CameraFilter.SEPIA.key);
            Bitmap tile=((BitmapDrawable)last.photo.getDrawable()).getBitmap();
            assertSame(tile,((BitmapDrawable)rail.automatic.photo.getDrawable()).getBitmap());
            assertEquals(96,tile.getWidth());assertEquals(96,tile.getHeight());assertFalse(tile.isRecycled());
            last.performClick();layout(camera.root,360,760);
            assertEquals(CameraFilter.SEPIA.key,camera.shownTone);assertTrue(last.isSelected());
            assertFalse(camera.dialogOpen);assertFalse(rail.automatic.isSelected());
            assertEquals(View.GONE, rail.getVisibility());
            assertFalse(rail.frameDue());
            assertEquals(closedHeight, camera.viewport.getHeight());
            camera.look.performClick();layout(camera.root,360,760);
            assertTrue(rail.scroll.getScrollX()>0);
            int[] after=new int[2];rail.automatic.getLocationInWindow(after);assertArrayEquals(fixed,after);
            rail.automatic.performClick();layout(camera.root,360,760);
            assertEquals(0,camera.style);assertTrue(rail.automatic.isSelected());
            assertEquals(View.GONE, rail.getVisibility());
            camera.look.performClick();layout(camera.root,360,760);
            assertEquals(0,rail.scroll.getScrollX());assertFalse(last.isSelected());
            rail.automatic.performClick();
            assertEquals(View.GONE, rail.getVisibility());
            camera.look.performClick();
            camera.onBackPressed();
            assertEquals(View.GONE, rail.getVisibility());
            assertFalse(camera.isFinishing());
            camera.look.performClick();camera.look.performClick();
            assertEquals(View.GONE, rail.getVisibility());
        }
    }

    @Test @Config(sdk=35)
    public void filterRailClosesWhenLeavingTheCameraAndKeepsTheChosenLook() {
        try (ActivityController<MainActivity> owner = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity camera = owner.get();
            camera.look.performClick();
            assertEquals(View.VISIBLE, camera.filterRail.getVisibility());
            camera.filterRail.choices.findViewWithTag(CameraFilter.MONO.key).performClick();
            assertEquals(View.GONE, camera.filterRail.getVisibility());
            camera.look.performClick();
            owner.pause().resume();
            assertEquals(View.GONE, camera.filterRail.getVisibility());
            assertEquals(CameraFilter.MONO.key, camera.style);
            assertFalse(camera.filterRail.frameDue());
        }
    }

    @Test public void compareShowsOriginalAndEditedAtSameScaleAndHidesWhenUnavailable() {
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();
            camera.latest=Uri.parse("content://media/external/images/media/11");
            camera.recentReview=new CaptureReview("정면을 바라봐요","창가에서 찍어보세요",false);
            Bitmap original=Bitmap.createBitmap(160,200,Bitmap.Config.ARGB_8888);
            Bitmap edited=Bitmap.createBitmap(160,200,Bitmap.Config.ARGB_8888);
            original.eraseColor(Color.GRAY);edited.eraseColor(Color.LTGRAY);
            camera.reviewPreview=edited;camera.reviewOriginal=original;
            camera.openLatest();
            AlertDialog dialog=ShadowAlertDialog.getLatestAlertDialog();
            View sheet=dialog.getWindow().getDecorView();
            TextView before=textButton(sheet,"원본"),after=textButton(sheet,"보정");
            assertNotNull(before);assertNotNull(after);assertTrue(after.isSelected());
            before.performClick();
            ImageView photo=namedImage(sheet,"원본 사진");
            assertNotNull(photo);assertEquals(ImageView.ScaleType.FIT_CENTER,photo.getScaleType());
            assertSame(original,((BitmapDrawable)photo.getDrawable()).getBitmap());
            after.performClick();
            assertSame(photo,namedImage(sheet,"보정 사진"));
            assertSame(edited,((BitmapDrawable)photo.getDrawable()).getBitmap());
            dialog.dismiss();camera.reviewOriginal=null;camera.openLatest();
            dialog=ShadowAlertDialog.getLatestAlertDialog();
            assertNull(textButton(dialog.getWindow().getDecorView(),"원본"));dialog.dismiss();
        }
    }

    @Test public void chosenFilterSurvivesRestartAndRestoresAutomaticCameraControls(){
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();
            assertTrue(camera.autoOn);camera.lens.zoom=1.75f;camera.lens.currentEV=-1;
            camera.look.performLongClick();
            AlertDialog sheet=ShadowAlertDialog.getLatestAlertDialog();
            android.widget.GridView choices=sheet.findViewById(R.id.filter_choices);
            assertEquals(27,choices.getCount());
            int index=CameraFilter.MONO.ordinal();
            choices.performItemClick(choices.getAdapter().getView(index,null,choices),index,choices.getItemIdAtPosition(index));
            org.robolectric.shadows.ShadowLooper.idleMainLooper();
            assertFalse(sheet.isShowing());assertFalse(camera.autoOn);
            assertEquals("필터 · 흑백",camera.look.getText().toString());assertEquals(CameraFilter.MONO.key,camera.shownTone);
            assertEquals(1f,camera.lens.zoom,.001f);assertEquals(0,camera.lens.currentEV);
            camera.lens.update(null);
        }
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();
            assertEquals(CameraFilter.MONO.key,camera.style);assertFalse(camera.autoOn);
            camera.look.performLongClick();
            AlertDialog sheet=ShadowAlertDialog.getLatestAlertDialog();
            View automatic=textButton(sheet.getWindow().getDecorView(),"오쭈다 자동");
            assertNotNull(automatic);automatic.performClick();org.robolectric.shadows.ShadowLooper.idleMainLooper();
            assertEquals(0,camera.style);assertTrue(camera.autoOn);assertEquals("자동 색감",camera.look.getText().toString());
        }
    }

    @Test public void filterFamiliesShowOnlyTheirLooksAndApplyTheTappedSwatch(){
        try(ActivityController<MainActivity> lifecycle=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=lifecycle.get();camera.look.performLongClick();
            AlertDialog sheet=ShadowAlertDialog.getLatestAlertDialog();
            View dialog=sheet.getWindow().getDecorView();
            android.widget.GridView grid=sheet.findViewById(R.id.filter_choices);
            int[] counts={11,6,10};
            for(CameraFilter.Family family:CameraFilter.Family.values()){
                textButton(dialog,family.label).performClick();
                assertEquals(counts[family.ordinal()],grid.getCount());
                for(int i=0;i<grid.getCount();i++)assertSame(family,((CameraFilter)grid.getItemAtPosition(i)).family);
            }
            textButton(dialog,"전체").performClick();assertEquals(27,grid.getCount());
            textButton(dialog,"필름").performClick();
            int last=grid.getCount()-1;
            grid.performItemClick(grid.getAdapter().getView(last,null,grid),last,grid.getItemIdAtPosition(last));
            assertEquals(CameraFilter.SEPIA.key,camera.style);
            assertEquals("필터 · 세피아",camera.look.getText().toString());
        }
    }

    private static android.graphics.Rect bounds(View v) {
        int[] origin=new int[2];v.getLocationInWindow(origin);
        return new android.graphics.Rect(origin[0],origin[1],origin[0]+v.getWidth(),origin[1]+v.getHeight());
    }

    private static void layout(View v,int w,int h){
        v.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
        v.layout(0,0,w,h);
    }
    private static TextView textButton(View v,String text){
        if(v instanceof TextView && text.contentEquals(((TextView)v).getText()))return (TextView)v;
        if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
            TextView match=textButton(((ViewGroup)v).getChildAt(i),text);if(match!=null)return match;
        }
        return null;
    }
    private static ImageView namedImage(View v,String label){
        if(v instanceof ImageView && label.equals(v.getContentDescription()))return (ImageView)v;
        if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
            ImageView match=namedImage(((ViewGroup)v).getChildAt(i),label);if(match!=null)return match;
        }
        return null;
    }
}
