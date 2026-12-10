package kr.framenote.camera;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import java.io.*;
import java.util.Arrays;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowContentResolver;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class SaveQualityPolicyTest {
    private final Uri photo=Uri.parse("content://media/external/images/media/9");
    private Context app;
    @Before public void gallery(){
        app=RuntimeEnvironment.getApplication();
        ContentProvider provider=new ContentProvider(){
            public boolean onCreate(){return true;}
            public Uri insert(Uri u,ContentValues v){return photo;}
            public int update(Uri u,ContentValues cv,String w,String[] a){return 1;}
            public int delete(Uri u,String w,String[] a){return 1;}
            public Cursor query(Uri u,String[] columns,String s,String[] a,String order){return new MatrixCursor(columns);}
            public String getType(Uri u){return "image/jpeg";}
        };
        provider.attachInfo(app,null);ShadowContentResolver.registerProviderInternal("media",provider);
    }
    private byte[] save(byte[] jpeg,int style,Guide.Light light,int id,boolean mirror,int rotation,Portrait[] fills)throws Exception{
        ByteArrayOutputStream output=new ByteArrayOutputStream();
        Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,output);
        Photo.Saved result=Photo.save(app,jpeg,rotation,style,light,id,null,false,false,mirror,fills);
        if(result.originalReview!=null)result.originalReview.recycle();
        if(result.thumb!=result.review)result.thumb.recycle();
        result.review.recycle();return output.toByteArray();
    }
    @Test public void referenceSaveKeepsMatchingJpegAndAdjustsWarmTargetAtOriginalDimensions()throws Exception{
        Bitmap image=Bitmap.createBitmap(512,384,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(108,108,108));byte[] jpeg=encode(image.copy(Bitmap.Config.ARGB_8888,false));
        ReferenceLook same=ReferenceLook.analyze(image,null,false);
        image.eraseColor(Color.rgb(215,155,80));ReferenceLook warm=ReferenceLook.analyze(image,null,false);image.recycle();
        for(ReferenceLook look:new ReferenceLook[]{same,warm}){
            ByteArrayOutputStream output=new ByteArrayOutputStream();
            Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,output);
            Photo.Saved saved=Photo.save(app,jpeg,0,0,null,-1,null,false,false,false,null,null,look);
            byte[] bytes=output.toByteArray();
            if(look==same)assertArrayEquals(jpeg,bytes);
            else{
                Bitmap actual=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                int c=actual.getPixel(256,192);assertTrue(Color.red(c)>Color.blue(c)+2);
                assertEquals(512,actual.getWidth());assertEquals(384,actual.getHeight());actual.recycle();
                assertNotNull(saved.originalReview);
            }
            if(saved.originalReview!=null)saved.originalReview.recycle();
            saved.thumb.recycle();saved.review.recycle();
        }
    }
    @Test public void theFramingChoiceControlsTheSavedHorizonWithTheSameMonoFilter() throws Exception {
        Bitmap chart=Bitmap.createBitmap(320,240,Bitmap.Config.ARGB_8888);
        chart.eraseColor(Color.rgb(25,45,60));
        Paint sky=new Paint();sky.setColor(Color.rgb(210,225,245));
        new Canvas(chart).drawRect(0,0,320,100,sky);
        byte[] jpeg=encode(chart);
        int[] horizon=new int[2];
        for(int i=0;i<2;i++){
            Guide.Light light=subject(SubjectStyle.SEA);
            light.referenceHorizon=i==1;
            byte[] encoded=save(jpeg,CameraFilter.MONO.key,light,-1,false,0,null);
            Bitmap result=BitmapFactory.decodeByteArray(encoded,0,encoded.length);
            try{
                while(horizon[i]<result.getHeight() && Color.green(result.getPixel(160,horizon[i]))>120)horizon[i]++;
                assertEquals(Color.red(result.getPixel(160,40)),Color.blue(result.getPixel(160,40)),2);
            }finally{result.recycle();}
        }
        assertEquals(100,horizon[1],1);
        assertTrue(horizon[0]<=horizon[1]-4);
    }

    @Test public void fixedFiltersMatchPreviewOnSavedJpegAndIgnoreTheAutoReference()throws Exception{
        Bitmap scene=Bitmap.createBitmap(192,64,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(scene);Paint brush=new Paint();
        int[] patches={Color.rgb(175,120,104),Color.rgb(53,132,154),Color.rgb(118,118,118)};
        for(int i=0;i<patches.length;i++){
            brush.setColor(patches[i]);canvas.drawRect(i*64,0,(i+1)*64,64,brush);
        }
        byte[] jpeg=encode(scene);
        Bitmap original=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        Bitmap referenceImage=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        referenceImage.eraseColor(Color.rgb(210,153,66));
        ReferenceLook reference=ReferenceLook.analyze(referenceImage,null,false);
        referenceImage.recycle();
        java.util.Set<String> signatures=new java.util.HashSet<>();
        for(CameraFilter filter:CameraFilter.values()){
            assertEquals(filter.key,Photo.toneKey(filter.key,subject(SubjectStyle.SEA),Holiday.MODE,true));
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,bytes);
            Photo.Saved result=Photo.save(app,jpeg,0,filter.key,subject(SubjectStyle.SEA),Holiday.MODE,
                    null,true,true,false,null,null,reference);
            byte[] encoded=bytes.toByteArray();
            if(filter==CameraFilter.ORIGINAL)assertArrayEquals(jpeg,encoded);
            Bitmap actual=BitmapFactory.decodeByteArray(encoded,0,encoded.length);
            assertEquals(original.getWidth(),actual.getWidth());assertEquals(original.getHeight(),actual.getHeight());
            Bitmap preview=Bitmap.createBitmap(192,64,Bitmap.Config.ARGB_8888);
            Paint paint=new Paint();paint.setColorFilter(filter.color());new Canvas(preview).drawBitmap(original,0,0,paint);
            int[] samples=new int[patches.length];
            for(int i=0;i<samples.length;i++){
                int expected=preview.getPixel(32+i*64,32),pixel=actual.getPixel(32+i*64,32);
                samples[i]=pixel;
                for(int shift:new int[]{0,8,16})assertEquals(filter.title,(expected>>shift)&255,(pixel>>shift)&255,4);
            }
            assertTrue(filter.title,signatures.add(Arrays.toString(samples)));
            preview.recycle();actual.recycle();
            if(result.originalReview!=null)result.originalReview.recycle();
            if(result.thumb!=result.review)result.thumb.recycle();
            result.review.recycle();
        }
        original.recycle();
    }
    @Test public void sceneToneMatchesPreviewAndNeverOverridesManualOrReference()throws Exception{
        Bitmap scene=Bitmap.createBitmap(128,96,Bitmap.Config.ARGB_8888);
        scene.eraseColor(Color.rgb(174,135,152));byte[] jpeg=encode(scene);
        Bitmap raw=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        ReferenceLook reference=ReferenceLook.analyze(raw,null,false);
        for(int style:new int[]{0,CameraFilter.MONO.key,CameraFilter.ORIGINAL.key}){
            for(ReferenceLook ref:new ReferenceLook[]{null,reference}){
                ByteArrayOutputStream output=new ByteArrayOutputStream();
                Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,output);
                Photo.Saved result=Photo.save(app,jpeg,0,style,null,-1,null,false,false,false,null,null,ref,SceneFilter.CITY);
                byte[] bytes=output.toByteArray();
                if(style==CameraFilter.ORIGINAL.key||ref!=null&&style==0){assertArrayEquals(jpeg,bytes);}
                else{
                    Bitmap actual=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                    Bitmap expected=Bitmap.createBitmap(128,96,Bitmap.Config.ARGB_8888);
                    Paint paint=new Paint();paint.setColorFilter(style==0?SceneFilter.CITY.color():CameraFilter.MONO.color());
                    new Canvas(expected).drawBitmap(raw,0,0,paint);
                    int a=actual.getPixel(50,45),e=expected.getPixel(50,45);
                    for(int shift:new int[]{0,8,16})assertEquals((e>>shift)&255,(a>>shift)&255,3);
                    actual.recycle();expected.recycle();
                }
                if(result.originalReview!=null)result.originalReview.recycle();
                if(result.thumb!=result.review)result.thumb.recycle();result.review.recycle();
            }
        }
        raw.recycle();
    }

    private static byte[] encode(Bitmap image){
        ByteArrayOutputStream output=new ByteArrayOutputStream();
        assertTrue(image.compress(Bitmap.CompressFormat.JPEG,98,output));
        image.recycle();return output.toByteArray();
    }
    private static Guide.Light subject(SubjectStyle style){
        Guide.Light light=new Guide.Light();light.subjectFrame=new SubjectStyle.Frame(style);return light;
    }
    @Test public void subtleAutomaticProfilesPreserveExactBytesButManualStyleIsApplied()throws Exception{
        Bitmap image=Bitmap.createBitmap(96,64,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(124,123,122));byte[] jpeg=encode(image);
        for(SubjectStyle style:new SubjectStyle[]{SubjectStyle.OBJECT,SubjectStyle.FLATLAY,SubjectStyle.SEA})
            assertArrayEquals(style.name(),jpeg,save(jpeg,0,subject(style),-1,false,0,null));
        assertArrayEquals(jpeg,save(jpeg,0,null,Food.DIAGONAL,false,0,null));
        assertArrayEquals(jpeg,save(jpeg,0,null,Holiday.MODE,false,0,null));
        assertFalse(Arrays.equals(jpeg,save(jpeg,2,null,-1,false,0,null)));
    }
    @Test public void mirroredOrRotatedOriginalKeepsCompressedDataAndAllExifOrientations()throws Exception{
        Bitmap image=Bitmap.createBitmap(96,64,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(120,120,120));byte[] jpeg=encode(image);
        int[] opposite={0,2,1,4,3,6,5,8,7};
        for(int original=1;original<=8;original++){
            byte[] oriented=new JpegSource(jpeg).oriented(original);
            byte[] saved=save(oriented,0,null,-1,true,0,null);
            assertEquals(opposite[original],direction(saved));
            int changed=0;assertEquals(oriented.length,saved.length);
            for(int i=0;i<oriented.length;i++)if(oriented[i]!=saved[i])changed++;
            assertEquals(1,changed);
        }
        byte[] upright=save(jpeg,0,null,-1,false,90,null);
        assertEquals(6,direction(upright));
        assertArrayEquals(Arrays.copyOfRange(jpeg,2,jpeg.length),Arrays.copyOfRange(upright,38,upright.length));
    }
    @Test public void landscapeSaveKeepsBothDirectionsAndSelfieMirroring() throws Exception {
        Bitmap scene=Bitmap.createBitmap(160,96,Bitmap.Config.ARGB_8888);
        scene.eraseColor(Color.BLACK);
        Paint brush=new Paint();brush.setColor(Color.WHITE);
        new Canvas(scene).drawRect(0,0,80,96,brush);
        byte[] jpeg=encode(scene);
        for(boolean front:new boolean[]{false,true})for(int display:new int[]{90,270}){
            int turn=Lens.rotation(front?270:90,display,front);
            assertEquals(display==90?0:180,turn);
            byte[] camera=new JpegSource(jpeg).oriented(turn==0?1:3);
            byte[] stored=save(camera,CameraFilter.ORIGINAL.key,null,-1,front,turn,null);
            assertEquals(turn==0?(front?2:1):(front?4:3),direction(stored));
            File file=new File(app.getCacheDir(),"rotation-"+turn+"-"+front+".jpg");
            java.nio.file.Files.write(file.toPath(),stored);
            Bitmap gallery=Photo.readReview(app,Uri.fromFile(file));
            assertEquals(160,gallery.getWidth());assertEquals(96,gallery.getHeight());
            assertEquals((turn==0)!=front,Color.red(gallery.getPixel(20,40))>200);
            gallery.recycle();
        }
    }
    private static int direction(byte[] jpeg)throws Exception{
        return new ExifInterface(new ByteArrayInputStream(jpeg)).getAttributeInt(ExifInterface.TAG_ORIENTATION,0);
    }
    @Test public void visibleLocalFillSurvivesWhileUnchangedBackgroundStaysNeutral()throws Exception{
        Bitmap image=Bitmap.createBitmap(200,200,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(235,235,235));Canvas scene=new Canvas(image);Paint p=new Paint();
        p.setColor(Color.rgb(83,57,45));scene.drawRect(62,53,140,136,p);
        float[][] joints=new float[17][3];joints[0]=new float[]{.45f,.50f,.95f};
        joints[1]=new float[]{.39f,.45f,.95f};joints[2]=new float[]{.39f,.55f,.95f};
        Guide.Light light=new Guide.Light();light.face=.24f;light.mean=.72f;
        Portrait fill=Portrait.fillRegion(new Guide.Pose(joints,true),light,0,0,false,1);
        byte[] original=encode(image),saved=save(original,0,light,0,false,0,new Portrait[]{fill});
        Bitmap result=BitmapFactory.decodeByteArray(saved,0,saved.length);
        assertTrue(Color.red(result.getPixel(100,83))>=90);
        assertEquals(235,Color.red(result.getPixel(20,20)),2);result.recycle();
    }
    @Test public void optionalShadowCopyKeepsMirroringAndPortraitOrientation()throws Exception{
        Bitmap image=Bitmap.createBitmap(80,50,Bitmap.Config.ARGB_8888);image.eraseColor(Color.rgb(60,60,60));
        Paint p=new Paint();p.setColor(Color.WHITE);new Canvas(image).drawRect(0,0,24,24,p);
        byte[] jpeg=new JpegSource(encode(image)).oriented(5);
        Uri original=Uri.parse("content://media/external/images/media/1");
        Shadows.shadowOf(app.getContentResolver()).registerInputStreamSupplier(original,()->new ByteArrayInputStream(jpeg));
        ByteArrayOutputStream copy=new ByteArrayOutputStream();
        Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,copy);
        assertEquals(photo,Photo.saveShadowCopy(app,original));
        byte[] output=copy.toByteArray();
        Bitmap result=BitmapFactory.decodeByteArray(output,0,output.length);
        assertEquals(50,result.getWidth());assertEquals(80,result.getHeight());
        assertTrue(Color.red(result.getPixel(10,10))>247);
        assertTrue(Color.red(result.getPixel(40,65))>65);
        result.recycle();
    }

    @Test public void damagedExifInWideGamutCaptureKeepsStoredPixelsAndReviewOrientation()throws Exception{
        Bitmap image=Bitmap.createBitmap(100,60,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.DKGRAY);Paint paint=new Paint();paint.setColor(Color.WHITE);
        new Canvas(image).drawRect(0,0,40,60,paint);image.setColorSpace(ColorSpace.get(ColorSpace.Named.DISPLAY_P3));
        byte[] base=encode(image);
        ByteArrayOutputStream fixture=new ByteArrayOutputStream();fixture.write(base,0,2);
        fixture.write(new byte[]{(byte)255,(byte)225,0,10,'E','x','i','f',0,0,'Z','Z'});
        fixture.write(base,2,base.length-2);byte[] input=fixture.toByteArray();
        ByteArrayOutputStream output=new ByteArrayOutputStream();
        Shadows.shadowOf(app.getContentResolver()).registerOutputStream(photo,output);
        Photo.Saved result=Photo.save(app,input,90,0,null,14,null,false,false,true,null);
        assertArrayEquals(input,output.toByteArray());assertNull(result.originalReview);
        assertEquals(100,result.review.getWidth());assertEquals(60,result.review.getHeight());
        assertTrue(Color.red(result.review.getPixel(15,30))>235);
        assertTrue(Color.red(result.review.getPixel(85,30))<100);
        result.review.recycle();result.thumb.recycle();
    }

    @Test public void wideGamutSdrAppliesVisibleToneWithoutClippingNativePrimaries()throws Exception{
        ColorSpace p3=ColorSpace.get(ColorSpace.Named.DISPLAY_P3),srgb=ColorSpace.get(ColorSpace.Named.SRGB);
        Bitmap image=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.DKGRAY);Paint paint=new Paint();paint.setColor(Color.WHITE);
        Canvas scene=new Canvas(image);scene.drawRect(0,0,256,85,paint);
        // This patch lies outside sRGB once the native channel codes are tagged Display P3.
        paint.setColor(Color.rgb(247,5,12));scene.drawRect(12,16,40,44,paint);image.setColorSpace(p3);
        byte[] input=encode(image),saved=save(input,0,null,0,false,0,null);
        assertFalse(Arrays.equals(input,saved));
        BitmapFactory.Options options=new BitmapFactory.Options();options.inPreferredColorSpace=p3;
        Bitmap output=BitmapFactory.decodeByteArray(saved,0,saved.length,options);
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(saved,0,saved.length,bounds);assertEquals(p3,bounds.outColorSpace);
        output.setColorSpace(srgb);
        assertTrue(Color.red(output.getPixel(130,160))>=70);
        int red=output.getPixel(26,30);
        Bitmap inputBitmap=BitmapFactory.decodeByteArray(input,0,input.length,options);
        inputBitmap.setColorSpace(srgb);int before=inputBitmap.getPixel(26,30);inputBitmap.recycle();
        assertTrue(Color.red(red)>=243&&Color.green(red)<25&&Color.blue(red)<32);
        // The global shadow lift adds the same code value to unclipped chromatic channels.
        assertEquals(Color.red(before)-Color.green(before),Color.red(red)-Color.green(red),3);
        assertEquals(Color.green(before)-Color.blue(before),Color.green(red)-Color.blue(red),3);
        output.recycle();

        Bitmap quiet=Bitmap.createBitmap(40,32,Bitmap.Config.ARGB_8888);
        quiet.eraseColor(Color.rgb(127,127,127));quiet.setColorSpace(p3);
        byte[] unchanged=encode(quiet);
        assertArrayEquals(unchanged,save(unchanged,0,null,0,false,0,null));
    }
}
