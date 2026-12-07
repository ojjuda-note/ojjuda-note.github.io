package kr.framenote.camera;

import android.content.*;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.view.MotionEvent;
import android.widget.TextView;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.*;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;
import java.io.*;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,qualifiers="ko-rKR-port-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StudioUpgradeTest {
    private final Context app=RuntimeEnvironment.getApplication();
    private static Bitmap image(int w,int h,int color){Bitmap v=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);v.eraseColor(color);return v;}
    private static void rect(Bitmap b,int x,int y,int w,int h,int color){Paint p=new Paint();p.setColor(color);new Canvas(b).drawRect(x,y,x+w,y+h,p);}
    private static Bitmap fixture(){
        Bitmap b=image(128,96,Color.BLACK);
        for(int y=0;y<b.getHeight();y++)for(int x=0;x<b.getWidth();x++)
            b.setPixel(x,y,Color.rgb((3*x+y)%225,40+(x+2*y)%192,(x/13%2==0)?60:170));return b;
    }
    @Test public void stylesDifferAndZeroStrengthPreservesPixels() throws Exception {
        Bitmap b=fixture();Set<Integer> outputs=new HashSet<>();
        for(String id:new String[]{"comic","webtoon","watercolor","illustration","anime","film","night","travel"}){
            AiEditOperation op=AiEditOperation.of(id);Bitmap painted=StudioEffects.apply(b,null,op,100,1,1);
            int[] rgb=new int[128*96];painted.getPixels(rgb,0,128,0,0,128,96);
            assertTrue(id,outputs.add(Arrays.hashCode(rgb)));assertFalse(id,b.sameAs(painted));painted.recycle();
            Bitmap zero=StudioEffects.apply(b,null,op,0,1,1);assertTrue(id,b.sameAs(zero));zero.recycle();
        }
        assertEquals(77,StudioEffects.crop(b,"insta",100,200).getWidth());
        assertEquals(48,StudioEffects.crop(b,"wall",100,200).getWidth());
        assertEquals(43,StudioEffects.crop(b,"banner",100,200).getHeight());
    }
    @Test public void repairRestoresRepeatingPavementWithoutChangingSurroundings()throws Exception{
        Bitmap clean=image(120,90,Color.GRAY);for(int y=0;y<90;y+=6)rect(clean,0,y,120,3,Color.DKGRAY);
        Bitmap marked=clean.copy(Bitmap.Config.ARGB_8888,true),mask=image(120,90,0);
        rect(marked,53,33,12,18,Color.RED);rect(mask,53,33,12,18,Color.WHITE);
        Bitmap repaired=StudioRepair.repair(marked,mask);
        assertTrue(clean.sameAs(repaired));assertEquals(Color.RED,marked.getPixel(60,40));
    }
    @Test public void automaticAndManualPeopleSelectionsRespectMainSubjectAndMarkedShadows()throws Exception{
        Bitmap m=image(64,64,0);rect(m,5,5,16,44,Color.WHITE);rect(m,42,12,7,22,Color.WHITE);
        Bitmap auto=StudioPeople.targets(m,null);assertEquals(0,Color.alpha(auto.getPixel(10,20)));assertEquals(255,Color.alpha(auto.getPixel(45,20)));
        Bitmap ink=image(64,64,0);rect(ink,9,14,2,2,Color.WHITE);rect(ink,10,45,5,12,Color.WHITE);
        Bitmap manual=StudioPeople.targets(m,ink);assertEquals(255,Color.alpha(manual.getPixel(10,30)));assertEquals(255,Color.alpha(manual.getPixel(11,54)));assertEquals(0,Color.alpha(manual.getPixel(45,20)));
    }
    @Test public void donorGarmentIsMappedOnlyInsideBothMasksAndStrengthIsRespected()throws Exception{
        Bitmap dst=image(120,90,Color.DKGRAY),donor=image(50,70,Color.BLUE),d=image(60,45,0),r=image(25,35,0);
        rect(d,10,8,36,26,Color.WHITE);rect(r,2,6,20,19,Color.WHITE);
        d.setPixel(23,19,Color.TRANSPARENT);r.setPixel(12,15,Color.TRANSPARENT);
        Bitmap result=StudioPatch.transfer(dst,donor,d,r,100);
        assertEquals(Color.BLUE,result.getPixel(64,45));assertEquals(Color.DKGRAY,result.getPixel(47,39));
        assertEquals(Color.DKGRAY,result.getPixel(57,42));assertEquals(Color.DKGRAY,result.getPixel(1,1));
        assertTrue(dst.sameAs(StudioPatch.transfer(dst,donor,d,r,0)));
    }
    @Test public void faceSplineMapsPoseAndScaleAtInteriorPoints()throws Exception{
        List<PointF> a=Arrays.asList(new PointF(0,0),new PointF(100,0),new PointF(0,100),new PointF(100,100));
        List<PointF> b=new ArrayList<>();for(PointF p:a)b.add(new PointF(10+.8f*p.x,20+1.2f*p.y));
        PointF mapped=new StudioFace.Warp(a,b,new RectF(0,0,100,100)).map(25,50);
        assertEquals(30,mapped.x,.01f);assertEquals(80,mapped.y,.01f);
    }
    @Test public void similarReferenceMovesArmAndDistantBackgroundStaysStill()throws Exception{
        float[][] joints=new float[17][3];
        int[] ids={0,5,6,7,8,9,10,11,12};
        float[] xs={.5f,.34f,.66f,.23f,.77f,.19f,.81f,.38f,.62f},ys={.16f,.28f,.28f,.40f,.40f,.51f,.51f,.65f,.65f};
        for(int i=0;i<ids.length;i++)joints[ids[i]]=new float[]{ys[i],xs[i],.99f};
        float[][] guide=new float[17][];for(int i=0;i<17;i++)guide[i]=joints[i].clone();
        guide[10][0]-=.04f;guide[8][0]-=.02f;
        Bitmap photo=fixture(),matte=image(32,32,Color.WHITE);
        Bitmap result=StudioPose.apply(photo,matte,new Guide.Pose(joints),new Guide.Pose(guide),photo.getWidth()/(float)photo.getHeight(),100);
        assertEquals(photo.getPixel(3,92),result.getPixel(3,92));assertFalse(photo.sameAs(result));
        guide[10][0]=.02f;
        try{StudioPose.apply(photo,matte,new Guide.Pose(joints),new Guide.Pose(guide),128f/96f,100);fail();}
        catch(IOException expected){assertTrue(expected.getMessage().contains("자세"));}
    }
    @Test public void brushCoordinatesRespectLetterboxAndAllowUndoRedo(){
        StudioCanvas brush=new StudioCanvas(app);brush.photos(image(120,60,Color.WHITE),null);brush.editing=true;brush.layout(0,0,240,240);
        assertFalse(brush.onTouchEvent(MotionEvent.obtain(0,0,MotionEvent.ACTION_DOWN,50,20,0)));
        brush.onTouchEvent(MotionEvent.obtain(0,1,MotionEvent.ACTION_DOWN,110,120,0));brush.onTouchEvent(MotionEvent.obtain(0,2,MotionEvent.ACTION_UP,130,120,0));
        assertTrue(Color.alpha(brush.mask().getPixel(60,30))>200);brush.undo();assertNull(brush.mask());
        brush.redo();assertTrue(Color.alpha(brush.mask().getPixel(60,30))>200);
    }
    public static final class Gallery extends ContentProvider {
        final Map<String,File> files=new HashMap<>();int inserts,completed;
        public boolean onCreate(){return true;}
        public Uri insert(Uri u,ContentValues values){
            try{String id="edit"+(++inserts);files.put(id,File.createTempFile("studio-edit-",".jpg",getContext().getCacheDir()));return Uri.withAppendedPath(u,id);}
            catch(IOException e){throw new IllegalStateException(e);}
        }
        public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{
            File f=files.get(u.getLastPathSegment());if(f==null)throw new FileNotFoundException();
            return ParcelFileDescriptor.open(f,ParcelFileDescriptor.parseMode(mode));
        }
        public String getType(Uri u){return "image/jpeg";}
        public int update(Uri u,ContentValues v,String s,String[] a){completed++;return 1;}
        public int delete(Uri u,String s,String[] a){return 0;}
        public Cursor query(Uri u,String[] p,String s,String[] a,String sort){return null;}
    }
    private void idle(FocusAiEditorActivity a)throws Exception{
        ExecutorService worker=ReflectionHelpers.getField(a,"worker");
        // Loading the photo can enqueue a second worker task to generate its preview.
        for (int stage = 0; stage < 3; stage++) {
            worker.submit(() -> {}).get(25, TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
        }
    }
    @Test public void photoPickerInputsReachPreviewBatchSaveAndWorkHistory()throws Exception{
        Gallery g=new Gallery();ProviderInfo info=new ProviderInfo();info.authority="media";g.attachInfo(app,info);ShadowContentResolver.registerProviderInternal("media",g);
        Bitmap sample=fixture();ArrayList<String> ids=new ArrayList<>();Map<File,byte[]> originals=new HashMap<>();
        for(int i=0;i<2;i++){
            File f=File.createTempFile("studio-source-",".jpg",app.getCacheDir());
            try(FileOutputStream out=new FileOutputStream(f)){sample.compress(Bitmap.CompressFormat.JPEG,96,out);}
            String id="source"+i;g.files.put(id,f);ids.add("content://media/external/images/media/"+id);originals.put(f,Files.readAllBytes(f.toPath()));
        }
        AiPhotoFiles.decode(app,Uri.parse(ids.get(0)),1280).recycle();
        Intent open=new Intent(app,FocusAiEditorActivity.class).setData(Uri.parse(ids.get(0)))
            .putStringArrayListExtra("photos",ids).putExtra("tool","webtoon").putExtra("batch",true);
        try(ActivityController<FocusAiEditorActivity> screen=Robolectric.buildActivity(FocusAiEditorActivity.class,open).setup()){
            FocusAiEditorActivity a=screen.get();idle(a);
            TextView save=ReflectionHelpers.getField(a,"save");
            assertEquals("Preview must not publish a copy",0,g.inserts);
            assertNotNull(ReflectionHelpers.getField(a,"result"));
            assertTrue(save.isEnabled());save.performClick();idle(a);
            assertEquals(2,g.inserts);assertEquals(2,g.completed);
            assertEquals(2,StudioWork.list(app).stream().filter(j->j.has("output")).count());
            assertFalse(save.isEnabled());
            for(Map.Entry<File,byte[]> e:originals.entrySet())assertArrayEquals(e.getValue(),Files.readAllBytes(e.getKey().toPath()));
        }
    }
}
