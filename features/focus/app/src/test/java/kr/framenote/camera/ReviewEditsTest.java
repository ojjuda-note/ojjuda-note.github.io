package kr.framenote.camera;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.*;
import android.graphics.drawable.BitmapDrawable;
import android.media.ExifInterface;
import android.net.Uri;
import android.view.*;
import android.widget.ImageView;
import java.io.*;
import java.util.*;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowContentResolver;
import static org.robolectric.Shadows.shadowOf;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReviewEditsTest {
    private Context app;
    private final Map<Uri,ByteArrayOutputStream> files=new HashMap<>();
    @Before public void gallery(){
        app=RuntimeEnvironment.getApplication();
        ContentProvider provider=new ContentProvider(){
            public boolean onCreate(){return true;}
            public Uri insert(Uri u,ContentValues cv){
                Uri uri=Uri.withAppendedPath(u,String.valueOf(files.size()+1));
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();files.put(uri,bytes);
                shadowOf(app.getContentResolver()).registerOutputStream(uri,bytes);
                return uri;
            }
            public int update(Uri uri,ContentValues cv,String w,String[] a){return 1;}
            public int delete(Uri uri,String w,String[] a){files.remove(uri);return 1;}
            public Cursor query(Uri uri,String[] columns,String s,String[] a,String order){return new MatrixCursor(columns);}
            public String getType(Uri uri){return "image/jpeg";}
        };
        provider.attachInfo(app,null);ShadowContentResolver.registerProviderInternal("media",provider);
    }

    @Test public void reopenedReviewCanSaveHalfFilterAtSensorResolutionWithOriginalOrientation() throws Exception {
        Bitmap frame=Bitmap.createBitmap(1700,800,Bitmap.Config.ARGB_8888);
        frame.eraseColor(Color.rgb(172,73,50));
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        frame.compress(Bitmap.CompressFormat.JPEG,98,bytes);frame.recycle();
        byte[] raw=new JpegSource(bytes.toByteArray()).oriented(6);
        Photo.Saved full=Photo.save(app,raw,90,CameraFilter.MONO.key,null,-1,null,false,false,false,null);
        ReviewEdits source=ReviewEdits.find(app,full.uri);
        assertNotNull(source);assertTrue(source.hasHalf());
        Bitmap original=source.preview(),weak=source.previewHalf(original);
        assertTrue(original.getHeight()>original.getWidth());
        assertTrue(Color.red(weak.getPixel(20,20))-Color.blue(weak.getPixel(20,20))>40);
        assertTrue(Color.red(weak.getPixel(20,20))-Color.blue(weak.getPixel(20,20))<85);
        Uri half=source.saveCopy(app,true);byte[] soft=files.get(half).toByteArray();
        ExifInterface exif=new ExifInterface(new ByteArrayInputStream(soft));
        assertEquals(6,exif.getAttributeInt(ExifInterface.TAG_ORIENTATION,-1));
        Bitmap fullResolution=BitmapFactory.decodeByteArray(soft,0,soft.length);
        assertEquals(1700,fullResolution.getWidth());assertEquals(800,fullResolution.getHeight());
        int pixel=fullResolution.getPixel(40,40);assertEquals(Color.red(weak.getPixel(20,20)),Color.red(pixel),3);
        assertEquals(Color.blue(weak.getPixel(20,20)),Color.blue(pixel),3);
        assertArrayEquals(raw,files.get(source.saveCopy(app,false)).toByteArray());
        assertEquals(3,files.size());
        assertNull(ReviewEdits.find(app,Uri.parse("content://media/external/images/media/999")));
    }

    private static float redStripeCenter(Bitmap image){
        float weighted=0,total=0;
        for(int y=440;y<480;y++){
            int rgb=image.getPixel(300,y);
            float red=Math.max(0,Color.red(rgb)-Color.green(rgb));
            total+=red;weighted+=red*y;
        }
        return weighted/total;
    }

    @Test public void geometryOnlyRecipeReplaysHalfDisplacementWithoutGhostedEdges()throws Exception{
        Bitmap image=Bitmap.createBitmap(600,900,Bitmap.Config.ARGB_8888);image.eraseColor(Color.GRAY);
        Proportions plan=Proportions.plan(image,ProportionsTest.pose(),ProportionsTest.faces(),ProportionsTest.matte());
        assertNotNull(plan);
        Paint pen=new Paint();pen.setColor(Color.RED);new Canvas(image).drawRect(267,456,335,470,pen);
        ByteArrayOutputStream encoded=new ByteArrayOutputStream();image.compress(Bitmap.CompressFormat.JPEG,98,encoded);
        Uri uri=Uri.parse("content://media/external/images/media/111");
        ReviewEdits.remember(app,uri,encoded.toByteArray(),1,false,null,null,null,null,new ReviewGeometry(null,plan,null));
        ReviewEdits recipe=ReviewEdits.find(app,uri);assertTrue(recipe.hasHalf());
        Bitmap raw=recipe.preview();float baseline=redStripeCenter(raw);
        Bitmap full=raw.copy(Bitmap.Config.ARGB_8888,true);assertTrue(plan.apply(full));
        float fullShift=baseline-redStripeCenter(full);assertTrue(fullShift>2f);
        float halfShift=baseline-redStripeCenter(recipe.previewHalf(raw));
        assertEquals(fullShift*.5f,halfShift,.45f);
        byte[] file=files.get(recipe.saveCopy(app,true)).toByteArray();
        Bitmap saved=BitmapFactory.decodeByteArray(file,0,file.length);
        assertEquals(baseline-halfShift,redStripeCenter(saved),.2f);
        assertEquals(Color.GRAY,saved.getPixel(30,450));
    }

    @Test public void reducedStrengthKeepsOriginalFramingAndMirroredPortraitExif()throws Exception{
        Bitmap image=Bitmap.createBitmap(160,96,Bitmap.Config.ARGB_8888);image.eraseColor(Color.BLACK);
        Paint p=new Paint();p.setColor(Color.WHITE);new Canvas(image).drawRect(8,15,65,35,p);
        ByteArrayOutputStream encoded=new ByteArrayOutputStream();image.compress(Bitmap.CompressFormat.JPEG,98,encoded);
        byte[] raw=new JpegSource(encoded.toByteArray()).oriented(5);
        SubjectStyle.Frame horizon=new SubjectStyle.Frame(SubjectStyle.SEA);
        horizon.horizon=.46f;horizon.slopeDegrees=3;
        Uri uri=Uri.parse("content://media/external/images/media/55");
        ReviewEdits.remember(app,uri,raw,5,false,null,null,null,null,new ReviewGeometry(horizon,null,null));
        ReviewEdits recipe=ReviewEdits.find(app,uri);Bitmap source=recipe.preview();
        Bitmap expected=Bitmap.createBitmap(96,160,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(expected);horizon.compose(canvas,96,160);
        canvas.drawBitmap(source,null,new Rect(0,0,96,160),new Paint(Paint.FILTER_BITMAP_FLAG));
        byte[] bytes=files.get(recipe.saveCopy(app,true)).toByteArray();
        assertEquals(5,new ExifInterface(new ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION,-1));
        Bitmap decoded=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
        assertEquals(160,decoded.getWidth());assertEquals(96,decoded.getHeight());
        Bitmap displayed=Photo.reviewBitmap(decoded,90,true);
        int count=0,delta=0,differenceFromRaw=0;
        for(int y=0;y<160;y+=2)for(int x=0;x<96;x+=2){
            int actual=Color.red(displayed.getPixel(x,y));
            delta+=Math.abs(actual-Color.red(expected.getPixel(x,y)));
            differenceFromRaw+=Math.abs(actual-Color.red(source.getPixel(x,y)));count++;
        }
        assertTrue(delta<2*count);assertTrue(differenceFromRaw>5*count);
    }

    @Test public void weakerReferenceRetainsTheDirectionOfTheSavedWarmTone()throws Exception{
        Bitmap gray=Bitmap.createBitmap(128,96,Bitmap.Config.ARGB_8888);
        gray.eraseColor(Color.rgb(108,108,108));
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();gray.compress(Bitmap.CompressFormat.JPEG,98,bytes);
        gray.eraseColor(Color.rgb(215,155,80));
        ReferenceLook warm=ReferenceLook.analyze(gray,null,false);
        Photo.Saved full=Photo.save(app,bytes.toByteArray(),0,0,null,-1,null,false,false,false,null,null,warm);
        int fullPixel=full.review.getPixel(64,48);
        ReviewEdits source=ReviewEdits.find(app,full.uri);assertNotNull(source);
        Bitmap reduced=source.previewHalf(source.preview());int weakPixel=reduced.getPixel(64,48);
        int fullWarmth=Color.red(fullPixel)-Color.blue(fullPixel);
        int weakWarmth=Color.red(weakPixel)-Color.blue(weakPixel);
        assertTrue(fullWarmth>0);assertTrue(weakWarmth>0);assertTrue(weakWarmth<=fullWarmth);
    }

    @Test public void holdingUsesOriginalAndReleaseOrCancelRestoresEditedImage(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            Bitmap finished=Bitmap.createBitmap(32,32,Bitmap.Config.ARGB_8888);
            Bitmap original=Bitmap.createBitmap(32,32,Bitmap.Config.ARGB_8888);
            final int[] galleryClicks={0};
            ReviewPanel panel=new ReviewPanel(camera,Uri.parse("content://media/external/images/media/7"),
                    finished,original,()->galleryClicks[0]++);
            ImageView photo=(ImageView)panel.getChildAt(0);
            for(int end:new int[]{MotionEvent.ACTION_UP,MotionEvent.ACTION_CANCEL}){
                photo.onTouchEvent(MotionEvent.obtain(0,0,MotionEvent.ACTION_DOWN,8,8,0));
                assertTrue(photo.performLongClick());
                assertSame(original,((BitmapDrawable)photo.getDrawable()).getBitmap());
                photo.onTouchEvent(MotionEvent.obtain(0,600,end,8,8,0));
                assertSame(finished,((BitmapDrawable)photo.getDrawable()).getBitmap());
            }
            assertEquals(0,galleryClicks[0]);
        }
    }

    @Test public void cacheEvictsOldestSourceAndStaysBounded()throws Exception{
        byte[] bytes=new byte[]{1,2,3};
        for(int i=0;i<26;i++){
            Uri uri=Uri.parse("content://media/external/images/media/"+i);
            ReviewEdits.remember(app,uri,bytes,1,false,null,null,null,null,null);
            File dir=new File(app.getCacheDir(),"photo-review");
            String name=UUID.nameUUIDFromBytes(uri.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8))+".edit";
            assertTrue(new File(dir,name).setLastModified(100_000L+i));
        }
        assertNull(ReviewEdits.find(app,Uri.parse("content://media/external/images/media/0")));
        assertNotNull(ReviewEdits.find(app,Uri.parse("content://media/external/images/media/25")));
        assertEquals(24,new File(app.getCacheDir(),"photo-review").list().length);
    }
}
