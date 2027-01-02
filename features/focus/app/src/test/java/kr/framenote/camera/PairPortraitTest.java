package kr.framenote.camera;

import android.graphics.*;
import java.io.*;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PairPortraitTest {
    @Test public void unchangedFillDoesNotRewriteHighlightsOrSolidBlack(){
        Bitmap target=Bitmap.createBitmap(179,93,Bitmap.Config.ARGB_8888);
        try{
            for(int color:new int[]{Color.WHITE,Color.BLACK,Color.RED}){
                target.eraseColor(color);
                int version=target.getGenerationId();
                assertFalse(Portrait.fillShadows(target,.18f,93.3f,41.7f,62,47));
                assertEquals(version,target.getGenerationId());
            }
        }finally{target.recycle();}
    }

    @Test public void clippedFillMatchesScalarAcrossStripBoundaries(){
        int w=137,h=103;
        Bitmap target=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        int[] expected=new int[w*h],actual=new int[w*h];
        Random rng=new Random(75);
        float cy=46.75f,rx=42.5f,ry=53.125f;
        float[] gains=Portrait.gainByLuma(.18f);
        try{
            for(float cx:new float[]{8.4f,66.5f,129.3f}){
                for(int i=0;i<expected.length;i++)expected[i]=rng.nextInt()|0xff000000;
                target.setPixels(expected,0,w,0,0,w,h);
                assertTrue(Portrait.fillShadows(target,.18f,cx,cy,rx,ry));
                target.getPixels(actual,0,w,0,0,w,h);
                for(int i=0;i<expected.length;i++){
                    float u=(i%w+.5f-cx)/rx,v=(i/w+.5f-cy)/ry;
                    int c=expected[i],r=Color.red(c),g=Color.green(c),b=Color.blue(c);
                    float gain=gains[Portrait.luminance(c)]*Portrait.feather(u*u+v*v);
                    float scale=1+Math.min(gain,255f/Math.max(1,Math.max(r,Math.max(g,b)))-1);
                    expected[i]=Color.rgb(Math.round(r*scale),Math.round(g*scale),Math.round(b*scale));
                }
                assertArrayEquals(expected,actual);
            }
        }finally{target.recycle();}
    }

    @Test public void mixedToneMatchesEveryScalarPixelAcrossStripsAndCollisions(){
        int w=263,h=67;
        Bitmap target=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        int[] pixels=new int[w*h],actual=new int[pixels.length];
        Random random=new Random(53);
        // Mix repeated dark cloth, similar but distinct threads, flat JPEG
        // blocks and dense colours. Include a final partial strip.
        int[] cloth={0xff000000,0xff000001,0xff011000,0xff101010,0xfffffefe,0xffffffff};
        for(int i=0;i<pixels.length;i++){
            int y=i/w,x=i%w;
            pixels[i]=y<16||y>=48?cloth[(x/3+y)%cloth.length]:random.nextInt()|0xff000000;
        }
        AutoToneCurve curve=new AutoToneCurve(new int[]{0xff131313,0xff4b4040,0xff514333,0xffeeeeee});
        try{
            for(PortraitTone tone:PortraitTone.values())for(AutoToneCurve mix:new AutoToneCurve[]{null,curve}){
                target.setPixels(pixels,0,w,0,0,w,h);
                NativePhoto.applyTone(target,tone.matrix,mix);
                target.getPixels(actual,0,w,0,0,w,h);
                for(int i=0;i<pixels.length;i++)assertEquals(Photo.tonePixel(pixels[i],tone.matrix,mix),actual[i]);
            }
        }finally{target.recycle();}
    }

    @Test public void mergedFacesRequireHeadroomAndAtMostTwoReads()throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/merged-budget");
        Bitmap raw=Bitmap.createBitmap(1283,2565,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        byte[] jpeg=encode(raw);
        raw.recycle();
        // Eye-only filters now fit. Adding both jaw contours requires
        // one shared workspace and a second bounded read.
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(640,1280);
        for(int i=0;i<2;i++){
            int x=160+i*150;
            pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x,160,x+180,340),null,
                    ring(x+90,245,10,6),null,null,null,null,null,0,0,0);
            pair.passes[i]=1;
        }
        ReviewEdits.remember(context,uri,jpeg,1,true,null,null,null,null,
                new ReviewGeometry(null,null,null,pair));
        ReviewEdits edits=ReviewEdits.find(context,uri);
        assertNotNull(edits);
        assertTrue(edits.needsRegionPreview(640,1280,32L<<20));
        for(int i=0;i<2;i++){
            NaturalFaceFinish.Features f=pair.faces[i];
            pair.faces[i]=new NaturalFaceFinish.Features(f.bounds,ring(f.bounds.centerX(),250,86,86),
                    f.leftEye,null,null,null,null,null,0,0,0);
        }
        ReviewEdits.remember(context,uri,jpeg,1,true,null,null,null,null,
                new ReviewGeometry(null,null,null,pair));
        edits=ReviewEdits.find(context,uri);
        assertTrue(edits.needsRegionPreview(640,1280,32L<<20));
        assertFalse(edits.needsRegionPreview(640,1280,27L<<20));
        for(NaturalFaceFinish.Features face:pair.faces)face.bounds.inset(0,-100);
        ReviewEdits.remember(context,uri,jpeg,1,true,null,null,null,null,
                new ReviewGeometry(null,null,null,pair));
        edits=ReviewEdits.find(context,uri);
        assertNull(edits.regionPreview(null,r->{fail("oversized joint read");return null;}));
        assertFalse(edits.needsRegionPreview(640,1280,32L<<20));
        assertFalse(edits.needsNativePreview(640,1280,32L<<20));
        assertFalse(edits.needsRegionPreview(640,1280,Long.MAX_VALUE));
        assertTrue(edits.needsNativePreview(640,1280,Long.MAX_VALUE));
    }

    @Test public void boundedReferenceKeepsOnlyCentersWithBothTapsInside(){
        Rect patch=new Rect(189,209,653,673);
        Photo.ReviewAxis x=new Photo.ReviewAxis(1283,640,false);
        Photo.ReviewAxis y=new Photo.ReviewAxis(2565,1280,false);
        ReviewEdits.RegionSamples samples=new ReviewEdits.RegionSamples(patch,x,y);
        int count=0;
        for(int j=0;j<1280;j++)for(int i=0;i<640;i++)
            if(patch.contains(x.first[i],y.first[j])&&patch.contains(x.second[i],y.second[j]))count++;
        assertEquals(count,samples.count());
        assertTrue(count>0&&count<=patch.width()*patch.height()/4);
        assertEquals(0,new ReviewEdits.RegionSamples(new Rect(0,0,1,1),x,y).count());
    }

    @Test public void wideFeatureBoundsIncludeSingleEyeAndContourExtremes(){
        assertNull(NaturalFaceFinish.featureBounds(new PointF[0],240));
        RectF eye=NaturalFaceFinish.featureBounds(new PointF[]{new PointF(40,60)},24);
        assertTrue(eye.contains(40+24*.132f,60));
        assertFalse(eye.contains(46,60));
        PointF[] contour={new PointF(145,107),new PointF(200,120),new PointF(100,104)};
        RectF area=NaturalFaceFinish.featureBounds(contour,240);
        assertTrue(area.contains(100-240*.132f,104));
        assertTrue(area.contains(200,120+240*.132f));
        assertFalse(area.contains(250,120));
    }

    private enum Layout { OVERLAP, SEPARATE, EYES, LIT, LANDMARKS, COMPLETE, WIDE, SHARED, BROAD_SHARED, WIDE_FULL, TALL, EDGE, JOINED, SKIN_ONLY, SKIN_OVERLAP, SKIN_RESIZED;
        boolean complexionOnly(){return this==SKIN_ONLY||this==SKIN_OVERLAP||this==SKIN_RESIZED;}
        boolean fullFace(){return this==JOINED||this==COMPLETE||this==WIDE_FULL||this==TALL||this==EDGE;}
        boolean wide(){return this==WIDE||this==WIDE_FULL||this==TALL||this==EDGE;}
    }

    @Test public void reducedOverlapPreservesNativeEyeChangesAtOddSizes()throws Exception{
        checkLargeEyes(Layout.OVERLAP);
    }

    @Test public void reducedSeparateEyesMatchTwoNativePatchesAfterSubsampling()throws Exception{
        checkLargeEyes(Layout.SEPARATE);
    }

    @Test public void boundedEyesKeepBothChangesWhenJointTileExceedsBudget()throws Exception{
        checkLargeEyes(Layout.EYES);
    }

    @Test public void boundedLightsFollowTheirOwnEyeInReverseDetectionOrder()throws Exception{
        checkLargeEyes(Layout.LIT);
    }

    @Test public void boundedLandmarksKeepNoseAndLipsWithTheirOwnEyes()throws Exception{
        checkLargeEyes(Layout.LANDMARKS);
    }

    @Test public void boundedCompleteFacesShareOnlyTheOuterPadding()throws Exception{
        checkLargeEyes(Layout.COMPLETE);
    }

    @Test public void wideLandmarksKeepNativeGridWhenEvenOneFaceExceedsBudget()throws Exception{
        checkLargeEyes(Layout.WIDE);
    }

    @Test public void wideSharedLightTransfersOnceAcrossTwoFaceBoxes()throws Exception{
        checkLargeEyes(Layout.SHARED);
    }

    @Test public void broadSharedLightAndEyesUseOneWorkspace()throws Exception{
        checkLargeEyes(Layout.BROAD_SHARED);
    }

    @Test public void wideFaceKeepsTextureSamplesBeyondTheCheek(){
        RectF box=new RectF(100,100,580,580);
        PointF cheek=new PointF(587,310);
        PointF lip=new PointF(300,610);
        NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(box,null,null,null,null,
                new PointF[]{lip},cheek,null,0,0,0);
        RectF area=NaturalFaceFinish.faceSupport(face);
        assertTrue(area.contains(607,310)); // two texture steps and a near tap
        assertTrue(area.contains(300,612));
        assertTrue(area.contains(box));
        assertTrue(area.width()*area.height()>512*512);
    }

    @Test public void wideFullFaceIncludesComplexionAndJawWithinTileLimit()throws Exception{
        checkLargeEyes(Layout.WIDE_FULL);
    }

    @Test public void limitedUprightSkinKeepsTheSavedGuideOrigin()throws Exception{
        checkSkinOrigin(1);
    }

    @Test public void limitedRotatedSkinKeepsTheSavedGuideOrigin()throws Exception{
        for(int tag=2;tag<=8;tag++)checkSkinOrigin(tag);
    }

    @Test public void limitedTonedSkinMatchesNativeSaveAcrossOrientations()throws Exception{
        for(int tag=1;tag<=8;tag++)checkSkinOrigin(tag,true,false);
    }

    private void checkSkinOrigin(int tag)throws Exception{
        checkSkinOrigin(tag,false,false);
    }

    @Test public void broadLightAcrossBothFacesDoesNotRequireSeparateTiles()throws Exception{
        for(int tag:new int[]{1,7})checkSkinOrigin(tag,true,true);
    }

    private void checkSkinOrigin(int tag,boolean tone,boolean sharedLight)throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/skin-origin");
        Bitmap raw=Bitmap.createBitmap(1080,1680,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        int[] row=new int[1080];
        Random rng=new Random(2);
        for(int y=240;y<720;y++){
            for(int x=0;x<row.length;x++)
                row[x]=0xff98664c+0x010101*(rng.nextInt(32)+((x/5+y/6)%2)*16);
            raw.setPixels(row,0,row.length,0,y,row.length,1);
        }
        Bitmap sensor=Bitmap.createBitmap(tag<5?1080:1680,tag<5?1680:1080,Bitmap.Config.ARGB_8888);
        Matrix toSensor=ReviewGeometry.toSensor(Photo.rotationDegrees(tag),Photo.isReflected(tag),1080,1680);
        new Canvas(sensor).drawBitmap(raw,toSensor,null);
        byte[] jpeg=encode(sensor);
        sensor.recycle();
        raw.recycle();
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(823,1280);
        for(int i=0;i<2;i++){
            float x=235.35f+i*338.2f;
            pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x-45,240.4f,x+45,349.8f),
                    null,null,null,null,null,new PointF(x-18.7f,310.4f),new PointF(x+18.7f,310.4f),0,0,0);
            pair.passes[i]=2;
        }
        float[] matrix=tone?PortraitTone.WINDOW.matrix:null;
        AutoToneCurve curve=tone?new AutoToneCurve(new int[]{0xff131313,0xff4b4040,0xff514333,0xffeeeeee}):null;
        Portrait[] lights=sharedLight?new Portrait[]{new Portrait(.5f,.26f,.36f,.64f,false)}:null;
        ReviewEdits.remember(context,uri,jpeg,tag,true,matrix,curve,lights,sharedLight?new float[]{.18f}:null,
                new ReviewGeometry(null,null,null,pair),tone?.5f:0);
        ReviewEdits edit=ReviewEdits.find(context,uri);
        Bitmap before=edit.preview();
        NativePhoto.Edited saved=edit.halfCopy(jpeg,new JpegSource(jpeg));
        long budget=32L<<20;
        assertFalse(edit.canPreviewSkinDirectly(823,1280,24L<<20));
        assertFalse(edit.canPreviewSkinDirectly(820,1280,32L<<20));
        if(sharedLight){
            assertFalse(edit.needsRegionPreview(823,1280,budget));
            assertFalse(edit.needsNativePreview(823,1280,budget));
        }
        Bitmap shown=edit.sourcePreview(before,budget);
        try{
            assertNotNull(shown);
            assertFalse(before.sameAs(saved.review));
            if(tone)assertNotEquals(before.getPixel(50,50),saved.review.getPixel(50,50));
            assertTrue("EXIF "+tag,shown.sameAs(saved.review));
            assertTrue(edit.canPreviewSkinDirectly(823,1280,budget));
            assertTrue(edit.needsRegionPreview(823,1280,8L<<20));
            assertFalse(edit.needsRegionPreview(823,1280,6L<<20));
            assertFalse(edit.needsRegionPreview(822,1280,8L<<20));
            // Supply decoded sensor pixels because Robolectric's region
            // decoder does not provide the JPEG contents.
            Bitmap full=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            Bitmap tiled=null;
            int[] reads={0};
            try{
                tiled=edit.regionPreview(before,r->{
                    assertTrue(r.width()*r.height()<=512*512);
                    reads[0]++;
                    return Bitmap.createBitmap(full,r.left,r.top,r.width(),r.height());
                },8L<<20);
                assertNotNull(tiled);
                assertTrue("translated cheek guide "+tag,tiled.sameAs(saved.review));
                if(tone||sharedLight)assertTrue(reads[0]>2&&reads[0]<=16);
                else assertEquals(2,reads[0]);
                if(tag==1&&sharedLight){
                    int[] remaining={reads[0]};
                    assertNull(edit.regionPreview(before,r->--remaining[0]==0?null:
                            Bitmap.createBitmap(full,r.left,r.top,r.width(),r.height()),8L<<20));
                    assertEquals(0,remaining[0]);
                }
            }finally{
                if(tiled!=null)tiled.recycle();
                full.recycle();
            }
            assertNull(edit.sourcePreview(before,4L<<20));
        }finally{
            if(shown!=null)shown.recycle();
            before.recycle();
            saved.review.recycle();
        }
    }

    @Test public void skinOnlyKeepsCheekSamplesAfterSubsampling()throws Exception{
        checkLargeEyes(Layout.SKIN_ONLY);
    }

    @Test public void separateCheeksKeepTheirLightBeforeJpegSubsampling()throws Exception{
        checkLargeEyes(Layout.SKIN_RESIZED);
    }

    @Test public void overlappingCheeksProtectJpegBlocksEvenBeforeSubsampling()throws Exception{
        checkLargeEyes(Layout.SKIN_OVERLAP);
    }

    @Test public void joinedComplexionsKeepBothContoursAndProtectSharedJpegBlocks()throws Exception{
        checkLargeEyes(Layout.JOINED);
    }

    @Test public void tallFullFaceKeepsComplexionAndJawAcrossDecodeBoundary()throws Exception{
        checkLargeEyes(Layout.TALL);
    }

    @Test public void clippedCheekSamplesMatchSaveAcrossSensorOrientations()throws Exception{
        checkLargeEyes(Layout.EDGE);
    }

    private static NaturalFaceFinish.Features largeFace(Layout layout,boolean left){
        boolean complete=layout.fullFace();
        boolean landmarks=complete||layout==Layout.LANDMARKS||layout==Layout.WIDE;
        int x=layout==Layout.EDGE?(left?96:544):(layout==Layout.WIDE_FULL||layout==Layout.TALL)?(left?190:460):(left?210:440);
        if(layout==Layout.JOINED||layout==Layout.SKIN_OVERLAP)x=left?245:395;
        if(layout.complexionOnly())return new NaturalFaceFinish.Features(
                new RectF(x-90,130,x+90,310),null,null,null,null,null,
                new PointF(x-36,235),null,0,0,0);
        int center=complete?x:(left?250:400);
        int radius=layout.wide()?120:90;
        int ry=layout==Layout.TALL?155:radius;
        return new NaturalFaceFinish.Features(new RectF(center-radius,220-ry,center+radius,220+ry),
                complete?ring(x,220,radius-7,ry-3):null,ring(x,206,2,4),null,
                landmarks?new PointF[]{new PointF(x,228)}:null,
                landmarks?ring(x,254,10,4):null,
                complete?new PointF(layout==Layout.EDGE&&left?4:x-36,235):null,
                complete?new PointF(layout==Layout.EDGE&&!left?636:x+36,235):null,0,0,0);
    }

    private void checkLargeEyes(Layout layout)throws Exception{
        boolean overlap=layout==Layout.OVERLAP;
        boolean shared=layout==Layout.SHARED||layout==Layout.BROAD_SHARED;
        boolean lit=layout==Layout.LIT;
        boolean large=!overlap&&layout!=Layout.SEPARATE;
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/large-pair");
        for(int tag=1;tag<=8;tag++){
            boolean resized=layout==Layout.SKIN_OVERLAP||layout==Layout.SKIN_RESIZED;
            int width=resized?961:1283;
            int height=resized?1922:2565;
            Bitmap raw=Bitmap.createBitmap(tag<5?width:height,tag<5?height:width,Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(raw);
            Paint paint=new Paint();
            raw.eraseColor(0xffaa806b);
            paint.setColor(0xff875d48);
            int band=layout.wide()?8:large?5:3;
            // A uniform cheek needs a complexion lift but no detail filter.
            for(int y=0;!layout.complexionOnly()&&y<height;y+=2*band){
                if(tag<5)canvas.drawRect(0,y,width,y+band,paint);
                else canvas.drawRect(y,0,y+band,width,paint);
            }
            byte[] jpeg=encode(raw);raw.recycle();
            NaturalFaceFinish.Features left=large?largeFace(layout,true):new NaturalFaceFinish.Features(
                    overlap?new RectF(220,150,327,260):new RectF(170,150,277,260),null,
                    ring(overlap?313:249,206,2,4),null,null,null,null,null,0,0,0);
            NaturalFaceFinish.Features right=large?largeFace(layout,false):new NaturalFaceFinish.Features(
                    overlap?new RectF(319,150,426,260):new RectF(369,150,476,260),null,
                    ring(overlap?337:401,206,2,4),null,null,null,null,null,0,0,0);
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(640,1280,Arrays.asList(left,right));
            int degrees=Photo.rotationDegrees(tag);
            boolean mirror=Photo.isReflected(tag);
            Bitmap source=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            Bitmap control=Photo.reviewBitmap(source,degrees,mirror);
            Bitmap full=source.copy(Bitmap.Config.ARGB_8888,true);
            try{
                assertTrue(plan.applyTo(full,degrees,mirror));
                int bits=layout.complexionOnly()?2:layout.fullFace()?3:1;
                assertArrayEquals(new int[]{bits,bits},plan.pairReplay.passes);
            }finally{full.recycle();}
            Portrait[] lights=lit?new Portrait[]{
                    new Portrait(440/640f,206/1280f,.061f,.5f,false),
                    new Portrait(210/640f,206/1280f,.061f,.5f,false)}:null;
            if(shared)lights=new Portrait[]{new Portrait(325/640f,206/1280f,
                    layout==Layout.BROAD_SHARED?.21f:.06f,.5f,false)};
            float[] gains=lit||shared?new float[]{.16f,.23f}:null;
            ReviewGeometry geometry=new ReviewGeometry(null,null,null,plan.pairReplay);
            if(lit&&tag==1){
                Portrait oversized=new Portrait(325/640f,206/1280f,.31f,.5f,false);
                ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,new Portrait[]{oversized},gains,geometry);
                assertFalse(ReviewEdits.find(context,uri).needsRegionPreview(640,1280,32L<<20));
            }
            ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,lights,gains,geometry);
            ReviewEdits edits=ReviewEdits.find(context,uri);
            if(resized)assertTrue(edits.canPreviewSkinDirectly(640,1280,32L<<20));
            Bitmap original=edits.preview(),preview=edits.previewHalf(original);
            NativePhoto.Edited saved=edits.halfCopy(jpeg,new JpegSource(jpeg));
            int[] reads={0};
            // Inject decoded JPEG crops because the host region decoder returns blank pixels.
            Bitmap patch=edits.regionPreview(original,r->{
                assertTrue((long)r.width()*r.height()<=512*512);
                if(layout==Layout.WIDE)assertTrue(r.width()*r.height()<100000);
                reads[0]++;
                return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
            });
            try{
                int a=0,b=0,middle=0;
                int[] features=new int[2];
                int edge=layout==Layout.EDGE?0:65;
                for(int y=95;y<345;y++)for(int x=edge;x<640-edge;x++){
                    int change=saved.review.getPixel(x,y)-control.getPixel(x,y);
                    int shown=preview.getPixel(x,y)-original.getPixel(x,y);
                    if(change!=0){
                        if(shared&&x>=276&&x<374)middle++;
                        else if(x<319)a++;
                        else if(x>=327)b++;
                        else fail("saved overlap");
                    }
                    if(change!=0&&(layout==Layout.LANDMARKS||layout==Layout.WIDE)){
                        int bit=y<217?1:y<241?2:4;
                        features[x<319?0:1]|=bit;
                    }
                    assertEquals(change,shown);
                }
                assertTrue("both faces "+tag,a>0&&b>0);
                if(layout==Layout.LANDMARKS||layout==Layout.WIDE)assertArrayEquals(new int[]{7,7},features);
                assertNotNull(patch);
                // At 961px the padded cheeks fit in one read even for separate faces.
                assertEquals(overlap||resized?1:layout==Layout.TALL?4:2,reads[0]);
                if(layout==Layout.TALL){
                    assertFalse(edits.needsRegionPreview(640,1280,27L<<20));
                    int[] count={0};
                    assertNull(edits.regionPreview(original,r->++count[0]==4?null:
                            Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height())));
                    assertEquals(4,count[0]);
                }
                assertFalse(edits.needsNativePreview(640,1280,32L<<20));
                assertTrue(preview.sameAs(patch));
                if(layout==Layout.OVERLAP||layout==Layout.SEPARATE||layout==Layout.EYES
                        ||layout==Layout.LANDMARKS||layout==Layout.WIDE||layout.complexionOnly()||lit||layout==Layout.SHARED){
                    assertTrue("compact "+layout,edits.needsRegionPreview(640,1280,8L<<20));
                    assertFalse(edits.needsRegionPreview(640,1280,4L<<20));
                    int[] compactReads={0};
                    Bitmap compact=edits.regionPreview(original,r->{
                        assertTrue(r.width()*r.height()<=512*512);
                        compactReads[0]++;
                        return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
                    },8L<<20);
                    assertNotNull(compact);
                    try{
                        assertTrue(compact.sameAs(patch));
                        assertEquals(reads[0],compactReads[0]);
                    }finally{compact.recycle();}
                    if(tag==1){
                        int[] remaining={reads[0]};
                        assertNull(edits.regionPreview(original,r->--remaining[0]==0?null:
                                Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height()),8L<<20));
                        assertEquals(0,remaining[0]);
                    }
                }
                if(layout==Layout.BROAD_SHARED||layout==Layout.TALL||layout==Layout.JOINED){
                    int[] parts={0};
                    Bitmap compact=edits.regionPreview(original,r->{
                        assertTrue(r.width()*r.height()<=512*512);
                        parts[0]++;
                        return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
                    },8L<<20);
                    assertNotNull("joined "+layout+" "+tag,compact);
                    try{
                        assertTrue("joined "+layout+" "+tag,compact.sameAs(patch));
                        assertTrue(parts[0]>=2&&parts[0]<=8);
                    }finally{compact.recycle();}
                    if(tag==1){
                        int total=parts[0];
                        parts[0]=0;
                        assertNull(edits.regionPreview(original,r->++parts[0]==total?null:
                                Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height()),8L<<20));
                        assertEquals(total,parts[0]);
                        if(layout!=Layout.TALL)assertFalse(edits.needsRegionPreview(640,1280,5L<<20));
                    }
                }
                if(layout==Layout.COMPLETE||layout==Layout.BROAD_SHARED||layout==Layout.JOINED
                        ||layout==Layout.EYES||layout==Layout.LANDMARKS||layout==Layout.SKIN_ONLY
                        ||layout==Layout.TALL||layout==Layout.LIT||layout==Layout.EDGE){
                    Bitmap untouched=original.copy(Bitmap.Config.ARGB_8888,false);
                    int[] pieces={0};
                    Bitmap delayed=edits.regionPreview(original,r->{
                        assertTrue((long)r.width()*r.height()<=512*512);
                        pieces[0]++;
                        return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
                    },6L<<20);
                    try{
                        assertNotNull("delayed "+layout+" "+tag,delayed);
                        assertTrue(patch.sameAs(delayed));
                        assertEquals(reads[0],pieces[0]);
                        assertTrue(untouched.sameAs(original));
                        if(tag==1){
                            pieces[0]=0;
                            assertNull(edits.regionPreview(original,r->++pieces[0]==2?null:
                                    Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height()),6L<<20));
                            assertEquals(2,pieces[0]);
                            assertTrue(untouched.sameAs(original));
                        }
                        if(tag==1&&layout==Layout.EYES){
                            // The smallest admitted buffer cannot store
                            // even one changed run. Never publish a prefix.
                            long low=4L<<20,high=6L<<20;
                            while(low+1<high){
                                long mid=(low+high)/2;
                                if(edits.needsRegionPreview(640,1280,mid))high=mid;
                                else low=mid;
                            }
                            pieces[0]=0;
                            assertNull(edits.regionPreview(original,r->{
                                pieces[0]++;
                                return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
                            },high));
                            assertEquals(1,pieces[0]);
                            assertTrue(untouched.sameAs(original));
                        }
                    }finally{
                        untouched.recycle();
                        if(delayed!=null)delayed.recycle();
                    }
                }
                if(overlap){
                    // Two partial reads keep the shared eye mask intact
                    // without fitting a second full sensor crop in RAM.
                    int[] pieces={0};
                    Bitmap small=edits.regionPreview(original,r->{
                        assertTrue(r.width()*r.height()<10000);
                        pieces[0]++;
                        return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
                    },6L<<20);
                    assertNotNull("6 MiB eye replay "+tag,small);
                    try{
                        assertEquals(2,pieces[0]);
                        assertTrue(patch.sameAs(small));
                    }finally{small.recycle();}
                    if(tag==1){
                        pieces[0]=0;
                        assertNull(edits.regionPreview(original,r->++pieces[0]==2?null:
                                Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height()),6L<<20));
                        assertEquals(2,pieces[0]);
                    }
                }
                // Exercise automatic selection without the full native preview
                // budget. A rejected region decoder must not erase the edits.
                if(layout.complexionOnly()||layout==Layout.JOINED||layout==Layout.BROAD_SHARED){
                    Bitmap limited=edits.sourcePreview(original,32L<<20);
                    assertNotNull("bounded preview "+tag,limited);
                    try{assertTrue(limited.sameAs(patch));}finally{limited.recycle();}
                    assertNull(edits.sourcePreview(original,8L<<20));
                }
                if(shared){
                    assertTrue(middle>0);
                    Bitmap lightOnly=source.copy(Bitmap.Config.ARGB_8888,true);
                    try{
                        new ReviewGeometry(null,null,null).applyToNative(lightOnly,degrees,mirror,lights,new float[]{gains[0]*.5f});
                        checkLargeEyeJpeg(lightOnly,saved.jpeg,tag,false);
                    }finally{lightOnly.recycle();}
                }else checkLargeEyeJpeg(source,saved.jpeg,tag,layout==Layout.EDGE);
                if(tag==1&&overlap){
                    // A second action must revalidate the cache, even if the
                    // previous action retried the same bytes at full size.
                    ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,
                            new ReviewGeometry(null,null,null,plan.pairReplay));
                    try{
                        Bitmap stale=edits.previewHalf(original);
                        stale.recycle();
                        fail("reused stale review");
                    }catch(IllegalStateException replaced){
                        assertTrue(replaced.getCause() instanceof IOException);
                        assertEquals("Review replaced",replaced.getCause().getMessage());
                    }
                }
                assertTrue(edits.needsRegionPreview(640,1280,32L<<20));
                assertFalse(edits.needsRegionPreview(640,1280,0));
                assertFalse(edits.needsNativePreview(641,1280,Long.MAX_VALUE));
            }finally{
                if(patch!=null)patch.recycle();
                source.recycle();control.recycle();saved.review.recycle();original.recycle();preview.recycle();
            }
        }
    }

    private static void checkLargeEyeJpeg(Bitmap source,byte[] jpeg,int tag,boolean edge)throws Exception{
        Bitmap control=AiPhotoFiles.preview(new JpegSource(encode(source)).oriented(tag));
        Bitmap result=AiPhotoFiles.preview(jpeg);
        try{
            int a=0,b=0;
            int start=edge?0:210,end=edge?result.getWidth():610;
            for(int y=215;y<300;y++)for(int x=start;x<end;x++){
                if(control.getPixel(x,y)==result.getPixel(x,y))continue;
                float col=(x+.5f)*640/result.getWidth();
                if(col<319)a++;else if(col>=327)b++;else fail("JPEG overlap "+tag);
            }
            assertTrue("gallery "+tag+" "+a+"/"+b,a>0&&b>0);
        }finally{control.recycle();result.recycle();}
    }

    @Test public void sensorTiltProtectsTheSharedRectangleAfterEncoding()throws Exception{
        Bitmap original=stripeChart();
        Bitmap control=AiPhotoFiles.preview(encode(original,97));
        try{
            for(int tilt:new int[]{-3,3})for(int shift=0;shift<8;shift++){
                Matrix frame=new Matrix();
                frame.setRotate(tilt,96,96);
                frame.postTranslate(shift,0);
                RectF first=new RectF(4,16,80,112),second=new RectF(64,16,160,112);
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(192,192,Arrays.asList(
                        new NaturalFaceFinish.Features(first,null,ring(52,56,8,5),null,null,null,new PointF(30,76),null,0,0,0),
                        new NaturalFaceFinish.Features(second,null,ring(90,56,8,5),null,null,null,null,new PointF(128,76),0,0,0)));
                Bitmap edit=original.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    assertTrue(plan.applyInFrame(edit,frame));
                    assertArrayEquals(new int[]{3,3},plan.pairReplay.passes);
                    RectF shared=new RectF(),other=new RectF();
                    frame.mapRect(shared,first);frame.mapRect(other,second);
                    assertTrue(shared.intersect(other));
                    Bitmap saved=AiPhotoFiles.preview(encode(edit,97));
                    try{
                        for(int y=(int)Math.ceil(shared.top-.5f);y+.5f<shared.bottom;y++)
                            for(int x=(int)Math.ceil(shared.left-.5f);x+.5f<shared.right;x++){
                                assertEquals(original.getPixel(x,y),edit.getPixel(x,y));
                                assertEquals("tilt "+tilt+" shift "+shift,control.getPixel(x,y),saved.getPixel(x,y));
                            }
                    }finally{saved.recycle();}
                }finally{edit.recycle();}
            }
        }finally{control.recycle();original.recycle();}
    }

    @Test public void sensorBlocksStayProtectedOnFullAndHalfJpeg()throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/sensor-block");
        Bitmap chart=stripeChart();
        Bitmap raw=Bitmap.createBitmap(chart,0,0,191,189);
        byte[] jpeg=encode(raw);
        raw.recycle();chart.recycle();
        Bitmap decoded=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        JpegSource source=new JpegSource(jpeg);
        try{
            for(int tag=1;tag<=8;tag++){
                int angle=Photo.rotationDegrees(tag);
                boolean mirror=Photo.isReflected(tag);
                Bitmap control=AiPhotoFiles.preview(new JpegSource(encode(decoded)).oriented(tag));
                try{
                    for(boolean vertical:new boolean[]{false,true})for(int offset=0;offset<8;offset++){
                        int start=64+offset,end=80+offset;
                        NaturalFaceFinish.Features a=new NaturalFaceFinish.Features(new RectF(4,16,end,112),null,
                                ring(52+offset,56,8,5),null,null,null,new PointF(30,76),null,0,0,0);
                        NaturalFaceFinish.Features b=new NaturalFaceFinish.Features(new RectF(start,16,160,112),null,
                                ring(90+offset,56,8,5),null,null,null,null,new PointF(128,76),0,0,0);
                        if(vertical){
                            Matrix swap=new Matrix();
                            swap.setValues(new float[]{0,1,0,1,0,0,0,0,1});
                            a=a.map(swap);b=b.map(swap);
                        }
                        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(control.getWidth(),control.getHeight(),Arrays.asList(a,b));
                        NativePhoto.Edited full=NativePhoto.edit(jpeg,source,decoded.getColorSpace(),angle,mirror,
                                null,null,null,null,true,tag,null,plan);
                        assertNotNull(full);
                        try{
                            assertArrayEquals(new int[]{3,3},plan.pairReplay.passes);
                            ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,
                                    new ReviewGeometry(null,null,null,plan.pairReplay));
                            ReviewEdits edits=ReviewEdits.find(context,uri);
                            NativePhoto.Edited half=edits.halfCopy(jpeg,source);
                            try{
                                checkSensorOverlap(control,full.jpeg,start,end,vertical,"capture "+tag);
                                checkSensorOverlap(control,half.jpeg,start,end,vertical,"half "+tag);
                                Bitmap original=edits.preview();
                                Bitmap weak=edits.previewHalf(original);
                                // Supply real decoded pixels in place of the host region decoder.
                                Bitmap patch=edits.regionPreview(original,rect->
                                        Bitmap.createBitmap(decoded,rect.left,rect.top,rect.width(),rect.height()));
                                try{
                                    assertTrue("preview "+tag+"/"+offset,weak.sameAs(half.review));
                                    assertNotNull(patch);
                                    assertTrue("region "+tag+"/"+offset,patch.sameAs(half.review));
                                }finally{
                                    if(patch!=null)patch.recycle();
                                    weak.recycle();original.recycle();
                                }
                            }finally{half.review.recycle();}
                        }finally{full.review.recycle();}
                    }
                }finally{control.recycle();}
            }
        }finally{decoded.recycle();}
    }

    private static void checkSensorOverlap(Bitmap control,byte[] jpeg,int start,int end,boolean vertical,String stage)throws Exception{
        Bitmap saved=AiPhotoFiles.preview(jpeg);
        try{
            int left=0,right=0;
            for(int y=16;y<112;y++)for(int x=4;x<160;x++){
                int u=vertical?y:x,v=vertical?x:y;
                if(saved.getPixel(u,v)==control.getPixel(u,v))continue;
                if(x<start)left++;
                else if(x>=end)right++;
                else fail(stage+" boundary "+start+" at "+x+","+y);
            }
            assertTrue(stage,left>0&&right>0);
        }finally{saved.recycle();}
    }

    @Test public void borderGallerySkinProtectsSharedBlocksAfterSaving()throws Exception{
        Bitmap raw=stripeChart();
        Bitmap original=AiPhotoFiles.preview(encode(raw));raw.recycle();
        Bitmap control=AiPhotoFiles.preview(StudioEffects.jpeg(original,true));
        try{
            for(int shift=0;shift<16;shift++)for(int strength:new int[]{128,255}){
                int start=64+shift,end=80+shift;
                List<GroupSelfie.Face> faces=Arrays.asList(
                        new GroupSelfie.Face(new RectF(0,16/192f,end/192f,112/192f),.98f),
                        new GroupSelfie.Face(new RectF(start/192f,16/192f,160/192f,112/192f),.98f));
                Bitmap edit=original.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    assertTrue(StudioAuto.applyFaceLight(edit,faces,strength,0,0,
                            new Photo.CaptureSubjects(false,2,0),crop->Collections.emptyList()));
                    Bitmap saved=AiPhotoFiles.preview(StudioEffects.jpeg(edit,true));
                    try{
                        int a=0,b=0;
                        for(int y=16;y<112;y++)for(int x=0;x<160;x++){
                            if(saved.getPixel(x,y)==control.getPixel(x,y))continue;
                            if(x<start)a++;
                            else if(x>=end)b++;
                            else fail("spill "+shift+" "+strength+" "+x+","+y);
                        }
                        assertTrue(a>0&&b>0);
                    }finally{saved.recycle();}
                }finally{edit.recycle();}
            }
        }finally{original.recycle();control.recycle();}
    }

    @Test public void borderPreviewMemoryBudgetKeepsTheSavedBytesAndBothDisplaySizes()throws Exception{
        Bitmap raw=Bitmap.createBitmap(1920,1920,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        byte[] bytes=StudioEffects.jpeg(raw,true);raw.recycle();
        byte[] saved=bytes.clone();
        long threshold=8L*3072*3072+AiQualityRules.MAX_OUTPUT_BYTES+8L*1600*1600;
        for(int i=0;i<4;i++){
            boolean low=(i&1)!=0,failFirst=i>=2;
            List<Integer> attempts=new ArrayList<>();
            Bitmap before=StudioEffects.originalPreview(low?threshold-1:threshold,edge->{
                attempts.add(edge);
                if(failFirst&&attempts.size()==1)throw new OutOfMemoryError("simulated decoder");
                return AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(bytes)),edge);
            });
            Bitmap after=AiPhotoFiles.preview(bytes,before.getWidth(),before.getHeight());
            try{
                int expected=failFirst?(low?960:1280):(low?1280:1600);
                assertEquals(failFirst?2:1,attempts.size());
                assertEquals(low?1280:1600,attempts.get(0).intValue());
                assertEquals(expected,before.getWidth());
                assertTrue(before.sameAs(after));
                assertEquals(8L*expected*expected,(long)before.getByteCount()+after.getByteCount());
                assertArrayEquals(saved,bytes);
            }finally{before.recycle();after.recycle();}
        }
    }

    @Test public void borderPreviewDoesNotRetryOtherFailuresOrLoop(){
        int[] calls={0};
        assertThrows(IOException.class,()->StudioEffects.originalPreview(Long.MAX_VALUE,edge->{
            calls[0]++;throw new IOException("unreadable");
        }));
        assertEquals(1,calls[0]);calls[0]=0;
        assertThrows(OutOfMemoryError.class,()->StudioEffects.originalPreview(0,edge->{
            calls[0]++;throw new OutOfMemoryError("simulated decoder");
        }));
        assertEquals(2,calls[0]);
    }

    private static boolean galleryArcs(Bitmap edit,PointF[] arc,int dx,int dy,int offset){
        RectF[] boxes={new RectF(0,16,80+offset,112),new RectF(64,16,144,112)};
        int[] scan={0};
        return NaturalFaceFinish.galleryDetails(edit,boxes,.5f,new Photo.CaptureSubjects(false,2,0),crop->{
            int i=scan[0]++;
            PointF[] eye=i==0?arc:ring(90+dx,56+dy,8,5);
            NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(boxes[i],null,eye,null,null,null,null,null,0,0,0);
            Matrix local=new Matrix();
            local.setTranslate(boxes[i].width()*.24f-boxes[i].left,96*.20f-16);
            local.postScale(440f/(96*1.4f),440f/(96*1.4f));
            return Collections.singletonList(face.map(local));
        });
    }

    @Test public void borderGalleryRequiresTwoVisibleMeasurements(){
        Bitmap original=stripeChart();
        try{
            for(PointF[] arc:new PointF[][]{ring(-4,56,2,5),ring(72,56,5,5)}){
                Bitmap edit=original.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    assertFalse(galleryArcs(edit,arc,0,0,0));
                    assertTrue(original.sameAs(edit));
                }finally{edit.recycle();}
            }
        }finally{original.recycle();}
    }

    @Test public void borderGalleryComparesEveryJpegBlockOffset()throws Exception{
        Bitmap raw=stripeChart();
        Bitmap original=AiPhotoFiles.preview(encode(raw));raw.recycle();
        Bitmap control=AiPhotoFiles.preview(StudioEffects.jpeg(original,true));
        try{
            for(int dx=0;dx<8;dx++)for(int dy=0;dy<8;dy++)for(int offset:new int[]{0,dx}){
                int end=80+offset;
                Bitmap edit=original.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    String at=dx+","+dy+" end="+end;
                    assertTrue(at,galleryArcs(edit,ring(10.5f+dx,56+dy,17.625f,5),dx,dy,offset));
                    Bitmap saved=AiPhotoFiles.preview(StudioEffects.jpeg(edit,true));
                    try{
                        int a=0,b=0;
                        for(int y=32;y<88;y++)for(int x=0;x<144;x++){
                            if(x>=64&&x<end)assertEquals(at,original.getPixel(x,y),edit.getPixel(x,y));
                            if(saved.getPixel(x,y)==control.getPixel(x,y))continue;
                            if(x<64)a++;
                            else if(x>=end)b++;
                            else fail("overlap "+at);
                        }
                        assertTrue("missing saved eye "+at,a>0&&b>0);
                    }finally{saved.recycle();}
                }finally{edit.recycle();}
            }
        }finally{original.recycle();control.recycle();}
    }

    private static PointF[] ring(float x,float y,float rx,float ry){
        PointF[] points=new PointF[16];
        for(int i=0;i<points.length;i++){
            double angle=i*Math.PI/8;
            points[i]=new PointF(x+rx*(float)Math.cos(angle),y+ry*(float)Math.sin(angle));
        }
        return points;
    }

    @Test public void reducedGuardTracksNativeJpegBlocks(){
        Bitmap original=stripeChart();
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(192,192);
        pair.passes[0]=1;
        pair.faces[0]=new NaturalFaceFinish.Features(new RectF(6,16,92,112),null,
                ring(66,56,9,5),null,null,null,null,null,0,0,0);
        ReviewGeometry geometry=new ReviewGeometry(null,null,null,pair);
        int changed=0;
        try{
            for(int start:new int[]{73,77}){
                pair.faces[1]=new NaturalFaceFinish.Features(new RectF(start,16,160,112),null,
                        null,null,null,null,null,null,0,0,0);
                Bitmap out=geometry.preview(original,false,new Portrait[0],new float[0],384,384,0);
                try{
                    int boundary=start/4*4;
                    for(int y=40;y<72;y++)for(int x=45;x<92;x++){
                        if(x>=boundary)assertEquals(original.getPixel(x,y),out.getPixel(x,y));
                        else if(x>=64&&original.getPixel(x,y)!=out.getPixel(x,y))changed+=start==73?-1:1;
                    }
                }finally{out.recycle();}
            }
            assertTrue("different source blocks "+changed,changed>0);
        }finally{original.recycle();}
    }

    @Test public void fractionalReviewProtectsTheSameSensorBlocksInAllDirections(){
        int w=1283,h=2565;
        float sx=640f/w,sy=1280f/h;
        RectF[] nativeBoxes={new RectF(144,121,604,716),new RectF(485,464,890,912)};
        RectF[] reduced=new RectF[2];
        for(int i=0;i<2;i++){
            RectF r=nativeBoxes[i];
            reduced[i]=new RectF(r.left*sx,r.top*sy,r.right*sx,r.bottom*sy);
        }
        for(int tag=1;tag<=8;tag++){
            PointF origin=ReviewGeometry.sensorOrigin(Photo.rotationDegrees(tag),Photo.isReflected(tag),w,h);
            for(int i=0;i<2;i++){
                PortraitComplexion.Overlap saved=PortraitComplexion.Overlap.forJpeg(nativeBoxes,i,origin);
                PortraitComplexion.Overlap preview=PortraitComplexion.Overlap.forReducedPair(
                        reduced,i,origin,nativeBoxes[1-i],sx,sy);
                for(int y=222;y<370;y++)for(int x=228;x<315;x++)
                    assertEquals(saved.weight((x+.5f)/sx,(y+.5f)/sy)==0,preview.weight(x+.5f,y+.5f)==0);
            }
        }
    }

    private static Bitmap stripeChart(){
        Bitmap image=Bitmap.createBitmap(192,192,Bitmap.Config.ARGB_8888);
        for(int y=0;y<192;y++)for(int x=0;x<192;x++){
            int v=(int)Math.round(13*Math.cos(.91*x)+9*Math.sin(.75*y));
            image.setPixel(x,y,0xff988374+v*0x010101);
        }
        return image;
    }

    @Test public void borderCaptureRetainsVisibleEyeArcAndHalfReplay()throws Exception{
        Bitmap original=stripeChart();
        RectF b=new RectF(0,16,80,112);
        NaturalFaceFinish.Features left=new NaturalFaceFinish.Features(b,null,
                ring(11,56,14,5),null,null,null,null,null,0,0,0);
        NaturalFaceFinish.Features other=new NaturalFaceFinish.Features(new RectF(64,16,144,112),null,
                ring(109,56,14,5),null,null,null,null,null,0,0,0);
        try{
            for(int angle:new int[]{0,90,180,270}){
                Matrix rotate=new Matrix();rotate.setRotate(angle,96,96);
                NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(192,192,
                        Arrays.asList(left.map(rotate),other.map(rotate)));
                Bitmap edited=original.copy(Bitmap.Config.ARGB_8888,true);
                Bitmap half=original.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    assertTrue(plan.applyMeasured(edited,new Matrix(),new Matrix(),null));
                    assertArrayEquals(new int[]{1,1},plan.pairReplay.passes);
                    ByteArrayOutputStream out=new ByteArrayOutputStream();
                    plan.pairReplay.write(new DataOutputStream(out));
                    NaturalFaceFinish.PairReplay.read(new DataInputStream(new ByteArrayInputStream(out.toByteArray()))).applyHalf(half);
                    for(Bitmap result:new Bitmap[]{edited,half}){
                        int first=0,second=0;
                        Matrix inverse=new Matrix();assertTrue(rotate.invert(inverse));
                        float[] pt=new float[2];
                        for(int y=0;y<192;y++)for(int x=0;x<192;x++){
                            if(result.getPixel(x,y)==original.getPixel(x,y))continue;
                            pt[0]=x+.5f;pt[1]=y+.5f;inverse.mapPoints(pt);
                            assertTrue(Math.abs(pt[1]-56)<14);
                            if(pt[0]<34)first++;
                            else{assertTrue(pt[0]>86&&pt[0]<132);second++;}
                        }
                        assertTrue("both arcs "+angle,first>0&&second>0);
                    }
                }finally{edited.recycle();half.recycle();}
            }
        }finally{original.recycle();}
    }

    @Test public void borderOutlineStillExcludesBackgroundWhenPartlyOffscreen(){
        Bitmap original=stripeChart(),edit=original.copy(Bitmap.Config.ARGB_8888,true);
        try{
            NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(new RectF(0,16,80,112),
                    ring(32,64,36,45),ring(38,55,9,4),ring(76,28,2,2),null,null,null,null,0,0,0);
            assertTrue(NaturalFaceFinish.apply(edit,face));
            for(int y=19;y<38;y++)for(int x=66;x<80;x++)
                assertEquals("outside silhouette",original.getPixel(x,y),edit.getPixel(x,y));
        }finally{original.recycle();edit.recycle();}
    }

    @Test public void galleryMirrorKeepsSmallEyeChangesSymmetric(){
        for(int size:new int[]{24,36,48,64,96,144}){
            Bitmap image=Bitmap.createBitmap(192,192,Bitmap.Config.ARGB_8888);
            try{
                RectF b=new RectF(96-size/2,96-size/2,96+size/2,96+size/2);
                NaturalFaceFinish.Features face=new NaturalFaceFinish.Features(b,null,
                        new PointF[]{new PointF(96-size*.23f,96-size*.12f)},
                        new PointF[]{new PointF(96+size*.23f,96-size*.12f)},null,null,null,null,0,0,0);
                image.eraseColor(0xff988374);
                assertFalse(NaturalFaceFinish.apply(image,face));
                for(int y=0;y<192;y++)for(int x=0;x<192;x++){
                    int v=(int)Math.round(12*Math.cos((x-95.5)*.91)+7*Math.sin(.75*y));
                    image.setPixel(x,y,0xff988374+v*0x010101);
                }
                Bitmap before=image.copy(Bitmap.Config.ARGB_8888,false);
                try{
                    assertTrue("detail "+size,NaturalFaceFinish.apply(image,face));
                    for(int y=0;y<192;y++)for(int x=0;x<96;x++){
                        int c=image.getPixel(x,y);
                        assertEquals("mirror "+size,c,image.getPixel(191-x,y));
                        int delta=Math.abs((c&255)-(before.getPixel(x,y)&255));
                        assertTrue(delta<=2);
                        if(!b.contains(x+.5f,y+.5f))assertEquals(0,delta);
                    }
                }finally{before.recycle();}
            }finally{image.recycle();}
        }
    }

    @Test public void gallerySmallPairSurvivesSavedJpegAndComparison()throws Exception{
        Bitmap raw=Bitmap.createBitmap(2049,4096,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        Canvas canvas=new Canvas(raw);
        Paint paint=new Paint();paint.setColor(0xff875d48);
        for(int y=900;y<1150;y+=6)canvas.drawRect(900,y,1150,y+3,paint);
        byte[] jpeg=encode(raw);raw.recycle();
        for(int strength:new int[]{128,255})for(int edge:new int[]{3072,4096}){
            Bitmap source=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(jpeg)),edge);
            Bitmap light=source.copy(Bitmap.Config.ARGB_8888,true);
            Bitmap edit=source.copy(Bitmap.Config.ARGB_8888,true);
            source.recycle();
            float scale=edge/4096f;
            List<GroupSelfie.Face> faces=new ArrayList<>();
            for(int x:new int[]{1000,1036}){
                RectF bounds=new RectF((x-24)*scale,992*scale,(x+24)*scale,1056*scale);
                faces.add(new GroupSelfie.Face(new RectF(bounds.left/edit.getWidth(),bounds.top/edge,
                        bounds.right/edit.getWidth(),bounds.bottom/edge),.96f));
            }
            try{
                StudioAuto.applyFaceLight(light,faces,strength,0,0,new Photo.CaptureSubjects(false,2,0),crop->Collections.emptyList());
                int[] scans={0};
                StudioAuto.applyFaceLight(edit,faces,strength,0,0,new Photo.CaptureSubjects(false,2,0),crop->{
                    scans[0]++;
                    float unit=440f/(64*1.4f),cx=48*.74f*unit;
                    RectF b=new RectF(cx-24*unit,220-32*unit,cx+24*unit,220+32*unit);
                    return Collections.singletonList(new NaturalFaceFinish.Features(b,null,
                            new PointF[]{new PointF(cx-11*unit,220-8*unit)},
                            new PointF[]{new PointF(cx+11*unit,220-8*unit)},null,null,null,null,0,0,0));
                });
                assertEquals(2,scans[0]);
                checkEyeDelta(light,edit);
                byte[] plain=StudioEffects.jpeg(light,true),finished=StudioEffects.jpeg(edit,true);
                for(int limit:new int[]{edge,1600}){
                    Bitmap a=limit==1600?AiPhotoFiles.preview(plain,800,1600):AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(plain)),limit);
                    Bitmap b=limit==1600?AiPhotoFiles.preview(finished,800,1600):AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(finished)),limit);
                    try{checkEyeDelta(a,b);}finally{a.recycle();b.recycle();}
                }
            }finally{light.recycle();edit.recycle();}
        }
    }

    private static void checkEyeDelta(Bitmap a,Bitmap b){
        int left=0,right=0,overlap=0;
        float scale=b.getHeight()/4096f;
        for(int y=(int)(990*scale);y<1056*scale;y++)for(int x=(int)(964*scale);x<1072*scale;x++){
            if(a.getPixel(x,y)==b.getPixel(x,y))continue;
            if(x+.5f<1012*scale)left++;
            else if(x+.5f>=1024*scale)right++;
            else overlap++;
        }
        assertTrue("eyes "+b.getHeight(),left>0&&right>0);
        assertEquals(0,overlap);
    }

    @Test public void galleryGridKeepsOriginalAndSavedEdgesAligned()throws Exception{
        Bitmap raw=Bitmap.createBitmap(2049,4096,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        byte[] jpeg=encode(raw);raw.recycle();
        for(int tag:new int[]{1,7}){
            byte[] input=new JpegSource(jpeg).oriented(tag);
            for(int edge:new int[]{3072,4096}){
                Bitmap output=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(input)),edge);
                byte[] saved=encode(output);output.recycle();
                for(int limit:new int[]{AiPhotoFiles.PREVIEW_EDGE,1280}){
                    Bitmap original=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(input)),limit);
                    Bitmap result=AiPhotoFiles.preview(saved,original.getWidth(),original.getHeight());
                    try{
                        assertEquals(original.getWidth(),result.getWidth());
                        assertEquals(original.getHeight(),result.getHeight());
                    }finally{original.recycle();result.recycle();}
                }
            }
        }
    }

    @Test public void galleryAutoUsesOnlyVerifiedPairDetailsAndRetainsLightOnFailure()throws Exception{
        Bitmap raw=Bitmap.createBitmap(400,320,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        Canvas canvas=new Canvas(raw);
        Paint paint=new Paint();paint.setColor(0xff875d48);
        for(int y=0;y<320;y+=6)canvas.drawRect(0,y,400,y+3,paint);
        byte[] jpeg=encode(raw);raw.recycle();
        Bitmap source=AiPhotoFiles.preview(jpeg);
        List<GroupSelfie.Face> boxes=new ArrayList<>();
        List<NaturalFaceFinish.Features> marks=new ArrayList<>();
        for(int x:new int[]{155,245}){
            RectF b=new RectF(x-60,64,x+60,224);
            boxes.add(new GroupSelfie.Face(new RectF(b.left/400,b.top/320,b.right/400,b.bottom/320),.96f));
            marks.add(new NaturalFaceFinish.Features(b,null,
                    new PointF[]{new PointF(x-27,121)},new PointF[]{new PointF(x+27,121)},null,null,
                    null,null,0,0,0));
        }
        Bitmap light=source.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap first=null;
        try{
            assertTrue(StudioAuto.applyFaceLight(light,boxes,255,0,0,new Photo.CaptureSubjects(false,2,0),b->Collections.emptyList()));
            for(int mode=0;mode<10;mode++){
                final int scenario=mode;
                int[] scans={0};
                Bitmap output=source.copy(Bitmap.Config.ARGB_8888,true);
                try{
                    Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,mode==9?3:2,0);
                    assertTrue(StudioAuto.applyFaceLight(output,boxes,255,0,0,subjects,b->{
                        assertTrue(light.sameAs(output));
                        assertEquals(349,b.getWidth());
                        assertEquals(440,b.getHeight());
                        // Return coordinates on the detector's actual expanded crop.
                        float x=boxes.get(scans[0]++).bounds.centerX()*400;
                        Matrix local=new Matrix();
                        local.setTranslate(88.8f-x,-32);
                        local.postScale(440f/224,440f/224);
                        NaturalFaceFinish.Features a=marks.get(0).map(local),z=marks.get(1).map(local);
                        if(scenario==8&&scans[0]==2){
                            NaturalFaceFinish.Features third=new NaturalFaceFinish.Features(
                                    new RectF(133,33,177,78),null,null,null,null,null,null,null,0,0,0);
                            return Arrays.asList(a,third.map(local));
                        }
                        if(scenario>=5&&scans[0]==2){
                            // Only one partner is unsafe. Neither should be sharpened.
                            a=new NaturalFaceFinish.Features(a.bounds,null,a.leftEye,a.rightEye,null,null,
                                    null,null,scenario==5?69:0,scenario==6?-54:0,scenario==7?Float.NaN:0);
                        }
                        if(scenario==2)return Collections.singletonList(a);
                        if(scenario==3&&scans[0]==2)throw new IOException("missing second crop");
                        if(scenario==4)return Arrays.asList(a,a,z);
                        return Arrays.asList(a,z);
                    }));
                    assertEquals(mode==9?0:2,scans[0]);
                    assertEquals("body gate "+mode,mode<8,StudioAuto.allowPair(boxes,subjects));
                    if(mode>=2){
                        assertTrue("lighting only "+mode,light.sameAs(output));
                        continue;
                    }
                    int left=0,right=0;
                    for(int y=0;y<320;y++)for(int x=0;x<400;x++){
                        if(output.getPixel(x,y)==light.getPixel(x,y))continue;
                        assertTrue(x<185||x>=215);
                        assertTrue(Math.abs(y-121)<18);
                        if(x<185)left++;else right++;
                    }
                    assertTrue("both measured eyes",left>0&&right>0);
                    if(mode==0){
                        first=output.copy(Bitmap.Config.ARGB_8888,false);
                        Collections.reverse(boxes);
                    }else assertTrue(first.sameAs(output));
                }finally{output.recycle();}
            }
        }finally{source.recycle();light.recycle();if(first!=null)first.recycle();}
    }

    @Test public void smallFacesWithPairedBodyKeepBothTorsoEditsAndClasp()throws Exception{
        checkBodyReview(false,7);
    }

    @Test public void jointReviewSkipsEmptyGapButRejectsDenseOversizedMesh(){
        Rect frame=new Rect(0,0,3600,1000);
        int cols=120,rows=25;
        float[] vertices=new float[2*(cols+1)*(rows+1)];
        for(int j=0,k=0;j<=rows;j++)for(int i=0;i<=cols;i++){
            vertices[k++]=30*i;
            vertices[k++]=40*j;
        }
        for(int i:new int[]{10,110})vertices[2*(12*(cols+1)+i)]+=.5f;
        DetailMeshSampler.PairBands sparse=new DetailMeshSampler.PairBands(frame,cols,rows,vertices,frame,10);
        assertTrue(sparse.fits());
        assertTrue(sparse.band(0).contains(300,480));
        assertTrue(sparse.band(1).contains(3300,480));
        assertNull(sparse.band(2));
        for(int i=1;i<cols;i++)vertices[2*(12*(cols+1)+i)]+=.5f;
        DetailMeshSampler.PairBands oneRow=new DetailMeshSampler.PairBands(frame,cols,rows,vertices,frame,10);
        assertTrue(oneRow.fits());
        assertTrue(oneRow.crop(0).height()<frame.height());
        for(int j=1;j<rows;j++)for(int i=1;i<cols;i++)vertices[2*(j*(cols+1)+i)]+=.5f;
        assertFalse(new DetailMeshSampler.PairBands(frame,cols,rows,vertices,frame,10).fits());
    }

    @Test public void jointReviewRejectsExcessTotalAreaEvenWhenTwelveReadsFit(){
        // Eleven bounded reads suffice, but their combined area exceeds nine tiles.
        Rect frame=new Rect(0,0,2500,1000);
        int cols=100,rows=25;
        float[] vertices=new float[2*(cols+1)*(rows+1)];
        for(int j=0,k=0;j<=rows;j++)for(int i=0;i<=cols;i++){
            vertices[k++]=25*i+(i>0&&i<cols&&j>0&&j<rows?.5f:0);
            vertices[k++]=40*j;
        }
        assertFalse(new DetailMeshSampler.PairBands(frame,cols,rows,vertices,frame,5).fits());
    }

    @Test public void jointReviewOversizedEyeRegionsKeepBothBodiesAndGuardFullFaces()throws Exception{
        checkBodyReview(true,1);
    }

    @Test public void jointReviewReflectedEyesKeepBothBodiesAndGuardFullFaces()throws Exception{
        checkBodyReview(true,7);
    }

    @Test public void jointReviewOddBandsMatchBothTorsoEditsAtFractionalScale()throws Exception{
        checkBodyReview(true,6,1921,2561);
    }

    @Test public void jointReviewFourteenMegapixelPairSkipsFixedBackground()throws Exception{
        checkBodyReview(true,7,3264,4352);
    }

    @Test public void jointReviewTallBodiesUseNativeCellsAtOddHeight()throws Exception{
        checkBodyReview(true,1,2560,3413);
    }

    @Test public void jointReviewTwelveMegapixelReflectedPairUsesNativeCells()throws Exception{
        checkBodyReview(true,7,3024,4032);
    }

    private void checkBodyReview(boolean wide,int tag)throws Exception{
        checkBodyReview(wide,tag,1920,2560);
    }

    private void checkBodyReview(boolean wide,int tag,int width,int height)throws Exception{
        checkBodyReview(wide,tag,width,height,false);
    }

    @Test public void jointReviewSkinAndJawAcrossToneAndNoiseSeam()throws Exception{
        checkBodyReview(true,7,2560,3413,true,.06f,true,true);
    }

    @Test public void jointReviewDenoisedPairKeepsLocalChangesOverReducedTone()throws Exception{
        checkBodyReview(true,7,2560,3413,true);
    }

    private void checkBodyReview(boolean wide,int tag,int width,int height,boolean tone)throws Exception{
        checkBodyReview(wide,tag,width,height,tone,.018f);
    }

    @Test public void largeFillWithTorsoKeepsBothEyesAndLightingAcrossCuts()throws Exception{
        checkBodyReview(true,7,3024,4032,false,.098f);
    }

    @Test public void largeFillOddGalleryReopensWithoutLightingTheClasp()throws Exception{
        checkBodyReview(true,1,2560,3413,false,.112f);
    }

    private static void checkBroadGallery(byte[] control,byte[] saved)throws Exception{
        Bitmap before=AiPhotoFiles.preview(control);
        Bitmap after=AiPhotoFiles.preview(saved);
        try{
            int w=before.getWidth(),h=before.getHeight();
            assertEquals(w,after.getWidth());
            assertEquals(h,after.getHeight());
            int[] a=new int[w],b=new int[w],counts=new int[8];
            for(int y=0;y<h;y++){
                before.getPixels(a,0,w,0,y,w,1);
                after.getPixels(b,0,w,0,y,w,1);
                int row=y*1280/h;
                for(int x=0;x<w;x++)if(a[x]!=b[x]){
                    int col=x*960/w;
                    if(col>=435&&col<525&&row>=100&&row<170)fail("JPEG clasp changed");
                    int side=x<w/2?0:1;
                    if(row>=105&&row<150)counts[side]++;
                    if(row>=190&&row<240)counts[2+side]++;
                    if(row>=292&&row<330)counts[4+side]++;
                    if(row>=410&&row<760)counts[6+side]++;
                }
            }
            for(int count:counts)assertTrue(Arrays.toString(counts),count>0);
        }finally{before.recycle();after.recycle();}
    }

    private void checkBodyReview(boolean wide,int tag,int width,int height,boolean tone,float radius)throws Exception{
        checkBodyReview(wide,tag,width,height,tone,radius,true);
    }

    @Test public void fillOnlyWithPairedBodyKeepsLightingWhenFaceFinishWasSkipped()throws Exception{
        checkBodyReview(false,6,3024,4032,false,.098f,false);
    }

    @Test public void fillOnlyUsesThreeStripsPerFaceAndDiscardsFailedLastRead()throws Exception{
        checkBodyReview(false,1,3024,4032,false,.126f,false);
    }

    private void checkBodyReview(boolean wide,int tag,int width,int height,boolean tone,float radius,
                                 boolean finish)throws Exception{
        checkBodyReview(wide,tag,width,height,tone,radius,finish,false);
    }

    private void checkBodyReview(boolean wide,int tag,int width,int height,boolean tone,float radius,
                                 boolean finish,boolean skin)throws Exception{
        clasp();
        Proportions body=plan(this::raised);
        assertNotNull(body);
        int w=960,h=1280;
        Bitmap raw=Bitmap.createBitmap(tag<5?width:height,tag<5?height:width,Bitmap.Config.ARGB_8888);
        int[] line=new int[raw.getWidth()];
        for(int y=0;y<raw.getHeight();y++){
            for(int x=0;x<line.length;x++){
                int band=(x/5+y/7)%4;
                if(tone){
                    int v=(x*17+y*41+x*y%13)%33-16;
                    line[x]=Color.rgb(106+v,67-v/4,53+band*9);
                }else line[x]=0xff875d4e+0x010101*(band*10);
            }
            raw.setPixels(line,0,line.length,0,y,line.length,1);
        }
        byte[] jpeg=encode(raw);raw.recycle();
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(w,h);
        Portrait[] lights=new Portrait[2];
        for(int i=0;i<2;i++){
            int x=240+i*480;
            lights[i]=new Portrait(x/(float)w,218f/h,radius,.75f,false);
            if(!finish)continue;
            if(skin){
                pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x-115,102,x+115,294),
                        ring(x,198,108,93),ring(x-36,180,8,4),ring(x+36,180,8,4),
                        new PointF[]{new PointF(x,204)},ring(x,237,14,5),
                        new PointF(x-41,213),new PointF(x+41,213),0,0,0);
                pair.passes[i]=3;
                continue;
            }
            if(wide){
                pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x-115,102,x+115,294),null,
                        ring(x-16,213,4,3),ring(x+16,213,4,3),null,null,null,null,0,0,0);
                pair.passes[i]=1;
                continue;
            }
            pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x-11,202,x+11,234),null,
                    new PointF[]{new PointF(x-5,213)},new PointF[]{new PointF(x+5,213)},
                    null,null,new PointF(x-5,222),new PointF(x+5,222),0,0,0);
            pair.passes[i]=3;
        }
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/small-body");
        float[] gains={.15f,.19f};
        float[] matrix=tone?PortraitTone.WINDOW.matrix:null;
        AutoToneCurve curve=tone?new AutoToneCurve(new int[]{0xff131313,0xff4b4040,0xff514333,0xffeeeeee}):null;
        ReviewEdits.remember(context,uri,jpeg,tag,true,matrix,curve,lights,gains,
                new ReviewGeometry(null,body,null,finish?pair:null),tone?.5f:0);
        ReviewEdits edits=ReviewEdits.find(context,uri);
        assertTrue(edits.needsNativePreview(w,h,Long.MAX_VALUE));
        assertFalse(edits.needsRegionPreview(w,h,Long.MAX_VALUE));
        assertTrue(edits.needsRegionPreview(w,h,48L<<20));
        Bitmap sensor=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        Bitmap original=edits.preview(),control=Photo.reviewBitmap(sensor,Photo.rotationDegrees(tag),Photo.isReflected(tag));
        Bitmap preview=edits.previewHalf(original);
        int[] reads={0};
        int[] pixels={0};
        Bitmap partial=edits.regionPreview(original,r->{
            assertTrue((long)r.width()*r.height()<=512*512);
            pixels[0]+=r.width()*r.height();
            reads[0]++;
            return Bitmap.createBitmap(sensor,r.left,r.top,r.width(),r.height());
        });
        assertNotNull(partial);
        if(skin)assertEquals(10,reads[0]);
        else if(width==3264){
            assertTrue("native torso reads",reads[0]>10&&reads[0]<=14);
            assertTrue("skip fixed background",pixels[0]<2500000);
        }else if(!finish)assertEquals(radius>.12f?14:12,reads[0]);
        else if(radius>.09f)assertTrue("bounded face strips",reads[0]>10&&reads[0]<=14);
        else assertTrue("body and face bands",reads[0]>2&&reads[0]<=(width>1921?10:6));
        if(tag==1){
            int failAt=radius>.09f?reads[0]:2;
            int[] attempts={0};
            assertNull(edits.regionPreview(original,r->++attempts[0]==failAt?null:
                    Bitmap.createBitmap(sensor,r.left,r.top,r.width(),r.height())));
            Bitmap clean=edits.preview();
            try{assertTrue(original.sameAs(clean));}finally{clean.recycle();}
        }
        if(skin){
            // Subtract the exact same tone, lighting and torso edits. A lit
            // face alone must not count as successful skin or detail replay.
            android.net.Uri alternate=android.net.Uri.parse("content://focus/one-pass");
            for(int pass:new int[]{1,2}){
                Arrays.fill(pair.passes,3-pass);
                ReviewEdits.remember(context,alternate,jpeg,tag,true,matrix,curve,lights,gains,
                        new ReviewGeometry(null,body,null,pair),.5f);
                Bitmap other=ReviewEdits.find(context,alternate).regionPreview(original,r->
                        Bitmap.createBitmap(sensor,r.left,r.top,r.width(),r.height()));
                assertNotNull(other);
                try{
                    for(int cx:new int[]{240,720}){
                        int n=0;
                        for(int y=125;y<292;y++)for(int x=cx-110;x<cx+110;x++)
                            if(partial.getPixel(x,y)!=other.getPixel(x,y))n++;
                        assertTrue("missing pass "+pass+" at "+cx,n>0);
                    }
                }finally{other.recycle();}
            }
            Arrays.fill(pair.passes,3);
        }
        // Compare local changes against each path's own global tone. At this
        // scale only the full-resolution path includes native chroma cleanup.
        Bitmap base=original,reference=control;
        if(tone){
            Bitmap clean=sensor.copy(Bitmap.Config.ARGB_8888,true);
            base=original.copy(Bitmap.Config.ARGB_8888,true);
            try{
                assertTrue(ShadowChroma.apply(clean,.25f));
                float[] half=new ColorMatrix().getArray();
                for(int i=0;i<20;i++)half[i]=(half[i]+matrix[i])*.5f;
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                curve.writeHalf(new DataOutputStream(bytes));
                AutoToneCurve weak=new AutoToneCurve(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())));
                NativePhoto.applyTone(clean,half,weak);
                NativePhoto.applyTone(base,half,weak);
                assertFalse(original.sameAs(base));
                Bitmap fallback=edits.reducedPreview(original);
                Bitmap expected=new ReviewGeometry(null,body,null,finish?pair:null).preview(
                        base,Photo.isReflected(tag),lights,new float[]{.075f,.095f},width,height,Photo.rotationDegrees(tag));
                Bitmap untouched=edits.preview();
                try{
                    assertTrue("low-memory pair",expected.sameAs(fallback));
                    assertTrue("original retained",original.sameAs(untouched));
                    assertFalse(base.sameAs(fallback));
                }finally{untouched.recycle();expected.recycle();fallback.recycle();}
                reference=Photo.reviewBitmap(clean,Photo.rotationDegrees(tag),Photo.isReflected(tag));
            }finally{clean.recycle();}
        }
        byte[] recompressed=radius>.09f&&!tone?new JpegSource(encode(sensor)).oriented(tag):null;
        sensor.recycle();
        NativePhoto.Edited saved=edits.halfCopy(jpeg,new JpegSource(jpeg));
        Bitmap stored=saved.review;
        Bitmap projected=original.copy(Bitmap.Config.ARGB_8888,true);
        try{
            if(recompressed!=null)checkBroadGallery(recompressed,saved.jpeg);
            assertFalse(body.applyReview(projected,.5f,width,height,new Rect[]{new Rect(0,0,width,height)}));
            assertTrue(original.sameAs(projected));
            assertTrue(body.applyReview(projected,.5f,width,height));
            int[] counts=new int[4];
            int[] a=new int[w],b=new int[w],c=new int[w],d=new int[w],e=new int[w],f=new int[w];
            int[] reducedTone=new int[w],nativeTone=new int[w];
            for(int y=0;y<h;y++){
                base.getPixels(reducedTone,0,w,0,y,w,1);
                reference.getPixels(nativeTone,0,w,0,y,w,1);
                original.getPixels(a,0,w,0,y,w,1);
                preview.getPixels(b,0,w,0,y,w,1);
                control.getPixels(c,0,w,0,y,w,1);
                stored.getPixels(d,0,w,0,y,w,1);
                partial.getPixels(e,0,w,0,y,w,1);
                projected.getPixels(f,0,w,0,y,w,1);
                for(int x=0;x<w;x++){
                    assertEquals(d[x]-c[x],b[x]-a[x]);
                    assertEquals(d[x]-nativeTone[x],e[x]-reducedTone[x]);
                    if(y<300)assertEquals(a[x],f[x]);
                    if(x>=435&&x<525&&y>=100&&y<170)assertEquals(reducedTone[x],e[x]);
                    if(e[x]!=reducedTone[x])counts[(x<w/2?0:1)+(y<300?0:2)]++;
                }
            }
            for(int count:counts)assertTrue(Arrays.toString(counts),count>0);
            if(!finish){
                // The original fill extent is still protected before any strip is decoded.
                lights[0]=new Portrait(.25f,.32f,radius,.75f,false);
                ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,lights,gains,new ReviewGeometry(null,body,null));
                ReviewEdits conflict=ReviewEdits.find(context,uri);
                assertTrue(conflict.needsRegionPreview(w,h,48L<<20));
                assertNull(conflict.regionPreview(original,r->{fail("lighting intersects torso");return null;}));
            }else if(wide){
                // Eyes remain clear, but the original face now crosses the active torso.
                pair.faces[0].bounds.bottom=465;
                ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,lights,gains,new ReviewGeometry(null,body,null,pair));
                ReviewEdits conflict=ReviewEdits.find(context,uri);
                assertNull(conflict.regionPreview(original,r->{fail("read before checking overlap");return null;}));
            }
        }finally{
            if(tone){base.recycle();reference.recycle();}
            original.recycle();preview.recycle();control.recycle();
            stored.recycle();partial.recycle();projected.recycle();
        }
    }

    @Test public void smallFacesAboveNativeBudgetUseTheFullFrameSamplingGrid()throws Exception{
        checkLargePair(false,0);
    }

    @Test public void smallFacesRetainLocalChangesOnTopOfReducedAutoTone()throws Exception{
        checkLargePair(true,0);
    }

    @Test public void smallFacesUseDenoisedSamplesBeforeAutoToneAndLighting()throws Exception{
        checkLargePair(true,.52f);
    }

    private void checkLargePair(boolean tone,float noise)throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/large-pair");
        // 18 MP with a non-integer reduction. Texture near both eyes, flat background.
        Bitmap raw=Bitmap.createBitmap(3000,6000,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffaa806b);
        Canvas canvas=new Canvas(raw);
        Paint paint=new Paint();paint.setColor(0xff875d48);
        for(int y=850;y<1100;y+=7)canvas.drawRect(0,y,3000,y+3,paint);
        if(noise>0){
            Random random=new Random(72);
            for(int start:new int[]{410,2380}){
                int[] pixels=new int[210*230];
                for(int i=0;i<pixels.length;i++){
                    int v=random.nextInt(41)-20;
                    pixels[i]=Color.rgb(118+v,72-v/4,53+random.nextInt(37));
                }
                raw.setPixels(pixels,0,210,start,875,210,230);
            }
        }
        byte[] jpeg=encode(raw);raw.recycle();
        NaturalFaceFinish.PairReplay pair=new NaturalFaceFinish.PairReplay(640,1280);
        for(int i=0;i<2;i++){
            int x=110+420*i;
            pair.faces[i]=new NaturalFaceFinish.Features(new RectF(x-11,195,x+11,227),null,
                    new PointF[]{new PointF(x-5,206)},new PointF[]{new PointF(x+5,206)},
                    null,null,new PointF(x-5,215),new PointF(x+5,215),0,0,0);
            pair.passes[i]=3;
        }
        Portrait[] lights={new Portrait(530/640f,211/1280f,.028f,.5f,false),
                new Portrait(110/640f,211/1280f,.028f,.5f,false)};
        float[] gains={.23f,.18f};
        float[] matrix=tone?PortraitTone.WINDOW.matrix:null;
        AutoToneCurve curve=tone?new AutoToneCurve(new int[]{0xff131313,0xff4b4040,0xff514333,0xffeeeeee}):null;
        ReviewEdits.remember(context,uri,jpeg,1,false,matrix,curve,lights,gains,
                new ReviewGeometry(null,null,null,pair),noise);
        ReviewEdits edits=ReviewEdits.find(context,uri);
        assertFalse(edits.needsNativePreview(640,1280,Long.MAX_VALUE));
        assertTrue(edits.needsRegionPreview(640,1280,32L<<20));
        Bitmap original=edits.preview();
        BitmapFactory.Options options=new BitmapFactory.Options();options.inMutable=true;
        Bitmap source=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,options);
        int[] calls={0};
        ReviewEdits.RegionSource reader=r->{
            calls[0]++;
            assertTrue(r.width()*r.height()<50000);
            return Bitmap.createBitmap(source,r.left,r.top,r.width(),r.height());
        };
        Bitmap result=edits.regionPreview(original,reader);
        assertNotNull(result);
        assertEquals(2,calls[0]);
        calls[0]=0;
        Bitmap compact=edits.regionPreview(original,reader,8L<<20);
        assertNotNull("18 MP compact preview",compact);
        try{
            assertEquals(2,calls[0]);
            assertTrue(result.sameAs(compact));
            assertFalse(edits.needsRegionPreview(640,1280,4L<<20));
        }finally{compact.recycle();}
        calls[0]=0;
        assertNull(edits.regionPreview(original,r->calls[0]==1?null:reader.read(r)));
        calls[0]=0;
        assertNull(edits.regionPreview(original,r->{
            if(calls[0]==1)throw new IllegalArgumentException("region unavailable");
            return reader.read(r);
        }));
        Bitmap baseline=original.copy(Bitmap.Config.ARGB_8888,true);
        // At this reduction the preview noise strength is zero, but the
        // reference for the face passes still includes the native denoise.
        if(noise>0)assertTrue(ShadowChroma.apply(source,noise*.5f));
        if(tone){
            assertTrue(curve.changes);
            float[] half=new ColorMatrix().getArray();
            for(int i=0;i<20;i++)half[i]=(half[i]+matrix[i])*.5f;
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            curve.writeHalf(new DataOutputStream(bytes));
            AutoToneCurve weak=new AutoToneCurve(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())));
            NativePhoto.applyTone(source,half,weak);
            NativePhoto.applyTone(baseline,half,weak);
            assertFalse(original.sameAs(baseline));
        }
        Bitmap control=Photo.reviewBitmap(source,0,false);
        for(int i=0;i<2;i++)assertTrue(lights[i].fillShadows(source,gains[i]*.5f));
        Bitmap lit=Photo.reviewBitmap(source,0,false);
        pair.applyHalf(source);
        Bitmap expected=Photo.reviewBitmap(source,0,false);
        source.recycle();
        try{
            int left=0,right=0,detailLeft=0,detailRight=0;
            int[] a=new int[640],b=new int[640],c=new int[640],d=new int[640];
            for(int y=0;y<1280;y++){
                baseline.getPixels(a,0,640,0,y,640,1);
                result.getPixels(b,0,640,0,y,640,1);
                control.getPixels(c,0,640,0,y,640,1);
                expected.getPixels(d,0,640,0,y,640,1);
                for(int x=0;x<640;x++){
                    assertEquals(d[x]-c[x],b[x]-a[x]);
                    if(y>=195&&y<227&&lit.getPixel(x,y)!=d[x]){
                        if(x<320)detailLeft++;else detailRight++;
                    }
                    if(a[x]!=b[x]){
                        if(x<320)left++;else right++;
                    }
                }
            }
            assertTrue(left>0&&right>0);
            assertTrue("face changes after lighting "+detailLeft+"/"+detailRight,detailLeft>0&&detailRight>0);
        }finally{original.recycle();baseline.recycle();result.recycle();lit.recycle();control.recycle();expected.recycle();}
    }

    @Test public void smallOverlapKeepsBothEyePassesOnReducedReview()throws Exception{
        checkOverlap(1280,2560,1,2,3,4,5,6,7,8);
    }

    @Test public void oddCaptureKeepsTheSameEyeGridAfterCacheReload()throws Exception{
        checkOverlap(1283,2564,1,7);
        checkOverlap(1279,2560,2,6);
    }

    private void checkOverlap(int width,int height,int... tags)throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/small-pair");
        for(int tag:tags){
            Bitmap raw=Bitmap.createBitmap(tag<5?width:height,tag<5?height:width,Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(raw);
            Paint paint=new Paint();
            raw.eraseColor(0xffaa806b);
            paint.setColor(0xff875d48);
            for(int y=0;y<height;y+=6){
                int start=tag==3||tag==4||tag>=7?height-y-3:y;
                if(tag<5)canvas.drawRect(0,start,width,start+3,paint);
                else canvas.drawRect(start,0,start+3,width,paint);
            }
            byte[] jpeg=encode(raw);raw.recycle();
            List<NaturalFaceFinish.Features> faces=new ArrayList<>();
            for(int x:new int[]{311,329}){
                faces.add(new NaturalFaceFinish.Features(new RectF(x-11,195,x+11,227),null,
                        new PointF[]{new PointF(x-5,206)},new PointF[]{new PointF(x+5,206)},
                        null,null,null,null,0,0,0));
            }
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(640,1280,faces);
            Bitmap source=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            Bitmap control=Photo.reviewBitmap(source,Photo.rotationDegrees(tag),Photo.isReflected(tag));
            Bitmap full=source.copy(Bitmap.Config.ARGB_8888,true);

            try{
                assertTrue(plan.applyTo(full,Photo.rotationDegrees(tag),Photo.isReflected(tag)));
                assertArrayEquals(new int[]{1,1},plan.pairReplay.passes);
            }finally{full.recycle();}
            ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,
                    new ReviewGeometry(null,null,null,plan.pairReplay));
            ReviewEdits edits=ReviewEdits.find(context,uri);
            assertFalse(edits.needsNativePreview(640,1280,0));
            assertFalse(edits.needsNativePreview(639,1280,Long.MAX_VALUE));
            assertFalse(edits.needsNativePreview(1280,2560,Long.MAX_VALUE));
            assertTrue(edits.needsNativePreview(640,1280,Long.MAX_VALUE));
            Bitmap original=edits.preview(),preview=edits.previewHalf(original);
            assertEquals("JPEG "+width+"x"+height,control.getWidth(),original.getWidth());
            assertEquals(control.getHeight(),original.getHeight());
            assertTrue(edits.needsRegionPreview(640,1280,32L<<20));
            assertFalse(edits.needsNativePreview(640,1280,32L<<20));
            assertFalse(edits.needsRegionPreview(640,1280,0));
            assertFalse(edits.needsRegionPreview(639,1280,Long.MAX_VALUE));
            // SDK 30's Robolectric region decoder returns empty pixels. Supply
            // actual JPEG pixels to exercise the same sensor crop and replay.
            Bitmap patch=edits.regionPreview(original,rect->{
                assertTrue(rect.width()*rect.height()<16000);
                return Bitmap.createBitmap(source,rect.left,rect.top,rect.width(),rect.height());
            });
            try{
                assertNotNull(patch);
                assertTrue("region "+tag,preview.sameAs(patch));
                assertNull(edits.regionPreview(original,rect->null));
            }finally{source.recycle();if(patch!=null)patch.recycle();}
            NativePhoto.Edited stored=edits.halfCopy(jpeg,new JpegSource(jpeg));
            try{
                assertFalse(NaturalFaceFinish.apply(original,faces.get(0)));
                checkSmallEyes(control,stored.review,"saved "+tag);
                checkSmallEyes(original,preview,"preview "+tag);
                if(tag==1||tag==7)checkReopenedPair(stored.jpeg,(int)Math.round(1600.0*width/height));
                int[] a=new int[640],b=new int[640],c=new int[640],d=new int[640];
                for(int y=0;y<1280;y++){
                    original.getPixels(a,0,640,0,y,640,1);
                    preview.getPixels(b,0,640,0,y,640,1);
                    control.getPixels(c,0,640,0,y,640,1);
                    stored.review.getPixels(d,0,640,0,y,640,1);
                    for(int x=0;x<640;x++)assertEquals(d[x]-c[x],b[x]-a[x]);
                }
            }finally{original.recycle();control.recycle();preview.recycle();stored.review.recycle();}
        }
    }

    // The gallery uses normalized boxes and its own 1600px decode.
    private static void checkReopenedPair(byte[] jpeg,int galleryWidth)throws Exception{
        Bitmap image=AiPhotoFiles.preview(jpeg);
        Bitmap result=image.copy(Bitmap.Config.ARGB_8888,true);
        try{
            assertEquals(galleryWidth,image.getWidth());
            assertEquals(1600,image.getHeight());
            List<GroupSelfie.Face> faces=new ArrayList<>();
            for(int x:new int[]{311,329})
                faces.add(new GroupSelfie.Face(new RectF((x-11)/640f,195/1280f,(x+11)/640f,227/1280f),.97f));
            assertTrue(StudioAuto.applyFaceLight(result,faces,128,0,0));
            int left=0,right=0;
            for(int y=219;y<300;y++)for(int x=350;x<450;x++){
                if(image.getPixel(x,y)==result.getPixel(x,y))continue;
                float u=(x+.5f)/galleryWidth,v=(y+.5f)/1600;
                boolean a=faces.get(0).bounds.contains(u,v),b=faces.get(1).bounds.contains(u,v);
                assertTrue(a!=b);
                if(a)left++;else right++;
            }
            assertTrue(left>0&&right>0);
        }finally{image.recycle();result.recycle();}
    }

    private static void checkSmallEyes(Bitmap before,Bitmap after,String stage){
        int left=0,right=0;
        for(int y=186;y<239;y++)for(int x=288;x<350;x++){
            if(before.getPixel(x,y)==after.getPixel(x,y))continue;
            assertTrue(stage+" leaked at "+x+","+y,y>=195&&y<227&&x>=300&&x<340&&(x<318||x>=322));
            if(x<318)left++;else right++;
        }
        assertTrue(stage+" changed "+left+" / "+right,left>0&&right>0);
    }

    private void checkHalfPair(byte[] jpeg,JpegSource source,int tag,Bitmap original,
                               NaturalFaceFinish.Plan finish,Proportions pair,Portrait[] lights,float[] gains)throws Exception{
        ColorSpace space=ColorSpace.get(ColorSpace.Named.SRGB);
        Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,2,2);
        ReviewGeometry body=pair==null?null:new ReviewGeometry(null,pair,null);
        ReviewGeometry shape=Photo.pairReview(finish,body,subjects,space,false,null,1);
        assertNotNull(shape);
        assertNull(Photo.pairReview(finish,body,subjects,space,true,null,1));
        assertNull(Photo.pairReview(finish,body,subjects,space,false,null,2));
        assertNull(Photo.pairReview(finish,body,subjects,ColorSpace.get(ColorSpace.Named.DISPLAY_P3),false,null,1));
        assertNull(Photo.pairReview(finish,new ReviewGeometry(null,pair,new byte[128*128]),subjects,space,false,null,1));
        subjects.observe(3);
        assertNull(Photo.pairReview(finish,body,subjects,space,false,null,1));
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/pair-face-review");
        float[] matrix=pair==null?null:PortraitTone.WINDOW.matrix;
        ReviewEdits.remember(context,uri,jpeg,tag,true,matrix,null,lights,gains,shape);
        ReviewEdits saved=ReviewEdits.find(context,uri);
        assertNotNull(saved);
        assertTrue(saved.hasHalf());
        Bitmap expected=original.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap weak=saved.previewHalf(original);
        NativePhoto.Edited copy=saved.halfCopy(jpeg,source);
        assertNotNull(copy);
        try{
            if(matrix!=null){
                float[] half=new ColorMatrix().getArray();
                for(int i=0;i<20;i++)half[i]=(half[i]+matrix[i])*.5f;
                NativePhoto.applyTone(expected,half,null);
            }
            if(lights!=null)for(int i=0;i<lights.length;i++)lights[i].fillShadows(expected,gains[i]*.5f);
            if(pair!=null)assertTrue(pair.apply(expected,.5f));
            int[] before=new int[expected.getWidth()*expected.getHeight()];
            expected.getPixels(before,0,expected.getWidth(),0,0,expected.getWidth(),expected.getHeight());
            finish.pairReplay.applyHalf(expected);
            int[] after=new int[before.length];
            expected.getPixels(after,0,expected.getWidth(),0,0,expected.getWidth(),expected.getHeight());
            int left=0,right=0;
            for(int i=0;i<before.length;i++)if(before[i]!=after[i]){
                int x=i%expected.getWidth(),y=i/expected.getWidth();
                assertTrue(y<expected.getHeight()*.25f);
                if(x<expected.getWidth()/2)left++;else right++;
            }
            assertTrue(left>0&&right>0);
            weak.getPixels(before,0,weak.getWidth(),0,0,weak.getWidth(),weak.getHeight());
            assertArrayEquals("preview "+tag,after,before);
            copy.review.getPixels(before,0,weak.getWidth(),0,0,weak.getWidth(),weak.getHeight());
            assertArrayEquals("copy "+tag,after,before);
            Bitmap replay=saved.previewHalf(original);
            try{assertTrue(weak.sameAs(replay));}finally{replay.recycle();}
            Bitmap reopened=AiPhotoFiles.preview(copy.jpeg);
            try{
                assertEquals(expected.getWidth(),reopened.getWidth());
                assertEquals(expected.getHeight(),reopened.getHeight());
                assertFalse(reopened.sameAs(original));
            }finally{reopened.recycle();}
        }finally{weak.recycle();expected.recycle();copy.review.recycle();}
        if(tag==1){
            ReviewEdits.remember(context,uri,jpeg,tag,true,matrix,null,lights,gains,shape);
            assertThrows(IOException.class,saved::preview);
            ReviewEdits current=ReviewEdits.find(context,uri);
            ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,null);
            assertThrows(IOException.class,current::preview);
            assertFalse(ReviewEdits.find(context,uri).hasHalf());
        }
    }

    @Test public void galleryStripsMatchScalarBlendingAcrossTheFinalShortRow(){
        int w=257,h=35;
        int[] pixels=new int[w*h];
        Random random=new Random(116);
        for(int i=0;i<pixels.length;i++)pixels[i]=random.nextInt();
        Bitmap src=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
        try{
            src.getPixels(pixels,0,w,0,0,w,h);
            AutoToneCurve curve=new AutoToneCurve(pixels);
            for(PortraitTone tone:new PortraitTone[]{null,PortraitTone.WINDOW})
                for(int strength:new int[]{1,128,255}){
                    int[] target=pixels.clone();
                    boolean changed=false;
                    for(int i=0;i<target.length;i++){
                        int after=tone==null?curve.apply(pixels[i]):Photo.tonePixel(pixels[i],tone.matrix,curve);
                        target[i]=StudioEffects.blend(pixels[i],after,strength);
                        changed|=target[i]!=pixels[i];
                    }
                    Bitmap reference=Bitmap.createBitmap(target,w,h,Bitmap.Config.ARGB_8888);
                    Bitmap result=src.copy(Bitmap.Config.ARGB_8888,true);
                    try{
                        assertEquals(changed,StudioAuto.applyTone(result,result,tone,curve,strength));
                        assertTrue(reference.sameAs(result));
                    }finally{reference.recycle();result.recycle();}
                }
        }finally{src.recycle();}
    }

    @Test public void foldedPairBelowVisibilityStillGetsToneAndBothFacePasses()throws Exception{
        Proportions pair=waistFold(9,0);
        assertNotNull(pair);
        int w=960,h=1280;
        int[] pixels=new int[w*h];
        for(int i=0;i<pixels.length;i++){
            int x=i%w,y=i/w;
            pixels[i]=y<h/3?0xff875d4e+0x010101*((x/7+y/9)%4*10):x<w/2?0xff292929:0xffc6c6c6;
        }
        Bitmap raw=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
        byte[] jpeg=encode(raw);raw.recycle();
        Bitmap original=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        Bitmap gallery=original.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap expected=original.copy(Bitmap.Config.ARGB_8888,true);
        try{
            int[] samples=PreviewPyramid.meter(original);
            PortraitTone tone=PortraitTone.measure(samples,64,64);
            assertNotNull(tone);
            AutoToneCurve curve=new AutoToneCurve(samples,true,tone,false);
            assertTrue(StudioAuto.applyTone(original,gallery,tone,curve,255));
            NativePhoto.applyTone(expected,tone.matrix,curve);
            assertTrue(expected.sameAs(gallery));
            assertNotEquals(original.getPixel(100,800),gallery.getPixel(100,800));
            assertTrue(StudioAuto.applyFaceLight(gallery,faces,255,0,0));
            Bitmap lit=gallery.copy(Bitmap.Config.ARGB_8888,false);
            try{
                assertFalse(pair.apply(gallery));
                assertTrue(lit.sameAs(gallery));
            }finally{lit.recycle();}
            List<NaturalFaceFinish.Features> features=new ArrayList<>();
            for(GroupSelfie.Face face:faces){
                RectF b=face.bounds;
                float x=w*b.centerX();
                features.add(new NaturalFaceFinish.Features(new RectF(w*b.left,h*b.top,w*b.right,h*b.bottom),
                        null,null,null,null,null,new PointF(x-20,230),new PointF(x+20,230),0,0,0));
            }
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(w,h,features);
            NativePhoto.Edited edited=NativePhoto.edit(jpeg,new JpegSource(jpeg),ColorSpace.get(ColorSpace.Named.SRGB),
                    0,false,tone.matrix,curve,null,null,false,1,null,plan,null,0,pair);
            assertNotNull(edited);
            try{
                assertFalse(edited.pairChange);
                checkHalfPair(jpeg,new JpegSource(jpeg),1,original,plan,null,null,null);
                assertTrue(edited.faceChange);
                for(Bitmap result:new Bitmap[]{gallery,edited.review}){
                    int[] row=new int[w],ref=new int[w];
                    int left=0,right=0;
                    for(int y=0;y<h;y++){
                        expected.getPixels(ref,0,w,0,y,w,1);
                        result.getPixels(row,0,w,0,y,w,1);
                        for(int x=0;x<w;x++)if(row[x]!=ref[x]){
                            assertTrue(y<h*.27f&&Math.abs(x/(float)w-(x<w/2?.25f:.75f))<.09f);
                            if(x<w/2)left++;else right++;
                        }
                    }
                    assertTrue(left>0&&right>0);
                }
            }finally{edited.review.recycle();}
        }finally{expected.recycle();original.recycle();gallery.recycle();}
    }

    private Bitmap image,mask;
    private List<GroupSelfie.Face> faces;
    private int calls,faceRetries,turnRetries;
    @Test public void nativeRetryDiscardsPartialPairAndDoesNotApplyLightTwice()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        int w=720,h=960;
        int[] pixels=new int[w*h];
        for(int i=0;i<pixels.length;i++)pixels[i]=0xff865847+0x010101*((i%h/4+i/h/8)%3*12);
        Bitmap raw=Bitmap.createBitmap(pixels,h,w,Bitmap.Config.ARGB_8888);
        byte[] jpeg=encode(raw);raw.recycle();
        byte[] pristine=jpeg.clone();
        JpegSource source=new JpegSource(jpeg);
        ColorSpace space=ColorSpace.get(ColorSpace.Named.SRGB);
        Portrait[] lights={new Portrait(.25f,.17f,.07f,.75f,false),new Portrait(.75f,.17f,.07f,.75f,false)};
        float[] gains={.18f,.09f};
        List<NaturalFaceFinish.Features> faces=new ArrayList<>();
        for(Portrait light:lights){
            float x=w*light.x;
            faces.add(new NaturalFaceFinish.Features(new RectF(x-36,106,x+36,220),
                    null,null,null,null,null,new PointF(x-16,176),new PointF(x+16,176),0,0,0));
        }
        int d=Photo.rotationDegrees(7);
        boolean mirror=Photo.isReflected(7);
        NaturalFaceFinish.Plan clean=new NaturalFaceFinish.Plan(w,h,faces);
        NativePhoto.Edited control=Photo.editCapture(jpeg,source,space,d,mirror,null,null,lights,gains,true,7,clean,null,0,null);
        assertNotNull(control);
        try{
            assertTrue(control.faceChange);
            for(boolean memory:new boolean[]{true,false}){
                int[] reads={0};
                NaturalFaceFinish.Plan broken=new NaturalFaceFinish.Plan(w,h,new AbstractList<NaturalFaceFinish.Features>(){
                    public int size(){return 2;}
                    public NaturalFaceFinish.Features get(int index){
                        // The first two reads collect bounds. Fail on the second
                        // actual face, after lighting, warp and the first cheek.
                        if(++reads[0]==4){
                            if(memory)throw new OutOfMemoryError("injected face allocation");
                            throw new IllegalStateException("injected face error");
                        }
                        return faces.get(index);
                    }
                });
                NativePhoto.Edited retry=Photo.editCapture(jpeg,source,space,d,mirror,null,null,lights,gains,true,7,broken,null,0,pair);
                assertNotNull(retry);
                try{
                    assertEquals(8,reads[0]);
                    assertFalse(retry.pairChange);
                    assertTrue(retry.faceChange);
                    assertArrayEquals(control.jpeg,retry.jpeg);
                    assertArrayEquals(pristine,jpeg);
                }finally{retry.review.recycle();}
            }
            int[] failures={0};
            NaturalFaceFinish.Plan persistent=new NaturalFaceFinish.Plan(w,h,new AbstractList<NaturalFaceFinish.Features>(){
                public int size(){return 2;}
                public NaturalFaceFinish.Features get(int index){
                    if(++failures[0]>2)throw new AssertionError("unbounded retry");
                    throw new OutOfMemoryError("persistent");
                }
            });
            assertNull(Photo.editCapture(jpeg,source,space,d,mirror,null,null,lights,gains,true,7,persistent,null,0,pair));
            assertEquals(2,failures[0]);
            Photo.CameraJpeg camera=new Photo.CameraJpeg(jpeg,270,true);
            assertEquals(7,camera.direction);
            android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
            EditDraft draft=EditDraft.create(context);
            Bitmap sensor=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            try{
                Photo.Saved saved=Photo.saveOriginal(context,draft,camera,Photo.reviewBitmap(sensor,d,mirror));
                try{
                    assertFalse(saved.proportions);
                    assertNull(saved.originalReview);
                    assertArrayEquals(new JpegSource(pristine).oriented(7),
                            java.nio.file.Files.readAllBytes(EditDraft.from(context,saved.uri).source().toPath()));
                    Bitmap reopened=AiPhotoFiles.decodeUpright(ImageDecoder.createSource(draft.finished),1280);
                    try{
                        assertEquals(w,reopened.getWidth());
                        assertEquals(h,reopened.getHeight());
                        for(Portrait light:lights){
                            int x=Math.round(light.x*w),y=Math.round(light.y*h);
                            assertEquals(sensor.getPixel(h-1-y,w-1-x),reopened.getPixel(x,y));
                            assertEquals(saved.review.getPixel(x,y),reopened.getPixel(x,y));
                        }
                    }finally{reopened.recycle();}
                }finally{saved.thumb.recycle();saved.review.recycle();}
            }finally{sensor.recycle();draft.discard();}
            assertArrayEquals(pristine,jpeg);
        }finally{control.review.recycle();}
    }

    @Test public void nativeCoupleLightingAndSkinMatchUprightWithBodyInAllOrientations()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        int w=720,h=960;
        Portrait[] lights={new Portrait(.25f,.17f,.07f,.75f,false),new Portrait(.75f,.17f,.07f,.75f,false)};
        float[] gains={.18f,.09f};
        List<NaturalFaceFinish.Features> features=new ArrayList<>();
        for(Portrait light:lights){
            float x=w*light.x;
            features.add(new NaturalFaceFinish.Features(new RectF(x-36,106,x+36,220),
                    null,null,null,null,null,new PointF(x-16,176),new PointF(x+16,176),0,0,0));
        }
        NaturalFaceFinish.Plan finish=new NaturalFaceFinish.Plan(w,h,features);
        for(int tag=1;tag<=8;tag++){
            int bw=tag>=5?h:w,bh=tag>=5?w:h;
            int[] pixels=new int[w*h];
            for(int i=0;i<pixels.length;i++)
                pixels[i]=0xff875d4e+0x010101*((i%bw/7+i/bw/9)%4*10);
            Bitmap raw=Bitmap.createBitmap(pixels,bw,bh,Bitmap.Config.ARGB_8888);
            byte[] jpeg=encode(raw);raw.recycle();
            JpegSource source=new JpegSource(jpeg);
            Bitmap original=AiPhotoFiles.preview(source.oriented(tag));
            Bitmap expected=original.copy(Bitmap.Config.ARGB_8888,true);
            try{
                for(int i=0;i<2;i++)assertTrue(lights[i].fillShadows(expected,gains[i]));
                assertTrue(pair.apply(expected));
                assertTrue(finish.applyTo(expected,0,false));
                NativePhoto.Edited edited=NativePhoto.edit(jpeg,source,ColorSpace.get(ColorSpace.Named.SRGB),
                        Photo.rotationDegrees(tag),Photo.isReflected(tag),null,null,lights,gains,true,tag,
                        null,finish,null,0,pair);
                assertNotNull(edited);
                try{
                    assertTrue(edited.pairChange);
                    assertTrue(edited.faceChange);
                    int[] actual=new int[w*h];
                    expected.getPixels(pixels,0,w,0,0,w,h);
                    edited.review.getPixels(actual,0,w,0,0,w,h);
                    assertArrayEquals("couple with lighting EXIF "+tag,pixels,actual);
                    checkHalfPair(jpeg,source,tag,original,finish,pair,lights,gains);
                }finally{edited.review.recycle();}
            }finally{expected.recycle();original.recycle();}
        }
    }

    @Test public void oneVisibleArmCannotStandInForBothSidesOfOnePerson()throws Exception{
        for(int person=1;person<=2;person++)for(int joint:new int[]{7,9}){
            calls=0;
            int target=person;
            assertNull("person "+person+" joint "+joint,plan(crop->{
                float[][] p=pose(crop);
                if(calls==target){
                    // Strong predictions either side of one mask cell boundary.
                    p[joint][1]=.499f;
                    p[joint+1][1]=.501f;
                }
                return p;
            }));
        }
    }

    @Test public void distinctAsymmetricHandsStillAllowBothTorsos()throws Exception{
        Proportions pair=plan(crop->{
            float[][] p=pose(crop);
            p[9][0]=.52f;
            p[10][0]=.61f;
            p[9][1]=.37f;
            p[10][1]=.62f;
            return p;
        });
        assertNotNull(pair);
        for(float center:new float[]{.25f,.75f}){
            assertTrue(shift(pair,center+.03f,.36f)>0);
            assertEquals(0,shift(pair,center-.065f,.52f),0);
            assertEquals(0,shift(pair,center+.06f,.61f),0);
        }
    }


    @Test public void previewDropoutProtectsCrowdsAndNeverInventsAStablePair(){
        Photo.PreviewGroup lostThird=new Photo.PreviewGroup(2,true,3,2099);
        assertFalse(lostThird.stablePair);
        Photo.CaptureSubjects saved=Photo.captureSubjects(false,lostThird.people,null,null);
        assertTrue(saved.crowded());
        assertFalse(StudioAuto.allowPair(faces,saved));
        for(int visible=0;visible<2;visible++){
            Photo.PreviewGroup lostPartner=new Photo.PreviewGroup(visible,true,2,1800);
            assertFalse(lostPartner.stablePair);
            assertTrue(Photo.captureSubjects(false,lostPartner.people,null,null).multiple());
        }
        assertFalse(new Photo.PreviewGroup(2,false,2,0).stablePair);
        assertFalse(new Photo.PreviewGroup(3,true,2,0).stablePair);
        Photo.PreviewGroup pair=new Photo.PreviewGroup(2,true,3,2100);
        assertTrue(pair.stablePair);
        assertTrue(StudioAuto.allowPair(faces,Photo.captureSubjects(false,pair.people,null,null)));
        assertEquals(1,new Photo.PreviewGroup(1,false,2,2100).people);
    }

    @Before public void prepare(){
        image=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.GRAY);
        mask=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        fill(24,24,104,230);
        fill(152,24,232,230);
        // The detector orders by score, not x.
        faces=Arrays.asList(new GroupSelfie.Face(new RectF(.70f,.11f,.80f,.23f),.99f),
                new GroupSelfie.Face(new RectF(.20f,.11f,.30f,.23f),.98f));
    }

    @After public void release(){image.recycle();mask.recycle();}

    private void fill(int l,int t,int r,int b){
        Paint paint=new Paint();
        paint.setColor(Color.WHITE);
        new Canvas(mask).drawRect(l,t,r,b,paint);
    }

    private float[][] pose(Bitmap crop){
        calls++;
        assertEquals(128,crop.getWidth());
        float[][] p=new float[17][3];
        p[0]=new float[]{.17f,.50f,.95f};
        for(int i=0;i<2;i++){
            float x=.32f+i*.36f;
            p[5+i]=new float[]{.28f,x,.92f};
            p[7+i]=new float[]{.43f,x,.90f};
            p[9+i]=new float[]{.56f,x,.90f};
            p[11+i]=new float[]{.60f,.40f+i*.20f,.9f};
        }
        return p;
    }

    private Proportions plan(PairPortrait.Joints reader)throws Exception{
        return PairPortrait.plan(image,mask,faces,Proportions.BALANCED,reader);
    }

    @Test public void captureRespectsGroupEvidenceWhenReviewMissesFaces(){
        for(int detected=0;detected<=1;detected++){
            assertTrue(new Photo.CaptureSubjects(true,detected,0).multiple());
            assertTrue(new Photo.CaptureSubjects(false,detected,2).multiple());
            assertFalse(new Photo.CaptureSubjects(false,detected,detected).multiple());
        }
        assertTrue(new Photo.CaptureSubjects(false,2,1).multiple());
        assertTrue(new Photo.CaptureSubjects(false,1,3).crowded());
    }

    @Test public void rejectedPairAndRecropNeverPromoteOneFaceToSingleTarget(){
        Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,1,1);
        subjects.observe(1);
        assertFalse(subjects.multiple());
        subjects.observe(2); // Vision found the couple, but could not safely plan a warp.
        subjects.observe(1); // Recomposition clipped one face.
        subjects.observe(0);
        assertTrue(subjects.multiple());
        assertFalse(subjects.crowded());
        subjects.observe(3);
        subjects.observe(2);
        assertTrue(subjects.crowded());
        assertFalse(new Photo.CaptureSubjects(false,1,0).multiple());
    }

    private static float shift(Proportions p,float x,float y){
        float[] d=new float[2];p.displacement(x,y,d);
        return (float)Math.hypot(d[0],d[1]);
    }

    private Proportions withSource(RectF... source)throws Exception{
        return PairPortrait.plan(image,mask,faces,source,Proportions.BALANCED,this::pose);
    }

    @Test public void recomposedPairNeedsBothNosesInAllThreeDetections()throws Exception{
        RectF left=new RectF(.20f,.11f,.30f,.23f);
        RectF[] source={left,faces.get(0).bounds};
        GroupSelfie.Face shifted=new GroupSelfie.Face(new RectF(.24f,.11f,.34f,.23f),.95f);
        List<GroupSelfie.Face> full=Arrays.asList(faces.get(0),shifted);
        assertNotNull(PairPortrait.plan(image,mask,faces,source,full,Proportions.BALANCED,this::pose));
        assertEquals(.20f,left.left,0);
        assertNull(PairPortrait.plan(image,mask,faces,source,full,Proportions.BALANCED,crop->{
            float[][] points=pose(crop);
            points[0][1]=.46f; // x=.23 is inside review and thumbnail but outside the full render.
            return points;
        }));
        RectF[] unrelated={new RectF(.17f,.11f,.27f,.23f),faces.get(0).bounds};
        // Former composition path discarded the original pair and accepted this render.
        assertNotNull(withSource(shifted.bounds,faces.get(0).bounds));
        int prior=calls;
        assertNull(PairPortrait.plan(image,mask,faces,unrelated,full,Proportions.BALANCED,this::pose));
        assertEquals(prior,calls);
        assertNotNull(PairPortrait.plan(image,mask,faces,null,full,Proportions.BALANCED,this::pose));
    }

    @Test public void mismatchedPairSkipsExpensiveDetectorsInOrder()throws Exception{
        RectF[] source={faces.get(1).bounds,faces.get(0).bounds};
        RectF[] wrong={source[0],new RectF(.70f,.34f,.80f,.46f)};
        PairPortrait.Matte unexpected=()->{throw new AssertionError("mask inference");};
        assertNull(PairPortrait.detect(image,faces,wrong,()->{throw new AssertionError("full scan");},
                Proportions.BALANCED,this::pose,unexpected));
        assertNull(PairPortrait.detect(image,faces,source,()->null,Proportions.BALANCED,this::pose,unexpected));
        assertNull(PairPortrait.detect(image,faces,null,null,Proportions.BALANCED,this::pose,unexpected));
        assertNull(PairPortrait.detect(image,faces,null,()->Collections.singletonList(faces.get(0)),
                Proportions.BALANCED,this::pose,unexpected));
        assertNull(PairPortrait.detect(image,faces,source,()->Arrays.asList(faces.get(1),
                new GroupSelfie.Face(wrong[1],.98f)),Proportions.BALANCED,this::pose,unexpected));
        assertNull(PairPortrait.detect(image,faces,source,null,Proportions.BALANCED,this::pose,()->null));
        assertEquals(0,calls);
    }

    @Test public void releaseDetectorMaskBeforeEitherPoseAndKeepBorrowedMask()throws Exception{
        RectF[] source={faces.get(1).bounds,faces.get(0).bounds};
        for(int mode=0;mode<3;mode++){
            calls=0;
            Bitmap alpha=mask.copy(Bitmap.Config.ARGB_8888,false);
            int[] scans={0,0};
            Proportions result=PairPortrait.detect(image,faces,mode==0?null:source,
                    mode==1?null:()->{scans[0]++;return faces;},Proportions.BALANCED,crop->{
                        assertTrue(alpha.isRecycled());
                        return pose(crop);
                    },()->{scans[1]++;return alpha;});
            assertNotNull(result);
            assertArrayEquals(new int[]{mode==1?0:1,1},scans);
            assertEquals(2,calls);
            Proportions reference=plan(this::pose);
            assertFalse(mask.isRecycled());
            for(float x:new float[]{.28f,.78f}){
                assertTrue(shift(result,x,.43f)>0);
                assertEquals(shift(reference,x,.43f),shift(result,x,.43f),0);
            }
        }
    }

    @Test public void reversedSourceOrderAndDifferentChinBoundsAreSafe()throws Exception{
        RectF left=new RectF(.19f,.11f,.31f,.32f);
        RectF right=new RectF(.70f,.11f,.80f,.23f);
        Proportions p=withSource(left,right);
        assertNotNull(p);
        assertEquals(2,calls);
        assertEquals(0,shift(p,.28f,.31f),0);
        assertTrue(shift(p,.78f,.31f)>0);
        assertTrue(shift(p,.28f,.42f)>0);
        assertEquals(.23f,faces.get(1).bounds.bottom,0);
    }

    @Test public void replacingOneFaceAtPreviewScaleStopsBeforePoseInference()throws Exception{
        RectF left=faces.get(1).bounds;
        assertNull(withSource(left,new RectF(.70f,.30f,.80f,.42f)));
        assertNull(withSource(left,new RectF(.47f,.11f,.57f,.23f)));
        assertNull(withSource(left,left));
        assertNull(withSource(left));
        assertNull(withSource(left,new RectF(.74f,.16f,.76f,.18f)));
        assertEquals(0,calls);
    }

    @Test public void noseMustStayInBothBoxesEvenIfTheirCentersAgree()throws Exception{
        RectF left=new RectF(.235f,.11f,.335f,.23f);
        assertNull(PairPortrait.plan(image,mask,faces,new RectF[]{left,faces.get(0).bounds},
                Proportions.BALANCED,crop->{
                    float[][] points=pose(crop);
                    points[0][1]=.44f;
                    return points;
                }));
        assertEquals(1,calls);
    }

    @Test public void retryCannotLeaveOriginalFaceEvenWithSmallDrift()throws Exception{
        RectF right=new RectF(.665f,.11f,.765f,.23f);
        for(boolean drift:new boolean[]{false,true}){
            calls=0;
            Proportions result=PairPortrait.plan(image,mask,faces,new RectF[]{right,faces.get(1).bounds},
                    Proportions.BALANCED,crop->{
                        float[][] p=pose(crop);
                        if(calls==2)p[0][2]=.39f;
                        if(calls==3){
                            for(float[] point:p)point[0]/=.75f;
                            if(drift)p[0][1]=.54f; // x=.77 inside the preview only
                        }
                        return p;
                    });
            assertEquals(3,calls);
            if(drift)assertNull(result);
            else assertNotNull(result);
        }
    }

    @Test public void independentMasksKeepTheSameProtectedRowsOnOddAndGridSizes()throws Exception{
        for(int side:new int[]{128,255,257})for(boolean high:new boolean[]{false,true}){
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            if(high)clasp();else lowClasp();
            Bitmap scaled=Bitmap.createScaledBitmap(mask,side,side==128?128:512-side,true);
            try{
                calls=0;
                PairPortrait.Joints reader=high?this::raised:this::lowered;
                Proportions pair=PairPortrait.plan(image,scaled,faces,Proportions.BALANCED,reader);
                assertNotNull("side "+side+" raised "+high,pair);
                assertEquals(2,calls);
                for(float x:new float[]{.28f,.72f})assertTrue(shift(pair,x,.38f)>0);
                for(int y=0;y<=256;y++)for(int x=0;x<=256;x++)
                    if(y<=76||y>=(high?154:120)||x>=110&&x<=146)
                        assertEquals(0,shift(pair,x/256f,y/256f),0);
            }finally{scaled.recycle();}
        }
    }

    @Test public void separatesBothTorsosAndReplaysBothWithoutMovingHandsOrGap()throws Exception{
        Proportions p=plan(this::pose);
        assertNotNull(p);
        assertEquals(2,calls);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        DataOutputStream out=new DataOutputStream(bytes);
        p.write(out);out.writeInt(12345);
        DataInputStream in=new DataInputStream(new ByteArrayInputStream(bytes.toByteArray()));
        Proportions replay=new Proportions(in,true);
        assertTrue(replay.isPair());
        assertEquals(12345,in.readInt());
        for(float cx:new float[]{.25f,.75f}){
            float delta=shift(p,cx+.03f,.38f);
            assertTrue(delta>0);
            assertEquals(delta,shift(replay,cx+.03f,.38f),0);
            assertEquals(0,shift(replay,cx+.09f,.56f),0);
            assertEquals(0,shift(replay,cx-.03f,.17f),0);
            assertEquals(0,shift(replay,cx+.03f,.72f),0);
        }
        assertEquals(0,shift(replay,.50f,.38f),0);
    }

    @Test public void interpolationCannotMoveTheRowAtChinHeight()throws Exception{
        Proportions p=plan(this::pose);
        assertNotNull(p);
        for(int x=0;x<=256;x++)assertEquals(0,shift(p,x/256f,.2296f),0);
    }

    @Test public void thirdFaceNeverStartsPoseInference()throws Exception{
        faces=Arrays.asList(faces.get(0),faces.get(1),
                new GroupSelfie.Face(new RectF(.44f,.10f,.55f,.22f),.95f));
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void truncatedPartnerDoesNotReplayFirstBodyAlone()throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        plan(this::pose).write(new DataOutputStream(bytes));
        byte[] truncated=Arrays.copyOf(bytes.toByteArray(),bytes.size()-1);
        assertThrows(IOException.class,()->new Proportions(new DataInputStream(new ByteArrayInputStream(truncated)),true));
    }

    @Test public void onePixelJoinedHandsBlockBothCrops()throws Exception{
        fill(100,143,156,144);
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void crossingArmsWithoutAContinuousHorizontalBridgeBlockTheSplit()throws Exception{
        fill(100,95,144,103);
        fill(113,110,158,118);
        assertNull(plan(this::pose));assertEquals(0,calls);
    }

    @Test public void wrongNoseOnSecondCropCannotLeaveASinglePersonEdit()throws Exception{
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            if(calls==2)p[0][1]=.72f;
            return p;
        }));
        assertEquals(2,calls);
    }

    @Test public void hiddenWristOrImplausiblyLongArmRejectsThePair()throws Exception{
        assertNull(plan(crop->{float[][] p=pose(crop);p[9][2]=.2f;return p;}));
        assertNull(plan(crop->{float[][] p=pose(crop);p[10][0]=.80f;return p;}));
    }

    @Test public void missingHipCoverageRejectsBothEvenWithAStrongLandmark()throws Exception{
        // A fresh mask excludes the left hip entirely, keeping shoulders and both arms.
        mask.eraseColor(Color.TRANSPARENT);
        fill(24,24,104,149);fill(152,24,232,230);
        assertNull(plan(this::pose));
    }

    private void lowClasp(){
        // Arms descend towards a single joined region below both elbows.
        Paint brush=new Paint();
        brush.setColor(Color.WHITE);
        brush.setStrokeWidth(13);
        brush.setStrokeCap(Paint.Cap.ROUND);
        Canvas canvas=new Canvas(mask);
        canvas.drawLine(96,120,125,158,brush);
        canvas.drawLine(160,120,131,158,brush);
    }

    private float[][] lowered(Bitmap crop){
        boolean left=++calls==1;
        float[][] p=raised(crop,left);
        int inner=left?1:0;
        p[7+inner]=new float[]{.47f,(left?96:160-102)/154f,.92f};
        p[9+inner]=new float[]{158/256f,(left?125:131-102)/154f,.92f};
        return p;
    }

    @Test public void lowClaspHidesOppositeSleeveButRetainsBothHands()throws Exception{
        lowClasp();
        image.setPixel(112,140,Color.RED);
        image.setPixel(144,140,Color.BLUE);
        image.setPixel(125,158,Color.YELLOW);
        image.setPixel(131,158,Color.GREEN);
        Proportions pair=plan(crop->{
            boolean left=calls==0;
            int offset=left?0:102;
            assertEquals(Color.YELLOW,crop.getPixel(125-offset,158));
            assertEquals(Color.GREEN,crop.getPixel(131-offset,158));
            assertEquals(left?Color.RED:Color.BLUE,crop.getPixel((left?112:144)-offset,140));
            float[][] p=lowered(crop);
            if(crop.getPixel((left?144:112)-offset,140)!=Color.BLACK)
                p[left?8:7][1]=((left?144:112)-offset)/154f;
            return p;
        });
        assertNotNull(pair);
        assertEquals(2,calls);
        assertEquals(Color.RED,image.getPixel(112,140));
        assertEquals(Color.BLUE,image.getPixel(144,140));
        assertEquals(0,shift(pair,.5f,158/256f),0);
        assertTrue(shift(pair,.28f,.39f)>0&&shift(pair,.78f,.39f)>0);
    }

    @Test public void lowClaspFreezesBothForearmsAndAllRowsBelowElbows()throws Exception{
        lowClasp();
        Proportions edit=plan(this::lowered);
        assertNotNull(edit);
        assertEquals(2,calls);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        edit.write(new DataOutputStream(bytes));
        Proportions replay=new Proportions(new DataInputStream(
                new ByteArrayInputStream(bytes.toByteArray())),true);
        for(int y=120;y<256;y++)for(int x=0;x<256;x++)
            assertEquals(0,shift(replay,x/256f,y/256f),0);
        checkRenderedPattern(replay,.298f,.47f);
    }

    @Test public void lowContactCannotExcuseCrossedOrUnreliableArms()throws Exception{
        lowClasp();
        for(int fault=0;fault<5;fault++){
            calls=0;
            final int mode=fault;
            assertNull(plan(crop->{
                float[][] p=lowered(crop);
                if(calls==2){
                    if(mode==0)p[9][2]=.39f;
                    if(mode==1)p[9][1]=(124-102)/154f;
                    if(mode==2)p[7][1]=(125-102)/154f;
                    if(mode==3)p[0][1]=.9f;
                    if(mode==4)p[9][0]=.38f;
                }
                return p;
            }));
            assertEquals(2,calls);
        }
        calls=0;
        for(int x=104;x<152;x++)mask.setPixel(x,143,Color.TRANSPARENT);
        assertNull(plan(this::lowered));
    }

    @Test public void oneSharedWristCannotStandInForTwoHands()throws Exception{
        lowClasp();
        assertNull(plan(crop->{
            float[][] p=lowered(crop);
            p[calls==1?10:9][1]=(calls==1?128:26)/154f;
            return p;
        }));
        assertEquals(1,calls);
    }

    @Test public void lowContactAndAnotherBridgeNeverStartInference()throws Exception{
        lowClasp();
        fill(100,92,156,93);
        assertNull(plan(this::lowered));
        assertEquals(0,calls);
    }

    @Test public void upperArmMustReachItsElbowWithoutUsingThePartnersHalf()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            clasp();
            // The nose and torso remain connected. A sleeve detours past
            // the hand midpoint and back around a break above the shoulder.
            fill(98,30,158,60);
            fill(98,60,158,64);
            for(int x=70;x<128;x++)mask.setPixel(left?x:255-x,60,Color.TRANSPARENT);
            PairPortrait.Joints reader=crop->{
                float[][] p=touching(crop);
                if(left&&calls==1)p[8][1]=116f/154;
                if(!left&&calls==2)p[7][1]=(139f-102)/154;
                return p;
            };
            calls=0;
            assertNull("borrowed sleeve "+left,plan(reader));
            assertEquals(left?1:2,calls);
            int bridge=left?89:163;
            fill(bridge,60,bridge+4,61);
            calls=0;
            assertNotNull("own sleeve "+left,plan(reader));
        }
    }

    @Test public void uncrossedWristCannotBorrowTheOtherForearm()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            clasp();
            // The two wrists still touch above the break. The only path
            // to one elbow loops through the partner's half of the clasp.
            for(int x=80;x<128;x++)mask.setPixel(left?x:255-x,29,Color.TRANSPARENT);
            calls=0;
            assertNull("opposite forearm "+left,plan(this::touching));
            assertEquals(left?1:2,calls);
            int bridge=left?110:142;
            fill(bridge,29,bridge+4,30);
            calls=0;
            assertNotNull("own forearm "+left,plan(this::touching));
        }
    }

    @Test public void confirmedNoseMustReachTheShouldersActuallyKept()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            PairPortrait.Joints reader=crop->{
                float[][] p=pose(crop);
                if(calls==(left?1:2))p[0][2]=.38f;
                if(crop.getHeight()!=256){
                    for(float[] q:p){
                        q[0]*=256f/crop.getHeight();
                        q[1]+=(left?6:-6)/128f;
                    }
                }
                return p;
            };
            calls=0;
            assertNotNull(plan(reader));
            // Both measured necks are vertical and clear. Only the final
            // diagonal from the confirmed nose to the original shoulders
            // crosses the missing strip, which vanishes on downsampling.
            int x=left?67:189;
            for(int y=55;y<=59;y++)mask.setPixel(x,y,Color.TRANSPARENT);
            calls=0;
            assertNull("mixed neck "+left,plan(reader));
            assertEquals(left?2:3,calls);
            fill(x,55,x+1,60);
        }
    }

    @Test public void diagonalOnlyContactCannotConfirmTouchingHands()throws Exception{
        clasp();
        // The two sides meet only at a pixel corner. Restoring one strong
        // edge creates a four-way path between the measured wrists.
        for(int y=20;y<35;y++)mask.setPixel(y<=25?127:128,y,Color.TRANSPARENT);
        for(int alpha:new int[]{0,154,155}){
            mask.setPixel(127,25,Color.argb(alpha,255,255,255));
            calls=0;
            Proportions edit=plan(this::touching);
            if(alpha<155)assertNull(edit);
            else assertNotNull(edit);
            assertEquals(2,calls);
        }
    }

    private void clasp(){
        fill(98,20,158,35);
        fill(98,28,112,60);
        fill(144,28,158,60);
    }

    private float[][] raised(Bitmap crop){
        return raised(crop,++calls==1);
    }

    private float[][] raised(Bitmap crop,boolean left){
        // Detector crops overlap around the clasp. Coordinates here are in the full frame.
        assertEquals(154,crop.getWidth());
        return raisedFixture(left);
    }

    private float[][] raisedFixture(boolean left){
        float cx=left?.25f:.75f, sign=left?1:-1;
        float[][] p=new float[17][3];
        p[0]=new float[]{.17f,cx,.95f};
        for(int i=0;i<2;i++){
            float x=cx-.09f+.18f*i;
            p[5+i]=new float[]{.28f,x,.92f};
            p[7+i]=new float[]{.43f,x,.90f};
            p[9+i]=new float[]{.56f,x,.90f};
            p[11+i]=new float[]{.60f,cx-.05f+.10f*i,.90f};
        }
        int inner=left?1:0;
        p[7+inner]=new float[]{.18f,cx+sign*.16f,.90f};
        p[9+inner]=new float[]{.10f,.50f+sign*.01f,.90f};
        for(float[] point:p)point[1]=(point[1]*256-(left?0:102))/154;
        return p;
    }

    // The negative space under the hands slopes to one side. A vertical
    // cut at the face midpoint exposes the other person's sleeve.
    private Proportions slopingClasp(boolean left,boolean retry,boolean duplicate)throws Exception{
        calls=0;
        clasp();
        for(int row=35;row<60;row++){
            int reach=138-(row-35)/3;
            if(left)fill(112,row,reach,row+1);
            else fill(256-reach,row,144,row+1);
        }
        int sleeve=left?132:123;
        image.setPixel(sleeve,46,Color.RED);
        image.setPixel(left?148:107,46,Color.BLUE);
        return plan(crop->{
            boolean check=crop.getHeight()!=256;
            boolean side=check?!left:++calls==1;
            int offset=side?0:102;
            float[][] p=raised(crop,side);
            assertEquals(Color.GRAY,crop.getPixel(128-offset,28));
            if(side==left){
                assertEquals(Color.RED,crop.getPixel(sleeve-offset,46));
                assertEquals(Color.BLACK,crop.getPixel((left?148:107)-offset,46));
            }else{
                assertEquals(Color.BLUE,crop.getPixel((left?148:107)-offset,46));
                // A visible second sleeve attracts the detector to the same wrist.
                if(duplicate||crop.getPixel(sleeve-offset,46)!=Color.BLACK)
                    p[side?10:9][1]=((side?.49f:.51f)*256-offset)/154;
                if(retry&&!check)p[0][2]=.38f;
            }
            if(check)for(float[] joint:p)joint[0]*=256f/crop.getHeight();
            return p;
        });
    }

    @Test public void slopingGapKeepsEachSleeveOnlyInItsOwnCrop()throws Exception{
        for(boolean left:new boolean[]{true,false})for(boolean retry:new boolean[]{false,true}){
            Proportions pair=slopingClasp(left,retry,false);
            assertNotNull(pair);
            assertEquals(2,calls);
            assertEquals(Color.RED,image.getPixel(left?132:123,46));
            assertEquals(0,shift(pair,.50f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            assertNull(slopingClasp(left,retry,true));
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void straightCutCannotBorrowAWristThroughTheClasp()throws Exception{
        for(boolean left:new boolean[]{true,false})for(boolean retry:new boolean[]{false,true}){
            calls=0;
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            clasp();
            // The partner's glove hangs below the bridge. An uncertain
            // strip prevents a traced cut, leaving the straight crop mask.
            int x=left?132:123;
            fill(x,35,x+1,40);
            for(int y=35;y<43;y++)mask.setPixel(128,y,Color.argb(80,255,255,255));
            Proportions edit=plan(crop->{
                boolean check=crop.getHeight()!=256;
                boolean side=check?left:++calls==1;
                float[][] p=raised(crop,side);
                if(side==left){
                    int wrist=side?10:9;
                    assertEquals(Color.GRAY,crop.getPixel(x-(side?0:102),32));
                    assertEquals(Color.BLACK,crop.getPixel(x-(side?0:102),38));
                    if(retry&&!check)p[0][2]=.38f;
                    p[wrist][1]=(x+.25f-(side?0:102))/154f;
                    p[wrist][0]=(retry&&!check?32:38)/256f;
                }
                if(check)for(float[] point:p)point[0]*=256f/crop.getHeight();
                return p;
            });
            assertNull("hidden glove "+left+" retry "+retry,edit);
        }
    }

    @Test public void aWristOnTheMaskedSleeveCannotBorrowTheBridgeAboveIt()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            clasp();
            if(left)fill(112,35,136,55);
            else fill(120,35,144,55);
            for(boolean retry:new boolean[]{false,true}){
                calls=0;
                Proportions edit=plan(crop->{
                    boolean check=crop.getHeight()!=256;
                    boolean side=check?!left:++calls==1;
                    float[][] p=raised(crop,side);
                    if(side!=left){
                        if(retry&&!check)p[0][2]=.38f;
                        // Both wrist pixels are strong and connected via
                        // the clasp, but only the other sleeve reaches here.
                        int wrist=side?10:9;
                        p[wrist][1]=((left?132:123)-(side?0:102))/154f;
                        p[wrist][0]=retry&&!check?33/256f:40/256f;
                    }
                    if(check)for(float[] q:p)q[0]*=256f/crop.getHeight();
                    return p;
                });
                assertNull("borrowed wrist "+left+" retry "+retry,edit);
            }
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void wideningSleeveGapKeepsTheOppositeArmHiddenNearTheProbeEdge()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int inset:new int[]{0,1,2})
        for(boolean duplicate:new boolean[]{false,true}){
            calls=0;
            clasp();
            for(int y=35;y<60;y++){
                int edge=Math.min(154-inset,144+Math.max(0,y-42));
                if(left){
                    fill(112,y,138,y+1);
                    for(int x=144;x<edge;x++)mask.setPixel(x,y,Color.TRANSPARENT);
                }else{
                    fill(118,y,144,y+1);
                    for(int x=144;x<edge;x++)mask.setPixel(255-x,y,Color.TRANSPARENT);
                }
            }
            int sleeve=left?134:121;
            image.setPixel(sleeve,54,Color.RED);
            Proportions pair=plan(crop->{
                boolean side=calls==0;
                int offset=side?0:102;
                assertEquals(Color.GRAY,crop.getPixel(128-offset,30));
                assertEquals(side==left?Color.RED:Color.BLACK,crop.getPixel(sleeve-offset,54));
                float[][] p=raised(crop);
                if(duplicate&&!side)p[9][1]=(.51f*256-offset)/154;
                return p;
            });
            if(duplicate)assertNull(pair);
            else{
                assertNotNull(pair);
                assertEquals(0,shift(pair,.5f,.1f),0);
                assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            }
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void sleeveContinuesBelowChinOnlyWithAnUnbrokenGap()throws Exception{
        for(boolean left:new boolean[]{true,false})for(boolean duplicate:new boolean[]{false,true}){
            calls=0;
            clasp();
            fill(98,35,left?138:112,67);
            fill(left?144:118,35,158,67);
            int sleeve=left?134:121;
            image.setPixel(sleeve,63,Color.RED);
            Proportions pair=plan(crop->{
                boolean side=calls==0;
                int offset=side?0:102;
                assertEquals(Color.GRAY,crop.getPixel(128-offset,30));
                assertEquals(side==left?Color.RED:Color.BLACK,crop.getPixel(sleeve-offset,63));
                float[][] p=raised(crop);
                if(duplicate&&!side)p[9][1]=(.51f*256-offset)/154;
                return p;
            });
            assertEquals(2,calls);
            if(duplicate)assertNull(pair);
            else{
                assertNotNull(pair);
                assertEquals(0,shift(pair,.5f,.10f),0);
                assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            }
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void pinchedGapAtChinNeedsConfirmedSleevesOnBothSides()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int y:new int[]{56,57,58,59})
        for(int depth:new int[]{1,2,3})for(int alpha:new int[]{0,36}){
            calls=0;
            clasp();
            fill(98,35,left?138:112,67);
            fill(left?144:118,35,158,67);
            fill(112,y,144,y+depth);
            for(int row=y;row<y+depth;row++)
                mask.setPixel(left?142:113,row,Color.argb(alpha,255,255,255));
            boolean clear=alpha==0&&depth<=2;
            int sleeve=left?134:121;
            image.setPixel(sleeve,63,Color.RED);
            Proportions pair=plan(crop->{
                boolean side=calls==0;
                int offset=side?0:102;
                assertEquals(Color.GRAY,crop.getPixel(128-offset,30));
                assertEquals(side==left||!clear?Color.RED:Color.BLACK,crop.getPixel(sleeve-offset,63));
                return raised(crop);
            });
            assertNotNull(pair);
            assertEquals(2,calls);
            assertEquals(0,shift(pair,.5f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void separateGapBelowChinCannotExtendSleeveMask()throws Exception{
        clasp();
        fill(98,35,138,67);
        fill(144,35,158,67);
        // Move the open channel to the opposite side in one row.
        for(int y=59;y<67;y++){
            fill(118,y,144,y+1);
            for(int x=112;x<118;x++)mask.setPixel(x,y,Color.TRANSPARENT);
        }
        assertNotNull(plan(crop->{
            if(calls==0)assertEquals(Color.GRAY,crop.getPixel(122,63));
            return raised(crop);
        }));
        assertEquals(2,calls);
    }

    @Test public void pinchedSleeveGapRequiresClearOverlappingRowsOnBothSides()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int span:new int[]{1,2})
        for(int depth:new int[]{1,2})for(int alpha:new int[]{0,36}){
            calls=0;
            clasp();
            for(int y=35;y<60;y++){
                int reach=y>=39&&y<39+depth?144-span:138;
                if(left)fill(112,y,reach,y+1);
                else fill(256-reach,y,144,y+1);
            }
            mask.setPixel(left?143:112,39,Color.argb(alpha,255,255,255));
            int sleeve=left?135:120;
            for(int y=39;y<39+depth;y++)image.setPixel(sleeve,y,Color.RED);
            Proportions pair=plan(crop->{
                boolean side=calls==0;
                int offset=side?0:102;
                assertEquals(Color.GRAY,crop.getPixel(128-offset,32));
                int expected=side==left||alpha>0?Color.RED:Color.BLACK;
                for(int y=39;y<39+depth;y++)assertEquals(expected,crop.getPixel(sleeve-offset,y));
                return raised(crop);
            });
            assertNotNull(pair);
            assertEquals(2,calls);
            assertEquals(0,shift(pair,.5f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    // A narrow gap drifts off the midpoint briefly. The two rows that
    // cross the midpoint are still part of the same open channel.
    @Test public void sleeveTraceSurvivesCrossingTheFaceMidpoint()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            clasp();
            for(int y=35;y<60;y++){
                int reach=y==37||y==38?131:126;
                if(left)fill(112,y,reach,y+1);
                else fill(256-reach,y,144,y+1);
            }
            int sleeve=left?130:125;
            image.setPixel(sleeve,37,Color.RED);
            Proportions pair=plan(crop->{
                boolean side=calls==0;
                int offset=side?0:102;
                assertEquals(Color.GRAY,crop.getPixel(128-offset,32));
                assertEquals(side==left?Color.RED:Color.BLACK,crop.getPixel(sleeve-offset,37));
                return raised(crop);
            });
            assertNotNull(pair);
            assertEquals(2,calls);
            assertEquals(0,shift(pair,.5f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    @Test public void enclosedHolesBetweenFingersDoNotSplitTheClasp()throws Exception{
        for(int x:new int[]{117,125,134}){
            clasp();
            for(int y=28;y<33;y++)for(int i=x;i<x+6;i++)mask.setPixel(i,y,Color.TRANSPARENT);
            for(boolean duplicate:new boolean[]{false,true}){
                calls=0;
                Proportions pair=plan(crop->{
                    boolean left=calls==0;
                    int offset=left?0:102;
                    // The hands meet again below this opening. Do not
                    // truncate them, but still hide the opposite sleeve.
                    assertEquals(Color.GRAY,crop.getPixel((left?148:107)-offset,30));
                    assertEquals(Color.BLACK,crop.getPixel((left?148:107)-offset,46));
                    float[][] p=raised(crop);
                    if(duplicate&&!left)p[9][1]=(.51f*256-offset)/154;
                    return p;
                });
                if(duplicate)assertNull(pair);
                else assertNotNull(pair);
                assertEquals(2,calls);
            }
        }
    }

    @Test public void reopenedFingerHoleStillClosesBeforeTheSleeves()throws Exception{
        for(int span:new int[]{1,2})for(int alpha:new int[]{0,80})for(int tail:new int[]{1,2,3,4}){
            clasp();
            fill(98,20,158,40);
            for(int y=30;y<35+tail;y++){
                boolean narrow=y==33||y==34;
                int start=narrow?124:121;
                for(int x=start;x<(narrow?start+span:130);x++)
                    mask.setPixel(x,y,Color.argb(narrow?alpha:0,255,255,255));
            }
            calls=0;
            Proportions pair=plan(crop->{
                int opposite=calls==0?148:5;
                for(int y=30;y<35+tail;y++)assertEquals(Color.GRAY,crop.getPixel(opposite,y));
                assertEquals(Color.BLACK,crop.getPixel(opposite,46));
                return raised(crop);
            });
            assertNotNull(pair);
            assertEquals(2,calls);
            assertEquals(0,shift(pair,.5f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
        }
    }

    @Test public void taperedFingerOpeningPreservesBothHandsUntilSleevesSeparate()throws Exception{
        for(int tail:new int[]{1,2})for(int alpha:new int[]{0,80}){
            clasp();
            for(int y=28;y<32;y++)for(int x=121;x<129;x++)mask.setPixel(x,y,Color.TRANSPARENT);
            for(int y=32;y<32+tail;y++)for(int x=124;x<126;x++)
                mask.setPixel(x,y,Color.argb(alpha,255,255,255));
            for(boolean duplicate:new boolean[]{false,true}){
                calls=0;
                Proportions pair=plan(crop->{
                    boolean left=calls==0;
                    int opposite=left?148:5;
                    assertEquals(Color.GRAY,crop.getPixel(opposite,30));
                    assertEquals(Color.BLACK,crop.getPixel(opposite,46));
                    float[][] p=raised(crop);
                    if(duplicate&&!left)p[9][1]=(.51f*256-102)/154;
                    return p;
                });
                assertEquals(2,calls);
                if(duplicate)assertNull(pair);
                else{
                    assertNotNull(pair);
                    assertEquals(0,shift(pair,.50f,.10f),0);
                    assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
                }
            }
        }
    }

    @Test public void lateralFingerGapKeepsOnlyFullySupportedRaisedWrists()throws Exception{
        for(boolean leftGap:new boolean[]{true,false}){
            // The nearest mesh cell blends a column of background two
            // native pixels away, although all nine wrist pixels are solid.
            clasp();
            int gap=leftGap?127:128;
            for(int y=22;y<30;y++)mask.setPixel(gap,y,Color.TRANSPARENT);
            for(boolean missing:new boolean[]{false,true}){
                if(missing)mask.setPixel(leftGap?124:131,24,Color.TRANSPARENT);
                calls=0;
                Proportions pair=plan(crop->{
                    boolean left=calls==0;
                    float[][] p=raised(crop);
                    if(left==leftGap)p[left?10:9][1]=((left?.49215f:.50785f)*256-(left?0:102))/154;
                    else p[left?10:9][1]=((left?.49f:.51f)*256-(left?0:102))/154;
                    return p;
                });
                assertEquals(2,calls);
                if(missing)assertNull(pair);
                else{
                    assertNotNull(pair);
                    assertEquals(0,shift(pair,.5f,.10f),0);
                    assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
                }
            }
        }
    }

    @Test public void raisedWristUsesSolidNativeSupportAtASoftGridEdge()throws Exception{
        // y=.10 is inside row 25. On the 128 grid the rounded sample
        // blends rows 26 and 27, where the finger opening already starts.
        for(int width=6;width<=12;width++){
            clasp();
            for(int y=27;y<33;y++)for(int x=122;x<122+width;x++)mask.setPixel(x,y,Color.TRANSPARENT);
            calls=0;
            Proportions pair=plan(this::raised);
            assertNotNull("width "+width,pair);
            assertEquals(2,calls);
            assertEquals(0,shift(pair,.49f,.10f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            // Keep the center connected, but break its local support.
            mask.setPixel(125,24,Color.TRANSPARENT);
            calls=0;
            assertNull(plan(this::raised));
        }
    }

    @Test public void shortOrInterruptedGapsMustNotEraseTheHandStrip()throws Exception{
        clasp();
        fill(98,20,158,55);
        for(int y=36;y<41;y++)for(int x=134;x<144;x++)
            mask.setPixel(x,y,Color.TRANSPARENT);
        for(int alpha:new int[]{36,155}){
            mask.setPixel(138,38,Color.argb(alpha,255,255,255));
            calls=0;
            assertNotNull(plan(crop->{
                assertEquals(Color.GRAY,crop.getPixel(calls==0?148:6,37));
                assertEquals(Color.GRAY,crop.getPixel(calls==0?148:6,39));
                return raised(crop);
            }));
        }
    }

    @Test public void softTrailBelowClaspCannotRevealAnUnrelatedSleeve()throws Exception{
        clasp();
        for(int y=35;y<72;y++){
            for(int x=127;x<=128;x++)
                mask.setPixel(x,y,Color.argb(120,255,255,255));
        }
        image.setPixel(148,46,Color.RED);
        image.setPixel(108,46,Color.BLUE);
        Proportions pair=plan(crop->{
            boolean left=calls==0;
            int offset=left?0:102;
            assertEquals(Color.GRAY,crop.getPixel((left?130:126)-offset,35));
            assertEquals(left?Color.BLUE:Color.RED,crop.getPixel((left?108:148)-offset,46));
            float[][] p=raised(crop);
            if(crop.getPixel((left?148:108)-offset,46)!=Color.BLACK)
                p[left?8:7][1]=((left?132:124)-offset)/154f;
            return p;
        });
        assertNotNull(pair);
        assertEquals(2,calls);
        assertEquals(0,shift(pair,.5f,.1f),0);
        assertEquals(120,mask.getPixel(128,50)>>>24);
    }

    @Test public void firstClaspReadingIsolatesBothPartnersWithoutLosingCrossedHands()throws Exception{
        clasp();
        image.setPixel(140,104,Color.RED);
        image.setPixel(116,104,Color.BLUE);
        image.setPixel(130,32,Color.GREEN);
        image.setPixel(126,32,Color.YELLOW);
        Proportions edit=plan(crop->{
            boolean left=calls==0;
            int offset=left?0:102;
            // Both hands extend below the face top. Keep the entire bridge.
            assertEquals(Color.GREEN,crop.getPixel(130-offset,32));
            assertEquals(Color.YELLOW,crop.getPixel(126-offset,32));
            assertEquals(left?Color.BLUE:Color.RED,crop.getPixel((left?116:140)-offset,104));
            float[][] p=raised(crop);
            // A visible partner sleeve draws the inner elbow across the split.
            if(crop.getPixel((left?140:116)-offset,104)!=Color.BLACK)
                p[left?8:7][1]=((left?134:122)-offset)/154f;
            return p;
        });
        assertNotNull(edit);
        assertEquals(2,calls);
        assertEquals(Color.RED,image.getPixel(140,104));
        assertEquals(Color.BLUE,image.getPixel(116,104));
        assertTrue(shift(edit,.28f,.43f)>0&&shift(edit,.78f,.43f)>0);
        assertEquals(0,shift(edit,.50f,.12f),0);
    }

    // When one shoulder is lifted the inside upper arm can be level.
    // The entire arm must still be above the edit and on its own sleeve.
    private Proportions levelClasp(boolean left,float y)throws Exception{
        calls=0;
        return plan(crop->{
            float[][] p=raised(crop);
            if(calls==(left?1:2)){
                p[left?6:5][0]=.25f;
                p[left?8:7][0]=y;
            }
            return p;
        });
    }

    @Test public void levelClaspAboveLowerShoulderKeepsBothTorsosAndPinsSleeves()throws Exception{
        clasp();
        fill(98,35,112,72);
        fill(144,35,158,72);
        for(boolean left:new boolean[]{true,false}){
            for(float y:new float[]{.25f,.26f}){
                Proportions edit=levelClasp(left,y);
                assertNotNull(edit);
                assertEquals(2,calls);
                for(float x:new float[]{.28f,.78f})assertTrue(shift(edit,x,.43f)>0);
                for(int x=0;x<=256;x++)for(int row=0;row<=76;row++)
                    assertEquals(0,shift(edit,x/256f,row/256f),0);
            }
        }
    }

    @Test public void levelClaspRejectsLowOrBrokenSleeveEvenOnConnectedMatte()throws Exception{
        clasp();
        fill(98,35,112,80);
        fill(144,35,158,80);
        for(boolean left:new boolean[]{true,false}){
            assertNull(levelClasp(left,.285f));
            int x=left?96:159;
            for(int y=61;y<70;y++)mask.setPixel(x,y,Color.TRANSPARENT);
            assertNull(levelClasp(left,.26f));
            fill(x,61,x+1,70);
        }
    }

    @Test public void overheadContactPinsBothArmsAndOnlyMovesSeparatedTorsos()throws Exception{
        clasp();
        Proportions p=plan(this::raised);
        assertNotNull(p);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        p.write(new DataOutputStream(bytes));
        Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        for(float cx:new float[]{.25f,.75f})assertTrue(shift(replay,cx+.03f,.43f)>0);
        for(int x=0;x<=256;x++)for(int y=0;y<=256;y++)
            if(y<=76||y>=154||x>=110&&x<=146)assertEquals(0,shift(replay,x/256f,y/256f),0);
    }

    // Wrists remain on their own sides so both forearms are continuous
    // even when there is a gap between the hands.
    private float[][] touching(Bitmap crop){
        float[][] p=raised(crop);
        if(calls==1)p[10][1]=.49f*256/154;
        else p[9][1]=(.51f*256-102)/154;
        return p;
    }

    @Test public void overheadCropsCannotClaimTheSameWrist()throws Exception{
        clasp();
        // Distinct floating point outputs may still describe one mask sample,
        // including on opposite sides of a rounding boundary.
        for(float offset:new float[]{0,.25f,-.25f}){
            calls=0;
            assertNull(plan(crop->{
                float[][] p=raised(crop);
                boolean left=calls==1;
                float x=128+(left?offset:-offset);
                p[left?10:9][1]=(x-(left?0:102))/154f;
                return p;
            }));
            assertEquals(2,calls);
        }
        // Distinct hands can cross in x or align vertically.
        calls=0;
        assertNotNull(plan(crop->{
            float[][] p=raised(crop);
            boolean left=calls==1;
            p[left?10:9][1]=(left?128:26)/154f;
            p[left?10:9][0]=(left?24:29)/256f;
            return p;
        }));
    }

    // The other person's wrist can be mislabeled as the elbow even when
    // both hands are distinct and each crop has a connected foreground.
    private Proportions sharedBend(boolean left,int mode)throws Exception{
        calls=0;
        clasp();
        fill(98,20,158,60);
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=retry?raised(crop,left):raised(crop);
            if(retry||calls==(left?1:2)){
                if(mode==2&&!retry)p[0][2]=.38f;
                int elbow=left?8:7;
                p[elbow][1]=left?.49f*256/154:(.51f*256-102)/154;
                p[elbow][0]=mode==3||mode==2&&!retry?.12f:mode==1?.102f:.10f;
                p[elbow+2][0]=.085f;
                if(retry)for(float[] q:p)q[0]*=256f/crop.getHeight();
            }
            return p;
        });
    }

    @Test public void partnersWristCannotServeAsAnElbowInEitherCrop()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNotNull(sharedBend(left,3));
            for(int mode=0;mode<=2;mode++)
                assertNull("mode "+mode,sharedBend(left,mode));
        }
    }

    @Test public void confirmedBendPinsHandsAndSleevesInSavedJpeg()throws Exception{
        checkNativePair(uncertainBend(true,0),.298f,.43f,.60f,.16f,.84f);
    }

    @Test public void nearbyWristsNeedAConnectedHandRegion()throws Exception{
        clasp();
        // A strong overhead pixel at the split survives, but the wrists
        // at columns 125 and 130 are on separate foreground components.
        for(int y=20;y<35;y++)mask.setPixel(127,y,Color.TRANSPARENT);
        assertNull(plan(this::touching));
        assertEquals(2,calls);
        calls=0;
        // Fingers can arch above the straight wrist-to-wrist segment.
        fill(124,19,132,22);
        Proportions edit=plan(this::touching);
        assertNotNull(edit);
        checkRenderedPattern(edit);
    }

    @Test public void disconnectedRaisedForearmCannotUsePartnerOrBackground()throws Exception{
        for(int col:new int[]{116,140}){
            calls=0;
            clasp();
            for(int y=20;y<35;y++)mask.setPixel(col,y,Color.argb(100,255,255,255));
            assertNull(plan(this::touching));
            assertEquals(col==116?1:2,calls);
        }
    }

    @Test public void raisedElbowCannotBorrowAnArmDisconnectedFromItsShoulder()throws Exception{
        clasp();
        for(int start:new int[]{24,152}){
            // Keep both wrists, both elbows and the overhead join intact.
            // A chain of uncertain pixels cannot stand in for a sleeve.
            for(int alpha:new int[]{0,100}){
                calls=0;
                for(int x=start;x<start+80;x++)mask.setPixel(x,62,Color.argb(alpha,255,255,255));
                // Keep the neck intact outside the shoulder-elbow search.
                fill(start+37,62,start+43,63);
                assertNull("arm "+start+" alpha "+alpha,plan(this::touching));
                assertEquals(start==24?1:2,calls);
            }
            // A bent outline need not follow the straight shoulder-elbow segment.
            int bridge=start==24?82:170;
            fill(bridge,62,bridge+4,63);
            calls=0;
            assertNotNull(plan(this::touching));
            fill(start,62,start+80,63);
        }
    }

    @Test public void unrelatedBridgeDoesNotConfirmHandsThroughTheTorso()throws Exception{
        clasp();
        for(int y=20;y<35;y++)mask.setPixel(127,y,Color.TRANSPARENT);
        // Below the wrists and above the editable band. A flood of the
        // entire silhouette could incorrectly join the two hands here.
        fill(96,68,160,72);
        assertNull(plan(this::touching));
    }

    @Test public void isolatedColumnsBelowClaspCannotTriggerPoseInference()throws Exception{
        clasp();
        fill(104,35,152,230);
        // Two faint bands or one strong column on either side can mimic
        // separated legs for a full ten percent of the image height.
        for(int side:new int[]{-1,1})for(int alpha:new int[]{36,154,155,255}){
            int x=128+side*60;
            for(int y=230;y<256;y++){
                mask.setPixel(x,y,Color.argb(alpha,255,255,255));
                mask.setPixel(x+1,y,alpha<155?Color.argb(alpha,255,255,255):Color.TRANSPARENT);
                mask.setPixel(256-x,y,Color.WHITE);
                mask.setPixel(257-x,y,Color.WHITE);
            }
            calls=0;
            assertNull(plan(this::raised));
            assertEquals("side "+side+" alpha "+alpha,0,calls);
        }
    }

    @Test public void emptySpaceBelowTheCoupleCannotQualifyAsTorsoSeparation()throws Exception{
        clasp();
        // Only 25 separated rows between two contacts. More than 10% of
        // the frame is empty below both figures, but that is not a torso.
        fill(104,35,152,100);
        fill(104,125,152,230);
        assertNull(plan(this::raised));
        assertEquals(0,calls);
        // A 26-row candidate permits inference, not an edit across the contact.
        for(int x=104;x<152;x++)mask.setPixel(x,125,Color.TRANSPARENT);
        assertNull(plan(this::raised));
        assertEquals(2,calls);
    }

    @Test public void offAxisForegroundCannotLinkAnUnrelatedHeadOrHips()throws Exception{
        for(boolean joined:new boolean[]{false,true}){
            if(joined)clasp();
            for(int x:new int[]{64,192})for(int y:new int[]{65,115}){
                calls=0;
                // The silhouette remains connected around the hole. Arms,
                // nose, shoulders and hips are all individually on foreground.
                for(int col=x-10;col<=x+10;col++)mask.setPixel(col,y,Color.TRANSPARENT);
                assertNull("gap "+x+","+y,joined?plan(this::raised):plan(this::pose));
                assertEquals(x==64?1:2,calls);
                fill(x-10,y,x+11,y+1);
            }
        }
    }

    @Test public void tiltedTorsoFollowsHipMidpointInsteadOfVerticalFaceLine()throws Exception{
        PairPortrait.Joints tilted=crop->{
            float[][] points=pose(crop);
            points[11][1]+=.08f;
            points[12][1]+=.08f;
            return points;
        };
        for(int x:new int[]{64,192})mask.setPixel(x,130,Color.TRANSPARENT);
        assertNotNull(plan(tilted));
        for(int x=70;x<=72;x++)mask.setPixel(x,130,Color.TRANSPARENT);
        assertNull(plan(tilted));
    }

    @Test public void offsetTorsoGapKeepsTheWholeSharedStripPinnedAfterReplay()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            clasp();
            // Clothing extends past the hand midpoint, with a continuous gap
            // on the other side. The clasp and arm measurements do not move.
            if(left)fill(100,70,135,165);
            else fill(121,70,156,165);
            Proportions p=plan(this::raised);
            assertNotNull(p);
            assertEquals(2,calls);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            p.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(
                    new ByteArrayInputStream(bytes.toByteArray())),true);
            for(int y=0;y<256;y++)for(int x=102;x<=154;x++)
                assertEquals(0,shift(replay,x/256f,y/256f),0);
            checkRenderedPattern(replay);
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
        }
    }

    private void narrowGap(boolean left,int width){
        clasp();
        // At 256px the old probes were centered on columns 110, 128 and 146.
        // The only clear corridor here is between the probes.
        int first=left?132:124-width;
        fill(100,70,first,165);
        fill(first+width,70,156,165);
    }

    @Test public void aConsistentGapBetweenFixedProbesCanSeparateBothJackets()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            narrowGap(left,14);
            // One soft edge pixel on each side leaves twelve unambiguous cells.
            for(int y=70;y<165;y++)for(int x:new int[]{132,145})
                mask.setPixel(left?x:255-x,y,Color.argb(80,255,255,255));
            Proportions edit=plan(this::raised);
            assertNotNull(edit);
            assertEquals(2,calls);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            edit.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(
                    new ByteArrayInputStream(bytes.toByteArray())),true);
            for(int y=0;y<256;y++)for(int x=102;x<=154;x++)
                assertEquals(0,shift(replay,x/256f,y/256f),0);
            checkRenderedPattern(replay);
        }
    }

    private void nearCenterGap(int offset){
        mask.eraseColor(Color.TRANSPARENT);
        fill(24,24,104,230);
        fill(152,24,232,230);
        clasp();
        fill(100,70,122+offset,165);
        fill(134+offset,70,156,165);
        calls=0;
    }

    @Test public void fixedGapAcrossHandMidpointKeepsBothInnerEdgesPinned()throws Exception{
        for(int offset:new int[]{-5,-3,-1,1,3,5}){
            nearCenterGap(offset);
            Proportions edit=plan(this::raised);
            assertNotNull("offset "+offset,edit);
            assertEquals(2,calls);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            edit.write(new DataOutputStream(bytes));
            Proportions saved=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
            for(int y=0;y<256;y++)for(int x=102;x<=154;x++)
                assertEquals(0,shift(saved,x/256f,y/256f),0);
            if(offset==-3)checkCaptureAndGallery(saved,.60f);
            if(offset==3)checkRenderedPattern(saved);
        }
    }

    @Test public void distantJacketNeedsAContinuousLaneAndBothSolidEdges()throws Exception{
        for(boolean mirror:new boolean[]{false,true}){
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            clasp();
            calls=0;
            for(int y=70;y<165;y++)for(int x=100;x<166;x++){
                // The near coat covers the center probe, the far one
                // starts outside it. Neither crosses the clear lane.
                int a=x<123||x>=164?255:x==123||x==163?120:x==124||x==162?60:0;
                mask.setPixel(mirror?255-x:x,y,Color.argb(a,255,255,255));
            }
            Proportions pair=plan(this::raised);
            assertNotNull("distant coat "+mirror,pair);
            if(!mirror)checkCaptureAndGallery(pair,.60f);
            assertEquals(2,calls);
            for(int x=102;x<=154;x++)assertEquals(0,shift(pair,x/256f,.43f),0);
            assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
            for(int[] fault:new int[][]{{137,36},{154,255},{163,45},{165,0},{123,60},{120,0}}){
                calls=0;
                int x=mirror?255-fault[0]:fault[0],old=mask.getPixel(x,110);
                mask.setPixel(x,110,Color.argb(fault[1],255,255,255));
                assertNull("broken edge "+fault[0],plan(this::raised));
                mask.setPixel(x,110,old);
            }
        }
    }

    @Test public void asymmetricGapMayReachProbeEdgeOnlyWithConfirmedOuterCloth()throws Exception{
        for(boolean mirror:new boolean[]{false,true})for(int extra:new int[]{0,1,4}){
            calls=0;
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            clasp();
            // The near edge blocks the center probe. The far jacket
            // starts at or just beyond the end of the search interval.
            if(mirror)fill(131,70,156,165);
            else fill(100,70,125,165);
            for(int y=70;y<165;y++)for(int x=152;x<152+extra;x++)
                mask.setPixel(mirror?255-x:x,y,Color.TRANSPARENT);
            Proportions edit=plan(this::raised);
            assertNotNull("extended gap "+mirror+" "+extra,edit);
            assertEquals(2,calls);
            assertTrue(shift(edit,.28f,.43f)>0&&shift(edit,.78f,.43f)>0);
            for(int x=102;x<=154;x++)assertEquals(0,shift(edit,x/256f,.43f),0);
            for(int alpha:new int[]{36,155,255}){
                calls=0;
                mask.setPixel(mirror?118:137,110,Color.argb(alpha,255,255,255));
                assertNull(plan(this::raised));
            }
            calls=0;
            mask.setPixel(mirror?118:137,110,Color.TRANSPARENT);
            if(extra>0)for(int alpha:new int[]{36,155,255}){
                // An isolated pixel at the edge of the probe must
                // touch solid cloth to count as a jacket boundary.
                int rim=mirror?104:151;
                mask.setPixel(rim,110,Color.argb(alpha,255,255,255));
                assertNull("detached rim",plan(this::raised));
                mask.setPixel(rim,110,Color.TRANSPARENT);
                calls=0;
            }
            for(int x=152;x<165;x++)mask.setPixel(mirror?255-x:x,110,Color.TRANSPARENT);
            assertNull(plan(this::raised));
        }
    }

    @Test public void nearCenterGapCannotHideAContactOrSwitchColumns()throws Exception{
        for(int offset:new int[]{-3,3}){
            for(int alpha:new int[]{36,155,255}){
                nearCenterGap(offset);
                mask.setPixel(128,117,Color.argb(alpha,255,255,255));
                assertNull(plan(this::raised));
            }
            nearCenterGap(offset);
            for(int y=112;y<165;y++)for(int x=105;x<152;x++)
                mask.setPixel(x,y,x>=122-offset&&x<134-offset?Color.TRANSPARENT:Color.WHITE);
            assertNull(plan(this::raised));
            nearCenterGap(offset);
            assertNull(plan(crop->{
                float[][] p=raised(crop);
                if(calls==2)p[7][1]=(127-102)/154f;
                return p;
            }));
        }
    }

    @Test public void aMovingOrObstructedGapCannotAuthorizeTorsoEdits()throws Exception{
        narrowGap(true,12);
        for(int alpha:new int[]{36,155,255}){
            calls=0;
            mask.setPixel(139,113,Color.argb(alpha,255,255,255));
            assertNull(plan(this::raised));
        }
        mask.setPixel(139,113,Color.TRANSPARENT);
        // Both halves separately meet the width requirement but no fixed
        // twelve-column gap spans the editable region.
        fill(132,113,134,165);
        for(int y=113;y<165;y++)for(int x=144;x<146;x++)mask.setPixel(x,y,Color.TRANSPARENT);
        calls=0;
        assertNull(plan(this::raised));
    }

    @Test public void aNarrowGapNeverOverridesAnElbowOnTheWrongSide()throws Exception{
        narrowGap(true,12);
        assertNull(plan(crop->{
            float[][] p=raised(crop);
            if(calls==1)p[8][1]=129/154f;
            return p;
        }));
        assertEquals(1,calls);
    }

    @Test public void offsetGapCannotSwitchSidesOrSkipAnOcclusion()throws Exception{
        clasp();
        fill(100,70,135,165);
        for(int alpha:new int[]{36,155,255}){
            mask.setPixel(144,110,Color.argb(alpha,255,255,255));
            assertNull(plan(crop->raised(crop,calls++%2==0)));
        }
        mask.setPixel(144,110,Color.TRANSPARENT);
        for(int x=104;x<152;x++)mask.setPixel(x,110,x<121?Color.TRANSPARENT:Color.WHITE);
        assertNull(plan(crop->raised(crop,calls++%2==0)));
    }

    @Test public void strayOrFaintMidlineCannotAuthorizeAnotherSplit()throws Exception{
        clasp();
        fill(126,70,131,230);
        assertNull(plan(this::raised));
        assertEquals(0,calls);
        fill(100,70,135,230);
        for(int y=70;y<230;y++)mask.setPixel(122,y,Color.argb(100,255,255,255));
        assertNull(plan(this::raised));
        assertEquals(0,calls);
    }

    @Test public void joinedLowerSilhouettesAllowOnlyTheSeparatedUpperBand()throws Exception{
        clasp();
        fill(100,148,156,230);
        Proportions edit=plan(this::raised);
        assertNotNull(edit);
        assertEquals(2,calls);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        edit.write(new DataOutputStream(bytes));
        Proportions saved=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        for(int y=0;y<256;y++)for(int x=0;x<256;x++)
            if(y<=76||y>=110||x>=102&&x<=154)
                assertEquals(0,shift(saved,x/256f,y/256f),0);
        checkRenderedPattern(saved,.298f,.43f);
    }

    private void offsetJoin(int offset){
        nearCenterGap(offset);
        for(int y=145;y<150;y++){
            int half=150-y;
            fill(100,y,128+offset-half,y+1);
            fill(128+offset+half,y,156,y+1);
        }
        fill(100,150,156,230);
    }

    @Test public void offsetUpperGapCanCloseOnlyBelowBothOutsideWrists()throws Exception{
        for(int offset:new int[]{-3,3}){
            offsetJoin(offset);
            Proportions edit=plan(this::raised);
            assertNotNull("offset "+offset,edit);
            assertEquals(2,calls);
            checkRenderedPattern(edit,.298f,.43f);
            checkCaptureAndGallery(edit,.43f);
        }
    }

    @Test public void offsetJoinRejectsEarlyClosureDebrisAndMovingGap()throws Exception{
        for(int offset:new int[]{-3,3}){
            for(int fault=0;fault<5;fault++){
                offsetJoin(offset);
                if(fault==0)fill(100,143,156,230);
                if(fault==1)mask.setPixel(128,102,Color.argb(36,255,255,255));
                if(fault==2)mask.setPixel(128+offset,146,Color.WHITE);
                if(fault==3)mask.setPixel(128+offset,153,Color.TRANSPARENT);
                if(fault==4)for(int x=109;x<147;x++)
                    mask.setPixel(x,144,x>=122-offset&&x<134-offset?Color.TRANSPARENT:Color.WHITE);
                assertNull("offset "+offset+" fault "+fault,plan(this::raised));
            }
        }
    }

    @Test public void firstNarrowingRowCannotWidenOnTheOppositeSide()throws Exception{
        for(int offset:new int[]{-3,3}){
            offsetJoin(offset);
            int gap=128+offset;
            // A jacket moves inward by one pixel, while the other retreats.
            mask.setPixel(gap+(offset<0?6:-7),145,Color.TRANSPARENT);
            mask.setPixel(gap+(offset<0?5:-6),145,Color.TRANSPARENT);
            assertNull("offset "+offset,plan(this::raised));
        }
    }

    @Test public void mirroredWideGapsChooseTheSameNearestCorridor()throws Exception{
        for(int side:new int[]{-1,1}){
            offsetJoin(side);
            // Three twelve-column corridors fit. A left-to-right scan
            // alone picks the farthest one for the left-leaning gap.
            for(int y=70;y<145;y++)for(int dx=0;dx<2;dx++)
                mask.setPixel(side<0?120-dx:135+dx,y,Color.TRANSPARENT);
            Proportions edit=plan(this::raised);
            assertNotNull("side "+side,edit);
            assertEquals(2,calls);
            checkRenderedPattern(edit,.298f,.43f);
        }
    }

    @Test public void aOneSidedSlitCannotConfirmContactInEitherOrientation()throws Exception{
        for(int side:new int[]{-1,1}){
            offsetJoin(3*side);
            mask.setPixel(128+3*side+(side<0?-1:0),149,Color.WHITE);
            assertNull("side "+side,plan(this::raised));
        }
    }

    private void taperedJoin(){
        clasp();
        for(int y=139;y<153;y++){
            int inset=(153-y)*2;
            fill(100,y,128-inset,y+1);
            fill(128+inset,y,156,y+1);
        }
        fill(100,153,156,230);
    }

    @Test public void convergingClothesStayFixedAfterCaptureAndGalleryJpeg()throws Exception{
        taperedJoin();
        RectF[] review={faces.get(1).bounds,faces.get(0).bounds};
        Proportions pair=PairPortrait.plan(image,mask,faces,review,faces,Proportions.BALANCED,this::raised);
        assertEquals(2,calls);
        checkCaptureAndGallery(pair,.43f);
    }

    @Test public void isolatedPixelsOrAReopeningCannotCompleteATaper()throws Exception{
        for(int mode=0;mode<4;mode++){
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            taperedJoin();
            if(mode==0)mask.setPixel(127,150,Color.WHITE);
            if(mode==1)mask.setPixel(127,150,Color.argb(40,255,255,255));
            if(mode==2)for(int x=120;x<136;x++)mask.setPixel(x,152,Color.TRANSPARENT);
            if(mode==3)mask.setPixel(128,154,Color.TRANSPARENT);
            calls=0;
            assertNull("mode "+mode,plan(this::raised));
        }
    }

    @Test public void lowerContactCannotHideAnotherArmOrAnUncertainConnection()throws Exception{
        for(int fault=0;fault<8;fault++){
            mask.eraseColor(Color.TRANSPARENT);
            fill(24,24,104,230);
            fill(152,24,232,230);
            clasp();
            fill(100,fault==0?133:148,156,fault==1?160:230);
            if(fault==2)mask.setPixel(119,151,Color.argb(128,255,255,255));
            if(fault==3)mask.setPixel(128,109,Color.WHITE);
            final int mode=fault;
            calls=0;
            assertNull("fault "+fault,plan(crop->{
                float[][] p=raised(crop);
                if(calls==2){
                    if(mode==4)p[10][1]=(98-102)/154f;
                    if(mode==5)p[0][1]=.9f;
                    if(mode==6)p[7][1]=(127-102)/154f;
                    if(mode==7)p[10][0]=.59f;
                }
                return p;
            }));
        }
    }

    @Test public void secondContactAtWaistCancelsOverheadException()throws Exception{
        clasp();
        fill(100,143,156,144);
        assertNull(plan(this::raised));
        assertEquals(2,calls);
    }

    @Test public void ambiguousRaisedWristOrUnrelatedOverheadShapeCannotUnlockPair()throws Exception{
        clasp();
        assertNull(plan(crop->{
            float[][] p=raised(crop);
            if(calls==2)p[9][2]=.41f;
            return p;
        }));
        calls=0;
        assertNull(plan(crop->{
            float[][] p=raised(crop);
            if(calls==1)p[10][0]=.35f;
            return p;
        }));
    }

    private Proportions missingWrist(boolean left,int fault)throws Exception{
        clasp();
        calls=turnRetries=0;
        int elbow=left?7:8,wrist=elbow+2;
        return plan(crop->{
            if(crop.getHeight()==256){
                float[][] p=raised(crop);
                if(calls==(left?1:2)){
                    p[wrist][2]=.2f;
                    if(fault==1)p[elbow][2]=.39f;
                    if(fault==2)p[left?8:7][1]=left?.51f*256/154:(.49f*256-102)/154;
                }
                return p;
            }
            assertEquals(++turnRetries==1?230:192,crop.getHeight());
            assertEquals(Color.BLACK,crop.getPixel(left?145:8,120));
            float[][] p=raised(crop,left);
            if(fault==3)p[wrist][2]=.2f;
            if(fault==4&&turnRetries==2)p[wrist][2]=.42f;
            if(fault==5&&turnRetries==2)p[11][1]+=.10f;
            if(fault==6)p[elbow][1]+=turnRetries==1?.05f:-.05f;
            if(fault==7)p[elbow][0]=.37f;
            if(fault==8&&turnRetries==2)p[wrist][1]+=.10f;
            if(fault==9)p[elbow][1]+=left?.018f:-.018f;
            if(fault==10&&turnRetries==2)p[left?6:5][1]+=(left?.02f:-.02f)*256/154;
            for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    @Test public void missingWristRequiresTwoMaskedReadingsAndPinsBothHands()throws Exception{
        for(boolean left:new boolean[]{true,false})verifyRecoveredArm(missingWrist(left,0),left);
    }

    @Test public void claspDoesNotExcuseOcclusionBorrowedElbowOrBodyDrift()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int fault=1;fault<=8;fault++){
            assertNull("fault "+fault,missingWrist(left,fault));
            assertEquals("fault "+fault,fault<=2?0:fault==3||fault==7?1:2,turnRetries);
        }
    }

    @Test public void missingWristRetryMustKeepRaisedShoulderOnTheSameArm()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNotNull(missingWrist(left,10));
            // Only the second masked reading puts the raised shoulder in this hole.
            int x=left?92:163;
            mask.setPixel(x,71,Color.TRANSPARENT);
            assertNull(missingWrist(left,10));
            assertEquals(2,turnRetries);
            mask.setPixel(x,71,Color.WHITE);
        }
    }

    @Test public void protectedElbowWithoutTorsoRoomStopsBeforeAnotherInference()throws Exception{
        clasp();
        for(boolean left:new boolean[]{true,false})for(boolean missing:new boolean[]{false,true}){
            calls=turnRetries=0;
            assertNull(plan(crop->{
                boolean retry=crop.getHeight()!=256;
                boolean side=retry?left:++calls==1;
                float[][] p=raised(crop,side);
                if(side==left){
                    int elbow=left?7:8;
                    p[elbow][0]=.41f; // protected bottom .392, required .398
                    if(!retry){
                        // Test each missing endpoint with the other still measured.
                        p[missing?elbow:elbow+2][2]=.1f;
                    }else{
                        turnRetries++;
                        for(float[] q:p)q[0]*=256f/crop.getHeight();
                    }
                }
                return p;
            }));
            assertEquals(missing?1:0,turnRetries);
            assertEquals(left?1:2,calls);
        }
    }

    @Test public void missingWristRetainsOriginalElbowWhenCheckingForeground()throws Exception{
        assertNotNull(missingWrist(true,9));
        // Both retries miss the gap. The retained elbow-to-wrist path crosses it.
        mask.setPixel(40,118,Color.TRANSPARENT);
        assertNull(missingWrist(true,9));
        assertEquals(1,turnRetries);
    }

    @Test public void separatedPairRechecksOnlyOneWeakFaceAndPinsBothHeads()throws Exception{
        Proportions result=plan(crop->{
            float[][] p=pose(crop);
            if(calls==2)p[0][2]=.39f;
            if(calls==3){
                assertEquals(192,crop.getHeight());
                for(float[] point:p)point[0]/=.75f;
            }
            return p;
        });
        assertEquals(3,calls);
        assertNotNull(result);
        for(float x:new float[]{.25f,.75f}){
            assertEquals(0,shift(result,x,.17f),0);
            assertTrue(shift(result,x+.03f,.38f)>0);
        }
    }

    // 0 = consistent recheck, 1 = nose outside, 2 = drift within box,
    // 3 = wrong hip, 4 = still weak, 5 = new forearm uncertainty, 6 = arm outlier.
    private Proportions retryFace(boolean left,int error)throws Exception{
        clasp();
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            if(retry)assertEquals(1,++faceRetries);
            float[][] p=retry?raised(crop,left):raised(crop);
            if(!retry){
                if(calls==(left?1:2))p[0][2]=.36f;
                return p;
            }
            assertEquals(192,crop.getHeight());
            for(float[] point:p)point[0]/=.75f;
            if(error==1)p[0][1]+=left?.11f:-.11f;
            if(error==2)p[0][1]+=.07f;
            if(error==3)p[12][1]+=.12f;
            if(error==4)p[0][2]=.42f;
            if(error==5)p[7][2]=.40f;
            if(error==6){
                // Each landmark stays close, but the shoulders now project too narrowly.
                p[5][1]+=.07f;
                p[6][1]-=.07f;
                p[8][0]+=.05f;
            }
            return p;
        });
    }

    private Proportions replayWithElbowDrift(boolean left)throws Exception{
        calls=0;
        Proportions edit=plan(crop->{
            float[][] p=pose(crop);
            if(calls==(left?1:2))p[0][2]=.38f;
            if(crop.getHeight()!=256){
                for(float[] row:p)row[0]*=256f/crop.getHeight();
                // The re-detected outer arm is inside the accepted quarter-span drift.
                p[left?7:8][1]+=left?.08f:-.08f;
                p[left?9:10][1]+=left?.08f:-.08f;
            }
            return p;
        });
        assertNotNull(edit);
        assertEquals(3,calls);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        edit.write(new DataOutputStream(bytes));
        return new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
    }

    @Test public void bothElbowEstimatesStayPinnedAfterReplay()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            Proportions replay=replayWithElbowDrift(left);
            for(float x:new float[]{.16f,.18f,.20f}){
                assertEquals(0,shift(replay,left?x:1-x,.43f),0);
                assertEquals(0,shift(replay,left?x:1-x,.49f),0);
            }
            assertTrue(shift(replay,left?.28f:.72f,.43f)>0);
            assertTrue(shift(replay,left?.80f:.20f,.43f)>0);
        }
    }

    @Test public void replayProtectsBothArmPathsInRenderedTexture()throws Exception{
        final int size=1024;
        int[] before=new int[size*size];
        for(int i=0;i<before.length;i++)before[i]=(i%size/3+i/size/5)%2==0?0xff262626:0xffe2e2e2;
        Bitmap photo=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            photo.setPixels(before,0,size,0,0,size,size);
            assertTrue(replayWithElbowDrift(true).apply(photo));
            int[] row=new int[size];
            int protectedChanges=0,left=0,right=0;
            for(int y=0;y<size;y++){
                photo.getPixels(row,0,size,0,y,size,1);
                for(int x=0;x<size;x++)if(row[x]!=before[y*size+x]){
                    float u=(x+.5f)/size,v=(y+.5f)/size;
                    if(v>=.43f&&v<=.56f&&u>=.15f&&u<=.21f)protectedChanges++;
                    if(v>=.32f&&v<=.53f){
                        if(u>.24f&&u<.30f)left++;
                        if(u>.74f&&u<.80f)right++;
                    }
                }
            }
            assertEquals(0,protectedChanges);
            assertTrue(left>0&&right>0);
        }finally{photo.recycle();}
    }

    @Test public void elbowDriftBeyondQuarterSpanStillRejectsBothBodies()throws Exception{
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            if(calls==1)p[0][2]=.38f;
            if(calls==2){
                for(float[] row:p)row[0]*=256f/crop.getHeight();
                p[7][1]+=.10f;
            }
            return p;
        }));
        assertEquals(2,calls);
    }

    @Test public void retryIncludesLowHipsButNeverUsesAnAlmostIdenticalCrop()throws Exception{
        for(float hip:new float[]{.73f,.86f}){
            calls=0;
            Proportions edit=plan(crop->{
                float[][] p=pose(crop);
                p[11][0]=p[12][0]=hip;
                if(calls==1)p[0][2]=.38f;
                if(crop.getHeight()!=256){
                    assertTrue(crop.getHeight()>198&&crop.getHeight()<=231);
                    for(float[] row:p)row[0]*=256f/crop.getHeight();
                }
                return p;
            });
            if(hip<.8f){
                assertNotNull(edit);
                assertEquals(3,calls);
                assertTrue(shift(edit,.28f,.43f)>0);
                assertEquals(0,shift(edit,.16f,.56f),0);
            }else{
                assertNull(edit);
                assertEquals(1,calls);
            }
        }
    }

    @Test public void retryCannotReintroducePartnerSleeveBetweenClaspAndShoulder()throws Exception{
        clasp();
        image.setPixel(148,46,Color.RED);
        image.setPixel(108,46,Color.BLUE);
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            Proportions edit=plan(crop->{
                boolean retry=crop.getHeight()!=256;
                boolean side=retry?left:++calls==1;
                int offset=side?0:102;
                float[][] p=raised(crop,side);
                assertEquals(side?Color.BLUE:Color.RED,crop.getPixel((side?108:148)-offset,46));
                assertEquals(Color.GRAY,crop.getPixel((side?130:126)-offset,32));
                if(!retry&&side==left)p[0][2]=.38f;
                if(retry){
                    faceRetries++;
                    if(crop.getPixel((side?148:108)-offset,46)!=Color.BLACK)
                        p[side?8:7][1]=((side?134:122)-offset)/154f;
                    for(float[] point:p)point[0]*=256f/crop.getHeight();
                }
                return p;
            });
            assertNotNull(edit);
            assertEquals(1,faceRetries);
            assertEquals(0,shift(edit,.50f,.12f),0);
            assertTrue(shift(edit,.28f,.43f)>0&&shift(edit,.78f,.43f)>0);
        }
    }

    @Test public void overheadRetryHidesPartnerBelowShouldersButKeepsClaspOnBothSides()throws Exception{
        clasp();
        image.setPixel(140,104,Color.RED);
        image.setPixel(116,104,Color.BLUE);
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            Proportions edit=plan(crop->{
                if(crop.getHeight()==256){
                    float[][] p=raised(crop);
                    if(calls==(left?1:2))p[0][2]=.38f;
                    return p;
                }
                faceRetries++;
                int other=left?140:116-102,own=left?116:140-102;
                assertEquals(Color.GRAY,crop.getPixel(other,28));
                assertEquals(left?Color.BLUE:Color.RED,crop.getPixel(own,104));
                assertEquals(Color.BLACK,crop.getPixel(other,104));
                float[][] p=raised(crop,left);
                for(float[] point:p)point[0]*=256f/crop.getHeight();
                return p;
            });
            assertNotNull(edit);
            assertEquals(1,faceRetries);
            assertEquals(Color.RED,image.getPixel(140,104));
            assertEquals(Color.BLUE,image.getPixel(116,104));
            assertTrue(shift(edit,.28f,.43f)>0&&shift(edit,.78f,.43f)>0);
        }
    }

    @Test public void retryHipCannotEnterSharedStripWithinDriftAllowance()throws Exception{
        clasp();
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            assertNull(plan(crop->{
                boolean retry=crop.getHeight()!=256;
                float[][] p=retry?raised(crop,left):raised(crop);
                if(!retry&&calls!=(left?1:2))return p;
                if(!retry)p[0][2]=.38f;
                float inner=retry?.41f:.38f;
                p[left?12:11][1]=left?inner*256/154:((1-inner)*256-102)/154;
                if(retry)for(float[] point:p)point[0]/=.75f;
                return p;
            }));
        }
    }

    @Test public void partialHipAtBottomOfSecondCropCannotConfirmFirstPose()throws Exception{
        calls=0;
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            boolean retry=crop.getHeight()!=256;
            p[11][0]=p[12][0]=retry?.88f:.84f;
            if(calls==1)p[0][2]=.38f;
            if(retry)for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        }));
        assertEquals(2,calls);
    }

    @Test public void retryCannotConfirmOutsideWristAtImageEdge()throws Exception{
        fill(0,98,30,164);fill(226,98,256,164);
        clasp();
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            assertNull(plan(crop->{
                boolean retry=crop.getHeight()!=256;
                float[][] p=retry?raised(crop,left):raised(crop);
                if(!retry&&calls!=(left?1:2))return p;
                if(!retry)p[0][2]=.38f;
                float x=retry?.025f:.06f;
                p[left?9:10][1]=left?x*256/154:((1-x)*256-102)/154;
                if(retry)for(float[] point:p)point[0]/=.75f;
                return p;
            }));
        }
    }

    @Test public void weakNoseNeedsConsistentSecondPoseOnEitherSide()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            Proportions p=retryFace(left,0);
            assertNotNull(p);
            assertEquals(2,calls);
            for(float x:new float[]{.25f,.75f}){
                assertEquals(0,shift(p,x,.17f),0);
                assertTrue(shift(p,x+.03f,.43f)>0);
            }
            assertEquals(0,shift(p,.50f,.10f),0);
        }
    }

    @Test public void secondPoseCannotMoveNoseAcrossFaceOrBorrowOtherBody()throws Exception{
        for(int error=1;error<=6;error++){
            calls=faceRetries=0;
            assertNull("case "+error,retryFace(false,error));
            assertEquals(1,faceRetries);
            assertEquals(2,calls);
        }
    }

    @Test public void missingOrMisassignedNoseAndMultipleWeakPointsNeverRetry()throws Exception{
        clasp();
        for(int error=1;error<=4;error++){
            calls=0;
            final int mode=error;
            assertNull(plan(crop->{
                assertEquals(256,crop.getHeight());
                float[][] p=raised(crop);
                p[0][2]=mode==1?.29f:.37f;
                if(mode==2)p[0][1]+=.14f;
                if(mode==3)p[9][2]=.39f;
                if(mode==4)p[7][0]=.53f;
                return p;
            }));
            assertEquals(1,calls);
        }
    }

    private void paddedClasp(){
        clasp();
        Bitmap copy=mask.copy(Bitmap.Config.ARGB_8888,false);
        mask.eraseColor(Color.TRANSPARENT);
        new Canvas(mask).drawBitmap(copy,0,40,null);
        copy.recycle();
        for(GroupSelfie.Face face:faces)face.bounds.offset(0,40/256f);
        // Mark the first retained row and verify that only the model sees a crop.
        image.setPixel(10,44,Color.RED);
        image.setPixel(112,44,Color.RED);
    }

    private float[][] paddedPose(Bitmap crop,boolean left,int top){
        if(top>0)assertEquals(Color.RED,crop.getPixel(10,0));
        float[][] p=raised(crop,left);
        for(float[] row:p)row[0]=(row[0]*256+40-top)/crop.getHeight();
        return p;
    }

    @Test public void claspTrimKeepsBothHandsAndRestoresFullImageCoordinates()throws Exception{
        paddedClasp();
        Proportions edit=plan(crop->{
            assertEquals(212,crop.getHeight());
            return paddedPose(crop,++calls==1,44);
        });
        assertNotNull(edit);
        assertEquals(2,calls);
        for(float x:new float[]{.28f,.78f}){
            assertEquals(0,shift(edit,x,.34f),0);
            assertTrue(shift(edit,x,.63f)>0);
        }
        assertEquals(Color.RED,image.getPixel(10,44));
    }

    @Test public void faintForegroundOnOneSideLimitsOnlyThatCrop()throws Exception{
        paddedClasp();
        mask.setPixel(10,9,36<<24);
        assertNotNull(plan(crop->{
            boolean left=++calls==1;
            assertEquals(left?256:212,crop.getHeight());
            return paddedPose(crop,left,left?0:44);
        }));
        assertEquals(2,calls);
    }

    private Proportions trimmedWrist(boolean left,int fault)throws Exception{
        calls=faceRetries=0;
        int wrist=left?9:10,innerElbow=left?8:7;
        return plan(crop->{
            boolean retry=crop.getHeight()!=212;
            boolean side=retry?left:++calls==1;
            int top=crop.getHeight()==256?0:44;
            float[][] p=paddedPose(crop,side,top);
            if(side!=left)return p;
            if(!retry){
                p[wrist][2]=.36f;
                if(fault==1)p[innerElbow][1]=((left?.505f:.495f)*256-(left?0:102))/154;
            }else{
                faceRetries++;
                if(crop.getHeight()==256){
                    assertEquals(Color.GRAY,crop.getPixel(left?145:8,68));
                    assertEquals(Color.BLACK,crop.getPixel(left?145:8,95));
                    assertEquals(Color.BLACK,crop.getPixel(left?145:8,130));
                }else if(fault==0){
                    // A tighter crop still loses the wrist.
                    p[wrist][2]=.38f;
                }
                if(fault==2)p[0][1]+=.055f; // Inside the face, beyond a quarter face width.
                if(fault==3)p[innerElbow][1]=((left?.505f:.495f)*256-(left?0:102))/154;
                if(fault==4)p[wrist][2]=.42f;
                if(fault==5)p[left?5:6][1]+=.10f;
                if(fault==6)p[11][1]-=.10f;
                if(fault==7)p[wrist][0]=p[wrist-2][0]-.01f;
            }
            if(fault==8){
                // The wrist and elbow stay on the same side but exchange
                // horizontal order within the ordinary endpoint tolerance.
                p[wrist-2][0]+=.05f*256/crop.getHeight();
                p[wrist][0]=p[wrist-2][0]+.01f;
                p[wrist][1]+=retry?.03f:-.03f;
            }
            return p;
        });
    }

    @Test public void trimmedMissingBendRequiresContextAndIndependentWristAgreement()throws Exception{
        paddedClasp();
        for(boolean left:new boolean[]{true,false})for(int fault=0;fault<=7;fault++){
            final int mode=fault;
            calls=turnRetries=0;
            int elbow=left?7:8,wrist=elbow+2;
            Proportions edit=plan(crop->{
                boolean original=crop.getHeight()==212;
                boolean side=original?++calls==1:left;
                int top=crop.getHeight()==256?0:44;
                float[][] p=paddedPose(crop,side,top);
                if(side!=left)return p;
                if(original){
                    p[elbow][2]=.1f;
                    p[wrist][2]=.38f;
                    if(mode==1)p[11][2]=.39f;
                    if(mode==2)p[left?8:7][2]=.4f;
                    if(mode==3)p[wrist][1]=left?.49f:.51f;
                }else{
                    assertEquals(++turnRetries==1?256:173,crop.getHeight());
                    assertEquals(Color.BLACK,crop.getPixel(left?145:8,120-top));
                    assertEquals(Color.GRAY,crop.getPixel(left?145:8,68-top));
                    if(mode==4&&turnRetries==1)p[wrist][2]=.42f;
                    if(mode==5&&turnRetries==2)p[elbow][2]=.42f;
                    if(mode==6)p[wrist][1]+=left?.09f:-.09f;
                    if(mode==7)p[wrist][1]+=turnRetries==1?.05f:-.05f;
                }
                return p;
            });
            if(mode==0){
                assertNotNull(edit);
                assertEquals(2,turnRetries);
                float x=left?.28f:.72f;
                assertTrue(shift(edit,x,.51f)>0);
                assertTrue(shift(edit,1-x,.63f)>0);
                for(int col=0;col<128;col++)for(int row=0;row<256;row++)
                    if(row>=150||row<=116)
                        assertEquals(0,shift(edit,(col+(left?0:128))/256f,row/256f),0);
            }else{
                assertNull("fault "+fault,edit);
                assertEquals(fault<=3?0:fault==4||fault==6?1:2,turnRetries);
            }
        }
    }

    @Test public void weakOutsideWristRegainsContextWithoutMovingHands()throws Exception{
        paddedClasp();
        for(boolean left:new boolean[]{true,false}){
            Proportions edit=trimmedWrist(left,0);
            assertNotNull(edit);
            assertEquals(1,faceRetries);
            assertEquals(2,calls);
            float x=left?.28f:.78f;
            assertTrue(shift(edit,x,.51f)>0);
            assertTrue(shift(edit,1-x,.63f)>0);
            for(int i=0;i<256;i++){
                assertEquals(0,shift(edit,i/256f,.256f),0);
                assertEquals(0,shift(edit,(i/512f)+(left?0:.5f),.64f),0);
            }
        }
    }

    @Test public void wristContextCannotOverrideAChangedFaceOrBody()throws Exception{
        paddedClasp();
        for(boolean left:new boolean[]{true,false})for(int fault=1;fault<=7;fault++){
            assertNull("fault "+fault,trimmedWrist(left,fault));
            assertEquals(fault==1?0:1,faceRetries);
        }
    }

    @Test public void matchingEndpointsCannotHideAReversedForearm()throws Exception{
        paddedClasp();
        for(boolean left:new boolean[]{true,false}){
            assertNull(trimmedWrist(left,8));
            assertEquals(1,faceRetries);
        }
    }

    @Test public void paddedRetryMasksPartnerFromOriginalClaspEdgeAndRejectsWrongFace()throws Exception{
        paddedClasp();
        for(boolean wrong:new boolean[]{false,true}){
            calls=0;
            Proportions edit=plan(crop->{
                int step=++calls;
                assertEquals(new int[]{212,191,173,212}[step-1],crop.getHeight());
                float[][] p=paddedPose(crop,step!=4,44);
                if(step==1)p[7][2]=.1f; // The original wrist anchors both retries.
                if(step==2||step==3){
                    assertEquals(Color.GRAY,crop.getPixel(144,24));
                    assertEquals(Color.BLACK,crop.getPixel(144,60));
                    assertEquals(Color.BLACK,crop.getPixel(144,80));
                }
                if(wrong&&step==3)p[0][1]=.85f;
                return p;
            });
            assertEquals(!wrong,edit!=null);
            assertEquals(wrong?3:4,calls);
        }
    }

    @Test public void bottomPaddingUsesMaskScaleAndKeepsFaintForeground()throws Exception{
        paddedClasp();
        image.recycle();
        image=Bitmap.createBitmap(256,320,Bitmap.Config.ARGB_8888);
        image.eraseColor(Color.GRAY);
        Bitmap taller=Bitmap.createBitmap(256,320,Bitmap.Config.ARGB_8888);
        new Canvas(taller).drawBitmap(mask,0,0,null);
        mask.recycle();
        mask=Bitmap.createScaledBitmap(taller,128,160,false);
        // The original square fixture ended at 256. Extend both silhouettes to 270.
        fill(12,128,52,135);
        fill(76,128,116,135);
        taller.recycle();
        mask.setPixel(110,155,36<<24);
        for(GroupSelfie.Face face:faces){
            face.bounds.top*=.8f;
            face.bounds.bottom*=.8f;
        }
        Proportions edit=plan(crop->{
            boolean left=++calls==1;
            // Last foreground row ends at 270 on the left. On the right,
            // the faint edge at 310 keeps the entire lower margin.
            assertEquals(left?242:276,crop.getHeight());
            float[][] p=raised(crop,left);
            for(float[] row:p)row[0]=(row[0]*256-4)/crop.getHeight();
            return p;
        });
        assertNotNull(edit);
        assertEquals(2,calls);
        for(float x:new float[]{.28f,.78f}){
            assertTrue(shift(edit,x,.5f)>0);
            assertEquals(0,shift(edit,x,.7f),0);
        }
    }

    // Retain the original wrist. Without it the first reading must veto
    // recovery before the two masked crops can be tested.
    private Proportions recoverArm(boolean left,int error)throws Exception{
        calls=turnRetries=0;
        clasp();
        int elbow=left?7:8,wrist=elbow+2;
        return plan(crop->{
            if(crop.getHeight()==256){
                float[][] p=raised(crop);
                if(calls==(left?1:2)){
                    p[elbow][2]=.1f;
                    if(error>=13){
                        float[] clipped=p[error<16?elbow:wrist];
                        clipped[2]=.9f;
                        int axis=(error-13)%3;
                        if(axis==0)clipped[1]=left?-.01f:1.01f;
                        if(axis==1)clipped[0]=1.01f;
                        if(axis==2)clipped[1]=Float.NaN;
                    }
                    if(error==1)p[11][2]=.36f;
                    if(error==2)p[left?10:9][2]=.37f;
                    if(error==3)p[0][2]=.38f;
                    if(error==4)p[left?8:7][1]=left?.51f*256/154:(.49f*256-102)/154;
                }
                return p;
            }
            assertEquals(++turnRetries==1?230:192,crop.getHeight());
            assertEquals(Color.BLACK,crop.getPixel(left?145:8,120));
            assertEquals(Color.GRAY,crop.getPixel(left?145:8,20));
            float[][] p=raised(crop,left);
            if(error==5&&turnRetries==1)p[elbow][2]=.4f;
            if(error==6&&turnRetries==1)p[wrist][1]=left?.48f:.52f;
            if(error==7&&turnRetries==1)p[0][1]+=.07f;
            if(error==8&&turnRetries==2)p[elbow][1]+=left?.09f:-.09f;
            if(error==9&&turnRetries==2)p[12][1]+=.10f;
            if(error==10&&turnRetries==2)p[wrist][2]=.39f;
            if(error==11&&turnRetries==2)p[left?8:7][1]=left?.51f*256/154:(.49f*256-102)/154;
            if(error==12&&turnRetries==2)p[wrist][0]=.73f;
            for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    private void verifyRecoveredArm(Proportions edit,boolean left)throws Exception{
        assertNotNull(edit);
        assertEquals(2,turnRetries);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        edit.write(new DataOutputStream(bytes));
        Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        float x=left?.28f:.72f;
        assertTrue(shift(replay,x,.36f)>0);
        assertTrue(shift(replay,1-x,.48f)>0);
        for(int i=0;i<128;i++)for(int y=0;y<256;y++){
            if(y>=110||y<=76)assertEquals(0,shift(replay,(i+(left?0:128))/256f,y/256f),0);
        }
        checkRenderedPattern(replay);
    }

    @Test public void twoScaleOutsideArmRecoveryPinsTheClaspAndLowerBodyAfterReplay()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            Proportions edit=recoverArm(left,0);
            verifyRecoveredArm(edit,left);
        }
    }

    @Test public void clippedOrInvalidOutsideJointCannotBecomeAMissingArm()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int mode=13;mode<=18;mode++){
            assertNull("mode "+mode,recoverArm(left,mode));
            assertEquals(0,turnRetries);
        }
    }

    @Test public void recoveryCannotUseAmbiguousAnchorsOrBorrowAnArm()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int mode=1;mode<=12;mode++){
            assertNull("mode "+mode,recoverArm(left,mode));
            assertEquals("mode "+mode,mode<=4?0:mode<=7?1:2,turnRetries);
        }
    }

    // A wrist seen in the first frame is an independent constraint, even
    // when both masked crops would agree on a different arm.
    private Proportions isolatedElbow(boolean left,int error)throws Exception{
        calls=turnRetries=0;
        clasp();
        int elbow=left?7:8,wrist=elbow+2;
        return plan(crop->{
            if(crop.getHeight()==256){
                float[][] p=raised(crop);
                if(calls==(left?1:2)){
                    p[elbow][2]=.1f;
                    if(error==1)p[wrist][2]=.39f;
                    if(error==12)p[wrist][2]=.1f;
                    if(error==2)p[wrist][1]=left?.48f:.52f;
                    if(error==3)p[wrist][0]=.24f;
                    if(error==4)p[left?8:7][2]=.1f;
                    if(error==5)p[12][2]=.38f;
                    if(error==10)p[wrist][0]=.68f;
                    if(error==11)p[wrist][0]=.44f;
                    if(error==13)p[wrist][0]=.40f;
                }
                return p;
            }
            assertEquals(++turnRetries==1?230:error==10?198:192,crop.getHeight());
            assertEquals(Color.BLACK,crop.getPixel(left?145:8,120));
            float[][] p=raised(crop,left);
            if(error==6)p[wrist][1]+=left?.09f:-.09f;
            if(error==7&&turnRetries==2)p[wrist][2]=.39f;
            // Both estimates are close to the original, but too far apart.
            if(error==8)p[wrist][1]+=turnRetries==1?.05f:-.05f;
            if(error==9)p[wrist][1]+=left?.015f:-.015f;
            if(error==10){
                p[elbow][0]=.50f;
                p[wrist][0]=.68f;
            }
            if(error==11){
                p[wrist][0]=.44f;
                p[wrist][1]+=turnRetries==1?.02f:-.02f;
            }
            for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    // A partly visible outside elbow still constrains both masked readings.
    private Proportions uncertainBend(boolean left,int fault)throws Exception{
        calls=turnRetries=0;
        clasp();
        int elbow=left?7:8,wrist=elbow+2;
        return plan(crop->{
            if(crop.getHeight()==256){
                float[][] p=raised(crop);
                if(calls==(left?1:2)){
                    p[elbow][2]=fault==1?.30f:.42f;
                    if(fault==2)p[elbow][1]=.5f;
                    if(fault==3)p[elbow][0]=.58f;
                    if(fault==4)p[11][2]=.42f;
                    if(fault==5)p[left?8:7][2]=.42f;
                    if(fault==6)p[wrist][2]=.1f;
                }
                return p;
            }
            assertEquals(++turnRetries==1?230:192,crop.getHeight());
            assertEquals(Color.BLACK,crop.getPixel(left?145:8,120));
            float[][] p=raised(crop,left);
            if(fault==7&&turnRetries==1)p[elbow][2]=.42f;
            if(fault==8&&turnRetries==2)p[elbow][2]=.42f;
            if(fault==9)p[elbow][1]+=left?.09f:-.09f;
            if(fault==10)p[elbow][1]+=turnRetries==1?.05f:-.05f;
            if(fault==11&&turnRetries==2)p[0][1]+=.08f;
            for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    @Test public void uncertainBendRequiresTwoClearReadingsAndPinsTheOriginalArm()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int mode=0;mode<=1;mode++){
            verifyRecoveredArm(uncertainBend(left,mode),left);
        }
    }

    @Test public void uncertainBendCannotMoveToAnotherArmOrBorrowAWeakAnchor()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int mode=2;mode<=11;mode++){
            assertNull("mode "+mode,uncertainBend(left,mode));
            assertEquals("mode "+mode,mode<=6?0:mode==7||mode==9?1:2,turnRetries);
        }
        mask.setPixel(40,138,Color.TRANSPARENT);
        assertNull(uncertainBend(true,0));
        assertEquals(0,turnRetries);
    }

    @Test public void missingOutsideElbowKeepsWristAndProtectsHandsOnReplay()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            Proportions edit=isolatedElbow(left,0);
            verifyRecoveredArm(edit,left);
        }
    }

    @Test public void missingElbowCannotDiscardAWristOrUseAmbiguousAnchors()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int mode=1;mode<=8;mode++){
            assertNull("mode "+mode,isolatedElbow(left,mode));
            assertEquals("mode "+mode,mode<=5?0:mode==6?1:2,turnRetries);
        }
    }

    @Test public void highWristCannotFitAHangingElbowAboveTheProtectedTorso()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNull(isolatedElbow(left,13));
            assertEquals("no room between shoulder and wrist",0,turnRetries);
        }
    }

    @Test public void missingOutsideArmCannotBeInventedByTwoMaskedCrops()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNull(isolatedElbow(left,12));
            assertEquals("no measured joint anchors the outside arm",0,turnRetries);
        }
    }

    @Test public void missingElbowMustConnectToTheOriginalWristOnTheMatte()throws Exception{
        assertNotNull(isolatedElbow(true,9));
        // The two measured forearms miss this gap but the stored one crosses it.
        mask.setPixel(40,138,Color.TRANSPARENT);
        assertNull(isolatedElbow(true,9));
        assertEquals(1,turnRetries);
    }

    @Test public void lowerWristMustFitBothCropsAndShortForearmsCannotReverse()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNotNull(isolatedElbow(left,10));
            assertEquals(2,turnRetries);
            assertNull(isolatedElbow(left,11));
            assertEquals(2,turnRetries);
        }
    }

    @Test public void twoMatchingArmReadingsCannotOverrideOcclusionOrAnotherContact()throws Exception{
        mask.setPixel(40,128,Color.TRANSPARENT);
        assertNull(recoverArm(true,0));
        assertEquals(1,turnRetries);
        mask.setPixel(40,128,Color.WHITE);
        fill(100,143,156,144);
        assertNull(recoverArm(false,0));
        assertEquals(2,turnRetries);
    }

    private Proportions retryOutside(boolean left,boolean crossing,boolean inconsistent)throws Exception{
        clasp();
        int wrist=left?9:10;
        return plan(crop->{
            if(crop.getHeight()==256){
                float[][] p=raised(crop);
                if(calls==(left?1:2)){
                    p[wrist][2]=.36f;
                    if(crossing)p[wrist][1]=(left?.24f*256:(.76f*256-102))/154;
                }
                return p;
            }
            assertEquals(192,crop.getHeight());
            float[][] p=raised(crop,left);
            for(float[] point:p)point[0]/=.75f;
            if(crossing)p[wrist][1]=(left?.26f*256:(.74f*256-102))/154;
            if(inconsistent)p[11][1]+=.12f;
            return p;
        });
    }

    private Proportions separatedWrist(boolean left,int joint,float score,float retryScore)throws Exception{
        calls=0;
        return plan(crop->{
            float[][] p=pose(crop);
            if(crop.getHeight()!=256){
                assertEquals(192,crop.getHeight());
                for(float[] point:p)point[0]/=.75f;
                p[joint][2]=retryScore;
            }else if(calls==(left?1:2))p[joint][2]=score;
            return p;
        });
    }

    @Test public void separatedOutsideWristNeedsConfirmationAndKeepsLowerBandPinned()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            int wrist=left?9:10;
            Proportions edit=separatedWrist(left,wrist,.36f,.92f);
            assertNotNull(edit);
            assertEquals(3,calls);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            edit.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
            float x=left?.28f:.72f;
            assertTrue(shift(replay,x,.36f)>0);
            assertTrue(shift(replay,1-x,.48f)>0);
            for(int y=110;y<256;y++)for(int col=0;col<128;col++)
                assertEquals(0,shift(replay,(col+(left?0:128))/256f,y/256f),0);
            assertNull(separatedWrist(left,wrist,.36f,.41f));
            assertEquals(left?2:3,calls);
        }
    }

    @Test public void confirmedSeparatedWristProtectsBothHandsInRenderedPattern()throws Exception{
        checkRenderedPattern(separatedWrist(true,9,.36f,.92f),.23f,.62f);
    }

    @Test public void separatedMissingJointsAndWeakInnerArmsNeverBorrowAnotherMeasurement()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            for(int j=5;j<=12;j++){
                assertNull(separatedWrist(left,j,.29f,.92f));
                assertEquals(left?1:2,calls);
                if(j==(left?9:10))continue;
                assertNull(separatedWrist(left,j,.36f,.92f));
                assertEquals(left?1:2,calls);
            }
        }
    }

    @Test public void weakOutsideWristCannotBridgeMissingForegroundOnEitherMeasurement()throws Exception{
        // The elbow and wrist move inward by .04. At y=128 the first
        // forearm crosses x=40, the saved segment x=46 and the retry x=51.
        for(int hole:new int[]{40,46,51}){
            calls=0;
            mask.setPixel(hole,128,Color.TRANSPARENT);
            assertNull(plan(crop->{
                float[][] p=pose(crop);
                if(calls==1)p[9][2]=.36f;
                if(crop.getHeight()!=256){
                    for(float[] point:p)point[0]/=.75f;
                    p[7][1]+=.08f;
                    p[9][1]+=.08f;
                }
                return p;
            }));
            assertEquals(hole==40?1:2,calls);
            mask.setPixel(hole,128,Color.WHITE);
        }
    }

    @Test public void confirmedOutsideWristPinsWholeLowerBandOnlyOnItsOwnSide()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            Proportions p=retryOutside(left,false,false);
            assertNotNull(p);
            float cx=left?.25f:.75f;
            assertTrue(shift(p,cx+.03f,.36f)>0);
            assertTrue(shift(p,1-cx+.03f,.47f)>0);
            for(int x=-35;x<=35;x++)for(int y=110;y<154;y++)
                assertEquals(0,shift(p,cx+x/256f,y/256f),0);
        }
    }

    @Test public void retryMustAgreeWithOriginalBodyAndNeverAcceptCrossingWrist()throws Exception{
        assertNull(retryOutside(true,true,false));
        calls=0;
        assertNull(retryOutside(false,false,true));
    }

    @Test public void repeatedWeakDetectionCannotUnlockThePair()throws Exception{
        clasp();
        assertNull(plan(crop->{
            float[][] p=raised(crop,true);
            if(++calls==2)for(float[] point:p)point[0]/=.75f;
            p[9][2]=.38f;
            return p;
        }));
        assertEquals(2,calls);
    }

    @Test public void expandedCropCannotAssignTheOtherPersonsHip()throws Exception{
        clasp();
        assertNull(plan(crop->{
            float[][] p=raised(crop);
            if(calls==1)p[12][1]=.87f;
            return p;
        }));
    }

    // A slightly shortened projected span can exaggerate the arm ratio. The
    // second measurement must independently fit the original arm limit.
    private Proportions shortened(boolean left,boolean stillShort,boolean drift)throws Exception{
        clasp();
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=retry?raised(crop,left):raised(crop);
            if(!retry&&calls!=(left?1:2))return p;
            p[left?7:8][0]=.46f;
            if(!retry||stillShort){
                p[5][1]+=.025f*256/154;
                p[6][1]-=.025f*256/154;
            }
            if(retry){
                turnRetries++;
                assertEquals(192,crop.getHeight());
                if(drift)p[11][1]+=.08f;
                for(float[] point:p)point[0]/=.75f;
            }
            return p;
        });
    }

    @Test public void foreshortenedShouldersRequireIndependentArmConfirmation()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            Proportions p=shortened(left,false,false);
            assertNotNull(p);
            for(float x:new float[]{.25f,.75f})assertTrue(shift(p,x+.03f,.43f)>0);
            for(int x=0;x<=256;x++)assertEquals(0,shift(p,x/256f,.10f),0);
        }
    }

    // The same foreground cell can be labelled as a wrist and an elbow,
    // even though the two elbows and the two wrists are distinct.
    private Proportions folded(boolean left,int wrist,int elbow,float dy)throws Exception{
        calls=0;
        return plan(crop->{
            float[][] p=pose(crop);
            if(calls==(left?1:2)){
                p[5][1]=.37f;
                p[6][1]=.63f;
                p[7][1]=.41f;
                p[8][1]=.59f;
                p[wrist][0]=p[elbow][0]+dy;
                p[wrist][1]=p[elbow][1]+.001f;
            }
            return p;
        });
    }

    @Test public void foldedWristCannotDuplicateTheOppositeElbow()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int wrist:new int[]{9,10}){
            assertNull(folded(left,wrist,17-wrist,.001f));
        }
    }

    @Test public void collapsedForearmCannotLocateAHand()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int wrist:new int[]{9,10}){
            assertNull(folded(left,wrist,wrist-2,.001f));
        }
    }

    @Test public void separateFoldedHandPinsTheCrossingButKeepsBothTorsos()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int wrist:new int[]{9,10}){
            Proportions pair=folded(left,wrist,17-wrist,.06f);
            assertNotNull(pair);
            float center=left?.25f:.75f;
            assertEquals(0,shift(pair,center,.46f),0);
            assertEquals(0,shift(pair,center+(wrist==9?.045f:-.045f),.49f),0);
            for(float x:new float[]{.25f,.75f})assertTrue(shift(pair,x+.015f,.35f)>0);
        }
    }

    // Two close joints can trade places inside the per-joint drift
    // allowance without reversing either upper arm or forearm.
    private Proportions nearFold(boolean left,int first,int second,boolean swap)throws Exception{
        calls=0;
        return plan(crop->{
            float[][] p=pose(crop);
            boolean retry=crop.getHeight()!=256;
            if(!retry&&calls!=(left?1:2))return p;
            p[5][1]=retry?.372f:.41f;
            p[6][1]=retry?.628f:.59f;
            float y=first==9?.54f:.43f;
            p[first][0]=p[second][0]=y;
            // Start with both joints on their own side even when the
            // right elbow is listed ahead of the left wrist.
            float offset=(first==8?-1:1)*(retry&&swap?-.015f:.01f);
            p[first][1]=.5f-offset;
            p[second][1]=.5f+offset;
            if(retry)for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    @Test public void changingJointOwnershipOnTheWiderCropRejectsThePair()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int[] joints:new int[][]{{7,8},{9,10},{7,10},{8,9}}){
            assertNull(Arrays.toString(joints),nearFold(left,joints[0],joints[1],true));
            assertEquals(left?2:3,calls);
        }
    }

    @Test public void consistentNearbyJointsStillAllowTheWiderCrop()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int[] joints:new int[][]{{7,8},{9,10},{7,10},{8,9}}){
            Proportions pair=nearFold(left,joints[0],joints[1],false);
            assertNotNull(Arrays.toString(joints),pair);
            assertEquals(3,calls);
        }
    }

    // Portrait preview at the same 3:4 aspect as the final JPEG. The
    // matte stays square, matching the segmentation model output.
    private Proportions waistFold(int wrist,int error)throws Exception{
        return waistFold(wrist,error,true,.133f);
    }

    private Proportions waistFold(int wrist,int error,boolean both,float halfWidth)throws Exception{
        calls=0;
        Bitmap preview=Bitmap.createScaledBitmap(image,192,256,true);
        try{
            return PairPortrait.plan(preview,mask,faces,Proportions.BALANCED,crop->{
                assertEquals(96,crop.getWidth());
                boolean retry=crop.getHeight()<256;
                boolean left=++calls<=2;
                float[][] p=new float[17][3];
                p[0]=new float[]{.17f,.5f,.95f};
                for(int i=0;i<2;i++){
                    float sign=i==0?-1:1;
                    p[5+i]=new float[]{.28f,.5f+sign*(retry?halfWidth:.12f),.92f};
                    p[7+i]=new float[]{.43f,.5f+sign*.24f,.9f};
                    p[9+i]=new float[]{.56f,.5f+sign*.24f,.9f};
                    p[11+i]=new float[]{.60f,.5f+sign*.10f,.9f};
                }
                if(!left&&!both){
                    p[5][1]=.26f;
                    p[6][1]=.74f;
                    return p;
                }
                float dir=wrist==9?1:-1;
                p[wrist][0]=.46f;
                p[wrist][1]=.5f+dir*.04f;
                if(left){
                    if(error==1)p[wrist][1]=.5f+dir*.18f;
                    if(error==2)p[19-wrist][1]=.5f-dir*.04f;
                    if(error==3)p[wrist-2][1]=.5f+dir*.02f;
                    if(error==4)p[wrist][1]=.5f+dir*(retry?-.01f:.01f);
                    if(error==5)p[wrist][0]=.41f;
                    if(error==6)p[17-wrist][1]=.5f+dir*.10f;
                    if(error==7)p[19-wrist][1]=.5f+dir*.10f;
                    if(error==8)p[wrist][0]=.61f;
                }
                if(retry)for(float[] point:p)point[0]*=256f/crop.getHeight();
                return p;
            });
        }finally{preview.recycle();}
    }

    @Test public void legacyBodyCacheRemainsReadableWithoutReopeningAnUnidentifiedSource()throws Exception{
        Proportions pair=waistFold(9,0);
        assertNotNull(pair);
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/legacy-fold");
        Bitmap raw=Bitmap.createBitmap(1920,2560,Bitmap.Config.ARGB_8888);
        raw.eraseColor(0xffa38862);
        byte[] jpeg=encode(raw);
        raw.recycle();
        File directory=new File(context.getCacheDir(),"photo-review");
        assertTrue(directory.isDirectory()||directory.mkdirs());
        String name=UUID.nameUUIDFromBytes(uri.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8))+".edit";
        File entry=new File(directory,name);
        try{
            try(DataOutputStream out=new DataOutputStream(new FileOutputStream(entry))){
                out.writeInt(0x46524334); // FRC4 has no snapshot UUID
                out.writeByte(1);out.writeBoolean(true);
                out.writeBoolean(false);out.writeBoolean(false);out.writeByte(0);
                out.writeBoolean(true);
                new ReviewGeometry(null,pair,null).write(out);
                out.writeFloat(0);
                out.writeInt(jpeg.length);out.write(jpeg);
            }
            ReviewEdits legacy=ReviewEdits.find(context,uri);
            assertTrue(legacy.hasHalf());
            assertFalse(legacy.needsRegionPreview(960,1280,48L<<20));
            assertFalse(legacy.needsNativePreview(960,1280,Long.MAX_VALUE));
            Bitmap before=legacy.preview();
            try{
                assertEquals(960,before.getWidth());
                assertTrue(entry.delete());
                Bitmap preview=legacy.previewHalf(before);
                try{assertTrue(preview.sameAs(before));}finally{preview.recycle();}
            }finally{before.recycle();}
        }finally{if(entry.exists())entry.delete();}
    }

    @Test public void halfReviewKeepsTheNativePairDecisionOnSmallDisplays()throws Exception{
        Proportions pair=waistFold(9,0);
        assertNotNull(pair);
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/fold-review");
        for(int tag:new int[]{1,7}){
            int w=tag==1?2160:2880,h=tag==1?2880:2160;
            Bitmap raw=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            int[] row=new int[w];
            for(int y=0;y<h;y++){
                for(int x=0;x<w;x++)row[x]=(x/9+y/12)%2==0?0xff343434:0xffdedede;
                raw.setPixels(row,0,w,0,y,w,1);
            }
            byte[] jpeg=encode(raw);
            raw.recycle();
            ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,new ReviewGeometry(null,pair,null));
            ReviewEdits saved=ReviewEdits.find(context,uri);
            Bitmap before=saved.preview();
            Bitmap after=saved.previewHalf(before);
            NativePhoto.Edited copy=saved.halfCopy(jpeg,new JpegSource(jpeg));
            assertNotNull(copy);
            try{
                assertEquals(960,before.getWidth());
                Bitmap decoded=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
                Bitmap original=Photo.reviewBitmap(decoded,Photo.rotationDegrees(tag),Photo.isReflected(tag));
                try{
                    checkProtectedPixels(original,copy.review,.23f,.43f,.43f);
                    checkProtectedPixels(before,after,.23f,.43f,.43f);
                    int[] a=new int[960],b=new int[960],c=new int[960],d=new int[960];
                    int mismatch=0;
                    for(int y=0;y<1280;y++){
                        before.getPixels(a,0,960,0,y,960,1);
                        after.getPixels(b,0,960,0,y,960,1);
                        original.getPixels(c,0,960,0,y,960,1);
                        copy.review.getPixels(d,0,960,0,y,960,1);
                        for(int x=0;x<960;x++)if(b[x]-a[x]!=d[x]-c[x])mismatch++;
                    }
                    assertEquals("body-only delta "+tag,0,mismatch);
                    assertTrue(saved.needsRegionPreview(960,1280,48L<<20));
                    int[] reads={0};
                    Bitmap partial=saved.regionPreview(before,r->{
                        reads[0]++;
                        assertTrue(r.width()*r.height()<=512*512);
                        return Bitmap.createBitmap(decoded,r.left,r.top,r.width(),r.height());
                    });
                    assertNotNull(partial);
                    try{
                        assertTrue(reads[0]>0&&reads[0]<=8);
                        assertTrue(after.sameAs(partial));
                    }finally{partial.recycle();}
                    ReviewEdits.remember(context,uri,jpeg,tag,true,null,null,null,null,new ReviewGeometry(null,pair,null));
                    assertThrows(IOException.class,saved::preview);
                }finally{decoded.recycle();original.recycle();}
            }finally{before.recycle();after.recycle();copy.review.recycle();}
        }
    }

    @Test public void stableWaistFoldAllowsOnlyTheAreaAboveTheElbow()throws Exception{
        for(int wrist:new int[]{9,10}){
            Proportions pair=waistFold(wrist,0);
            assertNotNull(pair);
            assertEquals(4,calls);
            Bitmap small=Bitmap.createBitmap(960,1280,Bitmap.Config.ARGB_8888);
            try{assertFalse(pair.apply(small,.5f));}finally{small.recycle();}
            checkFoldReplay(pair,2160,2880,true);
            Proportions mixed=waistFold(wrist,0,false,.133f);
            assertNotNull(mixed);
            assertEquals(3,calls);
            checkFoldReplay(mixed,960,1280,false);
        }
    }

    private void checkFoldReplay(Proportions pair,int w,int h,boolean both)throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        pair.write(new DataOutputStream(bytes));
        Proportions saved=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        Bitmap gallery=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        int[] row=new int[w],actual=new int[w];
        for(int y=0;y<h;y++){
            for(int x=0;x<w;x++)row[x]=(x/4+y/8)%2==0?0xff343434:0xffdedede;
            gallery.setPixels(row,0,w,0,y,w,1);
        }
        Bitmap capture=gallery.copy(Bitmap.Config.ARGB_8888,true);
        try{
            assertTrue(saved.apply(gallery,1f));
            assertTrue(ReviewGeometry.applyNativePair(capture,0,false,pair,null,null,null).body);
            assertTrue(gallery.sameAs(capture));
            int left=0,right=0;
            for(int y=0;y<h;y++){
                capture.getPixels(actual,0,w,0,y,w,1);
                for(int x=0;x<w;x++){
                    int before=(x/4+y/8)%2==0?0xff343434:0xffdedede;
                    if(actual[x]==before)continue;
                    boolean first=x<w/2;
                    assertTrue(y>h*.23f&&y<h*(first||both?.43f:.62f));
                    assertTrue(Math.abs(x/(float)w-(first?.25f:.75f))<.15f);
                    if(first)left++;else right++;
                }
            }
            assertTrue(left>0&&right>0);
        }finally{gallery.recycle();capture.recycle();}
    }

    @Test public void widerShouldersCannotCancelTheFoldGuard()throws Exception{
        // The second width now passes the ordinary arm-length check.
        for(int wrist:new int[]{9,10}){
            Proportions pair=waistFold(wrist,0,false,.168f);
            assertNotNull(pair);
            checkFoldReplay(pair,960,1280,false);
            for(int error=1;error<=8;error++){
                assertNull("wrist "+wrist+" error "+error,waistFold(wrist,error,false,.168f));
            }
        }
    }

    @Test public void ambiguousWaistFoldsCannotEnableSideViewRecovery()throws Exception{
        for(int wrist:new int[]{9,10})for(int error=1;error<=8;error++){
            assertNull("wrist "+wrist+" error "+error,waistFold(wrist,error));
        }
    }

    private Proportions sideView(boolean left,int changed,float dx)throws Exception{
        calls=0;
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=pose(crop);
            if(!retry&&calls!=(left?1:2))return p;
            // Both upper arms project longer than 1.32 times the shoulder
            // width, even after an independent, slightly wider second read.
            p[5][1]=retry?.40f:.41f;
            p[6][1]=retry?.60f:.59f;
            if(retry){
                p[changed][1]+=dx;
                for(float[] point:p)point[0]*=256f/crop.getHeight();
            }
            return p;
        });
    }

    @Test public void twoStableSideViewArmsCanConfirmANarrowTurn()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            Proportions pair=sideView(left,0,0);
            assertEquals(3,calls);
            assertNotNull(pair);
            for(float x:new float[]{.25f,.75f})assertTrue(shift(pair,x+.02f,.43f)>0);
            for(float x:new float[]{.16f,.34f,.66f,.84f})assertEquals(0,shift(pair,x,.56f),0);
        }
    }

    @Test public void narrowTurnCannotHideDriftInsideTheOrdinaryRetryTolerance()throws Exception{
        for(boolean left:new boolean[]{true,false})for(int j:new int[]{0,5,6,7,8,9,10,11,12}){
            assertNull("joint "+j,sideView(left,j,j==5?-.03f:.03f));
        }
    }

    private Proportions sideClasp()throws Exception{
        calls=0;
        return plan(crop->{
            boolean left=++calls<=2;
            float[][] p=raised(crop,left);
            boolean retry=crop.getHeight()!=256;
            float inset=(retry?.04f:.045f)*256/154;
            p[5][1]+=inset;
            p[6][1]-=inset;
            for(float[] point:p)point[0]*=256f/crop.getHeight();
            return p;
        });
    }

    @Test public void sideViewClaspSurvivesCaptureAndGalleryReplay()throws Exception{
        fill(95,20,161,60);
        Proportions pair=sideClasp();
        assertEquals(4,calls);
        checkCaptureAndGallery(pair,.60f);
    }

    @Test public void sideViewClaspCannotBorrowAnArmAcrossAMatteGap()throws Exception{
        fill(95,20,161,60);
        for(int x:new int[]{40,215}){
            mask.setPixel(x,128,Color.TRANSPARENT);
            assertNull(sideClasp());
            mask.setPixel(x,128,Color.WHITE);
        }
        fill(100,128,156,129);
        assertNull(sideClasp());
    }

    // One person turns sideways, with no shared foreground between the crops.
    private Proportions separatedTurn(boolean left,boolean stillShort)throws Exception{
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=pose(crop);
            if(!retry&&calls!=(left?1:2))return p;
            p[left?7:8][0]=.46f;
            if(!retry||stillShort){
                p[5][1]+=.05f;
                p[6][1]-=.05f;
            }
            if(retry){
                assertEquals(192,crop.getHeight());
                for(float[] point:p)point[0]/=.75f;
            }
            return p;
        });
    }

    @Test public void separatedTurnNeedsOneIndependentConfirmationOnEitherSide()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            Proportions p=separatedTurn(left,false);
            assertNotNull(p);
            assertEquals(3,calls);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            p.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
            checkRenderedPattern(replay,.23f,.62f);
            for(float x:new float[]{.16f,.34f,.66f,.84f})assertEquals(0,shift(replay,x,.56f),0);
        }
    }

    @Test public void separatedTurnCannotUseTheSameShortProjectionTwice()throws Exception{
        assertNull(separatedTurn(true,true));
        assertEquals(2,calls);
    }

    @Test public void confidentEndpointsCannotHideGapsInOrdinaryArms()throws Exception{
        // All joints still land on the same connected component. Only the
        // segment in between crosses background, before matte downsampling.
        for(int x:new int[]{40,87,168,215})for(int y:new int[]{91,128}){
            mask.setPixel(x,y,Color.TRANSPARENT);
            assertNull("gap "+x+","+y,plan(this::pose));
            mask.setPixel(x,y,Color.WHITE);
        }
    }

    @Test public void missingFirstSleeveStopsBeforePartnerInference()throws Exception{
        mask.setPixel(40,128,Color.TRANSPARENT);
        assertNull(plan(this::pose));
        assertEquals(1,calls);
        calls=0;
        lowClasp();
        assertNull(plan(this::lowered));
        assertEquals(1,calls);
    }

    @Test public void raisedClaspStillRequiresBothOutsideArmsOnForeground()throws Exception{
        clasp();
        for(int x:new int[]{40,215}){
            calls=0;
            mask.setPixel(x,128,Color.TRANSPARENT);
            assertNull(plan(this::raised));
            assertEquals(x==40?1:2,calls);
            mask.setPixel(x,128,Color.WHITE);
        }
    }

    @Test public void singleSoftEdgeAndContinuousOcclusionStayDistinctOnNormalPose()throws Exception{
        int soft=Color.argb(100,255,255,255);
        mask.setPixel(40,128,soft);
        assertNotNull(plan(this::pose));
        mask.setPixel(40,129,soft);
        assertNull(plan(this::pose));
    }

    // Only the raised arm exceeds the projected length limit. The hanging
    // forearm shifts inward by .02 on retry and returns to its original x
    // when the confirmed shoulders are combined with the first elbows.
    private Proportions raisedArmRetry(boolean left)throws Exception{
        calls=turnRetries=0;
        clasp();
        fill(95,20,161,60);
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=retry?raised(crop,left):raised(crop);
            if(!retry&&calls!=(left?1:2))return p;
            int inner=left?8:7,outer=left?7:8;
            p[inner][0]=.145f;
            p[inner][1]=(left?.44f*256:.56f*256-102)/154;
            if(!retry){
                p[5][1]+=.025f*256/154;
                p[6][1]-=.025f*256/154;
            }else{
                turnRetries++;
                assertEquals(192,crop.getHeight());
                p[outer][1]+=left?.02f*256/154:-.02f*256/154;
                p[outer+2][1]=p[outer][1];
                for(float[] point:p)point[0]/=.75f;
            }
            return p;
        });
    }

    @Test public void raisedArmRetryMustAlsoSeeTheShorterOutsideArm()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            assertNotNull(raisedArmRetry(left));
            assertEquals(1,turnRetries);
            int x=left?46:209;
            mask.setPixel(x,128,Color.TRANSPARENT);
            assertNull(raisedArmRetry(left));
            assertEquals(1,turnRetries);
            mask.setPixel(x,128,Color.WHITE);
        }
    }

    @Test public void missingUpperArmPixelsBlockRetryEvenWithConfidentEndpoints()throws Exception{
        // A connected matte around the gap still contains the shoulder and elbow.
        for(int x=40;x<=51;x++)mask.setPixel(x,91,Color.TRANSPARENT);
        assertNull(shortened(true,false,false));
        assertEquals(1,calls);
        assertEquals(0,turnRetries);
    }

    @Test public void separatedTurnAlsoRequiresTheOtherForearmOnForeground()throws Exception{
        // Only the upper arm on the left is long, but the other forearm is occluded.
        for(int x=85;x<=89;x++)mask.setPixel(x,127,Color.TRANSPARENT);
        assertNull(separatedTurn(true,false));
        assertEquals(1,calls);
    }

    @Test public void correctedShoulderCannotRedirectArmAcrossBackground()throws Exception{
        // The initial arm runs from x=47 to x=41. Only the retry runs at x=41.
        for(int x=39;x<=42;x++)mask.setPixel(x,80,Color.TRANSPARENT);
        assertNull(shortened(true,false,false));
        assertEquals(1,calls);
        assertEquals(1,turnRetries);
    }

    // On the outside arm x=.16 maps to 40.96, between pixel centers 40.5 and 41.5.
    @Test public void softMaskEdgeCanConfirmAnArmWithoutFillingAHole()throws Exception{
        mask.setPixel(40,128,Color.argb(100,255,255,255));
        Proportions p=shortened(true,false,false);
        assertNotNull(p);
        assertEquals(1,turnRetries);
        checkRenderedPattern(p);
    }

    @Test public void mirroredMaskEdgeUsesTheNeighborOnTheInside()throws Exception{
        mask.setPixel(215,128,Color.argb(100,255,255,255));
        assertNotNull(shortened(false,false,false));
        calls=turnRetries=0;
        mask.setPixel(214,128,Color.TRANSPARENT);
        assertNull(shortened(false,false,false));
        assertEquals(0,turnRetries);
    }

    @Test public void continuousSoftStripAndUncertainWristStayBlocked()throws Exception{
        int soft=Color.argb(100,255,255,255);
        mask.setPixel(40,128,soft);
        mask.setPixel(40,129,soft);
        assertNull(shortened(true,false,false));
        assertEquals(0,turnRetries);
        calls=0;
        fill(40,128,41,130);
        mask.setPixel(40,143,soft);
        assertNull(shortened(true,false,false));
        assertEquals(0,turnRetries);
    }

    @Test public void missingPixelOrUncertainNeighborhoodCannotSupportAnArm()throws Exception{
        for(int alpha:new int[]{0,35,100}){
            calls=turnRetries=0;
            mask.setPixel(40,128,Color.argb(alpha,255,255,255));
            if(alpha==100)mask.setPixel(41,128,Color.argb(100,255,255,255));
            assertNull(shortened(true,false,false));
            assertEquals(0,turnRetries);
        }
    }

    // Each wrist moves by less than a quarter shoulder width. The pair
    // can still separate beyond one face height, even only on a joint retry.
    private Proportions retryClaspGap(int retrySides,float gap)throws Exception{
        clasp();
        calls=faceRetries=0;
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            boolean left=retry?calls==1:++calls==1;
            float[][] p=raised(crop,left);
            if(!retry&&(retrySides&(left?1:2))!=0)p[0][2]=.38f;
            float x=.5f+(left?-1:1)*(gap*.5f+(retry?.035f:0));
            p[left?10:9][1]=(x*256-(left?0:102))/154;
            if(retry){
                faceRetries++;
                for(float[] point:p)point[0]*=256f/crop.getHeight();
            }
            return p;
        });
    }

    @Test public void separatedClaspSkipsUnusableRightArmRetries()throws Exception{
        clasp();
        for(boolean missingArm:new boolean[]{false,true}){
            calls=faceRetries=0;
            assertNull(plan(crop->{
                boolean retry=crop.getHeight()!=256;
                if(retry)faceRetries++;
                boolean left=!retry&&++calls==1;
                float[][] p=raised(crop,left);
                p[left?10:9][1]=left?.43f*256/154:(.57f*256-102)/154;
                if(!left&&!retry){
                    if(missingArm)p[8][2]=p[10][2]=.1f;
                    else p[0][2]=.38f;
                }
                if(retry)for(float[] point:p)point[0]*=256f/crop.getHeight();
                return p;
            }));
            assertEquals(2,calls);
            assertEquals(0,faceRetries);
        }
    }

    @Test public void claspSeparationOnEitherRetryCancelsPair()throws Exception{
        for(int sides:new int[]{1,2,3}){
            assertNull("sides "+sides,retryClaspGap(sides,sides==3?.06f:.09f));
            assertEquals(Integer.bitCount(sides),faceRetries);
        }
    }

    @Test public void consistentClaspAcrossBothRetriesKeepsTorsoAndPinsHands()throws Exception{
        Proportions pair=retryClaspGap(3,.04f);
        assertNotNull(pair);
        assertEquals(2,faceRetries);
        assertTrue(shift(pair,.28f,.43f)>0&&shift(pair,.78f,.43f)>0);
        assertEquals(0,shift(pair,.50f,.10f),0);
    }

    // Both arms are on the same foreground component above the heads.
    // The retry moves by .035, below the .045 joint drift limit.
    private Proportions claspDrift(boolean left,float elbow,float wrist)throws Exception{
        clasp();
        fill(98,20,158,60);
        return plan(crop->{
            boolean retry=crop.getHeight()!=256;
            float[][] p=retry?raised(crop,left):raised(crop);
            if(!retry&&calls!=(left?1:2))return p;
            if(!retry)p[0][2]=.38f;
            float x=retry?elbow:.47f;
            float hand=retry?wrist:.50f;
            p[left?8:7][1]=left?x*256/154:((1-x)*256-102)/154;
            p[left?10:9][1]=left?hand*256/154:((1-hand)*256-102)/154;
            if(retry){
                faceRetries++;
                for(float[] point:p)point[0]/=.75f;
            }
            return p;
        });
    }

    @Test public void borrowedElbowAlsoFailsWithoutAnyRetry()throws Exception{
        clasp();
        fill(98,20,158,60);
        for(boolean left:new boolean[]{true,false}){
            calls=0;
            assertNull(plan(crop->{
                float[][] p=raised(crop);
                if(calls==(left?1:2))p[left?8:7][1]=left?.505f*256/154:(.495f*256-102)/154;
                return p;
            }));
            assertEquals(left?1:2,calls);
        }
    }

    @Test public void elbowCannotMoveAcrossTheClaspOnRetry()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            assertNull(claspDrift(left,.505f,.515f));
            assertEquals(1,faceRetries);
        }
    }

    @Test public void wristCannotDoubleBackBehindItsElbowOnRetry()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            assertNull(claspDrift(left,.47f,.465f));
            assertEquals(1,faceRetries);
        }
    }

    @Test public void mirroredElbowsMayApproachTheJoinWithHandsAcrossIt()throws Exception{
        for(boolean left:new boolean[]{true,false}){
            calls=faceRetries=0;
            Proportions p=claspDrift(left,.485f,.515f);
            assertNotNull(p);
            assertEquals(1,faceRetries);
            assertEquals(0,shift(p,.5f,.10f),0);
            assertTrue(shift(p,.28f,.43f)>0&&shift(p,.78f,.43f)>0);
        }
    }

    @Test public void secondPoseCannotOverrideArmOrHipDisagreement()throws Exception{
        assertNull(shortened(true,true,false));
        calls=0;
        assertNull(shortened(false,false,true));
    }

    @Test public void torsoBridgeStillVetoesRecoveredShoulders()throws Exception{
        fill(100,128,156,129);
        assertNull(shortened(true,false,false));
        assertEquals(2,calls);
        assertEquals(1,turnRetries);
    }

    @Test public void highConfidenceSwappedHipsCannotConnectTwoBodies()throws Exception{
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            if(calls==2){
                float[] tmp=p[11];p[11]=p[12];p[12]=tmp;
            }
            return p;
        }));
    }

    @Test public void highlyUnevenHipHeightsVetoOtherwisePlausibleArms()throws Exception{
        assertNull(plan(crop->{
            float[][] p=pose(crop);
            if(calls==2)p[11][0]=.48f;
            return p;
        }));
    }

    @Test public void mirroredShoulderAndHipLabelsAreStillConsistent()throws Exception{
        assertNotNull(plan(crop->{
            float[][] p=pose(crop);
            for(int j=5;j<=11;j+=2){
                float[] tmp=p[j];p[j]=p[j+1];p[j+1]=tmp;
            }
            return p;
        }));
    }

    @Test public void narrowShouldersWithOverlongArmNeverRetry()throws Exception{
        clasp();
        assertNull(plan(crop->{
            assertEquals(256,crop.getHeight());
            float[][] p=raised(crop);
            p[5][1]+=.025f*256/154;
            p[6][1]-=.025f*256/154;
            p[7][0]=.54f;
            return p;
        }));
        assertEquals(1,calls);
    }

    @Test public void imperceptiblePairStrengthDoesNotReportAnEdit()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        Bitmap out=Bitmap.createBitmap(1024,1024,Bitmap.Config.ARGB_8888);
        try{
            // A blank image cannot demonstrate a visible half-strength edit.
            assertFalse(pair.apply(out,.5f));
            int[] row=new int[1024];
            for(int x=0;x<row.length;x++)row[x]=(x/4)%2==0?0xff222222:0xffdddddd;
            for(int y=0;y<1024;y++)out.setPixels(row,0,1024,0,y,1024,1);
            assertFalse(pair.apply(out,.0001f));
            assertTrue(pair.apply(out,.5f));
        }finally{out.recycle();}
    }

    @Test public void denseStripesOnOnePartnerCannotLeaveAOneSidedEdit()throws Exception{
        clasp();
        for(int side:new int[]{0,128}){
            calls=0;
            image.eraseColor(Color.GRAY);
            Paint stripe=new Paint();
            Canvas canvas=new Canvas(image);
            for(int x=side+24;x<side+104;x+=8)canvas.drawRect(x,64,x+4,166,stripe);
            Proportions edit=plan(this::raised);
            assertNotNull(edit);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            edit.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
            assertEquals(0,shift(replay,(side+70)/256f,.43f),0);
            assertTrue(shift(replay,(198-side)/256f,.43f)>0);
            Bitmap out=Bitmap.createBitmap(1440,1440,Bitmap.Config.ARGB_8888);
            try{
                int[] pattern=new int[1440*1440];
                for(int i=0;i<pattern.length;i++)pattern[i]=(i/4)%2==0?Color.BLACK:Color.WHITE;
                out.setPixels(pattern,0,1440,0,0,1440,1440);
                assertFalse("stripe offset "+side,replay.apply(out));
                int[] actual=new int[pattern.length];
                out.getPixels(actual,0,1440,0,0,1440,1440);
                assertArrayEquals(pattern,actual);
            }finally{out.recycle();}
        }
    }

    @Test public void diagonalLapelsStayPinnedWithoutFreezingBothBodies()throws Exception{
        clasp();
        for(int rise:new int[]{6,12,18,24}){
            image.eraseColor(Color.GRAY);
            calls=0;
            // Opposite slopes on the two jackets. Keep the checks inside the matte.
            for(int y=84;y<132;y++){
                int x=72+(y-108)*rise/24;
                for(int d=-3;d<=3;d++){
                    image.setPixel(x+d,y,Color.WHITE);
                    image.setPixel(255-x-d,y,Color.BLACK);
                }
            }
            Proportions pair=plan(this::raised);
            assertNotNull(pair);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            pair.write(new DataOutputStream(bytes));
            Proportions replay=new Proportions(new DataInputStream(
                    new ByteArrayInputStream(bytes.toByteArray())),true);
            for(int y=90;y<126;y++){
                int x=72+(y-108)*rise/24;
                for(int edge:new int[]{x-3,x+3,252-x,258-x})
                    assertEquals("slope "+rise+" y "+y,0,shift(replay,edge/256f,y/256f),0);
            }
            checkRenderedPattern(replay);
        }
    }

    @Test public void minimumLengthTrimStaysPinnedAtEveryScanPhase()throws Exception{
        Paint paint=new Paint();
        paint.setColor(Color.WHITE);
        Canvas canvas=new Canvas(image);
        for(int phase=0;phase<12;phase++){
            calls=0;
            image.eraseColor(Color.GRAY);
            // Exactly twelve 2x2 cells, starting at each possible row modulo twelve.
            int top=84+2*phase;
            canvas.drawRect(72,top,80,top+24,paint);
            canvas.drawRect(166+phase*2,102,190+phase*2,110,paint);
            Proportions pair=plan(this::pose);
            assertNotNull(pair);
            for(int i=2;i<22;i++){
                assertEquals(0,shift(pair,72/256f,(top+i)/256f),0);
                assertEquals(0,shift(pair,(166+phase*2+i)/256f,110/256f),0);
            }
        }
    }

    @Test public void equalLuminanceTrimSurvivesPairRendering()throws Exception{
        int base=Color.rgb(183,0,0),trim=Color.rgb(0,54,0);
        assertEquals(Portrait.luminance(base),Portrait.luminance(trim));
        image.eraseColor(base);
        for(int y=84;y<140;y++)for(int d=0;d<8;d++){
            image.setPixel(72+d,y,trim);
            image.setPixel(176+d-(y-108)/4,y,trim);
        }
        Paint detail=new Paint();
        detail.setColor(trim);
        for(int x:new int[]{52,200})new Canvas(image).drawRect(x,94,x+4,108,detail);
        Proportions pair=plan(this::pose);
        assertNotNull(pair);
        int scale=6,size=image.getWidth()*scale;
        Bitmap out=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            new Canvas(out).drawBitmap(image,null,new Rect(0,0,size,size),new Paint(0));
            int[] row=new int[size],input=new int[size*size];
            out.getPixels(input,0,size,0,0,size,size);
            assertTrue(pair.apply(out));
            int left=0,right=0;
            for(int y=0;y<size;y++){
                out.getPixels(row,0,size,0,y,size,1);
                for(int x=0;x<size;x++)if(row[x]!=input[y*size+x]){
                    // Only the short marks outside the long stripes should move.
                    assertTrue("unexpected trim movement",y>=92*scale&&y<110*scale);
                    if(x>=50*scale&&x<58*scale)left++;
                    else if(x>=198*scale&&x<206*scale)right++;
                    else fail("moved trim at "+x+", "+y);
                }
            }
            assertTrue(left>0&&right>0);
        }finally{out.recycle();}
    }

    @Test public void interiorStripesRemainStraightAfterSavingAndRenderingBothTorsos()throws Exception{
        Paint paint=new Paint();
        Canvas canvas=new Canvas(image);
        paint.setColor(Color.WHITE);
        // Two long stripes entirely inside the masks and a vertical background line.
        for(int x:new int[]{72,176,124})canvas.drawRect(x,88,x+8,144,paint);
        paint.setColor(Color.BLACK);
        // Short details on the opposite sides should still move with the torso.
        for(int x:new int[]{52,200})canvas.drawRect(x,94,x+4,108,paint);
        Proportions edit=plan(this::pose);
        assertNotNull(edit);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        edit.write(new DataOutputStream(bytes));
        Proportions replay=new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true);
        for(int x:new int[]{72,80,176,184}){
            for(int y=92;y<140;y++)assertEquals(0,shift(replay,x/256f,y/256f),0);
        }
        for(int x:new int[]{52,204})assertTrue(shift(replay,x/256f,.38f)>0);

        int scale=6,size=image.getWidth()*scale;
        Bitmap out=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            new Canvas(out).drawBitmap(image,null,new Rect(0,0,size,size),new Paint(0));
            int top=88*scale,rows=56*scale;
            int[] row=new int[size],source=new int[size*rows];
            out.getPixels(source,0,size,0,top,size,rows);
            int left=0,right=0;
            assertTrue(replay.apply(out));
            for(int y=0;y<rows;y++){
                out.getPixels(row,0,size,0,top+y,size,1);
                for(int x=0;x<size;x++)if(row[x]!=source[y*size+x]){
                    // No movement along either stripe or the background line.
                    assertTrue(x<64*scale||x>=192*scale);
                    if(x<64*scale)left++;else right++;
                }
            }
            assertTrue(left>0&&right>0);
        }finally{out.recycle();}
    }

    @Test public void renderedPatternChangesOnBothTorsosButNotHandsFacesOrBackground()throws Exception{
        clasp();
        checkRenderedPattern(plan(this::raised));
    }

    @Test public void maskedRetryStillMovesBothTorsosAndPinsTheClaspAfterReplay()throws Exception{
        Proportions p=retryFace(false,0);
        assertNotNull(p);
        assertEquals(1,faceRetries);
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        p.write(new DataOutputStream(bytes));
        checkRenderedPattern(new Proportions(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())),true));
    }

    private static byte[] encode(Bitmap bitmap){
        return encode(bitmap,98);
    }

    private static byte[] encode(Bitmap bitmap,int quality){
        ByteArrayOutputStream stream=new ByteArrayOutputStream();
        assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG,quality,stream));
        return stream.toByteArray();
    }

    @Test public void unchangedPairFacesDoNotDependOnAnotherWholeFrameDetection()throws Exception{
        Proportions pair=plan(this::pose);
        assertNotNull(pair);
        assertFalse(Photo.needsFaceRefresh(false,pair,2));
        assertFalse(Photo.needsFaceRefresh(false,null,2));
        assertFalse(Photo.needsFaceRefresh(true,pair,2));
        assertFalse(Photo.needsFaceRefresh(true,null,2));
        assertFalse(Photo.needsFaceRefresh(true,null,3));
        assertTrue(Photo.needsFaceRefresh(true,null,1));
        assertTrue(Photo.needsFaceRefresh(true,pair,1));
        assertTrue(Photo.needsFaceRefresh(true,pair,3));
        // A body-only detector can find a second subject absent from the face plan.
        assertTrue(Photo.needsFaceRefresh(false,pair,1));
        assertTrue(Photo.needsFaceRefresh(false,pair,3));
    }

    @Test public void nativeShutterUsesFullPairStrengthInSensorOrientation()throws Exception{
        clasp();
        checkNativePair(plan(this::raised),.298f,.60f,.60f,.16f,.84f);
    }

    @Test public void foldedArmAndBothPartnersHandsStayFixedInSavedJpegs()throws Exception{
        // The left forearm is protected from the elbow down. The two
        // hanging wrists on the right are at .5 + .5 * (.26, .74).
        checkNativePair(waistFold(9,0,false,.168f),.23f,.43f,.62f,.63f,.87f);
    }

    private void checkNativePair(Proportions pair,float top,float leftBottom,float rightBottom,
                                 float... wrists)throws Exception{
        assertNotNull(pair);
        int w=960,h=1280;
        int[] stripes=new int[w*h];
        for(int i=0;i<stripes.length;i++)stripes[i]=(i%w/4+i/w/8)%2==0?0xff343434:0xffdedede;
        for(int tag=1;tag<=8;tag++){
            int bw=tag>=5?h:w,bh=tag>=5?w:h;
            Bitmap raw=Bitmap.createBitmap(stripes,bw,bh,Bitmap.Config.ARGB_8888);
            byte[] jpeg=encode(raw);raw.recycle();
            JpegSource source=new JpegSource(jpeg);
            Bitmap gallery=AiPhotoFiles.preview(source.oriented(tag));
            Bitmap expected=gallery.copy(Bitmap.Config.ARGB_8888,true);
            try{
                assertTrue(pair.apply(expected));
                checkProtectedPixels(gallery,expected,top,leftBottom,rightBottom,wrists);
                NativePhoto.Edited edited=NativePhoto.edit(jpeg,source,ColorSpace.get(ColorSpace.Named.SRGB),
                        Photo.rotationDegrees(tag),Photo.isReflected(tag),null,null,null,null,true,tag,
                        null,null,null,0,pair);
                assertNotNull(edited);
                try{
                    assertTrue(edited.pairChange);
                    assertEquals(w,edited.review.getWidth());
                    assertEquals(h,edited.review.getHeight());
                    int[] a=new int[w],b=new int[w];
                    for(int y=0;y<h;y++){
                        expected.getPixels(a,0,w,0,y,w,1);
                        edited.review.getPixels(b,0,w,0,y,w,1);
                        assertArrayEquals("native pair tag "+tag+" row "+y,a,b);
                    }
                    Bitmap decoded=AiPhotoFiles.preview(edited.jpeg);
                    Bitmap control=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
                    Bitmap unedited=AiPhotoFiles.preview(new JpegSource(encode(control)).oriented(tag));
                    try{checkProtectedPixels(unedited,decoded,top,leftBottom,rightBottom,wrists);}
                    finally{decoded.recycle();control.recycle();unedited.recycle();}
                }finally{edited.review.recycle();}
            }finally{gallery.recycle();expected.recycle();}
        }
    }

    @Test public void slopingSleevesSurviveNonSquarePreviewAndSavedPair()throws Exception{
        clasp();
        for(int y=35;y<60;y++)fill(112,y,138-(y-35)/3,y+1);
        image.setPixel(132,46,Color.RED);
        image.setPixel(148,46,Color.BLUE);
        Bitmap small=Bitmap.createScaledBitmap(image,309,480,false);
        try{
            RectF[] source={faces.get(1).bounds,faces.get(0).bounds};
            Proportions pair=PairPortrait.detect(small,faces,source,()->faces,
                    Proportions.BALANCED,crop->{
                boolean left=++calls==1;
                int start=left?0:124;
                assertEquals(185,crop.getWidth());
                assertEquals(left?Color.RED:Color.BLACK,crop.getPixel(159-start,87));
                assertEquals(left?Color.BLACK:Color.BLUE,crop.getPixel(179-start,87));
                float[][] p=raisedFixture(left);
                for(float[] point:p)if(point[2]>0){
                    float full=(point[1]*154+(left?0:102))/256;
                    point[1]=(full*309-start)/crop.getWidth();
                }
                return p;
            },()->mask.copy(Bitmap.Config.ARGB_8888,false));
            assertEquals(2,calls);
            checkCaptureAndGallery(pair,.60f);
        }finally{small.recycle();}
    }

    @Test public void savedPairMatchesGalleryAfterNativeRotationAndMirror()throws Exception{
        clasp();
        checkCaptureAndGallery(plan(this::raised),.60f);
    }

    @Test public void lowClaspSurvivesCaptureAndGalleryJpegInAllOrientations()throws Exception{
        lowClasp();
        RectF[] review={faces.get(1).bounds,faces.get(0).bounds};
        Proportions pair=PairPortrait.plan(image,mask,faces,review,faces,Proportions.BALANCED,this::lowered);
        checkCaptureAndGallery(pair,.47f);
    }

    private void checkCaptureAndGallery(Proportions pair,float bottom)throws Exception{
        assertNotNull(pair);
        ByteArrayOutputStream recipe=new ByteArrayOutputStream();
        new ReviewGeometry(null,pair,null).write(new DataOutputStream(recipe));
        ReviewGeometry geometry=ReviewGeometry.read(
                new DataInputStream(new ByteArrayInputStream(recipe.toByteArray())),true);
        int w=960,h=1280;
        int[] pattern=new int[w*h];
        for(int i=0;i<pattern.length;i++)pattern[i]=(i%w/4+i/w/8)%2==0?0xff343434:0xffdedede;
        for(int tag=1;tag<=8;tag++){
            int degrees=Photo.rotationDegrees(tag);
            boolean reflect=Photo.isReflected(tag);
            boolean swap=degrees==90||degrees==270;
            int bw=swap?h:w,bh=swap?w:h;
            Bitmap base=Bitmap.createBitmap(bw,bh,Bitmap.Config.ARGB_8888);
            base.setPixels(pattern,0,bw,0,0,bw,bh);
            // An asymmetric marker exposes a double mirror even on the symmetric checkerboard.
            Paint marker=new Paint();
            marker.setColor(Color.RED);
            new Canvas(base).drawRect(30,50,58,70,marker);
            byte[] jpeg=encode(base);
            base.recycle();
            JpegSource source=new JpegSource(jpeg);
            byte[] oriented=source.oriented(tag);
            Bitmap original=AiPhotoFiles.decodeUpright(
                    ImageDecoder.createSource(java.nio.ByteBuffer.wrap(oriented)),1600);
            Bitmap gallery=original.copy(Bitmap.Config.ARGB_8888,true);
            NativePhoto.Edited edited=NativePhoto.edit(jpeg,source,ColorSpace.get(ColorSpace.Named.SRGB),
                    degrees,reflect,null,null,new Portrait[0],new float[0],true,tag,geometry);
            assertNotNull(edited);
            try{
                assertTrue("gallery tag "+tag,pair.apply(gallery,.5f));
                int[] expected=new int[w],actual=new int[w];
                for(int y=0;y<h;y++){
                    gallery.getPixels(expected,0,w,0,y,w,1);
                    edited.review.getPixels(actual,0,w,0,y,w,1);
                    assertArrayEquals("capture tag "+tag+" row "+y,expected,actual);
                }
                // Recompress both paths at the same quality so JPEG rounding is not counted as movement.
                Bitmap saved=AiPhotoFiles.preview(edited.jpeg);
                Bitmap reloaded=AiPhotoFiles.decodeUpright(
                        ImageDecoder.createSource(java.nio.ByteBuffer.wrap(edited.jpeg)),1600);
                Bitmap decoded=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
                Bitmap control=AiPhotoFiles.preview(new JpegSource(encode(decoded)).oriented(tag));
                decoded.recycle();
                Bitmap galleryControl=AiPhotoFiles.preview(encode(original));
                Bitmap gallerySaved=AiPhotoFiles.preview(encode(gallery));
                try{
                    assertTrue(saved.sameAs(reloaded));
                    assertEquals(w,saved.getWidth());
                    assertEquals(h,saved.getHeight());
                    checkProtectedPixels(original,gallery,.298f,bottom);
                    checkProtectedPixels(control,saved,.298f,bottom);
                    checkProtectedPixels(galleryControl,gallerySaved,.298f,bottom);
                }finally{
                    galleryControl.recycle();gallerySaved.recycle();
                    control.recycle();saved.recycle();reloaded.recycle();
                }
            }finally{edited.review.recycle();gallery.recycle();original.recycle();}
        }
    }

    private static void checkProtectedPixels(Bitmap before,Bitmap after,float top,float bottom){
        checkProtectedPixels(before,after,top,bottom,bottom,.16f,.84f);
    }

    private static void checkProtectedPixels(Bitmap before,Bitmap after,float top,float leftBottom,
                                             float rightBottom,float... wrists){
        int w=before.getWidth(),h=before.getHeight(),left=0,right=0;
        assertEquals(w,after.getWidth());
        assertEquals(h,after.getHeight());
        int[] a=new int[w],b=new int[w];
        for(int y=0;y<h;y++){
            before.getPixels(a,0,w,0,y,w,1);
            after.getPixels(b,0,w,0,y,w,1);
            for(int x=0;x<w;x++)if(a[x]!=b[x]){
                float u=(x+.5f)/w,v=(y+.5f)/h;
                assertTrue("face or leg",v>top&&v<(u<.5f?leftBottom:rightBottom));
                assertTrue("clasp or background",Math.abs(u-(u<.5f?.25f:.75f))<.15f);
                for(float wrist:wrists)assertTrue("hand",Math.hypot((u-wrist)*w/h,v-.56f)>.03f);
                if(u<.5f)left++;else right++;
            }
        }
        assertTrue(left>0&&right>0);
    }

    private void checkRenderedPattern(Proportions p){
        checkRenderedPattern(p,.298f,.60f);
    }

    private void checkRenderedPattern(Proportions p,float top,float bottom){
        assertNotNull(p);
        int w=1440,h=1920;
        int[] pattern=new int[w*h];
        for(int i=0;i<pattern.length;i++)pattern[i]=(i%w/4+i/w/8)%2==0?0xff343434:0xffdedede;
        Bitmap before=Bitmap.createBitmap(pattern,w,h,Bitmap.Config.ARGB_8888);
        Bitmap out=before.copy(Bitmap.Config.ARGB_8888,true);
        try{
            assertTrue(p.apply(out));
            checkProtectedPixels(before,out,top,bottom);
        }finally{before.recycle();out.recycle();}
    }

    // Synthetic tall preview. The full matte has no gap. Only the square
    // recheck resolves the background below two joined raised sleeves.
    private Proportions tallPair(String fault)throws Exception{
        Bitmap image=Bitmap.createBitmap(192,480,Bitmap.Config.ARGB_8888);
        Bitmap full=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        Bitmap local=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888);
        try{
            image.eraseColor(Color.DKGRAY);
            Paint paint=new Paint();
            paint.setColor(Color.WHITE);
            new Canvas(image).drawRect(78,140,114,235,paint);
            if(fault.equals("line"))image.setPixel(96,174,Color.BLACK);
            full.eraseColor(Color.WHITE);
            local.eraseColor(Color.WHITE);
            for(int y=127;y<256;y++)for(int x=102;x<154;x++)
                if(!fault.equals("bridge")||y!=170)local.setPixel(x,y,Color.TRANSPARENT);
            RectF[] boxes={new RectF(.20f,.18f,.32f,.25f),new RectF(.68f,.18f,.80f,.25f)};
            List<GroupSelfie.Face> faces=Arrays.asList(new GroupSelfie.Face(boxes[0],.98f),
                    new GroupSelfie.Face(boxes[1],.98f));
            int[] calls={0};
            PairPortrait.Joints measure=crop->{
                int n=calls[0]++;
                boolean left=n<2;
                float[][] points=new float[17][3];
                float[][] xy={{.26f,.215f},{},{},{},{},{.13f,.30f},{.36f,.29f},
                        {.13f,.375f},{.46f,.245f},{.17f,.458f},{.49f,.19f},{.18f,.45f},{.32f,.45f}};
                if(fault.equals("nose"))xy[0][0]=.38f;
                if(fault.equals("cross"))xy[9][0]=.52f;
                if(fault.equals("drift")&&n==3)xy[7][0]=.23f;
                for(int k=0;k<xy.length;k++){
                    if(xy[k].length==0)continue;
                    float x=left?xy[k][0]:1-xy[k][0];
                    points[k]=new float[]{(xy[k][1]*480-45)/crop.getHeight(),
                            (x*192-(left?0:79))/crop.getWidth(),.90f};
                }
                if(fault.equals("wrist")&&n==1)points[10][2]=.42f;
                return points;
            };
            Proportions plan=PairPortrait.detect(image,faces,boxes,null,Proportions.BALANCED,measure,
                    ()->full.copy(Bitmap.Config.ARGB_8888,true),fault.equals("off")?null:
                    crop->local.copy(Bitmap.Config.ARGB_8888,true));
            if(fault.isEmpty())assertEquals(4,calls[0]);
            return plan;
        }finally{image.recycle();full.recycle();local.recycle();}
    }

    @Test public void tallWindowMovesBothInteriorsButPinsClaspArmsAndBackground()throws Exception{
        assertNull(tallPair("off"));
        Proportions plan=tallPair("");
        assertNotNull(plan);
        boolean left=false,right=false;
        float[] d=new float[2];
        for(int y=0;y<480;y++)for(int x=0;x<192;x++){
            plan.displacement(x/192f,y/480f,d);
            if(d[0]==0&&d[1]==0)continue;
            assertTrue(y>149&&y<216);
            assertTrue(x<78||x>114);
            float arm=192*(.13f+.04f*Math.max(0,(y/480f-.375f)/.083f));
            assertTrue(x+","+y,Math.abs(Math.min(x,192-x)-arm)>4);
            left|=x<78;
            right|=x>114;
        }
        assertTrue(left&&right);
    }

    @Test public void tallWindowRejectsMatteBridgeAndVisibleLine()throws Exception{
        assertNull(tallPair("bridge"));
        assertNull(tallPair("line"));
    }

    @Test public void tallWindowRejectsWrongFaceCrossingArmDriftAndWeakClasp()throws Exception{
        for(String fault:new String[]{"nose","cross","drift","wrist"})assertNull(fault,tallPair(fault));
    }

    @Test public void opaquePairRejectsOneSidedRoundingBeforeFirstWrite()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        int size=1024;
        int[] pixels=new int[size*size];
        for(int textured=0;textured<=3;textured++){
            for(int i=0;i<pixels.length;i++){
                int side=i%size<size/2?1:2;
                pixels[i]=(side&textured)==0?Color.GRAY:(i/4)%2==0?0xff222222:0xffdddddd;
            }
            Bitmap out=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            try{
                out.setPixels(pixels,0,size,0,0,size,size);
                int version=out.getGenerationId();
                assertEquals("texture mask "+textured,textured==3,pair.apply(out,.5f));
                if(textured!=3)assertEquals(version,out.getGenerationId());
                int[] row=new int[size];
                int changes=0;
                for(int y=0;y<size;y++){
                    out.getPixels(row,0,size,0,y,size,1);
                    for(int x=0;x<size;x++)if(row[x]!=pixels[y*size+x])changes|=x<size/2?1:2;
                }
                assertEquals(textured==3?3:0,changes);
            }finally{out.recycle();}
        }
    }

    @Test public void projectedPairAlsoRequiresTwoActualChanges()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        for(int mask=0;mask<4;mask++){
            int side=640;
            Bitmap review=Bitmap.createBitmap(side,side,Bitmap.Config.ARGB_8888);
            try{
                int[] row=new int[side];
                for(int x=0;x<side;x++)row[x]=(mask&(x<side/2?1:2))==0?Color.GRAY:
                        (x/3)%2==0?0xff202020:0xffdfdfdf;
                for(int y=0;y<side;y++)review.setPixels(row,0,side,0,y,side,1);
                int generation=review.getGenerationId();
                assertEquals(mask==3,pair.applyReview(review,.5f,1800,1800));
                if(mask!=3)assertEquals(generation,review.getGenerationId());
            }finally{review.recycle();}
        }
    }

    @Test public void nativePairReviewBeforeJpegSubsamplingMatchesHalfCopy()throws Exception{
        clasp();
        Proportions pair=plan(this::raised);
        assertNotNull(pair);
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        android.net.Uri uri=android.net.Uri.parse("content://focus/intermediate-pair");
        int side=1600;
        Bitmap raw=Bitmap.createBitmap(side,side,Bitmap.Config.ARGB_8888);
        int[] row=new int[side];
        for(int x=0;x<side;x++)row[x]=(x/5)%2==0?0xff343434:0xffdedede;
        for(int y=0;y<side;y++)raw.setPixels(row,0,side,0,y,side,1);
        byte[] jpeg=encode(raw);
        raw.recycle();
        ReviewEdits.remember(context,uri,jpeg,1,true,null,null,null,null,new ReviewGeometry(null,pair,null));
        ReviewEdits edit=ReviewEdits.find(context,uri);
        assertTrue(edit.needsNativePreview(1280,1280,Long.MAX_VALUE));
        assertFalse(edit.needsNativePreview(1279,1280,Long.MAX_VALUE));
        assertFalse(edit.needsNativePreview(1280,1280,8L<<20));
        Bitmap before=edit.preview();
        Bitmap after=edit.previewHalf(before);
        NativePhoto.Edited copy=edit.halfCopy(jpeg,new JpegSource(jpeg));
        try{
            assertFalse(before.sameAs(after));
            assertTrue(after.sameAs(copy.review));
            // The reduced base has stripes on both sides. A native crop with
            // one flat jacket must veto the edit without retrying that base.
            Bitmap decoded=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
            try{
                Bitmap partial=edit.regionPreview(before,r->{
                    Bitmap tile=Bitmap.createBitmap(r.width(),r.height(),Bitmap.Config.ARGB_8888);
                    tile.eraseColor(Color.GRAY);
                    Canvas canvas=new Canvas(tile);
                    canvas.clipRect(0,0,Math.max(0,side/2-r.left),r.height());
                    canvas.drawBitmap(decoded,-r.left,-r.top,null);
                    tile.setHasAlpha(false);
                    return tile;
                });
                assertNotNull(partial);
                try{assertTrue(before.sameAs(partial));}finally{partial.recycle();}
            }finally{decoded.recycle();}
        }finally{copy.review.recycle();after.recycle();before.recycle();}
    }
}
