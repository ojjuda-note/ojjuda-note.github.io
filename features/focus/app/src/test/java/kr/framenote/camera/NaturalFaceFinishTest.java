package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PointF;
import android.graphics.RectF;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NaturalFaceFinishTest {
    private static final int W=400,H=360;
    private static PointF[] oval(float x,float y,float rx,float ry,int n){
        PointF[] result=new PointF[n];
        for(int i=0;i<n;i++){
            double t=2*Math.PI*i/n;result[i]=new PointF(x+(float)Math.cos(t)*rx,y+(float)Math.sin(t)*ry);
        }
        return result;
    }
    private static PointF[] eye(float x){return oval(x,144,18,6,12);}
    private static PointF[] nose(){return new PointF[]{new PointF(200,157),new PointF(198,193),new PointF(190,195),new PointF(209,195)};}
    private static NaturalFaceFinish.Features face(PointF[] left,PointF[] right,PointF[] nose,PointF[] lips,PointF[] outline,
                                                    PointF cheek,float angle){
        return new NaturalFaceFinish.Features(new RectF(93,49,307,299),outline,left,right,nose,lips,cheek,
                null,angle,4,0);
    }
    private static int[] pixels(Bitmap b){
        int[] result=new int[W*H];b.getPixels(result,0,W,0,0,W,H);return result;
    }
    // Two different texture scales plus an isolated dark freckle. Nothing is drawn by the retoucher.
    private static Bitmap texture(int base){
        int[] rgb=new int[W*H];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int d=(int)Math.round(11*Math.sin(x*.40)+6*Math.sin(y*.31))+((x*7+y*11)%5-2);
            int z=Math.max(0,Math.min(233,base+d));rgb[y*W+x]=Color.rgb(z+18,z+4,z);
        }
        for(int y=188;y<=190;y++)for(int x=143;x<=145;x++)rgb[y*W+x]=Color.rgb(base/2,base/2-4,base/2-8);
        Bitmap image=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);image.setPixels(rgb,0,W,0,0,W,H);return image;
    }
    @Test public void genuineFeatureMasksPreserveHueFrecklesAndTheRestOfTheFrame(){
        for(int base:new int[]{65,112,177}){
            Bitmap bmp=texture(base);
            try{
                int[] before=pixels(bmp);
                NaturalFaceFinish.Features f=face(eye(157),eye(240),nose(),oval(200,228,28,6,16),
                        oval(200,176,105,121,36),new PointF(146,188),0);
                assertTrue(NaturalFaceFinish.apply(bmp,f));int[] after=pixels(bmp);
                int changed=0,eyes=0,nose=0,lips=0,jaw=0,cheek=0;
                for(int y=0;y<H;y++)for(int x=0;x<W;x++){
                    int i=y*W+x,a=before[i],b=after[i],d=Color.red(b)-Color.red(a);
                    assertEquals(d,Color.green(b)-Color.green(a));assertEquals(d,Color.blue(b)-Color.blue(a));
                    assertTrue(Math.abs(d)<=2);
                    if(x<92||x>308||y<49||y>299)assertEquals(a,b);
                    if(x==144&&y==189)assertEquals(a,b);
                    if(d==0)continue;
                    changed++;if(y>135&&y<153)eyes++;if(y>170&&y<200&&x>183&&x<215)nose++;
                    if(y>219&&y<238&&x>174&&x<226)lips++;if(y>264)jaw++;
                    if(y>177&&y<200&&x>130&&x<158)cheek++;
                }
                assertTrue(changed>400);assertTrue(eyes>20&&nose>15&&lips>20&&jaw>10&&cheek>15);
            }finally{bmp.recycle();}
        }
    }
    @Test public void independentlyMeasuredProfileEyeStillWorksWhileHiddenSideAndBackgroundStayExact(){
        Bitmap bmp=texture(98);
        try{
            int[] before=pixels(bmp);
            NaturalFaceFinish.Features f=face(eye(157),null,null,null,null,null,43);
            assertTrue(NaturalFaceFinish.apply(bmp,f));int[] after=pixels(bmp);int changed=0;
            for(int y=0;y<H;y++)for(int x=0;x<W;x++){
                if(before[y*W+x]==after[y*W+x])continue;
                changed++;assertTrue(x>=120&&x<=194&&y>=119&&y<=169);
            }
            assertTrue(changed>20);
        }finally{bmp.recycle();}
    }
    @Test public void selectableFinishesDifferAcrossMeasuredEyesLipsNoseJawAndCheeks(){
        Bitmap original=texture(115),a=original.copy(Bitmap.Config.ARGB_8888,true),b=original.copy(Bitmap.Config.ARGB_8888,true);
        try{
            NaturalFaceFinish.Features f=face(eye(157),eye(240),nose(),oval(200,228,28,6,16),
                    oval(200,176,105,121,36),new PointF(146,188),0);
            assertTrue(NaturalFaceFinish.apply(a,f,NaturalFaceFinish.MASCULINE));
            assertTrue(NaturalFaceFinish.apply(b,f,NaturalFaceFinish.FEMININE));
            int[] input=pixels(original),resultA=pixels(a),resultB=pixels(b);
            int[] masculine=new int[5],feminine=new int[5];int differences=0;
            for(int y=0;y<H;y++)for(int x=0;x<W;x++){
                int i=y*W+x;
                if(resultA[i]!=resultB[i])differences++;
                int region=-1;
                if(x>=136&&x<=178&&y>=134&&y<=154)region=0;
                if(x>=177&&x<=223&&y>=220&&y<=236)region=1;
                if(x>=188&&x<=211&&y>=164&&y<=198)region=2;
                if(x>=152&&x<=246&&y>265)region=3;
                if(x>=128&&x<=160&&y>=177&&y<=201)region=4;
                if(region<0)continue;
                masculine[region]+=Math.abs(Color.red(input[i])-Color.red(resultA[i]));
                feminine[region]+=Math.abs(Color.red(input[i])-Color.red(resultB[i]));
            }
            assertTrue(differences>250);
            assertTrue(feminine[0]>masculine[0]&&feminine[1]>masculine[1]&&feminine[4]>masculine[4]);
            assertTrue(masculine[2]>feminine[2]&&masculine[3]>feminine[3]);
        }finally{original.recycle();a.recycle();b.recycle();}
    }
    @Test public void referenceCheekBalanceHandlesRelativeShadowsAtDifferentSkinTones(){
        for(int base:new int[]{66,117,175}){
            int[] colors=new int[W*H];
            for(int y=0;y<H;y++)for(int x=0;x<W;x++){
                int v=x<200?base:base+50;
                colors[y*W+x]=Color.rgb(v+14,v+5,v);
            }
            Bitmap bmp=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
            bmp.setPixels(colors,0,W,0,0,W,H);
            NaturalFaceFinish.Features f=new NaturalFaceFinish.Features(new RectF(93,49,307,299),
                    oval(200,176,105,121,36),null,null,null,null,
                    new PointF(150,187),new PointF(250,187),0,0,0);
            try{
                assertTrue(NaturalFaceFinish.apply(bmp,f));
                int darker=colors[187*W+150],edited=bmp.getPixel(150,187);
                int lift=Color.red(edited)-Color.red(darker);
                assertTrue(lift>=1&&lift<=2);
                assertEquals(lift,Color.green(edited)-Color.green(darker));
                assertEquals(lift,Color.blue(edited)-Color.blue(darker));
                assertEquals(colors[187*W+250],bmp.getPixel(250,187));
                assertEquals(colors[187*W+90],bmp.getPixel(90,187));
                bmp.eraseColor(Color.rgb(base+14,base+5,base));
                assertFalse(NaturalFaceFinish.apply(bmp,f));
            }finally{bmp.recycle();}
        }
    }
    @Test public void moderateCheekTextureSoftensButDistinctMarkAndOtherSkinRemain(){
        int[] colors=new int[W*H];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int v=113+((x+y)%2==0?4:-4);colors[y*W+x]=Color.rgb(v+18,v+5,v);
        }
        colors[188*W+145]=Color.rgb(51,38,33);
        Bitmap bmp=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        bmp.setPixels(colors,0,W,0,0,W,H);
        NaturalFaceFinish.Features f=face(null,null,null,null,null,new PointF(150,187),0);
        try{
            assertTrue(NaturalFaceFinish.apply(bmp,f));
            int energyBefore=0,energyAfter=0;
            for(int y=179;y<=194;y++)for(int x=151;x<=160;x++){
                energyBefore+=Math.abs(Color.green(colors[y*W+x])-Color.green(colors[y*W+x-1]));
                energyAfter+=Math.abs(Color.green(bmp.getPixel(x,y))-Color.green(bmp.getPixel(x-1,y)));
            }
            assertTrue(energyAfter>0&&energyAfter<energyBefore);
            assertEquals(colors[188*W+145],bmp.getPixel(145,188));
            assertEquals(colors[188*W+235],bmp.getPixel(235,188));
        }finally{bmp.recycle();}
    }
    @Test public void uprightMaskProjectsBackOntoCorrectRotatedMirroredCameraPixels(){
        Bitmap upright=texture(110);
        Bitmap encoded=Bitmap.createBitmap(H,W,Bitmap.Config.ARGB_8888);
        try{
            int[] values=pixels(upright),in=new int[W*H];
            // A 90-degree turn followed by a horizontal mirror interchanges x and y.
            for(int y=0;y<H;y++)for(int x=0;x<W;x++)in[x*H+y]=values[y*W+x];
            encoded.setPixels(in,0,H,0,0,H,W);
            NaturalFaceFinish.Features f=face(eye(157),null,null,null,null,null,0);
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(W,H,java.util.Collections.singletonList(f),NaturalFaceFinish.FEMININE);
            assertTrue(plan.applyTo(encoded,90,true));
            int[] out=new int[W*H];encoded.getPixels(out,0,H,0,0,H,W);
            for(int y=0;y<W;y++)for(int x=0;x<H;x++)if(in[y*H+x]!=out[y*H+x])
                assertTrue("wrong stored-pixel position",x>=119&&x<=169&&y>=120&&y<=194);
        }finally{upright.recycle();encoded.recycle();}
    }
    @Test public void savedCameraJpegUsesTheCheckedFinishWithoutAnyDownloadedAdjustments() {
        Bitmap camera=texture(115), reference=null;
        NativePhoto.Edited result=null;
        try {
            java.io.ByteArrayOutputStream capture=new java.io.ByteArrayOutputStream();
            assertTrue(camera.compress(Bitmap.CompressFormat.JPEG,98,capture));
            byte[] jpeg=capture.toByteArray(); JpegSource container=new JpegSource(jpeg);
            android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();
            options.inMutable=true; options.inPreferredConfig=Bitmap.Config.ARGB_8888;
            android.graphics.ColorSpace color=android.graphics.ColorSpace.get(android.graphics.ColorSpace.Named.SRGB);
            options.inPreferredColorSpace=color;
            reference=android.graphics.BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,options);
            NaturalFaceFinish.Features f=face(eye(157),eye(240),nose(),oval(200,228,28,6,16),
                    oval(200,176,105,121,36),new PointF(146,188),0);
            NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(W,H,java.util.Collections.singletonList(f));
            assertTrue(plan.applyTo(reference,0,false));
            java.io.ByteArrayOutputStream expected=new java.io.ByteArrayOutputStream();
            assertTrue(reference.compress(Bitmap.CompressFormat.JPEG,98,expected));
            result=NativePhoto.edit(jpeg,container,color,0,false,null,null,null,null,false,1,null,plan);
            assertNotNull(result); assertTrue(result.faceChange);
            assertArrayEquals(container.withPrimary(expected.toByteArray()),result.jpeg);
            Bitmap wantedReview=Photo.reviewBitmap(reference,0,false);
            try { assertArrayEquals(pixels(wantedReview),pixels(result.review)); }
            finally { wantedReview.recycle(); }
        } finally {
            camera.recycle();
            if(reference!=null)reference.recycle();
            if(result!=null)result.review.recycle();
        }
    }

    @Test public void invalidGeometryDarkClippedAndFlatRegionsNeverProduceSyntheticDetail(){
        Bitmap bmp=texture(115);
        try{
            assertFalse(NaturalFaceFinish.apply(bmp,face(null,null,null,null,null,null,0)));
            assertFalse(NaturalFaceFinish.apply(bmp,face(new PointF[]{new PointF(Float.NaN,120)},null,null,null,null,null,0)));
            NaturalFaceFinish.Features f=face(eye(157),eye(240),nose(),null,null,null,0);
            for(int level:new int[]{4,89,250}){bmp.eraseColor(Color.rgb(level,level,level));assertFalse(NaturalFaceFinish.apply(bmp,f));}
        }finally{bmp.recycle();}
    }
}
