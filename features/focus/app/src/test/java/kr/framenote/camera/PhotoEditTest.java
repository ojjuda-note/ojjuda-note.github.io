package kr.framenote.camera;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import android.view.View;
import androidx.viewpager.widget.ViewPager;
import org.robolectric.util.ReflectionHelpers;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import java.io.*;
import java.nio.file.Files;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import org.robolectric.shadows.ShadowContentResolver;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PhotoEditTest {
    private final Context app=RuntimeEnvironment.getApplication();
    @Before public void startCameraClock(){
        // Robolectric resets elapsed time between tests while reusing the camera class.
        ReflectionHelpers.setStaticField(MainActivity.class,"latestSavedAt",Long.MIN_VALUE);
    }
    private static Bitmap chart(int w,int h){
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        int[] line=new int[w];
        for(int y=0;y<h;y++){for(int x=0;x<w;x++)line[x]=Color.rgb(30+x*180/w,30+y*160/h,85+(x+y)*40/(w+h));
            b.setPixels(line,0,w,0,y,w,1);}
        return b;
    }
    private static byte[] jpeg(Bitmap b){
        ByteArrayOutputStream os=new ByteArrayOutputStream();assertTrue(b.compress(Bitmap.CompressFormat.JPEG,98,os));return os.toByteArray();
    }
    private static PhotoEdit.Subject person(){
        PhotoEdit.Subject s=new PhotoEdit.Subject();s.people=1;s.full=true;s.x=.5f;s.y=.25f;s.waist=.56f;
        s.heads=new RectF(.44f,.17f,.56f,.31f);s.body=new RectF(.34f,.14f,.66f,.90f);return s;
    }
    private static PhotoEdit.Look find(PhotoEdit.Plan plan,String id){
        for(PhotoEdit.Look l:plan.looks)if(l.id.equals(id))return l;return null;
    }
    @Test public void fullBodyProducesLeftRightUpperFullFilterAndOriginal(){
        Bitmap b=chart(600,800);PhotoEdit.Subject s=person();
        PhotoEdit.Plan plan=PhotoEdit.plan(b,s,2400,3200,false);
        assertEquals(6,plan.looks.size());
        for(String id:new String[]{"full","upper","left","right","film","original"})assertNotNull(id,find(plan,id));
        assertTrue(find(plan,"left").crop.contains(s.body));assertTrue(find(plan,"right").crop.contains(s.body));
        RectF left=find(plan,"left").crop,right=find(plan,"right").crop;
        assertEquals(.34,(s.x-left.left)/left.width(),.065);
        assertEquals(.66,(s.x-right.left)/right.width(),.065);
        assertTrue(find(plan,"upper").crop.bottom<s.body.bottom);
        PhotoEdit.Plan chosenFilter=PhotoEdit.plan(b,s,2400,3200,true);
        assertEquals(6,chosenFilter.looks.size());assertNotNull(find(chosenFilter,"camera"));
        b.recycle();
    }
    @Test public void groupAtEdgesKeepsEveryFaceAndDoesNotInventWholeBodies(){
        Bitmap b=chart(400,300);PhotoEdit.Subject s=new PhotoEdit.Subject();s.people=3;
        s.heads=new RectF(.015f,.08f,.99f,.82f);s.x=s.heads.centerX();s.y=s.heads.centerY();
        PhotoEdit.Plan p=PhotoEdit.plan(b,s,400,300,false);
        assertEquals(6,p.looks.size());assertNull(find(p,"full"));assertNull(find(p,"upper"));
        for(PhotoEdit.Look l:p.looks)assertTrue(l.crop.contains(s.heads));b.recycle();
    }
    @Test public void fallbackAlwaysGivesSixDistinctOptionsForAllAspectRatios(){
        for(int[] wh:new int[][]{{320,90},{90,320},{240,240},{90,90}}){
            Bitmap b=chart(wh[0],wh[1]);
            for(boolean processed:new boolean[]{false,true}){
                PhotoEdit.Plan p=PhotoEdit.plan(b,null,wh[0],wh[1],processed);
                assertEquals(6,p.looks.size());Set<String> ids=new HashSet<>();
                for(PhotoEdit.Look l:p.looks){assertTrue(ids.add(l.id));assertTrue(l.crop.width()>0&&l.crop.height()>0);}
                assertEquals("original",p.looks.get(5).id);
            }
            b.recycle();
        }
    }
    @Test public void originalRetainsBytesAndChosenCropMatchesPreviewAtSensorResolution()throws Exception{
        Bitmap image=chart(480,640);byte[] bytes=jpeg(image);
        EditDraft draft=EditDraft.create(app);
        try{
            Photo.Saved capture=Photo.save(app,bytes,0,CameraFilter.ORIGINAL.key,null,-1,null,false,false,false,null,null,null,null,draft);
            assertEquals(draft.uri(),capture.uri);assertArrayEquals(bytes,Files.readAllBytes(draft.source().toPath()));
            int[] wh=new int[2];Bitmap source=PhotoEdit.read(draft.source(),200,wh);assertArrayEquals(new int[]{480,640},wh);
            PhotoEdit.Plan plan=PhotoEdit.plan(source,person(),wh[0],wh[1],false);PhotoEdit.Look upper=find(plan,"upper");
            Bitmap thumb=PhotoEdit.preview(source,plan,upper,160);
            File file=File.createTempFile("edit-test-",".jpg",app.getCacheDir());
            try{
                PhotoEdit.export(draft.source(),file,plan,upper);
                Bitmap result=BitmapFactory.decodeFile(file.toString());Rect r=PhotoEdit.rect(upper.crop,480,640);
                assertEquals(r.width(),result.getWidth());assertEquals(r.height(),result.getHeight());
                int expected=thumb.getPixel(thumb.getWidth()/2,thumb.getHeight()/2);
                int actual=result.getPixel(result.getWidth()/2,result.getHeight()/2);
                assertEquals(Color.red(expected),Color.red(actual),3);assertEquals(Color.green(expected),Color.green(actual),3);
                assertArrayEquals(bytes,Files.readAllBytes(draft.source().toPath()));result.recycle();
            }finally{file.delete();thumb.recycle();source.recycle();}
        }finally{draft.discard();image.recycle();}
    }
    @Test public void rotatedCaptureExportsTheSameUprightCrop()throws Exception{
        EditDraft draft=EditDraft.create(app);Bitmap b=chart(360,240);
        try{
            draft.write(null,jpeg(b),null,false,1);
            ExifInterface tags=new ExifInterface(draft.finished);tags.setAttribute(ExifInterface.TAG_ORIENTATION,"6");
            tags.setAttribute(ExifInterface.TAG_F_NUMBER,"1.8");tags.saveAttributes();
            int[] wh=new int[2];Bitmap raw=PhotoEdit.read(draft.source(),540,wh);
            assertArrayEquals(new int[]{240,360},wh);
            PhotoEdit.Plan p=PhotoEdit.plan(raw,null,240,360,false);
            PhotoEdit.Look l=new PhotoEdit.Look("half","half",new RectF(.25f,.25f,1f,.75f),PhotoEdit.NATURAL);
            File out=File.createTempFile("rotated-",".jpg",app.getCacheDir());
            try{PhotoEdit.export(draft.source(),out,p,l);Bitmap cropped=BitmapFactory.decodeFile(out.toString());
                assertEquals(180,cropped.getWidth());assertEquals(180,cropped.getHeight());
                Bitmap expected=PhotoEdit.preview(raw,p,l,400);
                int target=expected.getPixel(16,19),actual=cropped.getPixel(16,19);
                assertEquals(Color.green(target),Color.green(actual),4);assertEquals(Color.red(target),Color.red(actual),4);
                assertEquals(1,new ExifInterface(out).getAttributeInt(ExifInterface.TAG_ORIENTATION,0));
                assertEquals(1.8,new ExifInterface(out).getAttributeDouble(ExifInterface.TAG_F_NUMBER,0),.01);
                cropped.recycle();expected.recycle();
            }finally{out.delete();raw.recycle();}
        }finally{draft.discard();b.recycle();}
    }
    @Test public void highlightsKeepWhiteNeutralAndRetainFineBrightnessSteps(){
        int[] metering=new int[4096];
        for(int i=0;i<metering.length;i++){
            int g=(i%2==0)?90:170;
            metering[i]=Color.rgb(Math.round(g*.90f),g,Math.round(g*1.03f));
        }
        PhotoEdit.Plan plan=new PhotoEdit.Plan(new PhotoEdit.Subject(),metering,256,1);
        assertTrue("sample must call for a warm correction",plan.color.red>0);
        Bitmap ramp=Bitmap.createBitmap(256,1,Bitmap.Config.ARGB_8888);
        for(int x=0;x<256;x++)ramp.setPixel(x,0,Color.rgb(x,x,x));
        PhotoEdit.Look natural=new PhotoEdit.Look("natural","자연광",new RectF(0,0,1,1),PhotoEdit.NATURAL);
        Bitmap out=PhotoEdit.preview(ramp,plan,natural,256);
        assertEquals(Color.WHITE,out.getPixel(255,0));assertEquals(Color.BLACK,out.getPixel(0,0));
        Set<Integer> brightSteps=new HashSet<>();
        for(int x=240;x<255;x++){
            int pixel=out.getPixel(x,0);
            assertTrue("highlight clipped at "+x,Color.red(pixel)<255);
            brightSteps.add(Color.red(pixel));
        }
        assertTrue("bright detail lost",brightSteps.size()>=14);
        ramp.recycle();out.recycle();
    }

    @Test public void everyExifDirectionCropsTheSameVisiblePixelsAtBothSizes()throws Exception{
        EditDraft draft=EditDraft.create(app);
        Bitmap image=chart(320,240);
        try{
            draft.write(null,jpeg(image),null,false,1);
            for(int orientation=1;orientation<=8;orientation++){
                ExifInterface exif=new ExifInterface(draft.source());
                exif.setAttribute(ExifInterface.TAG_ORIENTATION,String.valueOf(orientation));exif.saveAttributes();
                PhotoEdit.Source source=new PhotoEdit.Source(draft.source());
                RectF crop=new RectF(.125f,.25f,.875f,.75f);
                Rect visible=PhotoEdit.rect(crop,source.uprightW,source.uprightH);
                Bitmap full=source.decode(EditSession.FRAME,0,null);
                for(int edge:new int[]{0,90}){
                    Bitmap selected=source.decode(crop,edge,null);
                    try{
                        for(float pos:new float[]{.15f,.5f,.85f}){
                            int ref=full.getPixel(visible.left+(int)(visible.width()*pos),visible.top+(int)(visible.height()*pos));
                            int actual=selected.getPixel((int)(selected.getWidth()*pos),(int)(selected.getHeight()*pos));
                            assertEquals(Color.red(ref),Color.red(actual),3);
                            assertEquals(Color.green(ref),Color.green(actual),3);
                        }
                    }finally{selected.recycle();}
                }
                full.recycle();
            }
        }finally{image.recycle();draft.discard();}
    }
    @Test public void enlargedCropResolvesOriginalStripesAndMatchesSavedPixels()throws Exception{
        Bitmap frame=Bitmap.createBitmap(2000,1500,Bitmap.Config.ARGB_8888);
        int[] row=new int[2000];
        for(int x=0;x<2000;x++)row[x]=(x%4<2)?Color.rgb(28,28,28):Color.rgb(226,226,226);
        for(int y=0;y<1500;y++)frame.setPixels(row,0,2000,0,y,2000,1);
        EditDraft draft=EditDraft.create(app);File export=new File(draft.directory,"out.jpg");
        try{
            draft.write(null,jpeg(frame),null,false,1);frame.recycle();
            Bitmap proxy=PhotoEdit.read(draft.source(),1152,null);
            PhotoEdit.Plan plan=PhotoEdit.plan(proxy,null,2000,1500,false);
            PhotoEdit.Look crop=new PhotoEdit.Look("crop","상반신",new RectF(.25f,.25f,.75f,.75f),PhotoEdit.NATURAL);
            Bitmap small=PhotoEdit.preview(proxy,plan,crop,1100);
            Bitmap large=PhotoEdit.render(draft.source(),plan,crop,1100);
            assertEquals(576,small.getWidth());assertEquals(1000,large.getWidth());assertEquals(750,large.getHeight());
            PhotoEdit.export(draft.source(),export,plan,crop);Bitmap saved=BitmapFactory.decodeFile(export.toString());
            int contrast=0;
            for(int x=100;x<500;x+=4){
                int dark=Color.green(large.getPixel(x,100)),light=Color.green(large.getPixel(x+2,100));
                contrast+=light-dark;
                assertEquals(dark,Color.green(saved.getPixel(x,100)),3);
                assertEquals(light,Color.green(saved.getPixel(x+2,100)),3);
            }
            assertTrue(contrast/100>180);
            small.recycle();large.recycle();proxy.recycle();saved.recycle();
        }finally{draft.discard();}
    }
    private static android.view.View button(android.view.View view,String name){
        if(view instanceof android.widget.TextView && name.contentEquals(((android.widget.TextView)view).getText()))return view;
        if(view instanceof android.view.ViewGroup){
            android.view.ViewGroup group=(android.view.ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){
                android.view.View hit=button(group.getChildAt(i),name);if(hit!=null)return hit;
            }
        }
        return null;
    }
    private static EditPicker visiblePicker(View root){
        return (EditPicker)((View)button(root,"크게 보기").getParent()).getParent();
    }
    private static void assertPage(ViewPager pager,int position){
        pager.setCurrentItem(position,false);
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
        assertEquals(position,pager.getCurrentItem());
    }
    @Test public void automaticPhotoGoesDirectlyToGalleryWithoutOpeningAnEditor()throws Exception{
        Gallery gallery=new Gallery();
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=life.get();
            MainActivity.Shot shot=new MainActivity.Shot();
            shot.automatic=true;shot.epoch=camera.epoch;shot.sequence=++camera.sequence;
            shot.startedAt=android.os.SystemClock.elapsedRealtime();shot.id=-1;
            camera.shot=shot;camera.saving=true;
            Bitmap frame=chart(160,120);byte[] source=jpeg(frame);camera.jpeg(source,0);frame.recycle();
            camera.writer.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            assertNotNull(camera.latest);
            assertEquals("media",camera.latest.getAuthority());
            assertNull(EditDraft.from(camera,camera.latest));
            // A visible automatic correction is published separately from the camera JPEG.
            assertEquals(2,gallery.inserts);
            assertEquals(2,gallery.updates);
            assertArrayEquals(source,gallery.published.get(0));
            assertTrue(gallery.publishedNames.contains(EditDraft.galleryName(shot.captureId,"original")));
            assertTrue(gallery.publishedNames.contains(EditDraft.galleryName(shot.captureId,"보정")));
            assertTrue(gallery.published.get(1).length>0);
            assertFalse(Arrays.equals(source,gallery.published.get(1)));
            assertFalse(camera.dialogOpen);
        }finally{gallery.file.delete();}
    }
    @Test public void takingPhotoReviewsPublishedResultBeforeOptionalSixCards()throws Exception{
        Gallery gallery=new Gallery();
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=CameraWindowFixture.open()){
            MainActivity camera=life.get();camera.connected=true;camera.autoReview=true;
            MainActivity.Shot shot=new MainActivity.Shot();shot.chooseEdits=true;shot.style=CameraFilter.ORIGINAL.key;
            shot.epoch=camera.epoch;shot.sequence=++camera.sequence;shot.startedAt=android.os.SystemClock.elapsedRealtime();shot.id=-1;
            camera.shot=shot;camera.saving=true;Bitmap chart=chart(120,160);
            camera.jpeg(jpeg(chart),0);chart.recycle();
            camera.writer.submit(()->{}).get(12,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            assertEquals("content",camera.latest.getScheme());
            EditDraft draft=EditDraft.from(camera,Uri.parse(camera.getPreferences(0).getString("latestEditDraft",null)));
            assertNotNull(draft);
            try{
                android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
                assertTrue(sheet.isShowing());android.view.View root=sheet.getWindow().getDecorView();
                assertTrue(button(root,"추가 편집 보기").performClick());
                camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                root=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
                EditPicker picker=visiblePicker(root);ViewPager pager=ReflectionHelpers.getField(picker,"pager");
                PhotoCheck[] checks=ReflectionHelpers.getField(picker,"checks");
                assertFalse(button(root,"선택 저장").isEnabled());
                assertPage(pager,5);assertTrue(checks[5].isShown());assertFalse(checks[5].isEnabled());
                assertNotNull(button(root,"6 / 6   저장됨 · 원본"));assertEquals(1,gallery.inserts);
                assertPage(pager,0);button(root,"크게 보기").performClick();assertTrue(button(root,"원본 비교").performClick());
                assertNotNull(button(root,"편집 보기"));assertTrue(button(root,"추천 보기").performClick());
            }finally{draft.discard();}
        }finally{gallery.file.delete();}
    }
    @Test public void savedRankingHighlightsOneCardIndependentlyOfTheSaveSelection()throws Exception{
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=life.get();EditDraft draft=EditDraft.create(camera);Bitmap image=chart(360,480);
            try{
                draft.write(null,jpeg(image),null,false,1);
                PhotoEdit.Plan ranked=PhotoEdit.plan(image,person(),360,480,false);
                EditPlanStore.save(draft,new EditSession(draft),ranked);
                EditPicker.open(camera,draft);
                camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
                android.view.View root=sheet.getWindow().getDecorView();
                EditPicker picker=visiblePicker(root);ViewPager pager=ReflectionHelpers.getField(picker,"pager");
                PhotoCheck[] checks=ReflectionHelpers.getField(picker,"checks");
                View[] cards=ReflectionHelpers.getField(picker,"tiles");
                assertFalse(button(root,"선택 저장").isEnabled());assertFalse(checks[0].isChecked());
                for(int i=0;i<6;i++){
                    assertPage(pager,i);assertTrue(checks[i].isShown());
                    assertEquals(i==0,button(cards[i],"가장 추천")!=null);
                    assertEquals(i==0,cards[i].getForeground()!=null);
                    assertTrue(checks[i].getContentDescription().toString().contains(ranked.looks.get(i).title));
                }
                assertPage(pager,0);checks[0].performClick();assertTrue(checks[0].isChecked());
                assertTrue(button(root,"크게 보기").performClick());
                assertNotNull(button(root,"가장 추천 · "+ranked.looks.get(0).title));
                assertTrue(button(root,"추천 보기").performClick());
                assertPage(pager,5);checks[5].performClick();assertTrue(button(root,"2장 저장").isEnabled());
                assertPage(pager,0);assertTrue(checks[0].isChecked());checks[0].performClick();
                assertFalse(checks[0].isChecked());assertTrue(button(root,"1장 저장").isEnabled());
                assertNotNull(cards[0].getForeground());assertTrue(checks[5].isChecked());
                sheet.dismiss();
            }finally{draft.discard();image.recycle();}
        }
    }
    @Test public void firstRecommendationAcceptsChecksWhileOtherPreviewsAndTheWriterArePending()throws Exception{
        Gallery gallery=new Gallery();
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=life.get();EditDraft draft=EditDraft.create(camera);Bitmap frame=chart(180,240);
            java.util.concurrent.CountDownLatch releaseWriter=new java.util.concurrent.CountDownLatch(1);
            try{
                draft.write(null,jpeg(frame),null,false,1);
                EditPlanStore.save(draft,new EditSession(draft),PhotoEdit.plan(frame,person(),180,240,false));
                camera.writer.submit(()->{releaseWriter.await(15,java.util.concurrent.TimeUnit.SECONDS);return null;});
                EditPicker.open(camera,draft);
                android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
                android.view.View root=sheet.getWindow().getDecorView();
                EditPicker picker=visiblePicker(root);PhotoCheck[] checks=ReflectionHelpers.getField(picker,"checks");
                Bitmap[] thumbs=ReflectionHelpers.getField(picker,"thumbs");
                camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
                org.robolectric.shadows.ShadowLooper ui=Shadows.shadowOf(android.os.Looper.getMainLooper());
                for(int i=0;i<300 && thumbs[0]==null;i++)ui.runOneTask();
                assertNotNull(thumbs[0]);assertNull(thumbs[1]);assertFalse(checks[1].isEnabled());
                assertTrue(checks[0].isEnabled());checks[0].performClick();
                assertTrue(checks[0].isChecked());assertTrue(button(root,"1장 저장").performClick());
                assertFalse(checks[0].isEnabled());assertEquals(0,gallery.inserts);
                ViewPager pager=ReflectionHelpers.getField(picker,"pager");assertPage(pager,1);
                assertTrue(checks[1].isEnabled());checks[1].performClick();assertTrue(checks[1].isChecked());
                checks[1].performClick();assertFalse(checks[1].isChecked());checks[1].performClick();
                releaseWriter.countDown();camera.writer.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
                ui.idle();assertEquals(1,gallery.inserts);assertFalse(checks[0].isEnabled());
                assertTrue(checks[1].isChecked());assertTrue(button(root,"1장 저장").isEnabled());
                sheet.dismiss();
            }finally{releaseWriter.countDown();draft.discard();frame.recycle();}
        }finally{gallery.file.delete();}
    }
    @Test public void originalSavesImmediatelyWhileRecommendationsAreStillWaiting()throws Exception{
        Gallery gallery=new Gallery();
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=life.get();EditDraft draft=EditDraft.create(camera);Bitmap photo=chart(120,160);
            java.util.concurrent.CountDownLatch releaseAnalysis=new java.util.concurrent.CountDownLatch(1);
            try{
                byte[] raw=jpeg(photo);draft.write(null,raw,null,false,1);
                camera.latest=draft.uri();camera.reviewPreview=photo;
                camera.worker.submit(()->{releaseAnalysis.await(15,java.util.concurrent.TimeUnit.SECONDS);return null;});
                EditPicker.open(camera,draft);
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
                android.view.View root=sheet.getWindow().getDecorView();
                assertNull(button(root,"가장 추천"));
                EditPicker picker=visiblePicker(root);ViewPager pager=ReflectionHelpers.getField(picker,"pager");
                PhotoCheck[] checks=ReflectionHelpers.getField(picker,"checks");
                assertEquals(5,pager.getCurrentItem());assertTrue(checks[5].isShown());checks[5].performClick();
                assertTrue(button(root,"원본 저장").performClick());
                camera.writer.submit(()->{}).get(10,java.util.concurrent.TimeUnit.SECONDS);
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                assertArrayEquals(raw,java.nio.file.Files.readAllBytes(gallery.file.toPath()));assertEquals(1,gallery.inserts);
                releaseAnalysis.countDown();camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                assertNotNull(button(root,"6 / 6   저장됨 · 원본"));assertNotNull(button(root,"크게 보기"));
                sheet.dismiss();
            }finally{releaseAnalysis.countDown();draft.discard();photo.recycle();}
        }finally{gallery.file.delete();}
    }
    @Test public void mirroredSelfieCropKeepsTheChosenSide()throws Exception{
        EditDraft d=EditDraft.create(app);Bitmap raw=chart(300,210);
        try{
            d.write(null,jpeg(raw),null,false,1);ExifInterface ex=new ExifInterface(d.finished);ex.setAttribute(ExifInterface.TAG_ORIENTATION,"2");ex.saveAttributes();
            int[] wh=new int[2];Bitmap b=PhotoEdit.read(d.source(),300,wh);assertTrue(Color.red(b.getPixel(10,90))>Color.red(b.getPixel(280,90)));
            PhotoEdit.Plan planner=PhotoEdit.plan(b,null,wh[0],wh[1],false);
            PhotoEdit.Look left=new PhotoEdit.Look("left","왼쪽",new RectF(0,0,.5f,1),PhotoEdit.NATURAL);
            File out=File.createTempFile("mirror-",".jpg",app.getCacheDir());
            try{
                PhotoEdit.export(d.source(),out,planner,left);Bitmap rendered=BitmapFactory.decodeFile(out.toString());
                assertEquals(150,rendered.getWidth());assertTrue(Color.red(rendered.getPixel(3,100))>Color.red(rendered.getPixel(140,100)));
                assertTrue(Color.red(rendered.getPixel(70,100))>140);rendered.recycle();
            }finally{out.delete();b.recycle();}
        }finally{d.discard();raw.recycle();}
    }
    private final class Gallery extends ContentProvider{
        final File file;
        int inserts,updates;
        final List<byte[]> published=new ArrayList<>();
        final List<String> publishedNames=new ArrayList<>();
        boolean failWrite;
        String name;
        Gallery()throws IOException{
            file=File.createTempFile("gallery-",".jpg",app.getCacheDir());
            android.content.pm.ProviderInfo info=new android.content.pm.ProviderInfo();info.authority="media";
            attachInfo(app,info);ShadowContentResolver.registerProviderInternal("media",this);
        }
        public boolean onCreate(){return true;}
        public Uri insert(Uri uri,ContentValues values){
            inserts++;name=values.getAsString("_display_name");return ContentUris.withAppendedId(uri,12);
        }
        public Cursor query(Uri uri,String[] cols,String filter,String[] args,String order){
            MatrixCursor result=new MatrixCursor(cols);
            if(publishedNames.contains(args[0]))result.addRow(new Object[]{12,0});
            else if(name!=null&&name.equals(args[0]))result.addRow(new Object[]{12,1});
            return result;
        }
        public int update(Uri uri,ContentValues values,String s,String[] a){
            try{published.add(Files.readAllBytes(file.toPath()));}
            catch(IOException e){throw new AssertionError(e);}
            publishedNames.add(name);
            updates++;return 1;
        }
        public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
            if(!uri.equals(ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,12)))
                throw new FileNotFoundException(uri.toString());
            if(failWrite)throw new FileNotFoundException("Gallery is full");
            return ParcelFileDescriptor.open(file,mode.contains("w")?
                    ParcelFileDescriptor.MODE_READ_WRITE|ParcelFileDescriptor.MODE_TRUNCATE:ParcelFileDescriptor.MODE_READ_ONLY);
        }
        public String getType(Uri uri){return "image/jpeg";}
        public int delete(Uri uri,String s,String[] a){name=null;return 1;}
    }
    private static void deliverShot(MainActivity camera,byte[] jpg,int style,boolean choose,boolean burst)throws Exception{
        MainActivity.Shot shot=new MainActivity.Shot();
        shot.style=style;shot.id=-1;shot.chooseEdits=choose;shot.automatic=burst;
        shot.startedAt=android.os.SystemClock.elapsedRealtime();shot.sequence=++camera.sequence;
        camera.shot=shot;camera.jpeg(jpg,0);
        camera.writer.submit(()->{}).get(10,java.util.concurrent.TimeUnit.SECONDS);
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
    }

    @Test public void cameraPublishesOriginalFirstAndAddsACopyOnlyForAnEdit()throws Exception{
        Gallery gallery=new Gallery();
        Bitmap image=chart(160,120);byte[] raw=jpeg(image);image.recycle();
        try(org.robolectric.android.controller.ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            deliverShot(owner.get(),raw,CameraFilter.ORIGINAL.key,false,false);
            assertEquals(1,gallery.inserts);
            assertArrayEquals(raw,gallery.published.get(0));
            deliverShot(owner.get(),raw,CameraFilter.MONO.key,false,false);
            assertEquals(3,gallery.inserts);
            assertArrayEquals(raw,gallery.published.get(1));
            assertTrue(gallery.publishedNames.get(1).endsWith("_original.jpg"));
            assertTrue(gallery.publishedNames.get(2).endsWith("_보정.jpg"));
            assertFalse(Arrays.equals(raw,gallery.published.get(2)));
        }finally{gallery.file.delete();}
    }

    @Test public void burstOriginalSurvivesClosingAndDeletingDraftAndIsNotExportedTwice()throws Exception{
        Gallery gallery=new Gallery();
        Bitmap image=chart(120,160);byte[] raw=jpeg(image);image.recycle();
        try(org.robolectric.android.controller.ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            deliverShot(camera,raw,CameraFilter.MONO.key,true,true);
            assertEquals(2,gallery.inserts);assertArrayEquals(raw,gallery.published.get(0));
            assertNotEquals("file",camera.latest.getScheme());
            EditDraft draft=EditDraft.from(app,Uri.parse(camera.getPreferences(0).getString("latestEditDraft",null)));
            assertNotNull(draft);assertTrue(draft.originalInGallery(app));
            PhotoEdit.Look original=new PhotoEdit.Look("original","원본",new RectF(0,0,1,1),PhotoEdit.ORIGINAL);
            EditDraft.export(app,draft,null,original);
            EditDraft.export(app,draft,null,new PhotoEdit.Look("camera","촬영 보정",EditSession.FRAME,PhotoEdit.CAMERA));
            assertEquals(2,gallery.inserts);
            EditPicker.open(camera,draft);
            org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().dismiss();
            camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            draft.discard();
            assertFalse(draft.directory.exists());assertArrayEquals(raw,gallery.published.get(0));
        }finally{gallery.file.delete();}
    }

    @Test public void optionalDraftFailureStillPublishesAutomaticCorrection()throws Exception{
        Gallery gallery=new Gallery();
        Bitmap image=chart(48,64);byte[] raw=jpeg(image);image.recycle();
        File unavailable=new File(app.getFilesDir(),"edit-drafts");
        assertTrue(unavailable.createNewFile());
        try(org.robolectric.android.controller.ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            deliverShot(camera,raw,CameraFilter.MONO.key,true,false);
            assertEquals(2,gallery.updates);
            assertNotNull(camera.latest);
            assertEquals("content",camera.latest.getScheme());
            assertTrue(camera.hint.getText().toString().contains("자동 보정본과 원본"));
            assertArrayEquals(raw,gallery.published.get(0));
            assertFalse(Arrays.equals(raw,gallery.published.get(1)));
        }finally{unavailable.delete();gallery.file.delete();}
    }

    @Test public void failedOriginalWriteKeepsARecoverablePhotoWithoutClaimingGallerySuccess()throws Exception{
        Gallery gallery=new Gallery();gallery.failWrite=true;
        Bitmap image=chart(48,64);byte[] raw=jpeg(image);image.recycle();
        try(org.robolectric.android.controller.ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            deliverShot(camera,raw,CameraFilter.MONO.key,true,true);
            assertEquals(0,gallery.updates);assertNull(gallery.name);
            assertEquals(1,EditDraft.list(app).size());
            assertNull(camera.latest);assertTrue(camera.hint.getText().toString().contains("임시 보관했어요"));
        }finally{gallery.file.delete();}
    }

    @Test public void onlyTheSelectionPublishesAndRetryDoesNotDuplicateIt()throws Exception{
        Gallery gallery=new Gallery();
        EditDraft draft=EditDraft.create(app);Bitmap b=chart(64,48);byte[] source=jpeg(b);
        try{
            draft.write(null,source,null,false,1);PhotoEdit.Plan plan=PhotoEdit.plan(b,null,64,48,false);
            for(PhotoEdit.Look look:plan.looks){Bitmap preview=PhotoEdit.preview(b,plan,look,48);preview.recycle();}
            assertEquals(0,gallery.inserts);Uri first=EditDraft.export(app,draft,plan,find(plan,"original"));
            Uri second=EditDraft.export(app,draft,plan,find(plan,"original"));
            assertEquals(first,second);assertEquals(1,gallery.inserts);assertEquals(1,gallery.updates);
            assertArrayEquals(source,Files.readAllBytes(gallery.file.toPath()));
        }finally{draft.discard();gallery.file.delete();b.recycle();}
    }
    @Test public void savedManualFilterUsesNativePixelsAfterReopeningAReducedWorkingCapture()throws Exception{
        Gallery gallery=new Gallery();EditDraft draft=EditDraft.create(app);
        Bitmap nativeFrame=chart(1440,1080);
        byte[] raw=new JpegSource(jpeg(nativeFrame)).oriented(6);
        Bitmap small=Bitmap.createScaledBitmap(nativeFrame,360,270,true);nativeFrame.recycle();
        try{
            draft.rememberFilter(CameraFilter.MONO);
            draft.write(null,jpeg(small),raw,false,1);
            EditDraft reopened=EditDraft.from(app,draft.uri());
            assertEquals(CameraFilter.MONO,reopened.deferredFilter());
            PhotoEdit.Look chosen=new PhotoEdit.Look("camera","촬영 보정",new RectF(0,0,1,1),PhotoEdit.CAMERA);
            EditDraft.export(app,reopened,null,chosen);
            assertEquals(6,new ExifInterface(gallery.file).getAttributeInt(ExifInterface.TAG_ORIENTATION,0));
            int[] size=new int[2];Bitmap exported=PhotoEdit.read(gallery.file,1080,size);
            assertArrayEquals(new int[]{1080,1440},size);
            Bitmap preview=PhotoEdit.filterPreview(reopened.source(),CameraFilter.MONO,1080);
            int encoded=exported.getPixel(240,160),shown=preview.getPixel(240,160);
            assertEquals(Color.red(encoded),Color.blue(encoded),2);
            assertEquals(Color.green(shown),Color.green(encoded),3);
            assertArrayEquals(raw,Files.readAllBytes(reopened.source().toPath()));
            exported.recycle();preview.recycle();
        }finally{small.recycle();draft.discard();gallery.file.delete();}
    }

    @Test public void failedGalleryWriteCanBeRetriedWithoutLosingTheOriginal()throws Exception{
        Gallery gallery=new Gallery();EditDraft draft=EditDraft.create(app);Bitmap image=chart(96,64);
        byte[] raw=jpeg(image);image.recycle();
        try{
            draft.write(null,raw,null,false,1);gallery.failWrite=true;
            PhotoEdit.Look original=new PhotoEdit.Look("original","원본",new RectF(0,0,1,1),PhotoEdit.ORIGINAL);
            assertThrows(IOException.class,()->EditDraft.export(app,draft,null,original));
            assertEquals(0,gallery.updates);assertNull(gallery.name);
            assertArrayEquals(raw,Files.readAllBytes(draft.source().toPath()));
            gallery.failWrite=false;EditDraft.export(app,draft,null,original);
            assertEquals(1,gallery.updates);assertArrayEquals(raw,Files.readAllBytes(gallery.file.toPath()));
        }finally{draft.discard();gallery.file.delete();}
    }
    @Test public void holdingEnlargedImageShowsTheAlignedOriginalAndReleaseRestoresTheSelectedEdit()throws Exception{
        EditDraft d=EditDraft.create(app);Bitmap b=chart(360,240);
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            d.write(null,jpeg(b),null,false,1);
            MainActivity camera=life.get();EditPicker.open(camera,d);
            camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
            android.view.View root=sheet.getWindow().getDecorView();
            button(root,"크게 보기").performClick();
            EditPicker picker=(EditPicker)((android.view.View)button(root,"이 사진 저장").getParent()).getParent();
            android.widget.ImageView hero=org.robolectric.util.ReflectionHelpers.getField(picker,"hero");
            assertTrue(hero.performLongClick());
            camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            assertNotNull(button(root,"같은 구도 · 보정 전"));assertFalse(button(root,"이 사진 저장").isEnabled());
            android.view.MotionEvent release=android.view.MotionEvent.obtain(0,1000,android.view.MotionEvent.ACTION_CANCEL,10,10,0);
            try{hero.dispatchTouchEvent(release);}finally{release.recycle();}
            assertNull(button(root,"같은 구도 · 보정 전"));assertTrue(button(root,"이 사진 저장").isEnabled());
            sheet.dismiss();
        }finally{b.recycle();d.discard();}
    }
    @Test public void rapidComparisonSavesDisplayedOriginalEvenWhenEditingAnotherChoice()throws Exception{
        Gallery gallery=new Gallery();EditDraft d=EditDraft.create(app);Bitmap b=chart(320,240);byte[] bytes=jpeg(b);b.recycle();
        try(org.robolectric.android.controller.ActivityController<MainActivity> life=Robolectric.buildActivity(MainActivity.class).setup()){
            d.write(null,bytes,null,false,1);
            MainActivity camera=life.get();EditPicker.open(camera,d);
            camera.worker.submit(()->{}).get(15,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            android.app.AlertDialog sheet=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
            android.view.View root=sheet.getWindow().getDecorView();
            assertTrue(button(root,"크게 보기").performClick());assertNotNull(button(root,"이 사진 저장"));
            for(int i=0;i<4;i++){
                assertTrue(button(root,"원본 비교").performClick());
                assertTrue(button(root,"편집 보기").performClick());
            }
            assertTrue(button(root,"원본 비교").performClick());assertTrue(button(root,"원본 저장").performClick());
            sheet.dismiss();
            camera.writer.submit(()->{}).get(12,java.util.concurrent.TimeUnit.SECONDS);
            camera.worker.submit(()->{}).get(12,java.util.concurrent.TimeUnit.SECONDS);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
            assertTrue(gallery.name.endsWith("_original.jpg"));assertEquals(1,gallery.inserts);
            assertArrayEquals(bytes,Files.readAllBytes(gallery.file.toPath()));
        }finally{d.discard();gallery.file.delete();}
    }
}
