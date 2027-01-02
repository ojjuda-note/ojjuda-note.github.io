package kr.framenote.camera;

import android.graphics.*;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PortraitCoordinatesTest {
    private static NaturalFaceFinish.PairReplay readPair(byte[] data)throws IOException{
        return NaturalFaceFinish.PairReplay.read(new DataInputStream(new ByteArrayInputStream(data)));
    }

    @Test public void privatePairCacheKeepsOnlyUsedFeaturesAndRejectsCorruption()throws IOException{
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(400,300);
        pair.faces[0]=new NaturalFaceFinish.Features(new RectF(60,75,180,215),null,
                new PointF[]{new PointF(95,120)},new PointF[]{new PointF(145,120)},
                new PointF[]{new PointF(120,145)},new PointF[]{new PointF(130,171)},
                new PointF(90,150),null,3,-2,5);
        pair.faces[1]=cheekPair(new RectF(170,75,290,215),true);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        for(int pass:new int[]{3,2}){
            pair.passes[0]=pass;
            bytes.reset();
            pair.write(new DataOutputStream(bytes));
            byte[] data=bytes.toByteArray();
            NaturalFaceFinish.PairReplay read=readPair(data);
            assertEquals(pair.faces[1].bounds,read.faces[1].bounds);
            assertFalse(read.faces[1].hasMeasurements());
            assertEquals(pair.faces[0].leftCheek,read.faces[0].leftCheek);
            assertEquals(pass==3?1:0,read.faces[0].leftEye.length);
            if(pass==3)assertEquals(pair.faces[0].lips[0],read.faces[0].lips[0]);
            assertThrows(IOException.class,()->readPair(Arrays.copyOf(data,data.length-1)));
            ByteBuffer.wrap(data).putFloat(9,Float.NaN);
            assertThrows(IOException.class,()->readPair(data));
        }
        pair.faces[0].leftCheek.x=350;
        bytes.reset();
        pair.write(new DataOutputStream(bytes));
        assertThrows(IOException.class,()->readPair(bytes.toByteArray()));
    }

    @Test public void halfPairReusesRefinedCheeksAndOnlyThePassesThatActuallyChanged(){
        int skin=0xffaa806b;
        Bitmap full=Bitmap.createBitmap(400,300,Bitmap.Config.ARGB_8888);
        Bitmap weak=Bitmap.createBitmap(400,300,Bitmap.Config.ARGB_8888);
        try{
            NaturalFaceFinish.Features a=cheekPair(new RectF(60,75,180,215),false);
            NaturalFaceFinish.Features b=cheekPair(new RectF(220,75,340,215),false);
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(400,300,Arrays.asList(a,b));
            for(boolean second:new boolean[]{true,false}){
                full.eraseColor(skin);
                weak.eraseColor(skin);
                assertTrue(plan.applyMeasured(full,new Matrix(),new Matrix(),
                        f->cheekPair(f.bounds,second||f==a)));
                assertNotNull(plan.pairReplay);
                plan.pairReplay.applyHalf(weak);
                for(int x:new int[]{100,260}){
                    int light=Color.red(full.getPixel(x,145))-Color.red(skin);
                    int half=Color.red(weak.getPixel(x,145))-Color.red(skin);
                    if(x==260&&!second){assertEquals(0,half);continue;}
                    assertTrue(half>0&&half<light);
                    assertEquals(light,2*half,1);
                }
                assertEquals(skin,weak.getPixel(200,145));
            }
            full.eraseColor(skin);
            assertFalse(plan.applyMeasured(full,new Matrix(),new Matrix(),null));
            assertNull(plan.pairReplay);
        }finally{full.recycle();weak.recycle();}
    }

    @Test public void enlargedCropCannotBorrowLandmarksFromAnAdjacentFace(){
        NaturalFaceFinish.Features a=cheekPair(new RectF(80,75,200,215),true);
        NaturalFaceFinish.Features b=cheekPair(new RectF(126,75,246,215),true);
        NaturalFaceFinish.Features middle=cheekPair(new RectF(103,75,223,215),true);
        NaturalFaceFinish.Features own=cheekPair(new RectF(81,75,201,215),true);
        NaturalFaceFinish.Features duplicate=cheekPair(new RectF(82,75,202,215),true);
        for(boolean reverse:new boolean[]{false,true}){
            java.util.List<NaturalFaceFinish.Features> group=reverse?Arrays.asList(b,a):Arrays.asList(a,b);
            assertNull(NaturalFaceFinish.detailMatch(a,group,Arrays.asList(b)));
            assertNull(NaturalFaceFinish.detailMatch(a,group,Arrays.asList(middle)));
            assertNull(NaturalFaceFinish.detailMatch(b,group,Arrays.asList(middle)));
            assertSame(own,NaturalFaceFinish.detailMatch(a,group,reverse?Arrays.asList(own,b):Arrays.asList(b,own)));
            assertNull(NaturalFaceFinish.detailMatch(a,group,reverse?Arrays.asList(own,duplicate):Arrays.asList(duplicate,own)));
        }
    }

    @Test public void everyDetailCropSeesOriginalPixelsEvenWhenTheNextScanIsInterrupted(){
        int skin=0xffaa806b;
        Bitmap image=Bitmap.createBitmap(400,300,Bitmap.Config.ARGB_8888);
        Bitmap before=Bitmap.createBitmap(400,300,Bitmap.Config.ARGB_8888);
        try{
            before.eraseColor(skin);
            NaturalFaceFinish.Features a=cheekPair(new RectF(80,75,200,215),true);
            NaturalFaceFinish.Features b=cheekPair(new RectF(172,75,292,215),true);
            for(boolean reverse:new boolean[]{false,true}){
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(400,300,reverse?Arrays.asList(b,a):Arrays.asList(a,b));
                image.eraseColor(skin);
                int[] scans={0};
                assertTrue(plan.applyMeasured(image,new Matrix(),new Matrix(),f->{
                    assertTrue("another face was already edited",image.sameAs(before));
                    scans[0]++;
                    return f;
                }));
                assertEquals(2,scans[0]);
                assertNotEquals(skin,image.getPixel(120,145));
                assertNotEquals(skin,image.getPixel(252,145));
                image.eraseColor(skin);
                try{
                    assertFalse(plan.applyMeasured(image,new Matrix(),new Matrix(),f->{
                        if(f==plan.faces.get(1))throw new InterruptedException();
                        return f;
                    }));
                    assertTrue(Thread.currentThread().isInterrupted());
                    assertTrue(image.sameAs(before));
                }finally{Thread.interrupted();}
            }
        }finally{image.recycle();before.recycle();}
    }

    @Test public void reframeCannotPaintOutsideTheRotatedFaceAtFullScale(){
        int w=1600,h=1200;
        int[] pixels=new int[w*h];
        for(int i=0;i<pixels.length;i++)pixels[i]=0xffaa806b+((i%w/4+i/w/4)%2)*0x0c0c0c;
        Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        SubjectStyle.Frame frame=new SubjectStyle.Frame(SubjectStyle.SEA);
        frame.horizon=.39f;
        RectF box=new RectF(80,75,200,215);
        PointF[] eye={new PointF(82,112),new PointF(198,112)};
        NaturalFaceFinish.Features close=new NaturalFaceFinish.Features(box,null,eye,null,null,null,
                new PointF(102,148),new PointF(178,148),0,0,0);
        RectF other=new RectF(220,75,340,215);
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(400,300,Arrays.asList(close,cheekPair(other,true)));
        try{
            for(float angle:new float[]{-3,3}){
                image.setPixels(pixels,0,w,0,0,w,h);
                frame.slopeDegrees=angle;
                Matrix m=frame.compositionMatrix(w,h),inverse=new Matrix();
                assertTrue(plan.applyInFrame(image,m));
                m.preScale(4,4);
                assertTrue(m.invert(inverse));
                int[] row=new int[w];
                float[] point=new float[2];
                int outside=0,left=0,right=0;
                for(int y=0;y<h;y++){
                    image.getPixels(row,0,w,0,y,w,1);
                    for(int x=0;x<w;x++)if(row[x]!=pixels[y*w+x]){
                        point[0]=x+.5f;point[1]=y+.5f;
                        inverse.mapPoints(point);
                        if(box.contains(point[0],point[1]))left++;
                        else if(other.contains(point[0],point[1]))right++;
                        else outside++;
                    }
                }
                assertTrue(left>0&&right>0);
                assertEquals(0,outside);
            }
        }finally{image.recycle();}
    }

    @Test public void framedGroupKeepsBothCheeksAndTheirSharedBoundary(){
        SubjectStyle.Frame frame=new SubjectStyle.Frame(SubjectStyle.SEA);
        frame.horizon=.39f;
        int skin=0xffaa806b;
        for(float angle:new float[]{-3,0,3}){
            frame.slopeDegrees=angle;
            Bitmap image=Bitmap.createBitmap(800,600,Bitmap.Config.ARGB_8888);
            try{
                image.eraseColor(skin);
                RectF left=new RectF(80,75,200,215),right=new RectF(172,75,292,215);
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(400,300,Arrays.asList(
                        cheekPair(left,true),cheekPair(right,true)));
                assertSame(frame,Photo.safeFraming(frame,plan,Photo.captureSubjects(false,2,plan,null),800,600));
                assertFalse(Photo.needsFaceRefresh(true,null,plan.faces.size()));
                assertTrue(plan.applyInFrame(image,frame.compositionMatrix(800,600)));
                Matrix transform=frame.compositionMatrix(800,600);
                transform.preScale(2,2);
                float[] xy={120,145,252,145,186,145,36,54};
                transform.mapPoints(xy);
                for(int i=0;i<xy.length;i+=2){
                    int actual=image.getPixel((int)xy[i],(int)xy[i+1]);
                    if(i<4)assertTrue(Portrait.luminance(actual)>Portrait.luminance(skin));
                    else assertEquals(skin,actual);
                }
                RectF shared=new RectF();
                transform.mapRect(shared,left);transform.mapRect(right);
                assertTrue(shared.intersect(right));
                for(int y=(int)Math.ceil(shared.top);y<(int)shared.bottom;y++)
                    for(int x=(int)Math.ceil(shared.left);x<(int)shared.right;x++)
                        assertEquals(skin,image.getPixel(x,y));
            }finally{image.recycle();}
        }
    }

    @Test public void automaticHorizonDoesNotCutAPartnerOrGuessAMissingBoundary(){
        SubjectStyle.Frame frame=new SubjectStyle.Frame(SubjectStyle.SEA);
        frame.horizon=.39f;frame.slopeDegrees=2.6f;
        RectF safe=new RectF(100,90,180,180),other=new RectF(220,90,300,180);
        NaturalFaceFinish.Plan pair=new NaturalFaceFinish.Plan(400,300,Arrays.asList(
                cheekPair(safe,true),cheekPair(other,true)));
        Photo.CaptureSubjects two=Photo.captureSubjects(false,2,pair,null);
        assertSame(frame,Photo.safeFraming(frame,pair,two,1600,1200));
        assertSame(frame,Photo.safeFraming(frame,null,Photo.captureSubjects(false,0,null,null),1600,1200));
        for(RectF edge:new RectF[]{new RectF(0,90,80,180),new RectF(320,90,400,180),
                new RectF(220,0,300,90),new RectF(220,210,300,300)}){
            RectF actual=new RectF(edge);
            frame.compositionMatrix(400,300).mapRect(actual);
            assertFalse(new RectF(0,0,400,300).contains(actual));
            NaturalFaceFinish.Plan clipped=new NaturalFaceFinish.Plan(400,300,Arrays.asList(
                    cheekPair(safe,true),cheekPair(edge,false)));
            assertNull(Photo.safeFraming(frame,clipped,two,1600,1200));
        }
        NaturalFaceFinish.Plan one=new NaturalFaceFinish.Plan(400,300,Arrays.asList(cheekPair(safe,true)));
        assertNull(Photo.safeFraming(frame,one,two,1600,1200));
        assertNull(Photo.safeFraming(frame,null,two,1600,1200));
        assertNull(Photo.safeFraming(frame,pair,Photo.captureSubjects(false,3,pair,null),1600,1200));
        assertSame(frame,Photo.safeFraming(frame,one,Photo.captureSubjects(false,1,one,null),1600,1200));
    }

    @Test public void liftedDetectorCopyMatchesCanvasIncludingLastStripAndAlpha(){
        int w=257,h=35;
        int[] colors=new int[w*h];
        for(int i=0;i<colors.length;i++)colors[i]=0xff000000|((i&255)<<16)|((i*7&255)<<8)|(i*23&255);
        Bitmap source=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Bitmap expected=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Bitmap actual=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            Paint paint=new Paint();
            paint.setColorFilter(new ColorMatrixColorFilter(new ColorMatrix(
                    new float[]{1.20f,0,0,0,18,0,1.20f,0,0,18,0,0,1.20f,0,18,0,0,0,1,0})));
            for(int last:new int[]{0xff926544,0x80a57539,0}){
                colors[colors.length-1]=last;
                source.setPixels(colors,0,w,0,0,w,h);
                expected.eraseColor(0);
                new Canvas(expected).drawBitmap(source,0,0,paint);
                NaturalFaceFinish.liftDetectionInput(source,actual);
                assertTrue(actual.sameAs(expected));
            }
        }finally{source.recycle();expected.recycle();actual.recycle();}
    }

    @Test public void dimPairRecoversOnlyASeparateMeasuredPartnerWithoutRelightingThePhoto()throws Exception{
        Bitmap b=Bitmap.createBitmap(320,400,Bitmap.Config.ARGB_8888);
        try{
            int dark=0xff40362e;
            b.eraseColor(dark);
            NaturalFaceFinish.Features first=cheekPair(new RectF(20,30,120,170),true);
            NaturalFaceFinish.Features same=cheekPair(new RectF(23,30,123,170),true);
            NaturalFaceFinish.Features second=cheekPair(new RectF(200,30,300,170),true);
            for(boolean reversed:new boolean[]{false,true}){
                java.util.List<NaturalFaceFinish.Features> faces=new java.util.ArrayList<>();
                faces.add(first);
                Bitmap[] seen={null};
                NaturalFaceFinish.retryDim(b,faces,2,lifted->{
                    assertNull(seen[0]);seen[0]=lifted;
                    assertTrue(Color.red(lifted.getPixel(10,10))>Color.red(dark));
                    return reversed?Arrays.asList(second,same):Arrays.asList(same,second);
                });
                assertTrue(seen[0].isRecycled());
                assertEquals(dark,b.getPixel(10,10));
                assertEquals(Arrays.asList(first,second),faces);
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(320,400,faces);
                Photo.CaptureSubjects group=Photo.captureSubjects(false,2,plan,null);
                Portrait[] lights=Photo.captureFills(plan,b,null,group);
                assertEquals(2,lights.length);
                assertEquals(70/320f,lights[0].x,.001f);
                assertEquals(250/320f,lights[1].x,.001f);
                NaturalFaceFinish.retryDim(b,faces,2,unused->{throw new AssertionError();});
            }
            java.util.List<NaturalFaceFinish.Features> one=new java.util.ArrayList<>();
            one.add(first);
            for(java.util.List<NaturalFaceFinish.Features> result:Arrays.asList(
                    Arrays.asList(same),Arrays.asList(second,second),Arrays.asList(same,first),
                    Arrays.asList(same,cheekPair(second.bounds,false)),
                    Arrays.asList(same,cheekPair(new RectF(121,30,221,170),true)),
                    Arrays.asList(same,second,first))){
                NaturalFaceFinish.retryDim(b,one,2,lifted->result);
                assertEquals(Arrays.asList(first),one);
            }
            NaturalFaceFinish.retryDim(b,one,2,lifted->{throw new OutOfMemoryError("injected");});
            assertSame(first,one.get(0));
            for(int n:new int[]{0,1,3})
                NaturalFaceFinish.retryDim(b,one,n,unused->{throw new AssertionError();});
            java.util.List<NaturalFaceFinish.Features> empty=new java.util.ArrayList<>();
            NaturalFaceFinish.retryDim(b,empty,0,lifted->Arrays.asList(first));
            assertEquals(one,empty);
            b.eraseColor(0xffe3dace);
            NaturalFaceFinish.retryDim(b,one,2,unused->{throw new AssertionError();});
        }finally{b.recycle();}
    }

    @Test public void captureKeepsUneditableFacesAsEvidenceWithoutAddingTargets(){
        java.util.List<NaturalFaceFinish.Features> accepted=new java.util.ArrayList<>();
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(320,400,accepted);
        plan.observeScan(2);
        assertFalse(plan.hasFaces());
        assertTrue(Photo.captureSubjects(false,0,plan,null).multiple());
        accepted.add(cheekPair(new RectF(20,20,120,180),true));
        plan.observeScan(1);
        plan.observeScan(2);
        Photo.CaptureSubjects pair=Photo.captureSubjects(false,0,plan,null);
        assertTrue(pair.multiple());
        assertFalse(pair.crowded());
        assertEquals(1,plan.faces.size());
        accepted.add(cheekPair(new RectF(200,20,300,180),true));
        plan.observeScan(3);
        plan.observeScan(2);
        Photo.CaptureSubjects crowd=Photo.captureSubjects(false,2,plan,null);
        assertTrue(crowd.crowded());
        assertEquals(0,Photo.captureFills(plan,null,null,crowd).length);
        assertNull(Photo.nativePairSource(plan,crowd,ColorSpace.get(ColorSpace.Named.SRGB),false,320*400,100,Long.MAX_VALUE));
        assertEquals(2,plan.faces.size());
    }

    @Test public void groupCountsSurviveWithoutAMatchingPresetOrFill(){
        Portrait[] oneLight={new Portrait(.3f,.5f,.18f,.8f,true)};
        NaturalFaceFinish.Plan pair=new NaturalFaceFinish.Plan(320,400,Arrays.asList(
                cheekPair(new RectF(20,20,120,180),true),cheekPair(new RectF(200,20,300,180),true)));
        Photo.CaptureSubjects group=Photo.captureSubjects(false,3,pair,oneLight);
        assertTrue(group.crowded());
        assertNull(Photo.nativePairSource(pair,group,ColorSpace.get(ColorSpace.Named.SRGB),false,320*400,100,Long.MAX_VALUE));
        assertEquals(0,Photo.captureFills(pair,null,oneLight,group).length);
        Photo.CaptureSubjects two=Photo.captureSubjects(false,2,null,null);
        assertTrue(two.multiple());
        assertFalse(two.crowded());
        assertFalse(Photo.captureSubjects(false,0,null,oneLight).multiple());
    }

    @Test public void originalDraftReopensWithCameraRotationAndSelfieMirror()throws Exception{
        Bitmap raw=markers();
        try{
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            assertTrue(raw.compress(Bitmap.CompressFormat.JPEG,98,out));
            for(boolean mirror:new boolean[]{false,true}){
                for(int tag=1;tag<=8;tag++)
                    verifyOriginal(withExif(raw,tag),90,mirror,Photo.rotationDegrees(tag),Photo.isReflected(tag)^mirror,false);
                for(int rotation:new int[]{90,270})
                    verifyOriginal(out.toByteArray(),rotation,mirror,rotation,mirror,false);
            }
        }finally{raw.recycle();}
    }

    @Test public void damagedDirectoryRetainsCameraBytesAndMatchesReopenedDraft()throws Exception{
        Bitmap raw=markers();
        try{
            byte[] jpeg=withExif(raw,6);
            jpeg[16]=127; // IFD offset outside the APP1 segment. Cannot insert orientation.
            assertNull(new JpegSource(jpeg).oriented(7));
            for(int rotation:new int[]{0,90,270})for(boolean mirror:new boolean[]{true,false})
                verifyOriginal(jpeg,rotation,mirror,rotation,mirror,true);
        }finally{raw.recycle();}
    }

    private static void verifyOriginal(byte[] jpeg,int rotation,boolean mirror,int degrees,boolean reflected,
                                       boolean unchanged)throws Exception{
        byte[] before=jpeg.clone();
        Photo.CameraJpeg camera=new Photo.CameraJpeg(jpeg,rotation,mirror);
        assertEquals(degrees,camera.degrees);
        assertEquals(reflected,camera.reflect);
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        EditDraft draft=EditDraft.create(context);
        Bitmap sensor=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        Bitmap original=Photo.reviewBitmap(sensor,camera.degrees,camera.reflect);
        try{
            Photo.Saved saved=Photo.saveOriginal(context,draft,camera,original);
            assertFalse(saved.proportions);
            assertNull(saved.originalReview);
            assertEquals(draft.uri(),saved.uri);
            byte[] stored=java.nio.file.Files.readAllBytes(EditDraft.from(context,saved.uri).source().toPath());
            assertArrayEquals(before,jpeg);
            assertArrayEquals(unchanged||!camera.rewrite?before:new JpegSource(before).oriented(camera.direction),stored);
            Bitmap gallery=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(draft.finished),1280);
            try{
                assertEquals(saved.review.getWidth(),gallery.getWidth());
                assertEquals(saved.review.getHeight(),gallery.getHeight());
                for(boolean red:new boolean[]{true,false}){
                    assertEquals(box(saved.review,red),box(gallery,red));
                    assertEquals(box(unchanged?sensor:original,red),box(gallery,red));
                }
            }finally{gallery.recycle();saved.thumb.recycle();saved.review.recycle();}
        }finally{sensor.recycle();if(!original.isRecycled())original.recycle();draft.discard();}
    }

    @Test public void previewRoundsEachChannelOnceWithoutCarryOrLosingLastColumns(){
        // 2560x70 becomes 35x1280 after rotation, including a final 3-column block.
        int w=2560,h=70;
        int[] data=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int r=(x+y)%256,g=y<2?255:(x*17+y*23)%256,b=(x*91+y*7)%256;
            data[y*w+x]=Color.rgb(r,g,b);
        }
        Bitmap sensor=Bitmap.createBitmap(data,w,h,Bitmap.Config.ARGB_8888);
        sensor.setHasAlpha(false);
        Bitmap result=Photo.reviewBitmap(sensor,90,false);
        try{
            assertEquals(35,result.getWidth());
            assertEquals(1280,result.getHeight());
            int[] pixels=new int[35*1280];
            result.getPixels(pixels,0,35,0,0,35,1280);
            for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2){
                int i=y*w+x,expected=0xff000000;
                for(int shift=0;shift<=16;shift+=8){
                    int sum=((data[i]>>>shift)&255)+((data[i+1]>>>shift)&255)
                            +((data[i+w]>>>shift)&255)+((data[i+w+1]>>>shift)&255);
                    expected|=((sum+2)/4)<<shift;
                }
                assertEquals(expected,pixels[x/2*35+34-y/2]);
            }
        }finally{result.recycle();sensor.recycle();}
    }


    private static NaturalFaceFinish.Features cheekPair(RectF b,boolean measured){
        return new NaturalFaceFinish.Features(b,null,null,null,null,null,
                measured?new PointF(b.centerX()-20,b.centerY()):null,
                measured?new PointF(b.centerX()+20,b.centerY()):null,0,0,0);
    }

    @Test public void downsizedSensorPreviewMatchesUprightInAllExifOrientations(){
        int w=1243,h=2019;
        Bitmap upright=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        upright.setHasAlpha(false);
        int[] row=new int[w];
        for(int y=0;y<h;y++){
            for(int x=0;x<w;x++)row[x]=0xff000000|(x%256)<<16|(y%256)<<8|(((y/15+x/31)&1)*255);
            upright.setPixels(row,0,w,0,y,w,1);
        }
        Bitmap reference=Photo.reviewBitmap(upright,0,false);
        try{
            assertEquals(1280,reference.getHeight());
            int width=reference.getWidth(),height=reference.getHeight();
            int[] expected=new int[width*height],actual=new int[expected.length];
            reference.getPixels(expected,0,width,0,0,width,height);
            assertNotEquals(expected[0],expected[width*height-1]);
            for(int tag=2;tag<=8;tag++){
                int d=Photo.rotationDegrees(tag);
                boolean reflect=Photo.isReflected(tag);
                Matrix forward=new Matrix(),inverse=new Matrix();
                forward.setRotate(d);
                forward.postTranslate(d==90||d==180?w:0,d==180||d==270?h:0);
                if(reflect)forward.postScale(-1,1,w*.5f,h*.5f);
                assertTrue(forward.invert(inverse));
                Bitmap sensor=Bitmap.createBitmap(tag>=5?h:w,tag>=5?w:h,Bitmap.Config.ARGB_8888);
                sensor.setHasAlpha(false);
                Canvas canvas=new Canvas(sensor);
                canvas.concat(inverse);
                canvas.drawBitmap(upright,0,0,null);
                Bitmap preview=Photo.reviewBitmap(sensor,d,reflect);
                try{
                    preview.getPixels(actual,0,width,0,0,width,height);
                    assertArrayEquals("EXIF "+tag,expected,actual);
                }finally{preview.recycle();sensor.recycle();}
            }
        }finally{reference.recycle();upright.recycle();}
    }

    @Test public void highResolutionPairNeedsTwoConfirmedFacesAndSpareMemory(){
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(960,1280,Arrays.asList(
                cheekPair(new RectF(96,128,288,384),true),cheekPair(new RectF(624,128,816,384),true)));
        Photo.CaptureSubjects group=new Photo.CaptureSubjects(false,2,0);
        ColorSpace srgb=ColorSpace.get(ColorSpace.Named.SRGB);
        long pixels=24_000_000L;
        int bytes=8_000_000;
        long reserve=12*pixels+3L*bytes+32L*1024*1024;
        RectF[] faces=Photo.nativePairSource(plan,group,srgb,false,pixels,bytes,reserve+1);
        assertNotNull(faces);
        assertEquals(.1f,faces[0].left,.0001f);
        assertEquals(.85f,faces[1].right,.0001f);
        assertNull(Photo.nativePairSource(plan,group,srgb,false,pixels,bytes,reserve));
        assertNull(Photo.nativePairSource(plan,group,srgb,true,pixels,bytes,Long.MAX_VALUE));
        assertNull(Photo.nativePairSource(plan,group,ColorSpace.get(ColorSpace.Named.DISPLAY_P3),false,pixels,bytes,Long.MAX_VALUE));
        assertNull(Photo.nativePairSource(null,group,srgb,false,pixels,bytes,Long.MAX_VALUE));
        group.observe(3);
        assertNull(Photo.nativePairSource(plan,group,srgb,false,pixels,bytes,Long.MAX_VALUE));
    }

    @Test public void cropReplaySeparatesLightInFullImageCoordinates(){
        Bitmap b=Bitmap.createBitmap(120,240,Bitmap.Config.ARGB_8888);
        int dark=0xff685540;
        try{
            RectF crop=new RectF(.25f,.125f,.75f,.875f);
            for(boolean vertical:new boolean[]{false,true}){
                Portrait first=new Portrait(vertical?.5f:.4f,vertical?.4f:.5f,.24f,.75f,false);
                Portrait second=new Portrait(vertical?.5f:.6f,vertical?.6f:.5f,.24f,.75f,false);
                for(boolean reverse:new boolean[]{false,true}){
                    Portrait[] pair=reverse?new Portrait[]{second,first}:new Portrait[]{first,second};
                    b.eraseColor(dark);
                    CaptureFinish.applyFaces(b,crop,pair,new float[]{.2f,.2f});
                    assertEquals(dark,b.getPixel(60,120));
                    assertNotEquals(dark,b.getPixel(vertical?60:36,vertical?88:120));
                    assertNotEquals(dark,b.getPixel(vertical?60:84,vertical?152:120));
                    assertSame(first,pair[reverse?1:0]);
                }
            }
            Portrait single=new Portrait(.5f,.5f,.1f,.75f,false);
            b.eraseColor(dark);
            CaptureFinish.applyFaces(b,crop,new Portrait[]{single,single},new float[]{.2f,.2f});
            assertEquals(dark,b.getPixel(60,120));
        }finally{b.recycle();}
    }

    @Test public void reopenedHalfLightDoesNotStackBetweenSubjects()throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        Bitmap upright=Bitmap.createBitmap(240,320,Bitmap.Config.ARGB_8888);
        int base=0xff594637;
        upright.eraseColor(base);
        try{
            for(int tag=1;tag<=8;tag++)for(boolean geometry:new boolean[]{false,true}){
                boolean vertical=tag%2==0;
                android.net.Uri uri=android.net.Uri.parse("content://review/"+tag+"/"+geometry);
                Portrait[] faces={new Portrait(vertical?.5f:.4f,vertical?.4f:.5f,.24f,1,false),
                        new Portrait(vertical?.5f:.6f,vertical?.6f:.5f,.24f,1,false)};
                Bitmap raw=Bitmap.createBitmap(tag>=5?320:240,tag>=5?240:320,Bitmap.Config.ARGB_8888);
                raw.eraseColor(base);
                byte[] jpeg=withExif(raw,tag);
                raw.recycle();
                ReviewEdits.remember(context,uri,jpeg,tag,false,null,null,faces,
                        new float[]{.2f,.2f},geometry?new ReviewGeometry(null,null,null):null);
                ReviewEdits saved=ReviewEdits.find(context,uri);
                assertNotNull(saved);
                Bitmap result=saved.previewHalf(upright);
                try{
                    assertEquals(base,result.getPixel(120,160));
                    assertNotEquals(base,result.getPixel(vertical?120:96,vertical?128:160));
                    assertNotEquals(base,result.getPixel(vertical?120:144,vertical?192:160));
                    assertEquals(base,upright.getPixel(120,160));
                }finally{result.recycle();}
                Bitmap source=saved.preview();
                NativePhoto.Edited nativeCopy=saved.halfCopy(jpeg,new JpegSource(jpeg));
                assertNotNull(nativeCopy);
                try{
                    assertEquals(source.getPixel(120,160),nativeCopy.review.getPixel(120,160));
                    assertNotEquals(source.getPixel(vertical?120:96,vertical?128:160),
                            nativeCopy.review.getPixel(vertical?120:96,vertical?128:160));
                }finally{source.recycle();nativeCopy.review.recycle();}
            }
        }finally{upright.recycle();}
    }

    @Test public void incompleteGroupCannotLightAnOldFaceOrFallBackToSolo(){
        Bitmap b=Bitmap.createBitmap(320,400,Bitmap.Config.ARGB_8888);
        try{
            int dark=0xff504536;
            b.eraseColor(0xffeeeeee);
            Paint paint=new Paint();paint.setColor(dark);
            new Canvas(b).drawRect(180,30,300,210,paint);
            Portrait old=new Portrait(.75f,.3f,.18f,.8f,true);
            assertTrue(old.measureGain(b,true)>=.055f);
            NaturalFaceFinish.Plan one=new NaturalFaceFinish.Plan(320,400,
                    Arrays.asList(cheekPair(new RectF(20,30,140,210),true)));
            for(boolean missedAll:new boolean[]{true,false}){
                for(int lights:new int[]{1,2}){
                    Portrait[] preview=lights==2?new Portrait[]{old,old}:new Portrait[]{old};
                    Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(lights==1,missedAll?0:1,lights);
                    Portrait[] selected=Photo.captureFills(missedAll?null:one,b,preview,subjects);
                    for(Portrait light:selected)light.fillShadows(b,light.measureGain(b,true));
                    assertEquals(dark,b.getPixel(240,120));
                    assertEquals(0,selected.length);
                    subjects.observe(1);
                    assertTrue(subjects.multiple());
                }
            }
            assertSame(old,Photo.captureFills(null,b,new Portrait[]{old},new Photo.CaptureSubjects(false,0,1))[0]);
        }finally{b.recycle();}
    }

    @Test public void shutterUsesStillBoundariesEvenWithMeteredPreview(){
        Bitmap b=Bitmap.createBitmap(320,400,Bitmap.Config.ARGB_8888);
        try{
            int dark=0xff504536;
            b.eraseColor(0xffeeeeee);
            RectF first=new RectF(20,20,180,220),second=new RectF(140,20,300,220);
            Paint paint=new Paint();paint.setColor(dark);
            new Canvas(b).drawRect(20,20,300,220,paint);
            NaturalFaceFinish.Plan pair=new NaturalFaceFinish.Plan(320,400,Arrays.asList(
                    cheekPair(first,true),cheekPair(second,false)));
            Portrait stale=new Portrait(.5f,.3f,.23f,.8f,true);
            Portrait[] fills=Photo.captureFills(pair,b,new Portrait[]{stale},new Photo.CaptureSubjects(false,2,1));
            assertEquals(1,fills.length);
            float gain=fills[0].measureGain(b,true);
            assertTrue(gain>=.055f);
            fills[0].fillShadows(b,gain);
            assertEquals(dark,b.getPixel(160,120));
            assertNotEquals(dark,b.getPixel(100,120));
            assertTrue(fills[0].nightLights);
            NaturalFaceFinish.Plan single=new NaturalFaceFinish.Plan(320,400,Arrays.asList(cheekPair(first,true)));
            assertSame(stale,Photo.captureFills(single,b,new Portrait[]{stale},new Photo.CaptureSubjects(false,1,1))[0]);
            assertEquals(0,Photo.captureFills(single,b,new Portrait[]{stale,stale},new Photo.CaptureSubjects(false,1,2)).length);
            assertEquals(1,Photo.captureFills(single,b,null,new Photo.CaptureSubjects(false,1,0)).length);
        }finally{b.recycle();}
    }

    @Test public void shadowFillDoesNotCrossIntoAnotherDetectedFace(){
        for(boolean vertical:new boolean[]{false,true})for(boolean measured:new boolean[]{false,true}){
            RectF first=new RectF(20,20,180,220);
            RectF second=new RectF(first);
            second.offset(vertical?0:120,vertical?150:0);
            Bitmap b=Bitmap.createBitmap(320,400,Bitmap.Config.ARGB_8888);
            try{
                int original=0xff805c48;
                b.eraseColor(original);
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(320,400,Arrays.asList(
                        cheekPair(first,true),cheekPair(second,measured)));
                Portrait[] faces=Portrait.stillFills(plan,b);
                assertEquals(measured?2:1,faces.length);
                new ReviewGeometry(null,null,null).finish(b,faces,measured?
                        new float[]{.30f,.16f}:new float[]{.30f});
                assertNotEquals(original,b.getPixel(100,120));
                if(measured)assertNotEquals(original,b.getPixel((int)second.centerX(),(int)second.centerY()));
                for(int y=0;y<400;y++)for(int x=0;x<320;x++){
                    if(second.contains(x+.5f,y+.5f)&&(!measured||first.contains(x+.5f,y+.5f)))
                        assertEquals(original,b.getPixel(x,y));
                }
            }finally{b.recycle();}
        }
    }

    @Test public void portraitMeterIsSymmetricBeforeGradeAndCurveSelection(){
        for(int[] size:new int[][]{{389,515},{1080,2122},{31,127},{1,3}}){
            int w=size[0],h=size[1];
            Bitmap photo=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            try{
                int[] row=new int[w];
                for(int y=0;y<h;y++){
                    for(int x=0;x<w;x++){
                        int v=(x*13+y*17)%110;
                        row[x]=x<w/3?Color.rgb(68+v,52+v,39+v):Color.rgb(v,v,v);
                    }
                    photo.setPixels(row,0,w,0,y,w,1);
                }
                int[] sample=PreviewPyramid.meter(photo);
                assertEquals(4096,sample.length);
                if(w>1)assertTrue(Color.red(sample[0])>Color.blue(sample[0]));
                assertEquals(Color.red(sample[63]),Color.blue(sample[63]));
                for(int flip=1;flip<=3;flip++){
                    Matrix matrix=new Matrix();
                    boolean horizontal=(flip&1)!=0, vertical=(flip&2)!=0;
                    matrix.setScale(horizontal?-1:1,vertical?-1:1);
                    Bitmap reflected=Bitmap.createBitmap(photo,0,0,w,h,matrix,false);
                    try(PreviewPyramid levels=new PreviewPyramid(reflected)){
                        int[] other=levels.sample();
                        for(int y=0;y<64;y++)for(int x=0;x<64;x++)
                            assertEquals(sample[y*64+x],other[(vertical?63-y:y)*64+(horizontal?63-x:x)]);
                        PortraitTone grade=PortraitTone.measure(sample,64,64);
                        assertSame(grade,PortraitTone.measure(other,64,64));
                        assertArrayEquals(new AutoToneCurve(sample,true,grade).delta,
                                new AutoToneCurve(other,true,grade).delta);
                    }finally{if(reflected!=photo)reflected.recycle();}
                }
            }finally{photo.recycle();}
        }
    }

    @Test public void portraitMeterAveragesClothAndExcludesTransparentColour(){
        for(int size:new int[]{512,1024}){
            Bitmap cloth=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            try{
                int[] row=new int[size];
                for(int x=0;x<size;x++)row[x]=x%4<2?0xff202810:0xffe0c890;
                for(int y=0;y<size;y++)cloth.setPixels(row,0,size,0,y,size,1);
                for(int p:PreviewPyramid.meter(cloth))assertEquals(0xff807850,p);
                for(int x=0;x<size;x++)row[x]=x%4<2?Color.TRANSPARENT:Color.RED;
                for(int y=0;y<size;y++)cloth.setPixels(row,0,size,0,y,size,1);
                for(int p:PreviewPyramid.meter(cloth))assertEquals(0x80ff0000,p);
            }finally{cloth.recycle();}
        }
    }

    // Different heights and colours expose axis swaps, a second mirror and reordered detections.
    private static Bitmap markers(){
        Bitmap raw=Bitmap.createBitmap(401,283,Bitmap.Config.ARGB_8888);
        raw.eraseColor(Color.BLACK);
        Canvas c=new Canvas(raw);
        Paint p=new Paint();
        p.setColor(Color.RED);c.drawRect(70,54,110,94,p);
        p.setColor(Color.BLUE);c.drawRect(260,146,300,186,p);
        return raw;
    }

    private static RectF box(Bitmap image,boolean red){
        int w=image.getWidth(),h=image.getHeight();
        int[] row=new int[w];
        int l=w,r=0,t=h,b=0;
        for(int y=0;y<h;y++){
            image.getPixels(row,0,w,0,y,w,1);
            for(int x=0;x<w;x++){
                if((red?Color.red(row[x]):Color.blue(row[x]))<128)continue;
                l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
            }
        }
        assertTrue(l<r&&t<b);
        return new RectF(l,t,r,b);
    }

    private static void matches(RectF normalized,Bitmap rendered,boolean red){
        RectF actual=box(rendered,red);
        float w=rendered.getWidth(),h=rendered.getHeight();
        assertEquals(actual.left,normalized.left*w,2);
        assertEquals(actual.right,normalized.right*w,2);
        assertEquals(actual.top,normalized.top*h,2);
        assertEquals(actual.bottom,normalized.bottom*h,2);
    }

    private static byte[] withExif(Bitmap raw,int tag){
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        assertTrue(raw.compress(Bitmap.CompressFormat.JPEG,98,out));
        byte[] jpeg=out.toByteArray();
        // APP1, TIFF little-endian, one SHORT orientation entry.
        byte[] header={(byte)255,(byte)225,0,34,'E','x','i','f',0,0,'I','I',42,0,8,0,0,0,
                1,0,18,1,3,0,1,0,0,0,(byte)tag,0,0,0,0,0,0,0};
        out.reset();out.write(jpeg,0,2);out.write(header,0,header.length);out.write(jpeg,2,jpeg.length-2);
        return out.toByteArray();
    }

    @Test public void galleryAndCaptureAgreeForEveryExifDirection()throws Exception{
        Bitmap raw=markers();
        try{
            for(int tag=1;tag<=8;tag++){
                Bitmap gallery=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(ByteBuffer.wrap(withExif(raw,tag))),297);
                Bitmap review=Photo.reviewBitmap(raw,Photo.rotationDegrees(tag),Photo.isReflected(tag));
                try{
                    RectF[] boxes=PairPortrait.mapFaces(box(review,true),box(review,false),
                            review.getWidth(),review.getHeight(),gallery.getWidth(),gallery.getHeight(),null);
                    assertNotNull(boxes);
                    matches(boxes[0],gallery,true);
                    matches(boxes[1],gallery,false);
                }finally{gallery.recycle();review.recycle();}
            }
        }finally{raw.recycle();}
    }

    @Test public void resultPreviewFollowsStoredOrientationIncludingSelfieMirror()throws Exception{
        Bitmap raw=markers();
        try{
            int[] flipped={0,2,1,4,3,6,5,8,7};
            for(int tag=1;tag<=8;tag++)for(boolean mirror:new boolean[]{false,true}){
                byte[] jpeg=withExif(raw,tag);
                if(mirror)jpeg=new JpegSource(jpeg).oriented(flipped[tag]);
                Bitmap preview=AiPhotoFiles.preview(jpeg);
                Bitmap review=Photo.reviewBitmap(raw,Photo.rotationDegrees(tag),Photo.isReflected(tag)^mirror);
                try{
                    assertEquals(review.getWidth(),preview.getWidth());
                    assertEquals(review.getHeight(),preview.getHeight());
                    RectF[] boxes=PairPortrait.mapFaces(box(review,true),box(review,false),
                            review.getWidth(),review.getHeight(),preview.getWidth(),preview.getHeight(),null);
                    assertNotNull(boxes);
                    matches(boxes[0],preview,true);
                    matches(boxes[1],preview,false);
                }finally{preview.recycle();review.recycle();}
            }
        }finally{raw.recycle();}
    }

    @Test public void resultPreviewPreservesPngAlphaAndRejectsInvalidInput()throws Exception{
        Bitmap input=markers();
        try{
            input.setPixel(5,6,Color.TRANSPARENT);
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            assertTrue(input.compress(Bitmap.CompressFormat.PNG,100,out));
            Bitmap preview=AiPhotoFiles.preview(out.toByteArray());
            try{
                assertEquals(Color.TRANSPARENT,preview.getPixel(5,6));
                assertEquals(Color.RED,preview.getPixel(80,60));
            }finally{preview.recycle();}
        }finally{input.recycle();}
        try{
            AiPhotoFiles.preview(new byte[12]);
            fail("unsupported header");
        }catch(java.io.IOException expected){}
    }

    @Test public void resultPreviewBoundsLongEdgeAfterRotation()throws Exception{
        Bitmap raw=Bitmap.createBitmap(1701,901,Bitmap.Config.ARGB_8888);
        try{
            Bitmap preview=AiPhotoFiles.preview(withExif(raw,6));
            try{
                assertEquals(1600,preview.getHeight());
                assertEquals(Math.round(901f*1600/1701),preview.getWidth());
            }finally{preview.recycle();}
        }finally{raw.recycle();}
    }

    @Test public void composedFacesFollowRenderedPixelsWithAndWithoutSelfieMirror(){
        Bitmap raw=markers();
        SubjectStyle.Frame frame=new SubjectStyle.Frame(SubjectStyle.SEA);
        frame.horizon=.39f;frame.slopeDegrees=2.6f;
        try{
            for(int degrees:new int[]{0,90,180,270})for(boolean reflect:new boolean[]{false,true}){
                Bitmap review=Photo.reviewBitmap(raw,degrees,reflect);
                int rw=review.getWidth(),rh=review.getHeight();
                int w=2*rw,h=2*rh;
                Bitmap rendered=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
                try{
                    Canvas canvas=new Canvas(rendered);
                    frame.compose(canvas,w,h);
                    if(reflect)canvas.scale(-1,1,w*.5f,h*.5f);
                    canvas.scale(2,2);
                    Photo.drawUpright(canvas,raw,degrees,rw,rh,new Paint(Paint.FILTER_BITMAP_FLAG));
                    RectF[] boxes=PairPortrait.mapFaces(box(review,true),box(review,false),rw,rh,w,h,
                            frame.compositionMatrix(w,h));
                    assertNotNull(boxes);
                    matches(boxes[0],rendered,true);
                    matches(boxes[1],rendered,false);
                }finally{review.recycle();rendered.recycle();}
            }
        }finally{raw.recycle();}
    }

    @Test public void clippedOrReplacedFaceCannotAuthorizePair(){
        RectF a=new RectF(10,30,30,50),b=new RectF(70,20,90,40);
        Matrix m=new Matrix();m.setTranslate(-25,0);
        assertNull(PairPortrait.mapFaces(a,b,100,100,200,200,m));
        m.setTranslate(10,20);
        RectF[] mapped=PairPortrait.mapFaces(a,b,100,100,200,200,m);
        assertNotNull(mapped);
        assertEquals(new RectF(10,30,30,50),a);
        GroupSelfie.Face left=new GroupSelfie.Face(new RectF(.15f,.4f,.35f,.6f),.94f);
        GroupSelfie.Face right=new GroupSelfie.Face(new RectF(.75f,.3f,.95f,.5f),.92f);
        GroupSelfie.Face other=new GroupSelfie.Face(new RectF(.55f,.2f,.65f,.3f),.99f);
        assertTrue(PairPortrait.matchesFaces(mapped,Arrays.asList(right,left)));
        assertFalse(PairPortrait.matchesFaces(mapped,Arrays.asList(left,other)));
        assertFalse(PairPortrait.matchesFaces(mapped,Arrays.asList(left,right,other)));
    }
}
