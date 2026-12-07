package kr.framenote.camera;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.JsonReader;
import java.io.StringReader;
import java.nio.*;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static kr.framenote.camera.InferenceCheck.Task;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class HardwareModelTest {
    private static final class Fake implements HardwareModel.Engine {
        final float[] values; boolean fail,closed;int calls;
        Fake(float[] values){this.values=values;}
        public float[] run(Buffer in){calls++;if(fail)throw new IllegalStateException("driver disconnected");return values;}
        public void close(){closed=true;}
    }
    private static HardwareModel prepared(Context c,Fake cpu,Fake accelerator){
        HardwareModel m=new HardwareModel(c,Task.POSE,null,cpu);
        ReflectionHelpers.setField(m,"fast",accelerator);ReflectionHelpers.setField(m,"path","neural/test");
        ReflectionHelpers.setField(m,"users",1);return m;
    }
    @Test public void hardwareFaultReturnsSameFrameOnCpuAndQuarantinesTheDriver()throws Exception{
        Context c=Robolectric.buildActivity(Activity.class).setup().get();
        Fake cpu=new Fake(new float[51]),accelerator=new Fake(null);accelerator.fail=true;
        try(HardwareModel m=prepared(c,cpu,accelerator)){
            assertSame(cpu.values,m.run(IntBuffer.allocate(9)));assertTrue(accelerator.closed);
            assertSame(cpu.values,m.run(IntBuffer.allocate(9)));assertEquals(1,accelerator.calls);
            SharedPreferences prefs=HardwareModel.preferences(c);
            assertTrue(prefs.getLong("POSE.blocked.neural/test",0)>System.currentTimeMillis());
        }
        assertTrue(cpu.closed);
    }
    @Test public void unsafeAnkleOrNonFiniteHardwareOutputCannotReachStillEditing()throws Exception{
        Context c=Robolectric.buildActivity(Activity.class).setup().get();
        Fake cpu=new Fake(new float[51]),accelerator=new Fake(new float[51]);
        accelerator.values[48]=.19f;
        try(HardwareModel m=prepared(c,cpu,accelerator)){
            for(int i=0;i<3;i++)assertSame(cpu.values,m.run(IntBuffer.allocate(1),true));
            assertTrue(accelerator.closed);
        }
        accelerator=new Fake(new float[51]);accelerator.values[48]=Float.NaN;
        try(HardwareModel m=prepared(c,cpu,accelerator)){assertSame(cpu.values,m.run(IntBuffer.allocate(1)));assertTrue(accelerator.closed);}
    }
    @Test public void saverDefersCalibrationAndKeepsQualifiedEngineAvailable() throws Exception {
        Context c = Robolectric.buildActivity(Activity.class).setup().get();
        android.os.PowerManager power = c.getSystemService(android.os.PowerManager.class);
        org.robolectric.Shadows.shadowOf(power).setIsPowerSaveMode(true);
        Fake cpu = new Fake(new float[51]);
        Arrays.fill(cpu.values,.7f);
        try (HardwareModel model = new HardwareModel(c,Task.POSE,null,cpu)) {
            ReflectionHelpers.setField(model,"users",1);
            assertSame(cpu.values,model.run(IntBuffer.allocate(9)));
            assertFalse((boolean) ReflectionHelpers.getField(model,"started"));
            assertTrue((long) ReflectionHelpers.getField(model,"nextPowerCheck") > android.os.SystemClock.elapsedRealtime());
        }
        Fake qualified = new Fake(cpu.values);
        try (HardwareModel model = prepared(c,cpu,qualified)) {
            assertSame(qualified.values,model.run(IntBuffer.allocate(9)));
            assertEquals(1,qualified.calls);
        }
    }
    @Test public void liveUsesAcceleratorAndStillCrossChecksMatchingPose()throws Exception{
        Context c=Robolectric.buildActivity(Activity.class).setup().get();
        Fake cpu=new Fake(new float[51]),accelerator=new Fake(new float[51]);
        try(HardwareModel m=prepared(c,cpu,accelerator)){
            for(int i=0;i<63;i++)assertSame(accelerator.values,m.run(IntBuffer.allocate(1)));
            assertEquals(0,cpu.calls);m.run(IntBuffer.allocate(1));assertEquals(1,cpu.calls);
            assertSame(accelerator.values,m.run(IntBuffer.allocate(1),true));assertEquals(2,cpu.calls);
        }
    }
    @Test public void cameraRejectsNoiseDriftAndAnUnreliableGain(){
        float[] pose=new float[51];assertFalse(InferenceCheck.suitable(Task.POSE,pose));
        Arrays.fill(pose,.7f);assertTrue(InferenceCheck.suitable(Task.POSE,pose));
        float[] near=pose.clone();near[0]+=.001f;assertTrue(InferenceCheck.agrees(Task.POSE,pose,near));
        near[0]+=.02f;assertFalse(InferenceCheck.agrees(Task.POSE,pose,near));
        float[] mask=new float[256*256],bad=mask.clone();bad[44]=.5f;assertFalse(InferenceCheck.agrees(Task.MASK,mask,bad));
        float[] scene=new float[512];Arrays.fill(scene,1f);
        assertTrue(InferenceCheck.agrees(Task.SCENE,scene,scene.clone()));
        assertFalse(InferenceCheck.agrees(Task.SCENE,scene,new float[512]));
        assertFalse(InferenceCheck.faster(new long[]{100,101,99},new long[]{10,96,98}));
        assertTrue(InferenceCheck.faster(new long[]{100,101,99},new long[]{75,200,85}));
    }
    @Test public void profileMustReportARealNnapiKernel()throws Exception{
        assertFalse(proof("[{\"cat\":\"Session\",\"args\":{\"provider\":\"NnapiExecutionProvider\"}},{\"cat\":\"Node\",\"args\":{\"provider\":\"CPUExecutionProvider\"}}]"));
        assertTrue(proof("[{\"args\":{\"some\":[1],\"provider\":\"NnapiExecutionProvider\"},\"cat\":\"Node\"}]"));
    }
    @Test public void previouslyFastDriverStillMustAgreeOnOriginalAndReflectedFrame()throws Exception{
        Context c=Robolectric.buildActivity(Activity.class).setup().get();
        Fake reference=new Fake(new float[51]),good=new Fake(new float[51]);
        HardwareModel m=new HardwareModel(c,Task.POSE,null,reference);
        IntBuffer row=IntBuffer.allocate(192*3);row.put(191*3,255);
        HardwareModel.Engine inconsistent=new HardwareModel.Engine(){
            public float[] run(Buffer image){float[] p=new float[51];p[48]=((IntBuffer)image).get(0)/255f;return p;}
            public void close(){}
        };
        assertTrue(m.validate(reference,good,row,false));assertEquals(2,good.calls);
        assertFalse(m.validate(reference,inconsistent,row,false));
    }
    private boolean proof(String text)throws Exception{try(JsonReader json=new JsonReader(new StringReader(text))){return HardwareModel.dispatched(json);}}
    @Test public void lowLightLiftPreservesBlackAndOnlyRaisesEligibleShadows() {
        float[] sample = new float[LowLightTone.COUNT], curves = new float[sample.length];
        Arrays.fill(curves,-.37f);
        assertEquals(0, LowLightTone.shadowLift(FloatBuffer.wrap(sample),curves));
        Arrays.fill(sample,.16f);
        int lift = LowLightTone.shadowLift(FloatBuffer.wrap(sample),curves);
        assertTrue(lift > 0 && lift <= 7);
        Arrays.fill(sample,.8f);
        assertEquals(0, LowLightTone.shadowLift(FloatBuffer.wrap(sample),curves));
        Arrays.fill(sample,.16f);
        curves[8] = Float.NaN;
        assertEquals(0, LowLightTone.shadowLift(FloatBuffer.wrap(sample),curves));
        sample[31*3+2] = .73f;
        FloatBuffer mirror = (FloatBuffer) HardwareModel.reflect(FloatBuffer.wrap(sample),Task.LOW_LIGHT);
        assertEquals(.73f,mirror.get(2),0);
        Guide.Light light = new Guide.Light(); light.aiShadowLift = lift;
        SceneMeter.Reading dark = new SceneMeter.Reading(0,0,0,0,0,36,0,false);
        assertEquals(lift,dark.forScene(light,-1).lift);
        assertEquals(0,dark.forScene(light,14).lift);
        SceneMeter.Reading bright = new SceneMeter.Reading(0,0,0,0,0,120,0,false);
        assertEquals(0,bright.forScene(light,-1).lift);
    }
    @Test public void mirroredValidationPreservesRowsChannelsAndSource(){
        IntBuffer rgb=IntBuffer.allocate(192*3*2);
        for(int i=0;i<rgb.capacity();i++)rgb.put(i,i);
        IntBuffer mirror=(IntBuffer)HardwareModel.reflect(rgb,Task.POSE);
        assertEquals(191*3+2,mirror.get(2));assertEquals(192*3+191*3,mirror.get(192*3));assertEquals(2,rgb.get(2));
        FloatBuffer planes=FloatBuffer.allocate(256*2);
        for(int i=0;i<planes.capacity();i++)planes.put(i,i);
        FloatBuffer mask=(FloatBuffer)HardwareModel.reflect(planes,Task.MASK);
        assertEquals(255,mask.get(0),0);assertEquals(511,mask.get(256),0);
    }
}
