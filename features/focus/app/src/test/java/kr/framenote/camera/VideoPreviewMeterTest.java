package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;
import android.view.TextureView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class VideoPreviewMeterTest {
    private static class Preview extends TextureView {
        int reads;
        Bitmap buffer;
        Preview(Context context){super(context);}
        @Override public boolean isAvailable(){return true;}
        @Override public Bitmap getBitmap(Bitmap bitmap){
            if(buffer!=null)assertSame(buffer,bitmap);
            buffer=bitmap;
            reads++;
            return null; // Simulate a camera whose first preview readback is not ready.
        }
    }

    @Test public void readbackOnlyRunsOnTheCurrentDirectPreviewAndRetriesAtMeterCadence(){
        try(ActivityController<VideoActivity> activity=Robolectric.buildActivity(VideoActivity.class).setup()){
            VideoActivity host=activity.get();
            SurfaceTexture surface=new SurfaceTexture(0);
            Preview view=new Preview(host);
            ReflectionHelpers.setField(host,"preview",view);
            ReflectionHelpers.setField(host,"bound",surface);
            host.onSurfaceTextureUpdated(surface);
            assertEquals(0,view.reads);
            ReflectionHelpers.setField(host,"directSceneMeter",true);
            host.onSurfaceTextureUpdated(null);
            assertEquals(0,view.reads);
            host.onSurfaceTextureUpdated(surface);
            host.onSurfaceTextureUpdated(surface);
            assertEquals(1,view.reads);
            assertEquals(32,view.buffer.getWidth());
            assertEquals(18,view.buffer.getHeight());
            ReflectionHelpers.setField(host,"nextMeterMs",0L);
            host.onSurfaceTextureUpdated(surface);
            assertEquals(2,view.reads);
            activity.pause();
            host.onSurfaceTextureUpdated(surface);
            assertEquals(2,view.reads);
            surface.release();
        }
    }
}
