package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.view.View;
import android.widget.Switch;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.RobolectricTestRunner;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReferenceAlbumTest {
    private static final ReferenceLook LOOK=new ReferenceLook(
            new ReferenceLook.Stats(.44f,.58f,.15f,0,.5f),ReferenceLook.PORTRAIT,.65f,.34f,.23f);

    // A package update starts a new process. Do not reuse another test's open database.
    @org.junit.Before @org.junit.After public void discardProcessHandle(){
        ReferenceAlbum current=org.robolectric.util.ReflectionHelpers.getStaticField(ReferenceAlbum.class,"instance");
        if(current!=null)current.close();
        org.robolectric.util.ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
    }
    private static ReferenceAlbum.Entry entry(int index,int people,boolean tree){
        float[] vector=new float[ReferenceAlbum.DIMENSIONS];vector[index]=1;
        return new ReferenceAlbum.Entry(0,LOOK,ReferenceAlbum.Entry.quantize(vector),people,tree,"인물 사진");
    }
    private static Vision.Result scene(ReferenceAlbum.Entry e){
        Vision.Result r=new Vision.Result();r.referenceStats=e.look.stats;r.referenceScene=e.scene;
        r.referenceInverseLength=e.inverseLength;r.referencePeople=e.people;r.referenceTree=e.tree;
        r.light=new Guide.Light();r.light.mean=r.light.face=.5f;r.still=true;r.frameZoom=1;
        r.p=FramingThresholdTest.portrait(.65f,.34f);r.advice=Guide.frame(0,r.p,0,0);return r;
    }
    @Test public void bundledRecipesMatchTheirScenesWithoutImportingPhotos(){
        Context app=RuntimeEnvironment.getApplication();
        java.util.List<ReferenceAlbum.Entry> defaults=DefaultLooks.load(app.getAssets());
        assertEquals(62,defaults.size());
        assertEquals(defaults.size(),defaults.stream().map(e->e.id).distinct().count());
        assertEquals(3,defaults.stream().filter(e->e.people==2).count());
        assertEquals(4,defaults.stream().filter(e->e.people==0).count());
        ReferenceAlbum.Matcher matcher=new ReferenceAlbum.Matcher();
        matcher.entries=defaults;
        for(ReferenceAlbum.Entry entry:defaults){
            assertTrue(entry.look.hasGuide());
            Vision.Result r=scene(entry);
            // Scene and tone are from the very same photo; framing should select it too.
            r.p.faceX=entry.look.x;r.p.eyeY=entry.look.y;
            matcher.reset();
            assertSame(entry.label,entry,matcher.choose(r));
        }
        ReferenceAlbum.Entry meal=defaults.stream().filter(e->e.label.contains("반찬")).findFirst().get();
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            assertTrue(ReferenceAlbum.get(camera).entries().isEmpty());
            camera.apply(scene(meal));assertSame(meal.look,camera.grid.referenceGuide);
            camera.getPreferences(0).edit().putBoolean(ReferenceAlbum.AUTO,false).commit();
            camera.apply(scene(meal));assertNull(camera.grid.referenceGuide);
        }
    }
    @Test public void aColourSampleCanUseADifferentSavedGuideAcrossFilterAndPoseChanges() throws Exception {
        Context context=RuntimeEnvironment.getApplication();
        ReferenceAlbum album=ReferenceAlbum.get(context);
        ReferenceAlbum.Entry portrait=entry(2,1,false);
        byte[] guideVector=portrait.scene.clone();
        guideVector[3]=52;
        ReferenceLook grade=new ReferenceLook(LOOK.stats,ReferenceLook.COLOR,.5f,.5f,0);
        ReferenceAlbum.Entry color=new ReferenceAlbum.Entry(0,grade,portrait.scene,1,false,"색감");
        Bitmap thumbnail=Bitmap.createBitmap(40,48,Bitmap.Config.ARGB_8888);
        try {
            thumbnail.eraseColor(Color.GRAY);
            album.save(new ReferenceAlbum.Entry(0,LOOK,guideVector,1,false,"구도"),ReferenceAlbum.displayCopy(thumbnail));
            thumbnail.eraseColor(Color.BLUE);
            album.save(color,ReferenceAlbum.displayCopy(thumbnail));
        } finally {thumbnail.recycle();}
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            Vision.Result together=scene(color);
            camera.apply(together);
            assertNotNull(together.referenceFraming);
            assertEquals(LOOK.x,camera.grid.referenceGuide.x,.001f);
            assertTrue(camera.look.getText().toString().contains("색감"));
            camera.chooseLook(CameraFilter.MONO.key);
            Vision.Result fixedColour=scene(color);
            camera.apply(fixedColour);
            assertNotNull(fixedColour.referenceFraming);
            assertEquals("필터 · 흑백",camera.look.getText().toString());
            camera.selectMode(3);
            camera.chooseLook(0);
            Vision.Result fixedPose=scene(color);
            camera.apply(fixedPose);
            assertNull(fixedPose.referenceFraming);
            assertNull(camera.grid.referenceGuide);
            assertTrue(camera.look.getText().toString().contains("색감"));
        }
    }

    @Test public void sceneAndPeopleBothMatterAndAStaleFrameCannotKeepItsRecipe(){
        ReferenceAlbum.Entry tree=entry(1,1,true),group=entry(1,2,true),room=entry(2,1,false);
        ReferenceAlbum.Matcher m=new ReferenceAlbum.Matcher();m.entries=Arrays.asList(room,group,tree);
        Vision.Result r=scene(tree);assertSame(tree,m.choose(r));
        r.referencePeople=2;assertSame(group,m.choose(r));
        r.referencePeople=1;r.referenceTree=false;assertNull(m.choose(r));
        r=scene(room);assertSame(room,m.choose(r));
        r.referenceScene=null;assertNull(m.choose(r));assertNull(m.active);
        r=scene(room);r.light.samplesAvailable=true;r.light.nearBlack=.98f;r.light.mean=.04f;
        assertNull(m.choose(r));
    }
    @Test public void opticsRoundTripRespectMotionFloorAndHardwareApertures(){
        ReferenceLook adjusted=LOOK.withOptics(1d/360,3.2);
        ReferenceLook parsed=ReferenceLook.parse(adjusted.encode());
        assertNotNull(parsed);assertEquals(360,parsed.shutterRate);
        assertEquals(360,parsed.targetRate(125));assertEquals(500,parsed.targetRate(500));
        assertEquals(2.8f,parsed.nearestAperture(new float[]{1.4f,2.8f,4f},1.4f),.001f);
        assertEquals(1.7f,parsed.nearestAperture(new float[]{1.7f},1.7f),.001f);
        assertEquals(LOOK.encode(),LOOK.withOptics(Double.NaN,-4).encode());
    }
    @Test public void updateFrom0162KeepsPhotosPinsAndPendingImports()throws Exception{
        Context app=RuntimeEnvironment.getApplication();
        // Freeze the installed 0.16.2 path and schema, independently of the current helper.
        java.io.File file=new java.io.File(app.getNoBackupFilesDir(),"references.db");
        Bitmap img=Bitmap.createBitmap(48,64,Bitmap.Config.ARGB_8888);
        img.eraseColor(Color.BLUE);
        byte[] jpeg=ReferenceAlbum.displayCopy(img);img.recycle();
        ReferenceAlbum.Entry recipe=entry(2,1,false);
        try(android.database.sqlite.SQLiteDatabase old=android.database.sqlite.SQLiteDatabase.openOrCreateDatabase(file,null)){
            old.execSQL("CREATE TABLE photos(id INTEGER PRIMARY KEY,digest BLOB NOT NULL UNIQUE ON CONFLICT IGNORE,look TEXT NOT NULL,scene BLOB NOT NULL,people INTEGER NOT NULL,tree INTEGER NOT NULL,label TEXT NOT NULL,preview BLOB NOT NULL)");
            old.execSQL("CREATE TABLE import_items(id INTEGER PRIMARY KEY,uri TEXT NOT NULL UNIQUE,folder INTEGER NOT NULL,root INTEGER NOT NULL,state INTEGER NOT NULL DEFAULT 0)");
            old.execSQL("CREATE INDEX import_next ON import_items(state,id)");
            old.execSQL("INSERT INTO photos VALUES(41,x'01',?,?,1,0,'기존 사진',?)",new Object[]{LOOK.encode(),recipe.scene,jpeg});
            old.execSQL("INSERT INTO photos VALUES(42,x'02','old-format',x'01',0,0,'예전 사진',?)",new Object[]{jpeg});
            old.execSQL("INSERT INTO import_items(uri,folder,root) VALUES('content://photos/queued',0,1)");
            old.setVersion(2);
        }
        String ownerName=new android.content.ComponentName(app,MainActivity.class).getShortClassName();
        if(ownerName.startsWith("."))ownerName=ownerName.substring(1);
        app.getSharedPreferences(ownerName,Context.MODE_PRIVATE).edit().putLong("referenceAlbum.guideId",41)
                .putBoolean("referenceAlbum.auto",false).putBoolean("referenceAlbum.overlay",true).commit();
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            ReferenceAlbum album=ReferenceAlbum.get(camera);
            assertEquals(file.getAbsolutePath(),album.getReadableDatabase().getPath());
            assertEquals(2,album.count());
            assertEquals(2,album.photos().size());
            assertEquals(42,album.photos().get(0).id);
            assertFalse(album.photos().get(0).hasGuide);
            assertEquals(41,album.photos().get(1).id);
            assertTrue(album.photos().get(1).hasGuide);
            assertEquals(1,album.entries().size());
            assertArrayEquals(recipe.scene,album.entries().get(0).scene);
            for(ReferenceAlbum.SavedPhoto photo:album.photos()){
                Bitmap preview=album.preview(photo.id,1);
                assertEquals(48,preview.getWidth()); assertEquals(64,preview.getHeight());preview.recycle();
            }
            try(android.database.Cursor rows=album.getReadableDatabase().rawQuery("SELECT preview FROM photos",null)){
                while(rows.moveToNext())assertArrayEquals(jpeg,rows.getBlob(0));
            }
            assertEquals("content://photos/queued",new ImportQueue(album).next().uri.toString());
            assertEquals(41,camera.getPreferences(0).getLong(ReferenceAlbum.PIN,-1));
            assertFalse(camera.getPreferences(0).getBoolean(ReferenceAlbum.AUTO,true));
            assertTrue(camera.getPreferences(0).getBoolean(ReferenceAlbum.OVERLAY,false));
        }
    }
    @Test public void savedRecipeSurvivesReopeningAndCameraUsesTheAutoSwitch()throws Exception{
        Context app=RuntimeEnvironment.getApplication();ReferenceAlbum album=ReferenceAlbum.get(app);
        ReferenceAlbum.Entry e=entry(2,1,false);
        Bitmap image=Bitmap.createBitmap(48,64,Bitmap.Config.ARGB_8888);image.eraseColor(Color.rgb(150,76,54));
        byte[] preview=ReferenceAlbum.displayCopy(image);image.recycle();
        album.save(e,preview);album.save(e,preview);assertEquals(1,album.entries().size());
        long id=album.entries().get(0).id;album.close();Bitmap stored=album.preview(id,1);
        assertEquals(48,stored.getWidth());assertEquals(64,stored.getHeight());stored.recycle();
        try(ActivityController<MainActivity> camera=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity a=camera.get();a.autoOn=false;a.apply(scene(e));
            assertTrue(a.grid.referenceAim);
            try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
                View root=settings.get().getWindow().getDecorView();
                FocusSettingsTest.find(root,"참고 사진").performClick();
                FocusSettingsTest.find(root,"구도·색감 자동 적용 · 켜짐").performClick();
                org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-2).performClick();
                org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                a.apply(scene(e));assertFalse(a.grid.referenceAim);
                assertFalse(a.getPreferences(0).getBoolean(ReferenceAlbum.OVERLAY,true));
                assertFalse(a.getPreferences(0).getBoolean(CommunityLearning.USE,true));
                FocusSettingsTest.find(root,"구도·색감 자동 적용 · 꺼짐").performClick();
                org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-1).performClick();
                org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                a.apply(scene(e));assertTrue(a.grid.referenceAim);
            }
        }
        album.remove(id);assertTrue(album.entries().isEmpty());assertNull(album.preview(id,1));
    }
}
