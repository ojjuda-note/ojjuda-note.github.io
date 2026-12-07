package kr.framenote.camera;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Looper;
import android.view.View;
import android.provider.MediaStore;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.file.Files;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.RunnableScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowContentResolver;
import static org.robolectric.Shadows.shadowOf;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class MovieStoreTest {
    private Context context;
    private final Uri destination=Uri.parse("content://media/external/video/media/25");
    private int inserts,updates,deletes;
    private boolean visible,failUpdate;
    private File source;
    private final byte[] bytes=new byte[]{0,0,0,8,'f','t','y','p'};

    @Before public void setup() throws Exception{
        context=RuntimeEnvironment.getApplication();
        File dir=new File(context.getNoBackupFilesDir(),"pending-movies");
        dir.mkdirs();
        source=new File(dir,"FocusV_123_5.mp4");
        Files.write(source.toPath(),bytes);
        ContentProvider provider=new ContentProvider(){
            public boolean onCreate(){return true;}
            public Uri insert(Uri u,ContentValues values){inserts++;return destination;}
            public int update(Uri u,ContentValues values,String s,String[] args){
                updates++;
                if(failUpdate)throw new IllegalStateException("Gallery restarted");
                visible=true;return 1;
            }
            public int delete(Uri u,String w,String[] args){deletes++;return 1;}
            public Cursor query(Uri u,String[] cols,String s,String[] a,String order){
                MatrixCursor cursor=new MatrixCursor(new String[]{MediaStore.Video.Media.IS_PENDING});
                cursor.addRow(new Object[]{visible?0:1});return cursor;
            }
            public String getType(Uri u){return "video/mp4";}
        };
        provider.attachInfo(context,null);
        ShadowContentResolver.registerProviderInternal("media",provider);
        shadowOf(context.getContentResolver()).registerOutputStream(destination,new ByteArrayOutputStream());
    }

    @Test public void galleryPublicationMakesRecentVideoPlayableNowAndAfterReopening() {
        try (ActivityController<VideoActivity> screen =
                     Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity activity = screen.get();
            View recent = ReflectionHelpers.getField(activity,"lastVideo");
            assertEquals(View.GONE,recent.getVisibility());
            assertEquals(destination,MovieStore.publish(context,source).uri);
            shadowOf(Looper.getMainLooper()).idle();
            assertEquals(View.VISIBLE,recent.getVisibility());
            assertEquals(destination,ReflectionHelpers.getField(activity,"latest"));
        }
        try (ActivityController<VideoActivity> screen =
                     Robolectric.buildActivity(VideoActivity.class).setup()) {
            assertEquals(destination,ReflectionHelpers.getField(screen.get(),"latest"));
        }
    }

    @Test public void failedPublicationPreservesOriginalAndRetryReusesSameGalleryEntry() throws Exception{
        ByteArrayOutputStream copy=new ByteArrayOutputStream();
        shadowOf(context.getContentResolver()).registerOutputStream(destination,copy);
        failUpdate=true;
        assertNull(MovieStore.publish(context,source).uri);
        assertArrayEquals(bytes,Files.readAllBytes(source.toPath()));
        assertFalse(visible);assertEquals(0,deletes);
        assertArrayEquals(bytes,copy.toByteArray());
        failUpdate=false;
        ByteArrayOutputStream retryWrites=new ByteArrayOutputStream();
        shadowOf(context.getContentResolver()).registerOutputStream(destination,retryWrites);
        assertTrue(MovieStore.retryAll(context));
        assertArrayEquals(bytes,copy.toByteArray());
        assertEquals(0,retryWrites.size());
        assertFalse(source.exists());assertTrue(visible);assertEquals(1,inserts);
        assertEquals(destination.toString(),context.getSharedPreferences("VideoActivity",0).getString("lastVideo",null));
        assertTrue(MovieStore.retryAll(context));assertEquals(2,updates);
    }

    @Test public void prolongedGalleryOutageUsesOneCappedRetryAndRecoversWithoutReopening()throws Exception{
        ScheduledThreadPoolExecutor worker=ReflectionHelpers.getStaticField(MovieStore.class,"worker");
        failUpdate=true;
        try{
            MovieStore.recover(context);
            worker.submit(()->{}).get(5,TimeUnit.SECONDS);
            RunnableScheduledFuture<?> scheduled=ReflectionHelpers.getStaticField(MovieStore.class,"retry");
            assertNotNull(scheduled);
            MovieStore.recover(context);
            worker.submit(()->{}).get(5,TimeUnit.SECONDS);
            assertSame(scheduled,ReflectionHelpers.getStaticField(MovieStore.class,"retry"));
            for(int delay:new int[]{10,20,40,80,160,300,300}){
                RunnableScheduledFuture<?> current=ReflectionHelpers.getStaticField(MovieStore.class,"retry");
                long remaining=current.getDelay(TimeUnit.MILLISECONDS);
                assertTrue(remaining>TimeUnit.SECONDS.toMillis(delay-5)&&remaining<=TimeUnit.SECONDS.toMillis(delay));
                assertTrue(source.exists());assertFalse(visible);
                // Advance the actual queued timer without waiting several minutes in a test.
                worker.submit(()->{assertTrue(worker.remove(current));current.run();}).get(5,TimeUnit.SECONDS);
            }
            failUpdate=false;
            RunnableScheduledFuture<?> last=ReflectionHelpers.getStaticField(MovieStore.class,"retry");
            worker.submit(()->{assertTrue(worker.remove(last));last.run();}).get(5,TimeUnit.SECONDS);
            assertTrue(visible);assertFalse(source.exists());assertEquals(1,inserts);
            assertNull(ReflectionHelpers.getStaticField(MovieStore.class,"retry"));
        }finally{
            failUpdate=false;
            MovieStore.recover(context);worker.submit(()->{}).get(5,TimeUnit.SECONDS);
        }
    }

    @Test public void interruptedCopyIsRewrittenBeforeGalleryPublication(){
        shadowOf(context.getContentResolver()).registerOutputStream(destination,new java.io.OutputStream(){
            @Override public void write(int b) throws java.io.IOException {throw new java.io.IOException("Storage busy");}
        });
        assertNull(MovieStore.publish(context,source).uri);
        assertFalse(visible);assertTrue(source.exists());assertEquals(0,updates);
        ByteArrayOutputStream fresh=new ByteArrayOutputStream();
        shadowOf(context.getContentResolver()).registerOutputStream(destination,fresh);
        assertTrue(MovieStore.retryAll(context));
        assertArrayEquals(bytes,fresh.toByteArray());assertTrue(visible);assertEquals(1,inserts);
    }

    @Test public void retryAfterPublishBeforeCleanupLeavesPublishedGalleryFileAlone(){
        context.getSharedPreferences("movie-publishing",0).edit().putString(source.getName(),destination.toString()).commit();
        visible=true;
        assertTrue(MovieStore.retryAll(context));
        assertEquals(0,updates);assertEquals(0,inserts);assertEquals(0,deletes);assertFalse(source.exists());
    }

    @Test public void retryNeverOpensAnActiveRecording() throws Exception{
        File part=MovieStore.begin(context,true);
        assertTrue(MovieStore.retryAll(context));assertTrue(part.exists());
        MovieStore.discard(part);assertFalse(part.exists());
    }

    @Test public void capturedGapsRemainVisibleAfterDelayedGallerySave(){
        MovieAudioFiles.markGap(source);
        failUpdate=true;
        assertNull(MovieStore.publish(context,source).uri);
        assertTrue(MovieAudioFiles.hasGap(source));
        failUpdate=false;
        assertEquals("일부 구간의 소리가 끊겼어요",MovieStore.publish(context,source).warning);
        assertFalse(MovieAudioFiles.hasGap(source));
        assertEquals("일부 구간의 소리가 끊겼어요",context.getSharedPreferences("VideoActivity",0).getString("audioWarning",null));
    }

    @Test public void audioWarningChecksMissingAndShortTracksAndAllowsCodecRounding(){
        MovieStore.Tracks tracks=new MovieStore.Tracks();
        tracks.readable=true;tracks.videoUs=9_295_500;
        assertNotNull(tracks.warning());
        tracks.audioUs=696_600;assertNotNull(tracks.warning());
        tracks.audioUs=9_280_000;assertNull(tracks.warning());
        tracks.audioUs=9_300_000;assertNull(tracks.warning());
    }
}
