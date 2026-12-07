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
public class CoupleCompositionTest {
    @Test public void packagedModelRecognizesAllSixteenSetsOfThreeStructuralExamples() throws Exception {
        AssetManager assets=RuntimeEnvironment.getApplication().getAssets();
        CoupleComposition model=CoupleComposition.load(assets);
        assertEquals(16,new HashSet<>(Arrays.asList(CoupleComposition.NAMES)).size());
        assertEquals(16,new HashSet<>(Arrays.asList(CoupleComposition.TIPS)).size());
        int[] observed=new int[16];
        try(BufferedReader rows=new BufferedReader(new InputStreamReader(assets.open("couple_compositions.tsv"),StandardCharsets.UTF_8))){
            assertEquals("couple-composition-v1",rows.readLine());
            String line;
            while((line=rows.readLine())!=null){
                String[] columns=line.split("\t");
                int id=Integer.parseInt(columns[0]);
                float[] features=new float[columns.length-1];
                for(int i=0;i<features.length;i++)features[i]=Float.parseFloat(columns[i+1]);
                assertEquals(id,model.choose(features));
                assertEquals(id,model.choose(features,CoupleComposition.anchor(id,1),CoupleComposition.anchor(id,0)));
                observed[id]++;
            }
        }
        for(int count:observed)assertEquals(3,count);
        Bitmap blank=Bitmap.createBitmap(160,200,Bitmap.Config.ARGB_8888);
        for(int color:new int[]{Color.BLACK,Color.GRAY,Color.WHITE}){
            blank.eraseColor(color);
            assertEquals(-1,model.choose(CoupleComposition.describe(blank)));
        }
        assertEquals(-1,model.choose(new float[]{Float.NaN}));
    }

    @Test public void distinctPairMeasurementsConfirmAndSwitchWhileSingleMissingOrStaleEvidenceCannot(){
        CoupleGuide guide=new CoupleGuide();
        int centered=0,thirds=1;
        RectF left=CoupleComposition.anchor(centered,0),right=CoupleComposition.anchor(centered,1);
        guide.observe(centered,left,right,false,1500);
        guide.observe(centered,left,right,false,1500);
        assertEquals(-1,guide.active);assertFalse(guide.aligned);
        guide.observe(centered,right,left,false,2300);
        assertEquals(centered,guide.active);assertTrue(guide.aligned);
        RectF a=CoupleComposition.anchor(thirds,0,true),b=CoupleComposition.anchor(thirds,1,true);
        guide.observe(thirds,a,b,true,3100);
        assertEquals(centered,guide.active);assertFalse(guide.aligned);
        guide.observe(thirds,b,a,true,3900);
        assertEquals(thirds,guide.active);assertTrue(guide.flipped);assertTrue(guide.aligned);
        RectF far=new RectF(a);far.offset(0,.3f);
        guide.observe(thirds,far,b,true,4750);assertFalse(guide.aligned);
        guide.observe(thirds,a,null,true,5500);assertEquals(-1,guide.active);
        guide.observe(thirds,a,b,true,6200);
        guide.observe(thirds,a,b,true,20000);assertEquals(-1,guide.active);
        guide.observe(thirds,a,b,true,20800);assertEquals(thirds,guide.active);
        guide.observe(-1,a,b,false,21500);assertEquals(-1,guide.active);assertFalse(guide.aligned);
    }

    private Vision.Result result(int selected,boolean aligned){
        Vision.Result scene=new Vision.Result();scene.light=new Guide.Light();scene.light.mean=scene.light.face=.5f;
        scene.p=FramingThresholdTest.portrait(.55f,.36f);scene.advice=Guide.frame(0,scene.p,0,0);
        scene.advice.ready=false;scene.frameZoom=1;scene.still=true;scene.coupleMode=selected;scene.coupleAligned=aligned;
        return scene;
    }

    @Test public void freshRearAndFrontCameraDisplayEachAutomaticGuideWithoutEnablingTheShutter() {
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            assertEquals(-1,camera.grid.coupleMode);
            for(boolean front:new boolean[]{false,true}){
                camera.lens.front=front;
                for(int id=0;id<16;id++){
                    Vision.Result scene=result(id,false);scene.coupleFlipped=(id%2==1);
                    camera.apply(scene);
                    assertEquals(id,camera.grid.coupleMode);assertEquals(scene.coupleFlipped,camera.grid.coupleFlipped);
                    assertEquals("자동 · "+CoupleComposition.NAMES[id],camera.mode.getText().toString());
                    assertEquals(CoupleComposition.TIPS[id],camera.hint.getText().toString());
                    assertFalse(scene.advice.ready);
                }
            }
            Vision.Result misaligned=result(2,false);misaligned.advice.ready=true;
            camera.apply(misaligned);assertFalse(misaligned.advice.ready);
            camera.apply(result(-1,false));assertEquals(-1,camera.grid.coupleMode);
        }
    }

    @Test public void aManualFramingChoiceOrColorFilterTakesPrecedenceOverAutomaticCoupleAnalysis(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();camera.apply(result(3,true));assertEquals(3,camera.grid.coupleMode);
            camera.selectMode(2);camera.apply(result(3,true));assertEquals(-1,camera.grid.coupleMode);
            camera.selectMode(-1);camera.chooseLook(CameraFilter.DAYLIGHT.key);camera.apply(result(3,true));assertEquals(-1,camera.grid.coupleMode);
            camera.chooseLook(0);camera.apply(result(3,true));assertEquals(3,camera.grid.coupleMode);
        }
    }
}
