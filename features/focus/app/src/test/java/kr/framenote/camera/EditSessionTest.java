package kr.framenote.camera;
import android.content.Context;
import android.graphics.*;
import android.media.ExifInterface;
import java.io.*;
import java.nio.file.Files;
import java.util.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class EditSessionTest {
    private final Context app=RuntimeEnvironment.getApplication();
    private static byte[] jpg(Bitmap b){
        ByteArrayOutputStream out=new ByteArrayOutputStream();assertTrue(b.compress(Bitmap.CompressFormat.JPEG,98,out));return out.toByteArray();
    }
    private static Bitmap color(int w,int h,int c){Bitmap out=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);out.eraseColor(c);return out;}
    private static PhotoEdit.Look crop(){return new PhotoEdit.Look("square","정사각 구도",new RectF(.15f,.15f,.85f,.85f),PhotoEdit.NATURAL);}
    private static int green(Bitmap b,float x,float y){return Color.green(b.getPixel((int)(b.getWidth()*x),(int)(b.getHeight()*y)));}
    private static void colorNear(int expected,int actual,int tolerance){
        for(int shift:new int[]{16,8,0})assertEquals((expected>>shift)&255,(actual>>shift)&255,tolerance);
    }
    @Test public void everyNaturalCropKeepsCapturedColourAndFramingAcrossArchivePreviewAndExport()throws Exception{
        EditDraft d=EditDraft.create(app);Bitmap raw=color(960,640,Color.rgb(151,61,41));
        Bitmap capture=color(960,640,Color.rgb(61,108,165));Canvas c=new Canvas(capture);Paint ink=new Paint();
        ink.setColor(Color.WHITE);c.drawRect(440,280,510,340,ink);
        byte[] original=jpg(raw);
        try{
            d.write(capture,null,original,false,1);
            EditSession session=new EditSession(d);PhotoEdit.Plan plan=PhotoEdit.plan(capture,null,960,640,true);
            PhotoEdit.Look look=crop();Bitmap thumb=PhotoEdit.preview(capture,plan,look,280);
            Bitmap hero=session.render(plan,look,700);
            File dst=new File(d.directory,"selected.jpg");session.export(dst,plan,look);
            Bitmap result=BitmapFactory.decodeFile(dst.toString());
            assertEquals(672,result.getWidth());assertEquals(448,result.getHeight());
            ExifInterface tags=new ExifInterface(dst);assertEquals(672,tags.getAttributeInt(ExifInterface.TAG_PIXEL_X_DIMENSION,0));
            assertEquals(448,tags.getAttributeInt(ExifInterface.TAG_PIXEL_Y_DIMENSION,0));
            for(float f:new float[]{.2f,.5f,.8f}){
                int expected=thumb.getPixel((int)(thumb.getWidth()*f),(int)(thumb.getHeight()*f));
                colorNear(expected,hero.getPixel((int)(hero.getWidth()*f),(int)(hero.getHeight()*f)),3);
                colorNear(expected,result.getPixel((int)(result.getWidth()*f),(int)(result.getHeight()*f)),3);
            }
            assertArrayEquals(original,Files.readAllBytes(d.source().toPath()));
            thumb.recycle();hero.recycle();result.recycle();
        }finally{d.discard();raw.recycle();capture.recycle();}
    }
    @Test public void nativeManualFilterRecipeIsInheritedByCropsWhenCaptureProxyIsReduced()throws Exception{
        EditDraft draft=EditDraft.create(app);Bitmap raw=color(960,640,Color.rgb(169,96,46));
        Bitmap proxy=color(240,160,Color.GRAY);
        try{
            draft.rememberFilter(CameraFilter.MONO);draft.write(null,jpg(proxy),jpg(raw),false,1);
            EditSession session=new EditSession(draft);PhotoEdit.Plan p=PhotoEdit.plan(proxy,null,960,640,true);
            Bitmap result=session.render(p,crop(),0);
            assertEquals(672,result.getWidth());int c=result.getPixel(50,50);
            assertEquals(Color.red(c),Color.blue(c),1);result.recycle();
        }finally{draft.discard();raw.recycle();proxy.recycle();}
    }
    @Test public void mixedLightGroupLiftsOnlyShadowedFaceAndPreservesUnderlyingDetail(){
        Bitmap b=color(720,480,Color.rgb(211,214,217));Canvas c=new Canvas(b);Paint pen=new Paint();
        pen.setColor(Color.rgb(90,64,55));c.drawRect(75,75,255,280,pen);c.drawRect(5,300,255,470,pen);
        pen.setColor(Color.rgb(207,168,148));c.drawRect(435,75,625,280,pen);c.drawRect(430,300,625,470,pen);
        PhotoEdit.Subject s=new PhotoEdit.Subject();s.people=2;s.heads=new RectF(.12f,.18f,.84f,.54f);
        s.faces.add(new RectF(.13f,.2f,.32f,.51f));s.faces.add(new RectF(.64f,.2f,.83f,.51f));
        PhotoEdit.Plan p=PhotoEdit.plan(b,s,720,480,false);
        PhotoEdit.Look look=new PhotoEdit.Look("detail","얼굴빛 보정",new RectF(0,0,1,1),PhotoEdit.DETAIL);
        Bitmap result=PhotoEdit.preview(b,p,look,720);
        assertTrue(green(result,.225f,.355f)>=green(result,.18f,.75f)+5);
        assertEquals(green(result,.735f,.355f),green(result,.73f,.75f),1);
        assertEquals(green(result,.5f,.35f),green(result,.5f,.8f));
        b.recycle();result.recycle();
    }
    @Test public void storedPlanSurvivesReopeningAndDamagedCacheIsIgnored()throws Exception{
        EditDraft d=EditDraft.create(app);Bitmap raw=color(320,240,Color.rgb(132,77,57));
        try{
            d.write(null,jpg(raw),null,false,1);EditSession session=new EditSession(d);
            PhotoEdit.Plan p=PhotoEdit.plan(raw,null,320,240,false);EditPlanStore.save(d,session,p);
            PhotoEdit.Plan reopened=EditPlanStore.load(d,new EditSession(d));assertNotNull(reopened);
            assertEquals(EditPlanStore.signature(p),EditPlanStore.signature(reopened));assertEquals(6,reopened.looks.size());
            for(int i=0;i<6;i++){
                PhotoEdit.Look a=p.looks.get(i),b=reopened.looks.get(i);assertEquals(a.id,b.id);assertEquals(a.crop,b.crop);
                Bitmap first=session.render(p,a,240),next=session.render(reopened,b,240);assertTrue(first.sameAs(next));
                first.recycle();next.recycle();
            }
            File f=new File(d.directory,"suggestions");byte[] data=Files.readAllBytes(f.toPath());
            data[data.length-1]^=7;Files.write(f.toPath(),data);assertNull(EditPlanStore.load(d,session));
        }finally{d.discard();raw.recycle();}
    }
    @Test public void bodyDisplacementReplaysFromSensorPixelsForFullAndCroppedChoices()throws Exception{
        EditDraft d=EditDraft.create(app);Bitmap b=color(800,1200,Color.GRAY);
        Paint ink=new Paint();ink.setColor(Color.RED);new Canvas(b).drawRect(360,616,440,624,ink);
        Bitmap matte=ProportionsTest.matte();
        try{
            byte[] orig=jpg(b);Bitmap image=BitmapFactory.decodeByteArray(orig,0,orig.length).copy(Bitmap.Config.ARGB_8888,true);
            Proportions shape=Proportions.plan(image,ProportionsTest.pose(),ProportionsTest.faces(),matte);assertNotNull(shape);
            new CaptureFinish(null,null,null,null,shape).store(d);
            assertTrue(shape.apply(image));d.write(image,null,orig,false,1);
            EditSession session=new EditSession(d);assertNotNull(session.recipe);
            PhotoEdit.Plan p=PhotoEdit.plan(image,null,800,1200,true);
            PhotoEdit.Look l=crop();Bitmap full=session.render(p,l,0);
            Rect r=PhotoEdit.rect(l.crop,800,1200);
            for(int y=606;y<630;y++)colorNear(image.getPixel(400,y),full.getPixel(400-r.left,y-r.top),1);
            assertTrue(Color.red(full.getPixel(400-r.left,614-r.top))>200);
            PhotoEdit.Look filtered=new PhotoEdit.Look("film","필름",new RectF(0,0,1,1),PhotoEdit.FILM);
            try(EditSession.Batch batch=session.batch(2)){
                for(PhotoEdit.Look look:new PhotoEdit.Look[]{l,filtered}){
                    File one=new File(d.directory,"one-"+look.id+".jpg"),many=new File(d.directory,"batch-"+look.id+".jpg");
                    session.export(one,p,look);batch.export(many,p,look);
                    Bitmap a=BitmapFactory.decodeFile(one.toString()),baked=BitmapFactory.decodeFile(many.toString());
                    assertTrue("Full-resolution grouped edit "+look.id,a.sameAs(baked));a.recycle();baked.recycle();
                }
            }
            full.recycle();image.recycle();
        }finally{matte.recycle();d.discard();b.recycle();}
    }
    @Test public void photographFramedBelowTheFaceNeverInventsAFaceOrFullBodyChoice(){
        float[][] points=ProportionsTest.pose().p;
        for(int i=0;i<5;i++)points[i][2]=.01f;
        PhotoEdit.Subject s=PhotoEdit.Subject.from(new Guide.Pose(points),Collections.emptyList());
        assertTrue(s.headUnseen);assertFalse(s.full);assertNotNull(s.body);
        Bitmap b=color(640,500,Color.GRAY);
        try{
            PhotoEdit.Plan plan=PhotoEdit.plan(b,s,640,500,false);
            assertEquals(6,plan.looks.size());
            for(PhotoEdit.Look look:plan.looks){
                assertFalse(look.title.contains("얼굴"));assertFalse(look.title.contains("상반신"));
                assertFalse(look.title.contains("전신"));assertTrue(look.crop.contains(s.body));
            }
        }finally{b.recycle();}
    }
    @Test public void outlineProtectsHeadwearAndFingertipsBeyondLandmarks(){
        Bitmap m=color(128,128,Color.TRANSPARENT);Canvas c=new Canvas(m);Paint ink=new Paint();ink.setColor(Color.WHITE);
        c.drawRect(49,0,79,115,ink);c.drawRect(9,28,119,36,ink);
        PhotoEdit.Subject s=new PhotoEdit.Subject();s.people=1;s.full=true;s.x=.5f;s.y=.15f;
        s.heads=new RectF(.40f,.13f,.60f,.31f);s.body=new RectF(.13f,.06f,.86f,.91f);
        s.protectOutline(m);assertEquals(0,s.heads.top,.001);assertTrue(s.body.left<.08f);assertTrue(s.body.right>.92f);
        Bitmap shot=color(800,1000,Color.GRAY);PhotoEdit.Plan p=PhotoEdit.plan(shot,s,800,1000,false);
        for(PhotoEdit.Look l:p.looks)assertTrue(l.crop.contains(s.heads));
        m.recycle();shot.recycle();
    }
}
