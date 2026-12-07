package kr.framenote.camera;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import android.media.MediaRecorder;
import android.os.PowerManager;
import android.util.Size;
import android.view.View;
import android.widget.LinearLayout;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30,qualifiers="ko-rKR-mdpi")
public class PhoneCompatibilityTest {
    private static final Size LARGE=new Size(4032,3024),MID=new Size(3264,2448),VGA=new Size(640,480);
    @Test public void rejectedPreviewTriesARealSmallerStreamBeforeReducingPhotoResolution(){
        Size hd=new Size(1440,1080),uhd=new Size(3840,2160);
        Size[] photos={VGA,MID,LARGE},views={VGA,hd,uhd};
        CameraStreams candidates=CameraStreams.plan(photos,views,LARGE,null,1_500_000);
        assertEquals(LARGE,candidates.current().jpeg);assertEquals(hd,candidates.current().preview);
        assertTrue(candidates.advance());assertEquals(LARGE,candidates.current().jpeg);assertEquals(VGA,candidates.current().preview);
        CameraStreams.Pair working=candidates.current();
        Set<String> unique=new HashSet<>();
        for(CameraStreams.Pair pair:candidates.choices){
            assertTrue(Arrays.asList(photos).contains(pair.jpeg));assertTrue(Arrays.asList(views).contains(pair.preview));
            assertTrue(unique.add(pair.jpeg+"/"+pair.preview));
        }
        while(candidates.advance()){}
        assertEquals(VGA,candidates.current().jpeg);assertFalse(candidates.advance());
        CameraStreams next=CameraStreams.plan(photos,views,LARGE,null,1_500_000);
        next.prefer(working);assertTrue(next.current().matches(working));
        CameraStreams only=CameraStreams.plan(new Size[]{VGA},new Size[]{VGA},VGA,null,2_000_000);
        assertFalse(only.advance());
    }
    @Test public void panoramicAndSlowHighResolutionSensorsCanReturnToRegularFourByThree(){
        Size widePhoto=new Size(4032,2268),widePreview=new Size(1280,720),hi=new Size(5120,3840);
        Size[] previews={widePreview,VGA};Size[] photos={LARGE,VGA};
        WidePhoto wide=WidePhoto.select(Arrays.asList(LARGE,widePhoto),previews,LARGE);
        assertNotNull(wide);
        CameraStreams choices=CameraStreams.plan(photos,previews,hi,wide,1_000_000);
        assertTrue(choices.current().wide);assertEquals(widePhoto,choices.current().jpeg);
        assertTrue(choices.choices.stream().anyMatch(p->p.jpeg.equals(LARGE)&&p.preview.equals(VGA)&&!p.wide));
    }
    @Test public void actualLoadAndThermalConditionsRecoverWithoutChangingEditOutput(){
        DeviceBudget high=new DeviceBudget(false,512),low=new DeviceBudget(false,128);
        assertEquals(1,low.writes(true));assertEquals(2,low.writes(false));
        assertTrue(low.inspectEdge()<high.inspectEdge());assertTrue(low.thumbEdge(960)<high.thumbEdge(960));
        for(int i=0;i<3;i++)high.analyzed(300);
        assertTrue(high.economy());assertEquals(2,high.writes(true));
        for(int i=0;i<9;i++)high.analyzed(75);
        assertTrue(high.economy());high.analyzed(75);assertFalse(high.economy());
        high.thermal(PowerManager.THERMAL_STATUS_MODERATE);assertTrue(high.economy());
        high.thermal(PowerManager.THERMAL_STATUS_LIGHT);assertFalse(high.economy());
    }
    @Test public void recordingRejectsUnadvertisedSizesAndUnsupportedCodecOrRate(){
        java.util.List<Size> advertised=Arrays.asList(new Size(1280,720),VGA);
        assertTrue(VideoCapture.supportedRecording(advertised,VGA,MediaRecorder.VideoEncoder.H264,24,2_000_000));
        assertFalse(VideoCapture.supportedRecording(advertised,LARGE,MediaRecorder.VideoEncoder.H264,30,6_000_000));
        assertFalse(VideoCapture.supportedRecording(advertised,VGA,MediaRecorder.VideoEncoder.H264,60,3_000_000));
        assertFalse(VideoCapture.supportedRecording(advertised,VGA,MediaRecorder.VideoEncoder.HEVC,30,2_000_000));
    }
    @Test @Config(sdk={29,30,31,33,35},qualifiers="ko-rKR-mdpi")
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    public void sixChoicesPageAtWindowWidthAndExportOriginalPixels()throws Exception{
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity activity=life.get();EditDraft draft=EditDraft.create(activity);
            Bitmap b=Bitmap.createBitmap(720,960,Bitmap.Config.ARGB_8888);b.eraseColor(Color.rgb(65,133,180));
            try{
                ByteArrayOutputStream os=new ByteArrayOutputStream();assertTrue(b.compress(Bitmap.CompressFormat.JPEG,97,os));
                draft.write(null,os.toByteArray(),null,false,1);
                EditPicker picker=new EditPicker(activity,draft);activity.root.addView(picker);
                androidx.viewpager.widget.ViewPager pager=ReflectionHelpers.getField(picker,"pager");
                android.widget.FrameLayout[] tiles=ReflectionHelpers.getField(picker,"tiles");
                for(int[] screen:new int[][]{{210,620},{320,568},{393,852},{840,393},{700,740},{360,720}}){
                    layout(activity.root,screen[0],screen[1]);layout(picker,screen[0],screen[1]-110);
                    assertEquals(6,pager.getAdapter().getCount());assertTrue(pager.getWidth()>=48);
                    int pos=pager.getCurrentItem();assertEquals(pager.getWidth(),tiles[pos].getWidth());
                    assertTrue(pager.getHeight()>=48);
                    pager.setCurrentItem((pos+1)%6,false);
                }
                EditSession session=new EditSession(draft);PhotoEdit.Plan plan=PhotoEdit.plan(b,null,720,960,false);
                assertEquals(6,plan.looks.size());PhotoEdit.Look crop=new PhotoEdit.Look("half","왼쪽 구도",new RectF(0,0,.5f,1),PhotoEdit.NATURAL);
                File output=new File(draft.directory,"selected.jpg");session.export(output,plan,crop);
                android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();opts.inJustDecodeBounds=true;
                android.graphics.BitmapFactory.decodeFile(output.toString(),opts);
                assertEquals(360,opts.outWidth);assertEquals(960,opts.outHeight);
                assertArrayEquals(os.toByteArray(),Files.readAllBytes(draft.source().toPath()));
            }finally{draft.discard();b.recycle();}
        }
    }
    private static void layout(View view,int w,int h){
        view.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.AT_MOST));
        view.layout(0,0,w,h);
    }
}
