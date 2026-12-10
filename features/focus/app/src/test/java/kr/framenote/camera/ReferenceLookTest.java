package kr.framenote.camera;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.view.View;
import java.io.*;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import org.robolectric.android.controller.ActivityController;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReferenceLookTest {
    private static ReferenceLook solid(int color){
        Bitmap chip=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);chip.eraseColor(color);
        try{return ReferenceLook.analyze(chip,null,false);}finally{chip.recycle();}
    }
    @Test public void matchesWarmAndCoolInOppositeDirectionsWithStricterPortraitLimit(){
        ReferenceLook base=solid(Color.rgb(102,102,102)),warm=solid(Color.rgb(215,150,60)),cool=solid(Color.rgb(60,150,215));
        assertNull(base.filter(base.stats,true));
        int original=Color.rgb(160,145,130);
        float[] results=new float[3];int i=0;
        for(ColorMatrixColorFilter f:new ColorMatrixColorFilter[]{warm.filter(base.stats,false),cool.filter(base.stats,false),warm.filter(base.stats,true)}){
            ColorMatrix m=new ColorMatrix();f.getColorMatrix(m);
            int c=Photo.tonePixel(original,m.getArray(),null);
            results[i++]=Color.red(c)-Color.blue(c);
        }
        assertTrue(results[1]<30);assertTrue(results[0]>results[2]);assertTrue(results[2]>30);
        assertEquals(warm.encode(),ReferenceLook.parse(warm.encode()).encode());
        assertNull(ReferenceLook.parse("2,0.5,0.5,0.6,NaN,0,0,0,0"));
        Guide.Light light=new Guide.Light();light.mean=.20f;
        assertTrue(warm.exposure(light,0)>0);assertEquals(.5f,warm.exposure(light,.5f),0);
    }
    @Test public void targetUsesActualEyesAndExtentAndProtectsMissingFeetAndGroup(){
        Guide.Pose p=ProportionsTest.pose();
        Bitmap scene=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);
        ReferenceLook look=ReferenceLook.analyze(scene,p,true);assertEquals(ReferenceLook.FULL,look.kind);
        Vision.Result r=new Vision.Result();r.advice=new Guide.Advice();r.advice.id=4;r.p=p;r.light=new Guide.Light();
        assertTrue(look.framing(r,false).ready);
        r.p.faceX+=.19f;assertFalse(look.framing(r,false).ready);assertEquals(MotionCoach.Move.RIGHT,look.framing(r,false).move);
        r.p.full=false;assertEquals(MotionCoach.Move.BACK,look.framing(r,false).move);
        r.tracking=true;assertNull(look.framing(r,false));scene.recycle();
    }
    @Test public void settingsSelectCancelRemoveAndPersistWithoutHoldingImageUri()throws Exception{
        Context app=RuntimeEnvironment.getApplication();
        // A legacy-only installation opens its own reference database.
        ReferenceAlbum previous=org.robolectric.util.ReflectionHelpers.getStaticField(ReferenceAlbum.class,"instance");
        if(previous!=null)previous.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
        assertEquals(0,ReferenceAlbum.get(app).count());
        SharedPreferences prefs=app.getSharedPreferences("reference-test",0);
        String before=solid(Color.GRAY).encode();prefs.edit().putString(ReferenceLook.KEY,before).commit();
        Intent launch=new Intent(app,FocusSettingsActivity.class).putExtra("preferences","reference-test");
        try(ActivityController<FocusSettingsActivity> activity=Robolectric.buildActivity(FocusSettingsActivity.class,launch).setup()){
            FocusSettingsActivity screen=activity.get();View root=screen.getWindow().getDecorView();
            FocusSettingsTest.find(root,"참고 사진").performClick();
            FocusSettingsTest.find(root,"참고 사진 추가").performClick();
            org.robolectric.shadows.ShadowActivity.IntentForResult pick=Shadows.shadowOf(screen).getNextStartedActivityForResult();
            assertEquals(Intent.ACTION_OPEN_DOCUMENT,pick.intent.getAction());assertEquals("image/*",pick.intent.getType());
            screen.onActivityResult(pick.requestCode,Activity.RESULT_CANCELED,null);
            assertEquals(before,prefs.getString(ReferenceLook.KEY,null));
            FocusSettingsTest.find(root,"참고 사진 해제").performClick();
            assertFalse(prefs.contains(ReferenceLook.KEY));assertNotNull(FocusSettingsTest.find(root,"참고 사진 추가"));
        }
    }
    @Test public void decoderRejectsNonContentCorruptionAndScalesRealPickerData()throws Exception{
        Context app=RuntimeEnvironment.getApplication();
        Uri uri=Uri.parse("content://example.test/artist/portrait");
        Bitmap b=Bitmap.createBitmap(1700,800,Bitmap.Config.ARGB_8888);
        b.eraseColor(Color.BLUE);ByteArrayOutputStream stream=new ByteArrayOutputStream();
        assertTrue(b.compress(Bitmap.CompressFormat.JPEG,92,stream));b.recycle();
        Shadows.shadowOf(app.getContentResolver()).registerInputStream(uri,new ByteArrayInputStream(stream.toByteArray()));
        Bitmap chip=ReferenceImport.read(app,uri);assertEquals(480,chip.getWidth());assertEquals(226,chip.getHeight());chip.recycle();
        Shadows.shadowOf(app.getContentResolver()).registerInputStream(uri,new ByteArrayInputStream(new byte[]{1,2,3}));
        assertThrows(IOException.class,()->ReferenceImport.read(app,uri));
        assertThrows(IOException.class,()->ReferenceImport.read(app,Uri.parse("file:///private/example")));
        File[] copies=app.getCacheDir().listFiles((dir,n)->n.startsWith("ref-"));
        assertNotNull(copies);assertEquals(0,copies.length);
    }
    @Test public void bodyEditSkipsOneBackgroundRailAndAnUncertainLeg(){
        Bitmap matte=ProportionsTest.matte(),photo=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        photo.eraseColor(Color.DKGRAY);Paint ink=new Paint();ink.setColor(Color.WHITE);
        new Canvas(photo).drawRect(0,64,128,66,ink);
        assertNull(Proportions.plan(photo,ProportionsTest.pose(),ProportionsTest.faces(),matte));
        photo.eraseColor(Color.GRAY);Guide.Pose p=ProportionsTest.pose();p.p[14][2]=.38f;
        assertNull(Proportions.plan(photo,p,ProportionsTest.faces(),matte));
        photo.recycle();matte.recycle();
    }
}
