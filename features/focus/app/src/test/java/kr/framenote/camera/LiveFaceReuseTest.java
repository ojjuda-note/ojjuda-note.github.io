package kr.framenote.camera;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.RectF;
import android.os.SystemClock;
import java.nio.Buffer;
import java.nio.IntBuffer;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowSystemClock;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,instrumentedPackages={"kr.framenote.camera"},shadows={LiveFaceReuseTest.PoseAndScene.class,LiveFaceReuseTest.Faces.class})
public class LiveFaceReuseTest {
    @Implements(value=HardwareModel.class,isInAndroidSdk=false)
    public static class PoseAndScene {
        @Implementation protected static HardwareModel acquire(Context c,InferenceCheck.Task task){
            return new HardwareModel(c,task,null,null);
        }
        @Implementation protected float[] run(Buffer input,boolean verify){return values(input);}
        @Implementation protected float[] run(Buffer input){return values(input);}
        @Implementation protected void close(){}
        private float[] values(Buffer input){
            if(input instanceof IntBuffer)return new float[51];
            float[] result=new float[512];result[0]=1;return result;
        }
    }
    @Implements(value=GroupSelfie.class,isInAndroidSdk=false)
    public static class Faces {
        static int calls;
        @Implementation protected void __constructor__(AssetManager assets,List<?> retained){}
        @Implementation protected List<GroupSelfie.Face> detect(Bitmap frame){
            calls++;
            return calls%2==1?Collections.singletonList(new GroupSelfie.Face(new RectF(.4f,.3f,.6f,.6f),.95f)):Collections.emptyList();
        }
        @Implementation protected void close(){}
    }
    @Test public void selfieAndReferenceShareOnlyThisFrameEvenWhenTheBitmapIsReused()throws Exception{
        Faces.calls=0;
        Bitmap preview=Bitmap.createBitmap(90,120,Bitmap.Config.ARGB_8888);
        preview.eraseColor(0xff888888);
        try(Vision v=new Vision(RuntimeEnvironment.getApplication())){
            v.matchingReferences=v.checkGroupReferences=true;
            for(int i=0;i<2;i++){
                ShadowSystemClock.advanceBy(Duration.ofSeconds(5));
                Vision.Result r=v.analyze(preview,0,-1,false,false,true);
                assertNull(r.group);
                v.measureReference(preview,r,false);
                assertEquals(i+1,Faces.calls);
                assertEquals(i==0?1:0,r.measuredFaces.size());
            }
        }finally{preview.recycle();}
    }
}
