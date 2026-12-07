package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class PortraitCompositionTest {
    @Test public void everyShippedSinglePersonGuideHasAUniqueReachablePrototypeAndTip() throws Exception {
        AssetManager assets=RuntimeEnvironment.getApplication().getAssets();
        PortraitComposition model=PortraitComposition.load(assets);int[] observed=new int[16];
        assertEquals(16,new HashSet<>(Arrays.asList(PortraitComposition.NAMES)).size());
        assertEquals(16,new HashSet<>(Arrays.asList(PortraitComposition.TIPS)).size());
        try(BufferedReader rows=new BufferedReader(new InputStreamReader(assets.open("portrait_compositions.tsv"),StandardCharsets.UTF_8))){
            assertNotNull(rows.readLine());String line;
            while((line=rows.readLine())!=null){
                String[] columns=line.split("\t");int id=Integer.parseInt(columns[0]);
                float[] descriptor=new float[columns.length-1];
                for(int i=0;i<descriptor.length;i++)descriptor[i]=Float.parseFloat(columns[i+1]);
                RectF head=PortraitComposition.anchor(id,false);assertFalse(head.isEmpty());
                assertEquals(id,model.choose(descriptor,head));observed[id]++;
                if(id==PortraitComposition.REFLECTION){
                    RectF reflection=new RectF(.679f,.2255f,.963f,.4825f);
                    assertSame(head,model.reflection(descriptor,reflection,head));
                    assertNull(model.reflection(descriptor,head,null));
                    assertNull(model.reflection(descriptor,head,new RectF(head)));
                }
            }
        }
        for(int count:observed)assertEquals(3,count);
        Bitmap gray=Bitmap.createBitmap(100,150,Bitmap.Config.ARGB_8888);gray.eraseColor(Color.DKGRAY);
        assertEquals(-1,model.choose(CoupleComposition.describe(gray),new RectF(.3f,.3f,.5f,.55f)));
    }

    private Vision.Result scene(int portrait,int pair,boolean flipped){
        Vision.Result r=new Vision.Result();r.light=new Guide.Light();r.light.mean=r.light.face=.58f;
        r.p=FramingThresholdTest.portrait(.55f,.4f);r.advice=Guide.frame(0,r.p,0,0);r.advice.ready=false;
        r.still=true;r.frameZoom=1;r.portraitMode=portrait;r.portraitFlipped=flipped;r.portraitAligned=true;
        r.coupleMode=pair;r.coupleAligned=true;return r;
    }

    @Test public void oneTwoAndThreeSubjectResultsSwitchOverlayOnBothLensesWithoutOpeningAMenu(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            for(boolean front:new boolean[]{false,true}){
                camera.lens.front=front;
                for(int id=0;id<16;id++){
                    boolean flipped=(id%2==1);Vision.Result one=scene(id,-1,flipped);one.portraitAligned=false;camera.apply(one);
                    assertEquals(id,camera.grid.portraitMode);assertEquals(-1,camera.grid.coupleMode);
                    assertEquals(flipped,camera.grid.portraitFlipped);assertFalse(one.advice.ready);
                    assertTrue(camera.mode.getText().toString().contains(PortraitComposition.NAMES[id]));
                    assertEquals(PortraitComposition.TIPS[id],camera.hint.getText().toString());
                    Vision.Result two=scene(-1,id,false);camera.apply(two);
                    assertEquals(-1,camera.grid.portraitMode);assertEquals(id,camera.grid.coupleMode);
                    Vision.Result three=scene(-1,-1,false);camera.apply(three);
                    assertEquals(-1,camera.grid.portraitMode);assertEquals(-1,camera.grid.coupleMode);
                }
            }
            Vision.Result placement=scene(4,-1,false);placement.portraitAligned=false;placement.advice.ready=true;
            camera.apply(placement);assertFalse(placement.advice.ready);
            camera.chooseLook(CameraFilter.DAYLIGHT.key);camera.apply(scene(4,-1,false));assertEquals(-1,camera.grid.portraitMode);
        }
    }
}
