package kr.framenote.camera;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,instrumentedPackages={"kr.framenote.camera"},shadows=GallerySkinToneTest.Faces.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class GallerySkinToneTest {
    @Implements(value=GroupSelfie.class,isInAndroidSdk=false)
    public static class Faces {
        static List<GroupSelfie.Face> measured;
        @Implementation protected void __constructor__(AssetManager assets,List<?> retained){}
        // Keep production face counting and subject gating in the test path.
        @Implementation protected List<GroupSelfie.Face> detectRegion(Bitmap frame,android.graphics.Rect region,float minScore){
            return measured;
        }
        @Implementation protected void close(){}
    }

    private final Context app=RuntimeEnvironment.getApplication();
    private final SharedPreferences prefs=CommunityLearning.preferences(app);
    private final GroupSelfie.Face face=new GroupSelfie.Face(new RectF(.2f,.15f,.8f,.85f),.99f);
    private Bitmap photo;

    @Before public void setup(){
        prefs.edit().clear().commit();
        Faces.measured=Collections.singletonList(face);
        photo=Bitmap.createBitmap(180,160,Bitmap.Config.ARGB_8888);
        photo.eraseColor(Color.rgb(65,80,92));
        for(int y=24;y<136;y++)for(int x=36;x<144;x++)photo.setPixel(x,y,Color.rgb(150,116,96));
        photo.setPixel(70,65,Color.rgb(24,22,19));
    }

    private Bitmap gallery(int strength)throws Exception{
        return StudioEffects.apply(app,photo,null,AiEditOperation.of("auto"),strength);
    }

    static void remember(SharedPreferences prefs,Bitmap source,int light,int warmth){
        int toneIndex=DetailControl.SKIN_TONE.ordinal(),warmthIndex=DetailControl.SKIN_WARMTH.ordinal();
        int[] values=new int[DetailControl.ALL.length];
        values[toneIndex]=light;
        values[warmthIndex]=warmth;
        DetailedRetouch.Target target=DetailedRetouch.Target.empty().at(toneIndex,.5f,.5f,.2f)
                .at(warmthIndex,.5f,.5f,.2f);
        assertTrue(PersonalRetouch.remember(prefs,target,values,source));
    }

    private static int warmth(int pixel){return Color.red(pixel)-Color.blue(pixel);}

    @Test public void savedColorFollowsTheSliderAndPreservesBackgroundDetailsAndSource()throws Exception{
        Bitmap original=photo.copy(Bitmap.Config.ARGB_8888,false);
        Bitmap baseline=gallery(100),halfBaseline=gallery(50);
        remember(prefs,photo,70,80);
        Bitmap warm=gallery(100),half=gallery(50);
        int base=baseline.getPixel(68,94),full=warm.getPixel(68,94);
        int halfGain=warmth(half.getPixel(68,94))-warmth(halfBaseline.getPixel(68,94));
        assertTrue(Portrait.luminance(full)>Portrait.luminance(base));
        assertTrue(0<halfGain && halfGain<warmth(full)-warmth(base));
        assertEquals(baseline.getPixel(5,5),warm.getPixel(5,5));
        assertEquals(baseline.getPixel(70,65),warm.getPixel(70,65));
        assertTrue(original.sameAs(photo));
    }

    @Test public void mismatchedLightingAndGroupOrEmptyFramesSkipPersonalColor()throws Exception{
        Bitmap baseline=gallery(100);
        Bitmap dark=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);
        dark.eraseColor(Color.rgb(12,12,14));
        remember(prefs,dark,75,75);
        assertTrue(baseline.sameAs(gallery(100)));
        GroupSelfie.Face second=new GroupSelfie.Face(new RectF(.82f,.22f,.99f,.50f),.94f);
        for(List<GroupSelfie.Face> faces:Arrays.asList(Arrays.asList(face,second),Collections.<GroupSelfie.Face>emptyList())){
            Faces.measured=faces;
            PersonalRetouch.reset(prefs);
            Bitmap before=gallery(100);
            remember(prefs,photo,75,75);
            assertTrue(before.sameAs(gallery(100)));
        }
    }

    @Test public void faceSwitchDisablesLocalFillAndSavedColorTogether()throws Exception{
        Bitmap enabled=gallery(100);
        prefs.edit().putBoolean("naturalFace",false).apply();
        Bitmap disabled=gallery(100);
        assertNotEquals(enabled.getPixel(68,94),disabled.getPixel(68,94));
        assertEquals(enabled.getPixel(5,5),disabled.getPixel(5,5));
        remember(prefs,photo,80,70);
        assertTrue(disabled.sameAs(gallery(100)));
        assertFalse(photo.sameAs(disabled));
    }

    @Test public void approvedLocalCacheWorksOfflineAndPersonalToneCanOverrideIt()throws Exception{
        int baseline=gallery(100).getPixel(68,94);
        JSONObject groups=new JSONObject();
        for(String category:new String[]{"face","body"}){
            JSONObject settings=new JSONObject();
            for(DetailControl control:DetailControl.ALL)if(control.body==category.equals("body"))
                settings.put(control.key,control==DetailControl.SKIN_TONE?80:0);
            groups.put(category,new JSONObject().put("count",10).put("settings",settings));
        }
        JSONObject model=new JSONObject().put("version",1).put("groups",groups);
        long now=System.currentTimeMillis();
        android.os.SystemClock.setCurrentTimeMillis(now);
        ApprovedDetailModel.sync(prefs,(method,request)->model,now);
        int[] cached=ApprovedDetailModel.cached(prefs,now,ReferenceLook.sample(photo));
        assertNotNull("approved model at "+now,cached);
        assertTrue(cached[DetailControl.SKIN_TONE.ordinal()]>0);
        assertTrue(Portrait.luminance(gallery(100).getPixel(68,94))>Portrait.luminance(baseline));
        remember(prefs,photo,-70,0);
        assertTrue(Portrait.luminance(gallery(100).getPixel(68,94))<Portrait.luminance(baseline));
        PersonalRetouch.reset(prefs);
        prefs.edit().putBoolean(CommunityLearning.USE,false).apply();
        assertEquals(baseline,gallery(100).getPixel(68,94));
    }
}
