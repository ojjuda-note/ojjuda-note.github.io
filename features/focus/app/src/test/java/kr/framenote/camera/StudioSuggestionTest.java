package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.util.concurrent.CancellationException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class StudioSuggestionTest {
    private Bitmap scene(boolean backlight,boolean spot){
        Bitmap photo=Bitmap.createBitmap(160,120,Bitmap.Config.ARGB_8888);
        photo.eraseColor(backlight?Color.rgb(65,65,65):Color.LTGRAY);
        Paint p=new Paint();Canvas c=new Canvas(photo);
        if(backlight){
            p.setColor(Color.BLACK);c.drawRect(0,0,20,120,p);
            p.setColor(Color.WHITE);c.drawRect(105,0,160,120,p);
        }
        if(spot){p.setColor(Color.DKGRAY);c.drawRect(136,58,139,61,p);}
        return photo;
    }
    private Bitmap corrected(Bitmap photo,int amount)throws Exception{
        Bitmap target=StudioAuto.targets(photo,null);
        assertNotNull(target);
        Bitmap result=photo.copy(Bitmap.Config.ARGB_8888,true);
        int background=photo.getPixel(134,59);
        for(int y=0;y<target.getHeight();y++)for(int x=0;x<target.getWidth();x++){
            if(Color.alpha(target.getPixel(x,y))>0)result.setPixel(x,y,background);
        }
        target.recycle();
        return result;
    }
    private Bitmap decode(StudioEffects.Suggestion suggestion){
        return BitmapFactory.decodeByteArray(suggestion.bytes,0,suggestion.bytes.length);
    }
    @Test public void oneResultCombinesMeasuredToneAndAutomaticCleanupFromTheSamePhoto()throws Exception{
        Bitmap original=scene(true,true);
        AtomicInteger calls=new AtomicInteger();
        StudioEffects.Suggestion options=StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,100,(photo,strength)->{
            assertSame(original,photo);assertEquals(100,strength);calls.incrementAndGet();return corrected(photo,strength);
        });
        assertEquals(1,calls.get());
        assertTrue(options.clean);assertTrue(options.tone);
        Bitmap saved=decode(options);
        assertEquals(original.getWidth(),saved.getWidth());assertEquals(original.getHeight(),saved.getHeight());
        assertTrue(Color.red(saved.getPixel(137,59))>245);
        assertTrue(Color.red(saved.getPixel(70,50))>67);
        assertEquals(Color.DKGRAY,original.getPixel(137,59));
        assertEquals(65,Color.red(original.getPixel(70,50)));
    }
    @Test public void failingCleanerFallsBackToExactSingleEncodeOfMeasuredTone()throws Exception{
        Bitmap input=scene(true,false);
        StudioEffects.Suggestion options=StudioEffects.suggest(RuntimeEnvironment.getApplication(),input,100,(photo,strength)->{throw new UnsatisfiedLinkError();});
        assertTrue(options.tone);assertFalse(options.clean);
        Bitmap expected=StudioAuto.enhance(RuntimeEnvironment.getApplication(),input,100);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();expected.compress(Bitmap.CompressFormat.JPEG,99,bytes);
        assertArrayEquals(bytes.toByteArray(),options.bytes);
    }
    @Test public void balancedPhotoCanReceiveOnlyCleanup()throws Exception{
        StudioEffects.Suggestion options=StudioEffects.suggest(RuntimeEnvironment.getApplication(),scene(false,true),100,this::corrected);
        assertFalse(options.tone);assertTrue(options.clean);
        assertEquals(Color.LTGRAY,decode(options).getPixel(137,59));
    }
    @Test public void noPixelDifferenceDoesNotBecomeAReportedCleanupOrNewFile()throws Exception{
        Bitmap original=scene(false,false);
        try{
            StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,100,(photo,strength)->photo.copy(Bitmap.Config.ARGB_8888,true));
            fail("Unchanged pixels");
        }catch(StudioAuto.NoChange expected){assertFalse(original.isRecycled());}
        try{
            StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,100,(photo,strength)->{throw new IOException("Unavailable");});
            fail("Unknown analysis cannot be presented as no targets");
        }catch(StudioAuto.NoChange wrong){fail("Model failed");}
        catch(IOException expected){assertNotNull(expected.getCause());}
        try{
            StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,0,(photo,strength)->{throw new AssertionError("Unexpected inference");});
            fail("Zero strength");
        }catch(StudioAuto.NoChange expected){assertTrue(expected.getMessage().contains("0"));}
    }
    @Test public void cancellationDoesNotSubstituteAToneOnlyResult()throws Exception{
        Bitmap original=scene(true,false);
        try{
            StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,100,(photo,strength)->{throw new CancellationException();});fail();
        }catch(CancellationException expected){}
        try{
            StudioEffects.suggest(RuntimeEnvironment.getApplication(),original,100,(photo,strength)->{throw new InterruptedIOException();});fail();
        }catch(InterruptedIOException expected){assertTrue(Thread.currentThread().isInterrupted());}
        finally{Thread.interrupted();}
    }
}
