package kr.framenote.camera;

import android.app.AlertDialog;
import android.app.Activity;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.RectF;
import android.view.View;
import android.widget.GridView;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAlertDialog;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReferenceOverlayTest {
    private static final ReferenceLook.Stats STATS=new ReferenceLook.Stats(.4f,.4f,0,0,.2f);
    private static final ReferenceLook PERSON=new ReferenceLook(STATS,ReferenceLook.PORTRAIT,.2f,.3f,.5f);
    @Test public void referenceCoordinatesKeepTheirAspectInBothOrientationsAndMirrorOnce(){
        ReferenceOutline portrait=ReferenceOutline.from(100,200,ProportionsTest.pose(),null);
        ReferenceLook recipe=ReferenceLook.parse(PERSON.withOutline(portrait).encode());
        assertNotNull(recipe.outline);
        assertEquals(.425f,recipe.targetX(false,2),.0001f);
        assertEquals(.575f,recipe.targetX(true,2),.0001f);
        assertEquals(.3f,recipe.targetY(2),.0001f);
        assertEquals(.125f,recipe.targetSize(2),.0001f);
        assertEquals(.2f,recipe.targetX(false,.5f),.0001f);
        ReferenceLook sea=new ReferenceLook(STATS,ReferenceLook.HORIZON,.5f,.3f,0)
                .withOutline(ReferenceOutline.from(200,100,null,null));
        assertEquals(.45f,sea.targetY(.5f),.0001f);
        assertEquals(.3f,ReferenceLook.parse(PERSON.encode()).targetY(2),.0001f);
    }

    @Test public void groupFacesAreVisibleEvenWhenRecipeOnlyMatchesColourAndToggleClearsMarks(){
        ReferenceLook look=new ReferenceLook(STATS,ReferenceLook.COLOR,.5f,.5f,0)
                .withOutline(ReferenceOutline.from(200,100,null,Arrays.asList(
                        new GroupSelfie.Face(new RectF(.1f,.2f,.3f,.6f),.9f),
                        new GroupSelfie.Face(new RectF(.6f,.3f,.9f,.7f),.85f))));
        ReferenceLook saved=ReferenceLook.parse(look.encode());assertTrue(saved.hasGuide());
        Grid grid=new Grid(RuntimeEnvironment.getApplication());grid.thirds=false;grid.layout(0,0,200,100);
        Bitmap b=Bitmap.createBitmap(200,100,Bitmap.Config.ARGB_8888);
        grid.guide(saved,false);grid.draw(new android.graphics.Canvas(b));
        int[] pixels=new int[200*100];b.getPixels(pixels,0,200,0,0,200,100);
        int left=0,right=0;
        for(int i=0;i<pixels.length;i++)if(Color.alpha(pixels[i])!=0){if(i%200<100)left++;else right++;}
        assertTrue(left>20);assertTrue(right>20);
        b.eraseColor(Color.TRANSPARENT);grid.guide(null,true);grid.draw(new android.graphics.Canvas(b));
        b.getPixels(pixels,0,200,0,0,200,100);
        for(int pixel:pixels)assertEquals(0,Color.alpha(pixel));
        b.recycle();
    }

    @Test public void choosingAlbumPhotoPinsOnlyItsGuideAndKeepsToggleAcrossCameraRestart()throws Exception{
        ReferenceAlbum album=ReferenceAlbum.get(RuntimeEnvironment.getApplication());
        Bitmap bitmap=Bitmap.createBitmap(40,64,Bitmap.Config.ARGB_8888);bitmap.eraseColor(Color.BLUE);
        byte[] image=ReferenceAlbum.displayCopy(bitmap);bitmap.recycle();
        album.save(new ReferenceAlbum.Entry(0,PERSON,new byte[512],1,false,"인물 사진"),image);
        long id=album.entries().get(0).id;
        try{
            try(ActivityController<MainActivity> camera=Robolectric.buildActivity(MainActivity.class).setup()){
                MainActivity a=camera.get();SharedPreferences prefs=a.getPreferences(Activity.MODE_PRIVATE);
                prefs.edit().putBoolean(ReferenceAlbum.AUTO,false).commit();
                assertFalse(a.grid.referenceAim);
                try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
                    View root=settings.get().getWindow().getDecorView();
                    FocusSettingsTest.find(root,"참고 사진").performClick();
                    assertTrue(FocusSettingsTest.find(root,"저장한 사진 보기").performClick());
                    java.util.concurrent.ExecutorService thumbnails=org.robolectric.util.ReflectionHelpers.getField(settings.get(),"thumbnails");
                    thumbnails.submit(()->{}).get(5,java.util.concurrent.TimeUnit.SECONDS);
                    org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                    AlertDialog albumDialog=ShadowAlertDialog.getLatestAlertDialog();
                    assertNotNull(albumDialog);
                    GridView grid=findGrid(albumDialog.getWindow().getDecorView());
                    assertNotNull(grid);grid.performItemClick(null,0,0);
                    AlertDialog detail=ShadowAlertDialog.getLatestAlertDialog();
                    assertTrue(detail.getButton(DialogInterface.BUTTON_POSITIVE).performClick());
                    org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                }
                assertEquals(id,prefs.getLong(ReferenceAlbum.PIN,-1));assertFalse(prefs.getBoolean(ReferenceAlbum.AUTO,true));
                assertTrue(a.grid.referenceAim);
                assertTrue(a.gridKey.performClick());
                AlertDialog choice=ShadowAlertDialog.getLatestAlertDialog();
                android.widget.ListView list=choice.getListView();
                View row=list.getAdapter().getView(1,null,list);
                assertTrue(list.isItemChecked(1));
                list.performItemClick(row,1,list.getAdapter().getItemId(1));
                org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                assertFalse(prefs.getBoolean(ReferenceAlbum.OVERLAY,true));
                assertFalse(a.grid.referenceAim);
                choice.dismiss();
            }
            try(ActivityController<MainActivity> reopened=Robolectric.buildActivity(MainActivity.class).setup()){
                MainActivity b=reopened.get();assertFalse(b.grid.referenceAim);
                b.getPreferences(Activity.MODE_PRIVATE).edit().putBoolean(ReferenceAlbum.OVERLAY,true).commit();
                assertTrue(b.grid.referenceAim);
                b.getPreferences(Activity.MODE_PRIVATE).edit().remove(ReferenceAlbum.PIN).commit();
                assertFalse(b.grid.referenceAim);
            }
        }finally{album.remove(id);}
    }
    private static GridView findGrid(View v){
        if(v instanceof GridView)return (GridView)v;
        if(v instanceof android.view.ViewGroup){
            android.view.ViewGroup parent=(android.view.ViewGroup)v;
            for(int i=0;i<parent.getChildCount();i++){GridView found=findGrid(parent.getChildAt(i));if(found!=null)return found;}
        }
        return null;
    }
}
