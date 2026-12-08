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
        for(int y=0;y<b.getHeight();y++)for(int x=0;x<b.getWidth();x++){
            int light=x>=3*b.getWidth()/4?205+y%25:22+x%61+y%13;
            b.setPixel(x,y,Color.rgb(light,light,light));
        }
        return b;
    }
    @Test public void editorOffersOnlySupportedTools(){
        Set<String> ids=new HashSet<>();
        for(AiEditOperation tool:AiEditOperation.ALL)assertTrue(ids.add(tool.id));
        assertEquals(new HashSet<>(Arrays.asList("suggest","auto","clean","people","repair","selfie","tone")),ids);
        assertNull(AiEditOperation.of("webtoon"));
    }
    @Test public void automaticAndManualPeopleSelectionsRespectMainSubjectAndMarkedShadows()throws Exception{
        Bitmap m=image(64,64,0);rect(m,5,5,16,44,Color.WHITE);rect(m,42,12,7,22,Color.WHITE);
        Bitmap auto=StudioPeople.targets(m,null);assertEquals(0,Color.alpha(auto.getPixel(10,20)));assertEquals(255,Color.alpha(auto.getPixel(45,20)));
        Bitmap ink=image(64,64,0);rect(ink,9,14,2,2,Color.WHITE);rect(ink,10,45,5,12,Color.WHITE);
        Bitmap manual=StudioPeople.targets(m,ink);assertEquals(255,Color.alpha(manual.getPixel(10,30)));assertEquals(255,Color.alpha(manual.getPixel(11,54)));assertEquals(0,Color.alpha(manual.getPixel(45,20)));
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
            .putStringArrayListExtra("photos",ids).putExtra("tool","auto").putExtra("batch",true);
        try(ActivityController<FocusAiEditorActivity> screen=Robolectric.buildActivity(FocusAiEditorActivity.class,open).setup()){
            FocusAiEditorActivity a=screen.get();idle(a);
            TextView save=ReflectionHelpers.getField(a,"save");
            assertEquals("Preview must not publish a copy",0,g.inserts);
            assertNotNull(((TextView)ReflectionHelpers.getField(a,"status")).getText().toString(),ReflectionHelpers.getField(a,"result"));
            assertTrue(save.isEnabled());save.performClick();idle(a);
            assertEquals(2,g.inserts);assertEquals(2,g.completed);
            assertEquals(2,StudioWork.list(app).stream().filter(j->j.has("output")).count());
            assertFalse(save.isEnabled());
            for(Map.Entry<File,byte[]> e:originals.entrySet())assertArrayEquals(e.getValue(),Files.readAllBytes(e.getKey().toPath()));
        }
    }
}
