package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NaturalRetouchTest {
    @Test public void levelingAHorizonKeepsTheShadowLiftOnEachFace() {
        int w=400,h=300;
        Bitmap raw=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        raw.eraseColor(Color.rgb(84,84,84));
        Portrait[] faces={new Portrait(.18f,.25f,.020f,w/(float)h,false),
                new Portrait(.74f,.68f,.030f,w/(float)h,false)};
        float[] gains={.18f,.13f};
        SubjectStyle.Frame framing=new SubjectStyle.Frame(SubjectStyle.SEA);
        framing.horizon=.43f;
        framing.slopeDegrees=3f;
        ReviewGeometry edit=new ReviewGeometry(framing,null,null);
        Bitmap expectedSource=raw.copy(Bitmap.Config.ARGB_8888,true);
        for(int i=0;i<faces.length;i++)assertTrue(faces[i].fillShadows(expectedSource,gains[i]));
        Bitmap expected=edit.preview(expectedSource,false,new Portrait[0],new float[0]);
        Bitmap actual=edit.preview(raw,false,faces,gains);
        int brightened=0;
        for(int y=1;y<h-1;y++)for(int x=1;x<w-1;x++){
            int target=Color.red(expected.getPixel(x,y));
            if(target>84)brightened++;
            assertEquals("face fill at "+x+","+y,target,Color.red(actual.getPixel(x,y)),1);
        }
        assertTrue(brightened>200);
        expectedSource.recycle();expected.recycle();actual.recycle();raw.recycle();
    }

    @Test public void fineDetailSurvivesAndForegroundColorDoesNotBleed() {
        int size = 160;
        Bitmap raw = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Bitmap matte = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Paint paint = new Paint();
        Canvas scene = new Canvas(raw);
        for (int x = 0; x < size; x++) {
            int gray = x % 2 == 0 ? 30 : 230;
            paint.setColor(Color.rgb(gray, gray, gray));
            scene.drawRect(x, 0, x + 1, size, paint);
        }
        paint.setColor(Color.MAGENTA);
        scene.drawRect(55, 25, 105, 145, paint);
        Canvas mask = new Canvas(matte);
        paint.setColor(Color.WHITE);
        mask.drawRect(55, 25, 105, 145, paint);
        paint.setAlpha(175);
        mask.drawRect(53, 30, 55, 140, paint);

        Bitmap output = raw.copy(Bitmap.Config.ARGB_8888, true);
        PortraitBackground.draw(new Canvas(output), raw, 0, size, size, matte, new Paint(Paint.FILTER_BITMAP_FLAG));
        assertEquals(raw.getPixel(57, 60), output.getPixel(57, 60));
        assertEquals(raw.getPixel(53, 60), output.getPixel(53, 60));
        int dark = Color.red(output.getPixel(20, 60));
        int light = Color.red(output.getPixel(21, 60));
        assertTrue(dark > 30 && light < 230);
        assertTrue("Background retains at least half its contrast", light - dark >= 100);
        for (int x = 48; x < 55; x++) {
            int c = output.getPixel(x, 60);
            assertEquals(Color.green(c), Color.red(c), 1);
            assertEquals(Color.green(c), Color.blue(c), 1);
        }
    }

    @Test public void smoothBackgroundIsNotReencodedForBlurAndBulbsStayBright(){
        int size=128;
        Bitmap raw=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        Bitmap matte=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xff444444);
        Bitmap out=raw.copy(Bitmap.Config.ARGB_8888,true);
        Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
        assertFalse(PortraitBackground.draw(new Canvas(out),raw,0,size,size,matte,paint));
        for(int y=0;y<size;y++)for(int x=0;x<size;x++)raw.setPixel(x,y,x%2==0?0xff252525:0xffaaaaaa);
        raw.setPixel(60,60,Color.WHITE);out=raw.copy(Bitmap.Config.ARGB_8888,true);
        assertTrue(PortraitBackground.draw(new Canvas(out),raw,0,size,size,matte,paint));
        assertEquals(Color.WHITE,out.getPixel(60,60));
    }
    @Test public void closeGroupFacesCannotReceiveTwoLayersOfFill(){
        GroupSelfie.Face a=new GroupSelfie.Face(new android.graphics.RectF(.20f,.30f,.49f,.66f),.95f);
        GroupSelfie.Face b=new GroupSelfie.Face(new android.graphics.RectF(.40f,.32f,.73f,.71f),.95f);
        a.light=.30f;b.light=.42f;
        GroupSelfie.Frame group=new GroupSelfie.Frame(java.util.Arrays.asList(a,b),java.util.Collections.emptyList());
        Portrait[] f=Portrait.groupFill(group,new Guide.Light(),true,.75f);
        assertEquals(2,f.length);
        double distance=Math.hypot(f[0].x-f[1].x,(f[0].y-f[1].y)/(.75*1.25));
        assertTrue(f[0].radius+f[1].radius<=distance+.00001);
    }
    @Test public void faceLiftPreservesBlackHighlightsAndSkinHue() {
        float[][] joints = new float[17][3];
        joints[0] = new float[]{.45f, .50f, .95f};
        joints[1] = new float[]{.39f, .45f, .95f};
        joints[2] = new float[]{.39f, .55f, .95f};
        Guide.Light light = new Guide.Light();
        light.mean = .72f;
        light.face = .24f;
        Portrait fill = Portrait.fillRegion(new Guide.Pose(joints, true), light, 0, 0, false, 1);
        assertNotNull(fill);
        int skin = Color.rgb(100, 65, 46);
        Bitmap face = Bitmap.createBitmap(200, 200, Bitmap.Config.ARGB_8888);
        face.eraseColor(skin);
        assertEquals(0,fill.measureGain(face),0);
        Paint lighting=new Paint();
        lighting.setColor(Color.rgb(230,230,230));
        Canvas environment=new Canvas(face);
        environment.drawRect(0,0,55,200,lighting);
        environment.drawRect(145,0,200,200,lighting);
        int x = Math.round(fill.x * 200);
        int y = Math.round(fill.y * 200);
        face.setPixel(x - 1, y, Color.WHITE);
        face.setPixel(x + 1, y, Color.BLACK);
        float gain=fill.measureGain(face);
        assertTrue(gain>0);
        assertTrue(fill.fillShadows(face,gain));
        int lifted = face.getPixel(x, y);
        assertTrue(Color.red(lifted) > 100 && Color.red(lifted) <= 126);
        assertEquals(65.0 / 100, (double) Color.green(lifted) / Color.red(lifted), .012);
        assertEquals(46.0 / 100, (double) Color.blue(lifted) / Color.red(lifted), .012);
        assertEquals(Color.WHITE, face.getPixel(x - 1, y));
        assertEquals(Color.BLACK, face.getPixel(x + 1, y));
        assertEquals(Color.rgb(230,230,230),face.getPixel(x - 50, y));
        face.eraseColor(Color.rgb(180,155,144));
        assertEquals(0,fill.measureGain(face),0);
        assertNull(Portrait.fillRegion(new Guide.Pose(joints,true),light,14,0,false,1));
    }
    @Test public void cheekMeterIgnoresTheSkyAndAnEvenStudioBackground(){
        int w=400,h=300;int[] rgb=new int[w*h];
        float[][] points=new float[17][3];
        points[0]=new float[]{.42f,.5f,.93f};
        points[1]=new float[]{.35f,.45f,.94f};points[2]=new float[]{.35f,.55f,.94f};
        Guide.Pose pose=new Guide.Pose(points,true);
        for(int background:new int[]{0xff252525,0xffeeeeee}){
            java.util.Arrays.fill(rgb,background);
            for(int y=109;y<148;y++)for(int x=170;x<232;x++)rgb[y*w+x]=0xff88664a;
            Guide.Light l=Vision.light(rgb,w,h,pose);
            assertEquals(Portrait.luminance(0xff88664a)/255f,l.face,.005f);
            assertEquals(0,l.backdropRisk,0);
        }
        for(int y=0;y<h;y++)for(int x=0;x<150;x++)rgb[y*w+x]=0xff292929;
        Guide.Light distraction=Vision.light(rgb,w,h,pose);
        assertTrue(distraction.backdropRisk>.9f);
        Guide.Advice ideal=new Guide.Advice();ideal.id=0;ideal.ready=true;
        Portrait.frameBackground(ideal,distraction,true);
        assertTrue(ideal.ready);assertTrue(ideal.framingPercent()>=90);
        Guide.Advice marginal=new Guide.Advice();marginal.id=0;marginal.ready=marginal.positionFits(.039f);
        Portrait.frameBackground(marginal,distraction,false);
        assertFalse(marginal.ready);assertEquals(MotionCoach.Move.SIDE_STEP,marginal.move);
        Guide.Advice silhouette=new Guide.Advice();silhouette.id=14;silhouette.ready=true;
        Portrait.frameBackground(silhouette,distraction,false);assertEquals(100,silhouette.framingPercent());
    }
    @Test public void fillHasASmoothEdgeAndBoundedStrength(){
        float[] gains=Portrait.gainByLuma(.20f);
        for(int l=0;l<256;l++)assertTrue(l*gains[l]<=12.001f);
        assertEquals(0,gains[0],0);assertEquals(0,gains[220],0);
        assertEquals(1,Portrait.feather(0),0);assertEquals(0,Portrait.feather(1),0);
        for(int i=1;i<=100;i++)
            assertTrue(Math.abs(Portrait.feather(i/100f)-Portrait.feather((i-1)/100f))<.021f);
    }

    @Test public void dimPortraitLiftNeedsSceneAndFaceDetailAndStaysInsideTheFace(){
        Portrait f=new Portrait(.5f,.5f,.22f,1,false);
        Bitmap image=Bitmap.createBitmap(160,160,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.rgb(32,29,26));
        int[] row=new int[160];
        for(int y=54;y<106;y++){
            image.getPixels(row,0,160,0,y,160,1);
            for(int x=54;x<106;x++){
                int l=42+(x-54);
                row[x]=Color.rgb(l+9,l,l-8);
            }
            image.setPixels(row,0,160,0,y,160,1);
        }
        assertEquals(0,f.measureGain(image,false),0);
        float gain=f.measureGain(image,true);
        assertTrue(gain>.055f&&gain<=.14f);
        int pupil=image.getPixel(80,80),back=image.getPixel(15,80);
        assertTrue(f.fillShadows(image,gain));
        assertTrue(Color.green(image.getPixel(80,80))>Color.green(pupil));
        assertEquals(back,image.getPixel(15,80));
        image.eraseColor(Color.rgb(74,63,54));
        assertEquals(0,f.measureGain(image,true),0);
        image.eraseColor(Color.rgb(10,8,7));
        assertEquals(0,f.measureGain(image,true),0);
        image.recycle();
    }

    @Test public void stillOnlyMeterNeedsLandmarksAndFitsEachFaceWithoutOverlap(){
        Bitmap input=Bitmap.createBitmap(300,200,Bitmap.Config.ARGB_8888);
        input.eraseColor(Color.rgb(68,63,57));
        android.graphics.RectF left=new android.graphics.RectF(40,50,146,145);
        android.graphics.RectF right=new android.graphics.RectF(118,52,205,141);
        android.graphics.PointF[] leftEye={new android.graphics.PointF(75,85)};
        android.graphics.PointF[] rightEye={new android.graphics.PointF(110,87)};
        android.graphics.PointF[] nose={new android.graphics.PointF(92,105)};
        NaturalFaceFinish.Features first=new NaturalFaceFinish.Features(left,null,leftEye,rightEye,nose,null,null,null,0,0,0);
        NaturalFaceFinish.Features second=new NaturalFaceFinish.Features(right,null,null,null,null,null,
                new android.graphics.PointF(139,103),new android.graphics.PointF(184,105),0,0,0);
        NaturalFaceFinish.Features unconfirmed=new NaturalFaceFinish.Features(new android.graphics.RectF(205,50,290,140),
                null,null,null,null,null,null,null,0,0,0);
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(300,200,java.util.Arrays.asList(first,second,unconfirmed));
        Portrait[] fills=Portrait.stillFills(plan,input);
        assertEquals(2,fills.length);
        assertEquals(left.centerX()/300f,fills[0].x,.0001f);
        assertEquals(right.centerY()/200f,fills[1].y,.0001f);
        assertTrue(fills[0].radius+fills[1].radius<=fills[1].x-fills[0].x+.0001f);
        input.recycle();
    }

    @Test public void groupFillUsesEachFaceAndLeavesTheAlreadyLitFaceAlone() {
        GroupSelfie.Face shadow = new GroupSelfie.Face(new android.graphics.RectF(.15f,.27f,.39f,.57f),.96f);
        GroupSelfie.Face sun = new GroupSelfie.Face(new android.graphics.RectF(.57f,.27f,.81f,.57f),.96f);
        shadow.light=.3f;
        sun.light=.64f;
        GroupSelfie.Frame group = new GroupSelfie.Frame(java.util.Arrays.asList(shadow,sun), java.util.Collections.emptyList());
        Portrait[] fills = Portrait.groupFill(group,new Guide.Light(),false,1);
        assertEquals(2,fills.length);
        Bitmap shot = Bitmap.createBitmap(200,200,Bitmap.Config.ARGB_8888);
        shot.eraseColor(Color.rgb(209,212,217));
        Canvas scene = new Canvas(shot);
        Paint paint = new Paint();
        int shadedSkin=Color.rgb(86,59,42), brightSkin=Color.rgb(200,175,155);
        paint.setColor(shadedSkin);scene.drawRect(30,54,78,114,paint);
        paint.setColor(brightSkin);scene.drawRect(114,54,162,114,paint);
        float low=fills[0].measureGain(shot), high=fills[1].measureGain(shot);
        assertTrue(low>.1f);assertEquals(0f,high,0);
        assertTrue(fills[0].fillShadows(shot,low));
        assertFalse(fills[1].fillShadows(shot,high));
        assertTrue(Color.red(shot.getPixel(54,84))>Color.red(shadedSkin));
        assertEquals(brightSkin,shot.getPixel(138,84));
    }


    @Test public void sideWindowLightsTheFaceWhileKeepingTextureAndWindowIntact(){
        Portrait face=new Portrait(.50f,.50f,.20f,1,false);
        Bitmap image=Bitmap.createBitmap(180,180,Bitmap.Config.ARGB_8888);
        try {
            for(int y=0;y<180;y++) for(int x=0;x<180;x++){
                int v=x<21?228:86;
                if (x>=54 && x<126 && y>=55 && y<125) v=45+(x-54)+(x%2)*5;
                image.setPixel(x,y,Color.rgb(v+6,v,v-5));
            }
            int center=image.getPixel(90,90),neighbor=image.getPixel(91,90),window=image.getPixel(12,90);
            float gain=face.measureGain(image,true);
            assertTrue("side-window gain "+gain,gain>.20f);
            assertTrue(face.fillShadows(image,gain));
            int lift=Color.green(image.getPixel(90,90))-Color.green(center);
            assertTrue("measured face lift "+lift,lift>=14 && lift<=21);
            int originalDetail=Color.green(neighbor)-Color.green(center);
            assertEquals(originalDetail,Color.green(image.getPixel(91,90))-Color.green(image.getPixel(90,90)),2);
            assertEquals(window,image.getPixel(12,90));
        } finally {image.recycle();}
    }
}
