package kr.framenote.camera;

import android.Manifest;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.net.Uri;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.TextureView;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowContentResolver;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PendingPhotoLifecycleTest {
    private final Uri image=Uri.parse("content://media/external/images/media/18");
    private final ByteArrayOutputStream stored=new ByteArrayOutputStream();
    private final AtomicInteger published=new AtomicInteger();

    @Before public void gallery(){
        Context app=RuntimeEnvironment.getApplication();
        ContentProvider provider=new ContentProvider(){
            public boolean onCreate(){return true;}
            public Uri insert(Uri uri,ContentValues values){return image;}
            public int update(Uri uri,ContentValues v,String w,String[] a){
                if(Integer.valueOf(0).equals(v.getAsInteger(MediaStore.MediaColumns.IS_PENDING)))published.incrementAndGet();
                return 1;
            }
            public int delete(Uri uri,String w,String[] a){return 0;}
            public Cursor query(Uri u,String[] columns,String s,String[] a,String order){return new MatrixCursor(columns);}
            public String getType(Uri u){return "image/jpeg";}
        };
        provider.attachInfo(app,null);ShadowContentResolver.registerProviderInternal("media",provider);
        Shadows.shadowOf(app.getContentResolver()).registerOutputStream(image,stored);
    }

    private static final class PreviewTexture extends SurfaceTexture {
        int releases;
        PreviewTexture(){super(0);}
        @Override public void release(){releases++;super.release();}
    }
    private static int arm(MainActivity activity,boolean exposed){
        Lens lens=activity.lens;
        lens.pending=true;
        ReflectionHelpers.setField(lens,"shotId",1L);
        ReflectionHelpers.setField(lens,"soundedShot",exposed?1L:-1L);
        ReflectionHelpers.setField(lens,"startedShot",exposed?1L:-1L);
        activity.shot=new MainActivity.Shot();activity.shot.style=CameraFilter.ORIGINAL.key;
        activity.shot.id=-1;activity.saving=true;
        return lens.gen;
    }
    private static byte[] frame(){
        Bitmap photo=Bitmap.createBitmap(112,80,Bitmap.Config.ARGB_8888);
        photo.eraseColor(Color.rgb(120,142,155));
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        assertTrue(photo.compress(Bitmap.CompressFormat.JPEG,97,bytes));photo.recycle();
        return bytes.toByteArray();
    }
    private static void deliver(Lens lens,int token,byte[] jpeg){
        ReflectionHelpers.callInstanceMethod(lens,"deliverJpeg",from(int.class,token),from(byte[].class,jpeg));
    }

    @Test public void delayedJpegSurvivesHomeSurfaceLossAndActivityDestruction()throws Exception{
        ActivityController<MainActivity> first=CameraWindowFixture.open();
        MainActivity camera=first.get();
        PreviewTexture oldSurface=new PreviewTexture();
        ReflectionHelpers.setField(camera.lens,"sessionTexture",oldSurface);
        int token=arm(camera,true);
        first.pause();
        assertTrue(camera.awaitingLastPhoto());assertEquals(token,camera.lens.gen);
        assertFalse(camera.onSurfaceTextureDestroyed(oldSurface));
        assertEquals(0,oldSurface.releases);
        first.stop().destroy();
        assertFalse(camera.writer.isShutdown());

        // When the screen is recreated, it must wait for the old device/session.
        try(ActivityController<MainActivity> second=CameraWindowFixture.open()){
            MainActivity reopened=second.get();
            TextureView available=new TextureView(reopened){@Override public boolean isAvailable(){return true;}};
            AtomicInteger opens=new AtomicInteger();reopened.view=available;
            reopened.lens=new Lens(reopened,available,reopened){@Override void open(){opens.incrementAndGet();}};
            Shadows.shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
            reopened.access(false);assertEquals(0,opens.get());

            byte[] jpeg=frame();
            deliver(camera.lens,token,jpeg);
            assertTrue(camera.writer.awaitTermination(10,TimeUnit.SECONDS));
            assertEquals(1,oldSurface.releases);assertFalse(camera.awaitingLastPhoto());
            assertEquals(1,opens.get());
            deliver(camera.lens,token,jpeg);
            Shadows.shadowOf(Looper.getMainLooper()).idle();
            assertArrayEquals(jpeg,stored.toByteArray());assertEquals(1,published.get());
            assertEquals(image.toString(),camera.getPreferences(0).getString("latest",null));
            assertEquals(image,reopened.latest);
        }
    }

    @Test public void rapidReturnWaitsForTheJpegAndRestoresTheSameCamera()throws Exception{
        try(ActivityController<MainActivity> screen=CameraWindowFixture.open()){
            MainActivity camera=screen.get();
            TextureView available=new TextureView(camera){@Override public boolean isAvailable(){return true;}};
            AtomicInteger opens=new AtomicInteger();camera.view=available;
            camera.lens=new Lens(camera,available,camera){@Override void open(){opens.incrementAndGet();}};
            Shadows.shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA);
            int token=arm(camera,true);screen.pause().resume();
            assertEquals(0,opens.get());assertFalse(camera.canReleaseVendor());
            byte[] jpeg=frame();deliver(camera.lens,token,jpeg);
            camera.writer.submit(()->{}).get(10,TimeUnit.SECONDS);
            assertFalse(camera.writer.isShutdown());assertEquals(1,opens.get());
            assertArrayEquals(jpeg,stored.toByteArray());assertEquals(1,published.get());
        }
    }

    @Test public void timeoutAfterHomeReleasesSurfaceAndWriterAndRejectsLateImage()throws Exception{
        ActivityController<MainActivity> screen=CameraWindowFixture.open();
        MainActivity camera=screen.get();
        PreviewTexture surface=new PreviewTexture();
        ReflectionHelpers.setField(camera.lens,"sessionTexture",surface);
        int token=arm(camera,true);
        screen.pause();
        assertFalse(camera.onSurfaceTextureDestroyed(surface));
        screen.stop().destroy();
        ReflectionHelpers.callInstanceMethod(camera.lens,"expireShot");
        assertTrue(camera.writer.awaitTermination(5,TimeUnit.SECONDS));
        assertEquals(1,surface.releases);assertFalse(camera.awaitingLastPhoto());
        assertFalse(camera.lens.pending);assertNull(camera.shot);
        deliver(camera.lens,token,frame());
        assertEquals(0,published.get());assertEquals(0,stored.size());
    }

    @Test public void leavingBeforeManufacturerExposureCancelsInsteadOfTakingBackgroundPhoto()throws Exception{
        ActivityController<MainActivity> screen=CameraWindowFixture.open();
        MainActivity camera=screen.get();
        arm(camera,false);
        screen.pause();assertFalse(camera.awaitingLastPhoto());assertFalse(camera.lens.pending);assertNull(camera.shot);
        screen.stop().destroy();assertTrue(camera.writer.awaitTermination(5,TimeUnit.SECONDS));
        assertEquals(0,published.get());
    }
}
