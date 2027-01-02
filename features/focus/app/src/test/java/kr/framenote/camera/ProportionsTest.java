package kr.framenote.camera;

import android.graphics.*;
import java.util.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ProportionsTest {
    static Guide.Pose pose() {
        float[][] points = new float[17][3];
        for (int i=0;i<17;i++) points[i] = new float[]{.17f,.5f,.9f};
        for (int side=0;side<2;side++) {
            float x = .45f+side*.10f;
            points[5+side] = new float[]{.27f,x,.9f};
            points[11+side] = new float[]{.52f,x,.9f};
            points[13+side] = new float[]{.70f,x,.9f};
            points[15+side] = new float[]{.9f,x,.9f};
        }
        return new Guide.Pose(points);
    }
    static Bitmap matte() {
        Bitmap b=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        Paint pen=new Paint(); pen.setColor(Color.WHITE);
        new Canvas(b).drawRect(49,11,80,119,pen);
        return b;
    }
    static List<GroupSelfie.Face> faces() {
        return Collections.singletonList(new GroupSelfie.Face(new RectF(.45f,.11f,.55f,.23f),.98f));
    }
    @Test public void partialTorsoRejectsWrongFaceAndJoinedCouple(){
        Guide.Pose p=pose();
        Bitmap mask=matte();
        try{
            List<GroupSelfie.Face> pair=Arrays.asList(faces().get(0),
                    new GroupSelfie.Face(new RectF(.70f,.11f,.80f,.23f),.98f));
            p.p[9]=new float[]{.08f,.63f,.95f};
            assertNull(Proportions.partialTorsoPlan(mask,p,pair,mask,Proportions.BALANCED));
            assertNotNull(Proportions.partialTorsoPlan(mask,p,faces(),mask,Proportions.BALANCED));
            p.p[0][1]=.75f;
            assertNull(Proportions.partialTorsoPlan(mask,p,faces(),mask,Proportions.BALANCED));
        }finally{mask.recycle();}
    }

    @Test public void crossingElbowStaysFixedWhenWristIsHidden(){
        Guide.Pose p=pose();
        Bitmap mask=matte();
        try{
            p.p[7]=new float[]{.40f,.53f,.95f};
            p.p[9][2]=0;
            Proportions plan=Proportions.plan(mask,p,faces(),mask);
            assertNotNull(plan);
            float[] delta=new float[2];
            plan.displacement(.53f,.40f,delta);
            assertTrue(Math.abs(delta[0])>0);
            plan.protectForearms(p,1);
            plan.displacement(.53f,.40f,delta);
            assertEquals(0,delta[0],0);
            assertEquals(0,delta[1],0);
        }finally{mask.recycle();}
    }

    @Test public void smallUniformHeadAndLongerHipToFootWithFixedSoles(){
        Bitmap m=matte(); Bitmap image=Bitmap.createBitmap(600,900,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.GRAY);
        Proportions plan=Proportions.plan(image,pose(),faces(),m); assertNotNull(plan);
        float[] d=new float[2];
        plan.displacement(.525f,.17f,d);assertEquals(-.025f*.010f,d[0],.00001f);
        plan.displacement(.5f,.195f,d);assertEquals(-.025f*.010f,d[1],.00001f);
        plan.displacement(.50f,.52f,d);assertEquals(-.38f*.009f,d[1],.00001f);
        plan.displacement(.50f,.90f,d);assertEquals(0,d[1],.00001f);
        plan.displacement(.15f,.52f,d);assertEquals(0,d[1],.00001f);
        Paint pen=new Paint();pen.setColor(Color.RED);new Canvas(image).drawRect(267,456,335,470,pen);
        assertTrue(plan.apply(image));assertEquals(Color.RED,image.getPixel(300,455));
        assertEquals(Color.GRAY,image.getPixel(300,468));assertEquals(Color.GRAY,image.getPixel(30,450));
        image.recycle();m.recycle();
    }
    @Test public void abruptHipOcclusionInSavedAutoPlanPreservesDistantTorsoAndThighEdits() throws Exception {
        int w=600,h=900,grid=128;
        Bitmap mask=matte(), base=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        base.eraseColor(Color.GRAY);
        Proportions whole=Proportions.plan(base,pose(),faces(),mask);
        assertNotNull(whole);
        whole.style(Proportions.CURVE,1);
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        whole.write(new java.io.DataOutputStream(bytes));
        byte[] saved=bytes.toByteArray();
        // A small obstacle masking the hip. All other saved matte and pose samples are identical.
        int start=saved.length-grid*grid;
        for (int y=64; y<=65; y++) for(int x=59; x<=68; x++) saved[start+y*grid+x]=0;
        Proportions occluded=new Proportions(new java.io.DataInputStream(new java.io.ByteArrayInputStream(saved)),true);
        int[] rgb=new int[w*h];
        for (int y=0; y<h; y++) for (int x=0; x<w; x++)
            rgb[y*w+x]=0xff000000|0x010101*(65+(y%9)*18);
        base.setPixels(rgb,0,w,0,0,w,h);
        Bitmap regular=base.copy(Bitmap.Config.ARGB_8888,true), guarded=base.copy(Bitmap.Config.ARGB_8888,true);
        assertTrue(whole.apply(regular)); assertTrue(occluded.apply(guarded));
        int changed=0;
        for (int startY : new int[]{320,520}) for (int y=startY; y<startY+20; y++) for (int x=250; x<350; x++) {
            assertEquals(regular.getPixel(x,y),guarded.getPixel(x,y));
            if (regular.getPixel(x,y)!=base.getPixel(x,y)) changed++;
        }
        assertTrue(changed>3900);
        assertEquals(base.getPixel(20,450),guarded.getPixel(20,450));
        mask.recycle(); base.recycle(); regular.recycle(); guarded.recycle();
    }

    @Test public void rejectGroupsCroppedFeetAndSeparatedSilhouettes() {
        Bitmap m=matte(), image=Bitmap.createBitmap(256,384,Bitmap.Config.ARGB_8888);
        Guide.Pose p=pose();
        assertNull(Proportions.plan(image,p,Arrays.asList(faces().get(0),faces().get(0)),m));
        assertNull(Proportions.plan(image,p,Collections.emptyList(),m));
        p.p[15][2]=.1f;assertNull(Proportions.plan(image,p,faces(),m));
        Paint pen=new Paint();pen.setColor(Color.WHITE);
        new Canvas(m).drawRect(6,20,25,93,pen);
        assertNull(Proportions.plan(image,pose(),faces(),m));m.recycle();image.recycle();
    }

    private static Guide.Pose seated(){
        float[][] pt=pose().p;
        pt[13]=new float[]{.56f,.63f,.96f};pt[14]=new float[]{.57f,.72f,.96f};
        pt[15]=new float[]{.79f,.66f,.96f};pt[16]=new float[]{.77f,.75f,.96f};
        return new Guide.Pose(pt);
    }
    private static Guide.Pose turn(Guide.Pose p,boolean headLeft){
        float[][] pts=new float[17][3];
        for(int i=0;i<pts.length;i++){
            float y=p.p[i][0],x=p.p[i][1];
            pts[i]=new float[]{headLeft?1-x:x,headLeft?y:1-y,p.p[i][2]};
        }
        return new Guide.Pose(pts);
    }
    private static List<GroupSelfie.Face> faceAt(Guide.Pose p){
        float x=p.p[0][1],y=p.p[0][0];
        return Collections.singletonList(new GroupSelfie.Face(new RectF(x-.065f,y-.065f,x+.065f,y+.065f),.99f));
    }
    private static Bitmap silhouette(Guide.Pose p){
        Bitmap b=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(b);Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
        ink.setColor(Color.WHITE);ink.setStrokeCap(Paint.Cap.ROUND);
        float[] nose=p.p[0];c.drawCircle(nose[1]*128,nose[0]*128,11,ink);
        for(int side=0;side<2;side++){
            int prev=0;
            for(int next:new int[]{5+side,11+side,13+side,15+side}){
                ink.setStrokeWidth(next<=12?21:11);
                c.drawLine(p.p[prev][1]*128,p.p[prev][0]*128,p.p[next][1]*128,p.p[next][0]*128,ink);
                prev=next;
            }
        }
        return b;
    }
    private static void assertPinnedPixels(Bitmap before,Bitmap after,float x,float y){
        int px=Math.round(x*before.getWidth()),py=Math.round(y*before.getHeight());
        for(int dy=-5;dy<=5;dy++)for(int dx=-5;dx<=5;dx++)
            assertEquals("joint "+x+","+y+" pixel "+dx+","+dy,before.getPixel(px+dx,py+dy),after.getPixel(px+dx,py+dy));
    }
    private static Proportions checkProtectedJoints(Guide.Pose p, boolean checkRender){
        return checkProtectedJoints(p,checkRender,1600,1600);
    }
    private static Proportions checkProtectedJoints(Guide.Pose p,boolean checkRender,int width,int height){
        Bitmap photo=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888),m=silhouette(p);
        photo.eraseColor(Color.DKGRAY);
        Proportions edit=Proportions.plan(photo,p,faceAt(p),m);m.recycle();assertNotNull(edit);
        Bitmap out=null;
        try{
            if(checkRender){
                int[] line=new int[width];
                for(int y=0;y<height;y++){
                    for(int x=0;x<width;x++)line[x]=Color.rgb((x*9+y)%256,(x+y*7)%256,(x*11+y*13)%256);
                    photo.setPixels(line,0,width,0,y,width,1);
                }
                out=photo.copy(Bitmap.Config.ARGB_8888,true);
                assertTrue("expected a visible correction elsewhere",edit.apply(out));
            }
            for(int side=0;side<2;side++){
                float[] knee=p.p[13+side],ankle=p.p[15+side];
                float[][] points={{knee[1],knee[0]},{(knee[1]+ankle[1])/2,(knee[0]+ankle[0])/2},
                        {ankle[1],ankle[0]},{ankle[1]+.045f,ankle[0]+.012f},{ankle[1]-.035f,ankle[0]-.015f}};
                for(float[] point:points){
                    for(float dx:new float[]{-.008f,0,.008f}){
                        float[] delta=new float[2];edit.displacement(point[0]+dx,point[1],delta);
                        assertArrayEquals(new float[2],delta,0f);
                    }
                    if(out!=null)assertPinnedPixels(photo,out,point[0],point[1]);
                }
            }
            return edit;
        }finally{photo.recycle();if(out!=null)out.recycle();}
    }
    @Test public void unevenAndCrossedAnklesRemainFixedAfterActualMeshRendering(){
        Guide.Pose original=pose();float[][] pts=original.p;
        pts[15]=new float[]{.82f,.55f,.94f};pts[16]=new float[]{.91f,.43f,.94f};
        checkProtectedJoints(new Guide.Pose(pts),true);
    }
    @Test public void seatedBentKneesAndFeetRetainTheirPixels(){
        Proportions plan=checkProtectedJoints(seated(),true);
        float[] shift=new float[2];plan.displacement(.53f,.39f,shift);
        assertTrue("waist moves toward torso",shift[0]<0);assertEquals(0,shift[1],.000001);
    }
    @Test public void recliningOnEitherSideFollowsTheTorsoAndLeavesTheLegsAlone(){
        for(boolean left:new boolean[]{true,false}){
            Guide.Pose p=turn(seated(),left);
            assertEquals(left?90:-90,Proportions.detectorTurn(p,1));
            Proportions plan=checkProtectedJoints(p,true);
            float[] shift=new float[2];
            plan.displacement(left?.39f:.61f,left?.47f:.53f,shift);
            assertEquals(0,shift[0],.000001);assertTrue(left?shift[1]>0:shift[1]<0);
        }
    }
    @Test public void landscapeAndPortraitFramesKeepFootDetailsAtNativeCoordinates(){
        checkProtectedJoints(seated(),true,1080,1920);
        checkProtectedJoints(turn(seated(),true),true,1920,1080);
    }
    @Test public void sidewaysDetectionRestoresLeftAndRightLegsAndFaceToPhotoCoordinates(){
        Guide.Pose upright=seated();
        for(boolean left:new boolean[]{true,false}){
            Guide.Pose actual=turn(upright,left);
            int rotation=Proportions.detectorTurn(actual,1.3f);
            Guide.Pose restored=Vision.restorePose(upright,rotation);
            for(int i=0;i<17;i++)assertArrayEquals(actual.p[i],restored.p[i],.000001f);
            RectF expected=faceAt(actual).get(0).bounds;
            RectF b=Vision.restoreFace(faceAt(upright).get(0).bounds,rotation);
            assertArrayEquals(new float[]{expected.left,expected.top,expected.right,expected.bottom},
                    new float[]{b.left,b.top,b.right,b.bottom},.000001f);
        }
    }
    @Test public void conservativeTorsoRetouchPinsTheSilhouetteHandsAndLegsAndSurvivesReopening()throws Exception{
        float[][] points=pose().p;
        points[5][1]=.42f;points[6][1]=.58f;
        points[7]=new float[]{.36f,.36f,.92f};points[9]=new float[]{.53f,.35f,.93f};
        points[8]=new float[]{.37f,.66f,.91f};points[10]=new float[]{.53f,.68f,.93f};
        Guide.Pose pose=new Guide.Pose(points);
        Bitmap mask=matte(),image=Bitmap.createBitmap(1200,1800,Bitmap.Config.ARGB_8888);
        try{
            Proportions guarded=Proportions.torsoInteriorPlan(image,pose,faces(),mask);
            assertNotNull(guarded);
            float[] delta=new float[2];
            guarded.displacement(.52f,.39f,delta);assertTrue(Math.abs(delta[0])>.00005f);
            assertTrue(guarded.apply(image));
            for(float[] xy:new float[][]{{.35f,.53f},{.68f,.53f},{.50f,.70f},{.55f,.9f},{.395f,.37f},{.2f,.4f}}){
                guarded.displacement(xy[0],xy[1],delta);assertEquals(0,delta[0],.0000001);assertEquals(0,delta[1],.0000001);
            }
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
            guarded.write(new java.io.DataOutputStream(bytes));
            Proportions read=new Proportions(new java.io.DataInputStream(new java.io.ByteArrayInputStream(bytes.toByteArray())),true);
            guarded.displacement(.52f,.39f,delta);float[] reopened=new float[2];read.displacement(.52f,.39f,reopened);
            assertArrayEquals(delta,reopened,0);
            Paint line=new Paint();line.setColor(Color.WHITE);
            new Canvas(image).drawRect(0,880,1200,920,line);
            Proportions withRail=Proportions.torsoInteriorPlan(image,pose,faces(),mask);
            assertNotNull(withRail);
            for(int x=400;x<800;x+=4){
                withRail.displacement(x/1200f,.50f,delta);
                assertEquals(0,delta[0],.0000001);assertEquals(0,delta[1],.0000001);
            }
            image.eraseColor(Color.GRAY);
            pose.p[16][2]=.19f;
            assertNull(Proportions.torsoInteriorPlan(image,pose,faces(),mask));
        }finally{mask.recycle();image.recycle();}
    }
    @Test public void sidewaysWithUncertainAnkleOrCroppedFootKeepsOriginalGeometry(){
        Guide.Pose p=turn(seated(),true);Bitmap m=silhouette(p),image=Bitmap.createBitmap(480,320,Bitmap.Config.ARGB_8888);
        p.p[16][2]=.37f;assertNull(Proportions.plan(image,p,faceAt(p),m));
        p.p[16][2]=.95f;p.p[16][1]=.995f;assertNull(Proportions.plan(image,p,faceAt(p),m));
        image.recycle();m.recycle();
    }
    @Test public void oldStandingAndNewReclinedRecipesCanBeReadBack()throws Exception{
        Guide.Pose p=turn(seated(),true);Proportions plan=checkProtectedJoints(p,false);
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        plan.write(new java.io.DataOutputStream(bytes));
        Proportions restored=new Proportions(new java.io.DataInputStream(new java.io.ByteArrayInputStream(bytes.toByteArray())),true);
        float[] before=new float[2],after=new float[2];
        for(float x:new float[]{.17f,.39f,.52f,.83f}){
            plan.displacement(x,.47f,before);restored.displacement(x,.47f,after);
            assertArrayEquals(before,after,0);
        }
        bytes.reset();java.io.DataOutputStream old=new java.io.DataOutputStream(bytes);
        for(float v:new float[]{.45f,.11f,.55f,.23f,.27f,.52f,.9f,.5f,.1f})old.writeFloat(v);
        byte[] mask=new byte[128*128];Arrays.fill(mask,(byte)255);old.write(mask);old.writeByte(79);
        java.io.DataInputStream input=new java.io.DataInputStream(new java.io.ByteArrayInputStream(bytes.toByteArray()));
        Proportions previous=new Proportions(input,false);
        previous.displacement(.5f,.52f,after);assertEquals(-.38f*.009f,after[1],.00001);
        assertEquals(79,input.readUnsignedByte());
    }
}
