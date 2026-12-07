package kr.framenote.camera;

import android.app.Activity;
import android.content.*;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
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
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PostCaptureAutoTest {
    private final Context app=RuntimeEnvironment.getApplication();
    private Gallery gallery;

    static final class Row{
        String name;boolean pending=true,trashed,foreign;File file;long takenAt;
    }
    static final class Gallery extends ContentProvider{
        final List<Row> rows=new ArrayList<>();
        boolean rejectInsert;
        Runnable originalCommitted;
        String unavailableName;
        @Override public boolean onCreate(){return true;}
        @Override public Uri insert(Uri collection,ContentValues values){
            if(rejectInsert)return null;
            Row row=new Row();row.name=values.getAsString("_display_name");
            if(values.containsKey(MediaStore.Images.Media.DATE_TAKEN))row.takenAt=values.getAsLong(MediaStore.Images.Media.DATE_TAKEN);
            try{row.file=File.createTempFile("capture-test-",".jpg",getContext().getCacheDir());}
            catch(IOException e){throw new IllegalStateException(e);}
            rows.add(row);return uri(rows.size());
        }
        static Uri uri(int id){return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,id);}
        Row row(Uri uri){return rows.get((int)ContentUris.parseId(uri)-1);}
        @Override public Cursor query(Uri u,String[] cols,String sel,String[] args,String order){
            if(args!=null&&args.length>0&&args[0].equals(unavailableName))return null;
            MatrixCursor result=new MatrixCursor(cols);
            for(int i=0;i<rows.size();i++){
                Row r=rows.get(i);
                if(r!=null&&args!=null&&r.name.equals(args[0]))result.addRow(new Object[]{i+1,r.pending?1:0});
            }
            return result;
        }
        @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
            return ParcelFileDescriptor.open(row(uri).file,ParcelFileDescriptor.parseMode(mode));
        }
        @Override public int delete(Uri uri,String s,String[] a){row(uri).file.delete();rows.set((int)ContentUris.parseId(uri)-1,null);return 1;}
        @Override public int update(Uri uri,ContentValues cv,String s,String[] a){
            Row r=row(uri);
            if(s!=null){
                assertEquals("is_pending=1 AND owner_package_name=? AND is_trashed=0",s);
                assertArrayEquals(new String[]{getContext().getPackageName()},a);
                if(r.foreign||r.trashed||!r.pending)return 0;
            }
            r.pending=cv.getAsInteger("is_pending")!=0;
            if(!r.pending&&r.name.endsWith("_original.jpg")&&originalCommitted!=null)originalCommitted.run();
            return 1;
        }
        @Override public String getType(Uri uri){return "image/jpeg";}
    }

    @Before public void setUp(){
        ReflectionHelpers.setStaticField(MainActivity.class,"latestSavedAt",Long.MIN_VALUE);
        ReflectionHelpers.setStaticField(MainActivity.class,"latestRecoveryAt",Long.MIN_VALUE);
        app.getSharedPreferences(MainActivity.class.getName(),0).edit().putBoolean(CommunityLearning.USE,false)
                .putBoolean("naturalFace",false).putBoolean("naturalProportions",false).commit();
        // Robolectric replaces filesDir between virtual installations while AndroidX
        // retains its static path cache. Attach this installation's manifest provider.
        String authority=app.getPackageName()+".stockoutput";
        androidx.core.content.FileProvider output=new androidx.core.content.FileProvider();
        output.attachInfo(app,app.getPackageManager().resolveContentProvider(authority,android.content.pm.PackageManager.GET_META_DATA));
        ShadowContentResolver.registerProviderInternal(authority,output);
        gallery=new Gallery();ProviderInfo meta=new ProviderInfo();meta.authority="media";
        gallery.attachInfo(app,meta);ShadowContentResolver.registerProviderInternal("media",gallery);
    }
    @After public void clean(){for(Row row:gallery.rows)if(row!=null)row.file.delete();}
    private static byte[] jpeg(boolean backlit){
        Bitmap image=Bitmap.createBitmap(192,120,Bitmap.Config.ARGB_8888);
        image.eraseColor(backlit?Color.rgb(64,64,64):Color.rgb(120,120,120));
        if(backlit){Paint paint=new Paint();paint.setColor(Color.rgb(217,217,217));new Canvas(image).drawRect(144,0,192,120,paint);}
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();assertTrue(image.compress(Bitmap.CompressFormat.JPEG,98,bytes));
        image.recycle();return bytes.toByteArray();
    }
    private static void waitSave(MainActivity camera)throws Exception{
        camera.writer.submit(()->{}).get(20,TimeUnit.SECONDS);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
    private static void shoot(MainActivity camera,String id,byte[] jpeg,boolean edits,boolean automatic,boolean front)throws Exception{
        MainActivity.Shot shot=new MainActivity.Shot();shot.captureId=id;shot.id=-1;shot.front=front;
        shot.mirror=front;shot.automatic=automatic;shot.chooseEdits=edits;shot.startedAt=SystemClock.elapsedRealtime();shot.sequence=++camera.sequence;
        camera.shot=shot;camera.jpeg(jpeg,0);waitSave(camera);
    }

    @Test public void backlitAutoCorrectsWithoutConfirmationForManualSelfieAndBurstAndNeverDuplicatesOnRetry()throws Exception{
        byte[] raw=jpeg(true);
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=screen.get();int captures=0;
            for(boolean edits:new boolean[]{false,true})for(boolean front:new boolean[]{false,true})for(boolean burst:new boolean[]{false,true}){
                String id="shot-"+(++captures);int first=gallery.rows.size();
                shoot(camera,id,raw,edits,burst,front);
                assertEquals(first+2,gallery.rows.size());
                assertEquals(Gallery.uri(first+2),camera.latest);
                Row original=gallery.rows.get(first),completed=gallery.rows.get(first+1);
                assertFalse(original.pending);assertFalse(completed.pending);
                assertTrue(original.name.endsWith("_original.jpg"));
                assertEquals(Gallery.uri(first+2).toString(),camera.getPreferences(0).getString("latest",null));
                if(!front)assertArrayEquals(raw,Files.readAllBytes(original.file.toPath()));
                assertNotNull(camera.reviewOriginal);assertNotNull(camera.reviewPreview);
                int x=front?152:40;
                int before=Color.red(camera.reviewOriginal.getPixel(x,50)),after=Color.red(camera.reviewPreview.getPixel(x,50));
                assertTrue("shadow "+before+" -> "+after,after>=before+6);
                Bitmap published=BitmapFactory.decodeFile(completed.file.toString());
                assertEquals(after,Color.red(published.getPixel(x,50)),2);published.recycle();
                assertFalse(camera.dialogOpen);
                shoot(camera,id,raw,edits,burst,front);assertEquals(first+2,gallery.rows.size());
            }
        }
    }
    @Test public void flatNeutralAutoPublishesOnlyOriginalInEitherStorageMode()throws Exception{
        byte[] raw=jpeg(false);
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=screen.get();
            for(boolean edits:new boolean[]{false,true}){
                int first=gallery.rows.size();shoot(camera,"neutral-"+edits,raw,edits,false,false);
                assertEquals(first+1,gallery.rows.size());assertNull(camera.reviewOriginal);
                assertArrayEquals(raw,Files.readAllBytes(gallery.rows.get(first).file.toPath()));
            }
        }
    }
    private static void waitRecovery()throws Exception{
        java.util.concurrent.ExecutorService media=ReflectionHelpers.getStaticField(MovieStore.class,"worker");
        media.submit(()->{}).get(10,TimeUnit.SECONDS);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }
    private void shootWhileGalleryIsDown(MainActivity camera,String id,long takenAt,byte[] raw)throws Exception{
        MainActivity.Shot shot=new MainActivity.Shot();shot.captureId=id;shot.id=-1;shot.takenAt=takenAt;
        shot.sequence=++camera.sequence;shot.startedAt=SystemClock.elapsedRealtime();
        gallery.unavailableName=EditDraft.galleryName(id,"original");
        camera.shot=shot;camera.jpeg(raw,90);waitSave(camera);waitRecovery();
        assertTrue(gallery.rows.isEmpty());
    }

    @Test public void unavailableGalleryRecoversAfterReopeningWithoutAnotherShutterOrDuplicate()throws Exception{
        String id="recovery-rotation";long takenAt=421_000;
        byte[] raw=jpeg(false),oriented=new Photo.CameraJpeg(raw,90,false).displayBytes();
        assertNotNull(oriented);
        File retained=new File(new File(app.getNoBackupFilesDir(),"pending-photos"),takenAt+"_"+id+".jpg");
        try(ActivityController<MainActivity> first=Robolectric.buildActivity(MainActivity.class).setup()){
            shootWhileGalleryIsDown(first.get(),id,takenAt,raw);
            assertArrayEquals(oriented,Files.readAllBytes(retained.toPath()));
        }
        gallery.unavailableName=null;
        try(ActivityController<MainActivity> second=Robolectric.buildActivity(MainActivity.class).setup()){
            waitRecovery();
            assertEquals(1,gallery.rows.size());Row row=gallery.rows.get(0);
            assertArrayEquals(oriented,Files.readAllBytes(row.file.toPath()));assertEquals(takenAt,row.takenAt);
            assertEquals(android.media.ExifInterface.ORIENTATION_ROTATE_90,new android.media.ExifInterface(row.file)
                    .getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,-1));
            assertEquals(Gallery.uri(1),second.get().latest);assertFalse(retained.exists());
            // Process interruption after MediaStore makes the row visible, before private cleanup.
            Files.write(retained.toPath(),oriented);MovieStore.recover(app);waitRecovery();
            assertEquals(1,gallery.rows.size());assertFalse(retained.exists());
        }
    }
    @Test public void recoveredOlderOriginalNeverReplacesANewerCameraThumbnail()throws Exception{
        String id="recovery-older";byte[] raw=jpeg(false);
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();shootWhileGalleryIsDown(camera,id,420_000,raw);
            shoot(camera,"newer-camera-photo",raw,false,false,false);
            assertEquals(Gallery.uri(1),camera.latest);
            gallery.unavailableName=null;MovieStore.recover(app);waitRecovery();
            assertEquals(2,gallery.rows.size());assertEquals(420_000,gallery.rows.get(1).takenAt);
            assertEquals(Gallery.uri(1),camera.latest);
            assertEquals(Gallery.uri(1).toString(),camera.getPreferences(0).getString("latest",null));
        }
    }

    @Test public void recoveredDevelopmentMatchesCaptureAndSurvivesSettingsChangesAndRepeatedPublication()throws Exception{
        byte[] raw=jpeg(true);
        try(ActivityController<MainActivity> first=Robolectric.buildActivity(MainActivity.class).setup()){
            for(boolean edits:new boolean[]{false,true})shoot(first.get(),"expected-"+edits,raw,edits,false,true);
            gallery.rejectInsert=true;
            for(boolean edits:new boolean[]{false,true}){
                shoot(first.get(),"deferred-"+edits,raw,edits,false,true);waitRecovery();
            }
            assertEquals(4,gallery.rows.size());
            gallery.rejectInsert=false;
            gallery.unavailableName=EditDraft.galleryName("deferred-true","보정");
            assertFalse(PendingPhotos.retryAll(app));
            first.get().getPreferences(0).edit().putInt("look",2).putBoolean("naturalFace",true).commit();
        }
        gallery.unavailableName=null;
        try(ActivityController<MainActivity> next=Robolectric.buildActivity(MainActivity.class).setup()){
            waitRecovery();
            assertTrue(PendingPhotos.retryAll(app));
            assertEquals(8,gallery.rows.size());
            for(boolean edits:new boolean[]{false,true})for(String variant:new String[]{"original","보정"}){
                Row expected=null,recovered=null;
                for(Row r:gallery.rows){
                    if(r.name.equals(EditDraft.galleryName("expected-"+edits,variant)))expected=r;
                    if(r.name.equals(EditDraft.galleryName("deferred-"+edits,variant)))recovered=r;
                }
                assertNotNull(expected);assertNotNull(recovered);assertFalse(recovered.pending);
                assertArrayEquals(Files.readAllBytes(expected.file.toPath()),Files.readAllBytes(recovered.file.toPath()));
            }
        }
    }

    @Test public void recoveryUpgradesSameOriginalButNeverReplacesANewerCapture()throws Exception{
        byte[] raw=jpeg(true);
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            gallery.unavailableName=EditDraft.galleryName("partial","보정");
            shoot(camera,"partial",raw,false,false,false);waitRecovery();
            assertEquals(1,gallery.rows.size());
            assertEquals(Gallery.uri(1).toString(),camera.getPreferences(0).getString("latest",null));
            gallery.unavailableName=null;MovieStore.recover(app);waitRecovery();
            assertEquals(Gallery.uri(2),camera.latest);
            gallery.unavailableName=EditDraft.galleryName("later-partial","보정");
            shoot(camera,"later-partial",raw,true,false,false);waitRecovery();
            shoot(camera,"latest-neutral",jpeg(false),false,false,false);
            Uri expected=camera.latest;
            gallery.unavailableName=null;MovieStore.recover(app);waitRecovery();
            assertEquals(5,gallery.rows.size());assertEquals(expected,camera.latest);
            assertTrue(PendingPhotos.retryAll(app));assertEquals(5,gallery.rows.size());
        }
    }

    @Test public void processExitBetweenGalleryOriginalAndCorrectionRestoresOneCopyWithoutLearningUpload()throws Exception{
        assertTrue(DetailReviewClient.setConsent(app,true));
        String id="committed-before-correction";
        File dir=new File(app.getNoBackupFilesDir(),"pending-photos");
        File[] marker={null};
        byte[][] checkpoint={null};
        gallery.originalCommitted=()->{
            File[] found=dir.listFiles((parent,name)->name.endsWith("_"+id+".recipe"));
            if(found!=null&&found.length==1){
                marker[0]=found[0];
                try{checkpoint[0]=Files.readAllBytes(found[0].toPath());}
                catch(IOException e){throw new AssertionError(e);}
            }
        };
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).setup()){
            shoot(screen.get(),id,jpeg(true),false,false,false);
            assertEquals(2,gallery.rows.size());
            assertNotNull("Missing recovery settings when MediaStore committed the original",checkpoint[0]);
            assertFalse(marker[0].exists());
            byte[] expected=Files.readAllBytes(gallery.rows.get(1).file.toPath());
            gallery.delete(Gallery.uri(2),null,null);
            Files.write(marker[0].toPath(),checkpoint[0]); // On restart only the gallery JPEG and settings survive.
            assertFalse(new File(dir,marker[0].getName().replace(".recipe",".jpg")).isFile());
            gallery.unavailableName=EditDraft.galleryName(id,"original");
            assertFalse(PendingPhotos.retryAll(app));assertTrue(marker[0].isFile());
            gallery.unavailableName=null;
            assertTrue(PendingPhotos.retryAll(app));
            assertArrayEquals(expected,Files.readAllBytes(gallery.rows.get(2).file.toPath()));
            assertEquals(Gallery.uri(3).toString(),screen.get().getPreferences(0).getString("latest",null));
            assertFalse(marker[0].exists());
            Files.write(marker[0].toPath(),checkpoint[0]); // Exit just after the correction was published.
            assertTrue(PendingPhotos.retryAll(app));assertEquals(3,gallery.rows.size());

            gallery.delete(Gallery.uri(1),null,null);gallery.delete(Gallery.uri(3),null,null);
            Files.write(marker[0].toPath(),checkpoint[0]);
            assertTrue(PendingPhotos.retryAll(app));assertFalse(marker[0].isFile());assertEquals(3,gallery.rows.size());
            File[] uploads=new File(app.getNoBackupFilesDir(),"detail-review").listFiles((parent,name)->name.endsWith(".json"));
            assertTrue(uploads==null||uploads.length==0);
        }
    }

    @Test public void pendingOriginalIsRecoveredOnlyForACompleteOwnedUntrashedCameraFile()throws Exception{
        byte[] raw=jpeg(true);
        for(String fault:new String[]{"complete","truncated","empty","changed","trashed","foreign"}){
            String id="pending-"+fault;
            int before=gallery.rows.size();
            MainActivity.Shot shot=new MainActivity.Shot();shot.id=-1;shot.style=CameraFilter.GOLDEN.key;
            shot.takenAt=540_001+before;
            Photo.CameraJpeg capture=new Photo.CameraJpeg(raw,90,false);capture.takenAt=shot.takenAt;
            Uri original=capture.publishOriginal(app,id,shot);
            Row row=gallery.row(original);row.pending=true; // Process died before its publish update.
            byte[] oriented=Files.readAllBytes(row.file.toPath());
            if(fault.equals("truncated"))Files.write(row.file.toPath(),Arrays.copyOf(oriented,oriented.length-2));
            if(fault.equals("empty"))Files.write(row.file.toPath(),new byte[0]);
            if(fault.equals("changed")){
                byte[] different=oriented.clone();different[different.length/2]^=1;Files.write(row.file.toPath(),different);
            }
            row.trashed=fault.equals("trashed");row.foreign=fault.equals("foreign");
            PendingPhotos.finish(app,id,shot.takenAt,false);
            assertTrue(PendingPhotos.retryAll(app));assertTrue(PendingPhotos.retryAll(app));
            if(fault.equals("complete")){
                assertFalse(row.pending);assertEquals(before+2,gallery.rows.size());
                assertArrayEquals(oriented,Files.readAllBytes(row.file.toPath()));
                assertEquals(EditDraft.galleryName(id,"보정"),gallery.rows.get(before+1).name);
            }else{
                assertTrue(fault,row.pending);assertEquals(fault,before+1,gallery.rows.size());
            }
        }
    }

    @Test public void interruptionBeforeRenderingReusesSavedFilterAndCameraOriginal()throws Exception{
        String id="unfinished-original";byte[] raw=jpeg(true);
        MainActivity.Shot shot=new MainActivity.Shot();shot.id=-1;shot.style=CameraFilter.GOLDEN.key;
        shot.takenAt=424_200;shot.chooseEdits=true;
        File retained=PendingPhotos.begin(app,id,shot.takenAt,raw,new PendingPhotoRecipe(app,shot));
        assertArrayEquals(raw,Files.readAllBytes(retained.toPath()));
        assertFalse(PendingPhotos.retryAll(app));assertTrue(gallery.rows.isEmpty());
        // Simulate process exit after writing raw pixels, before any edited file exists.
        PendingPhotos.finish(app,id,shot.takenAt,false);
        app.getSharedPreferences(MainActivity.class.getName(),0).edit().putInt("look",0).commit();
        assertTrue(PendingPhotos.retryAll(app));assertEquals(2,gallery.rows.size());
        assertFalse(retained.exists());
        Photo.CameraJpeg reference=new Photo.CameraJpeg(raw,0,false);
        reference.publishOriginal(app,"golden-reference");
        Photo.finishCapture(app,reference,shot.style,null,-1,null,false,false,null,null,null,null,
                EditDraft.create(app,"golden-reference"));
        assertArrayEquals(Files.readAllBytes(gallery.rows.get(3).file.toPath()),Files.readAllBytes(gallery.rows.get(1).file.toPath()));
        assertTrue(PendingPhotos.retryAll(app));assertEquals(4,gallery.rows.size());
    }

    @Test public void olderInFlightWriterCannotOvertakeJustRecoveredThumbnail()throws Exception{
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();long now=System.currentTimeMillis();
            MainActivity.Shot older=new MainActivity.Shot();older.captureId="older-writer";older.id=-1;older.takenAt=now-500;
            older.startedAt=SystemClock.elapsedRealtime()-1;
            Uri newer=new Photo.CameraJpeg(jpeg(false),0,false).publishOriginal(app,"newer-recovery");
            MainActivity.recoveredPhoto(app,newer,now,"newer-recovery",false);
            camera.shot=older;camera.jpeg(jpeg(true),0);waitSave(camera);
            assertEquals(newer.toString(),camera.getPreferences(0).getString("latest",null));
            assertEquals(3,gallery.rows.size());
        }
    }

    @Test public void unreadableGalleryLookupCannotDuplicateACapturedOriginal()throws Exception{
        String id="query-retry";
        File original=File.createTempFile("stock-query-",".jpg",app.getFilesDir());
        byte[] raw=jpeg(false);
        try{
            Files.write(original.toPath(),raw);
            Uri saved=Photo.publishStockOriginal(app,original,id);
            gallery.unavailableName=EditDraft.galleryName(id,"original");
            assertThrows(IOException.class,()->Photo.publishStockOriginal(app,original,id));
            gallery.unavailableName=null;
            assertEquals(saved,Photo.publishStockOriginal(app,original,id));
            assertEquals(1,gallery.rows.size());
            assertArrayEquals(raw,Files.readAllBytes(gallery.rows.get(0).file.toPath()));
        }finally{original.delete();}
    }

    @Test public void selectionRetryRequiresReadableLookupIncludingLegacyCameraName()throws Exception{
        EditDraft draft=EditDraft.create(app);String id=draft.directory.getName();byte[] raw=jpeg(false);
        PhotoEdit.Look look=new PhotoEdit.Look("original","원본",EditSession.FRAME,PhotoEdit.ORIGINAL);
        try{
            draft.write(null,raw,raw,false,1);
            Uri saved=EditDraft.export(app,draft,null,look);
            gallery.unavailableName=EditDraft.galleryName(id,"original");
            assertThrows(IOException.class,()->EditDraft.export(app,draft,null,look));
            gallery.unavailableName=null;
            assertEquals(saved,EditDraft.export(app,draft,null,look));
            gallery.rows.get(0).name=EditDraft.galleryName(id,"camera");
            gallery.unavailableName=gallery.rows.get(0).name;
            PhotoEdit.Look cameraLook=new PhotoEdit.Look("camera","촬영 보정",EditSession.FRAME,PhotoEdit.CAMERA);
            assertThrows(IOException.class,()->EditDraft.export(app,draft,null,cameraLook));
            gallery.unavailableName=null;
            assertEquals(saved,EditDraft.export(app,draft,null,cameraLook));
            assertEquals(1,gallery.rows.size());
        }finally{draft.discard();}
    }

    @Test public void completedStockOriginalSurvivesReceiptWriteFailureAndRecreation()throws Exception{
        SharedPreferences prefs=app.getSharedPreferences("stock-photo",0);
        String id="stock-receipt";byte[] raw=jpeg(false);
        File file=StockPhoto.file(app,id);assertTrue(file.getParentFile().mkdirs()||file.getParentFile().isDirectory());
        Files.write(file.toPath(),raw);
        assertTrue(prefs.edit().putString("id",id).putBoolean("ready",false).commit());
        // Simulate a preferences write failure without persisting any in-memory changes.
        SharedPreferences.Editor failed=(SharedPreferences.Editor)java.lang.reflect.Proxy.newProxyInstance(
                SharedPreferences.Editor.class.getClassLoader(),new Class<?>[]{SharedPreferences.Editor.class},
                (proxy,method,args)->method.getName().equals("commit")?false:method.getName().equals("apply")?null:proxy);
        SharedPreferences unavailable=(SharedPreferences)java.lang.reflect.Proxy.newProxyInstance(
                SharedPreferences.class.getClassLoader(),new Class<?>[]{SharedPreferences.class},
                (proxy,method,args)->method.getName().equals("edit")?failed:method.invoke(prefs,args));
        Context fault=new ContextWrapper(app){
            @Override public SharedPreferences getSharedPreferences(String name,int mode){
                return "stock-photo".equals(name)?unavailable:super.getSharedPreferences(name,mode);
            }
        };
        try{
            assertTrue(StockPhoto.returned(fault,true));
            assertFalse(prefs.getBoolean("ready",false));
            assertFalse(StockPhoto.awaiting(app));
            assertEquals(id,StockPhoto.claim(app));
            assertArrayEquals(raw,Files.readAllBytes(StockPhoto.file(app,id).toPath()));
            StockPhoto.retryLater(id);
            assertEquals(id,StockPhoto.claim(app));
        }finally{StockPhoto.clear(app,id);}
        assertFalse(StockPhoto.file(app,id).exists());
    }

    @Test public void stockOriginalWaitsForWritableGalleryAndResumesFromThePrivateFile()throws Exception{
        byte[] raw=jpeg(true);
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=screen.get();assertTrue(StockPhoto.launch(camera));
            String id=camera.getSharedPreferences("stock-photo",0).getString("id",null);
            Files.write(StockPhoto.file(camera,id).toPath(),raw);gallery.rejectInsert=true;
            camera.onActivityResult(StockPhoto.REQUEST,Activity.RESULT_OK,null);waitSave(camera);
            assertTrue(gallery.rows.isEmpty());assertTrue(StockPhoto.file(camera,id).isFile());
            gallery.rejectInsert=false;screen.pause().resume();waitSave(camera);
            assertEquals(2,gallery.rows.size());assertEquals(Gallery.uri(2),camera.latest);
            assertArrayEquals(raw,Files.readAllBytes(gallery.rows.get(0).file.toPath()));
            assertFalse(StockPhoto.file(camera,id).exists());
        }
    }

    @Test public void explicitStockCaptureUsesOnlyItsGrantedJpegAndCleansItAfterReturnOrCancel()throws Exception{
        android.content.pm.ActivityInfo target=new android.content.pm.ActivityInfo();
        target.packageName="qa.camera";target.name="qa.camera.Capture";target.exported=true;target.enabled=true;
        android.content.pm.ApplicationInfo vendor=new android.content.pm.ApplicationInfo();
        vendor.packageName=target.packageName;vendor.enabled=true;vendor.flags=android.content.pm.ApplicationInfo.FLAG_SYSTEM;
        android.content.pm.PackageInfo pkg=new android.content.pm.PackageInfo();pkg.packageName=target.packageName;pkg.applicationInfo=vendor;
        target.applicationInfo=vendor;
        org.robolectric.shadows.ShadowPackageManager pm=Shadows.shadowOf(app.getPackageManager());pm.installPackage(pkg);pm.addOrUpdateActivity(target);
        IntentFilter filter=new IntentFilter(MediaStore.ACTION_IMAGE_CAPTURE);filter.addCategory(Intent.CATEGORY_DEFAULT);
        pm.addIntentFilterForActivity(new ComponentName(target.packageName,target.name),filter);
        try(ActivityController<MainActivity> screen=Robolectric.buildActivity(MainActivity.class).create()){
            MainActivity camera=screen.get();
            camera.getPreferences(0).edit().putBoolean("cameraPermissionRequested",true).commit();
            screen.start().resume().visible();
            Shadows.shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(android.Manifest.permission.CAMERA);
            assertTrue(camera.stockCameraButton.performLongClick());
            org.robolectric.shadows.ShadowActivity.IntentForResult captureRequest=Shadows.shadowOf(camera).getNextStartedActivityForResult();
            if(captureRequest==null)for(org.robolectric.shadows.ShadowLog.LogItem item:org.robolectric.shadows.ShadowLog.getLogsForTag("OjjudaFocus")){
                if(item.throwable!=null&&"Cannot open camera photo request".equals(item.msg))throw new AssertionError(item.throwable);
            }
            assertNotNull("Camera result request: "+org.robolectric.shadows.ShadowToast.getTextOfLatestToast(),captureRequest);
            Intent request=captureRequest.intent;
            assertEquals(MediaStore.ACTION_IMAGE_CAPTURE,request.getAction());Uri output=request.getParcelableExtra(MediaStore.EXTRA_OUTPUT);
            assertEquals(app.getPackageName()+".stockoutput",output.getAuthority());assertEquals(output,request.getClipData().getItemAt(0).getUri());
            assertTrue((request.getFlags()&Intent.FLAG_GRANT_WRITE_URI_PERMISSION)!=0);
            String id=camera.getSharedPreferences("stock-photo",0).getString("id",null);assertTrue(StockPhoto.file(camera,id).isFile());
            camera.onActivityResult(StockPhoto.REQUEST,Activity.RESULT_CANCELED,null);
            assertFalse(StockPhoto.file(camera,id).exists());assertTrue(gallery.rows.isEmpty());
            assertTrue(StockPhoto.launch(camera));request=Shadows.shadowOf(camera).getNextStartedActivityForResult().intent;
            output=request.getParcelableExtra(MediaStore.EXTRA_OUTPUT);id=camera.getSharedPreferences("stock-photo",0).getString("id",null);
            byte[] raw=jpeg(true);
            try(OutputStream os=camera.getContentResolver().openOutputStream(output,"wt")){os.write(raw);}
            assertEquals(raw.length,StockPhoto.file(camera,id).length());
            camera.onActivityResult(StockPhoto.REQUEST,Activity.RESULT_OK,new Intent().setData(Uri.parse("content://other/ignored")));
            waitSave(camera);assertEquals(2,gallery.rows.size());assertEquals(Gallery.uri(2),camera.latest);
            assertArrayEquals(raw,Files.readAllBytes(gallery.rows.get(0).file.toPath()));
            assertFalse(StockPhoto.file(camera,id).exists());assertNull(StockPhoto.claim(camera));
            camera.onActivityResult(StockPhoto.REQUEST,Activity.RESULT_OK,null);waitSave(camera);assertEquals(2,gallery.rows.size());
        }
    }
}
