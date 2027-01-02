package kr.framenote.camera;

import android.graphics.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PortraitComplexionTest {
    @Test public void fractionalGroupEditsDoNotDependOnWhichFaceIsFirst(){
        int w=360,h=320;
        int[] pixels=new int[w*h];
        for(int i=0;i<pixels.length;i++){
            int x=i%w,y=i/w;
            pixels[i]=SKIN+(((x*19+y*7)%13)-6+(x+y)/14-24)*0x010101;
        }
        for(int size:new int[]{28,62,156,220})for(int shift:new int[]{3,7,9}){
            float span=size*.1f*shift;
            RectF first=new RectF(10.32f,12.25f,10.32f+size,12.25f+size);
            RectF other=new RectF(first);other.offset(span,span*.44f);
            GroupSelfie.Face[] faces=new GroupSelfie.Face[2];
            int index=0;
            for(RectF box:new RectF[]{first,other})
                faces[index++]=new GroupSelfie.Face(new RectF(box.left/w,box.top/h,box.right/w,box.bottom/h),.98f);
            Bitmap a=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            try{
                for(int order=0;order<2;order++){
                    Bitmap image=order==0?a:b;
                    image.setPixels(pixels,0,w,0,0,w,h);
                    assertTrue(StudioAuto.applyFaceLight(image,java.util.Arrays.asList(faces[order],faces[1-order]),
                            255,0,0));
                }
                int[] left=new int[w*h],right=new int[w*h];
                a.getPixels(left,0,w,0,0,w,h);b.getPixels(right,0,w,0,0,w,h);
                int leftChanges=0,rightChanges=0,different=0;
                for(int i=0;i<left.length;i++){
                    if(left[i]!=right[i])different++;
                    if(left[i]==pixels[i])continue;
                    float x=i%w+.5f,y=i/w+.5f;
                    if(first.contains(x,y))leftChanges++;else rightChanges++;
                    assertTrue(first.contains(x,y)^other.contains(x,y));
                }
                assertTrue(leftChanges>0&&rightChanges>0);
                assertEquals("size "+size+" shift "+shift,0,different);
            }finally{a.recycle();b.recycle();}
        }
    }

    private static final int SKIN=0xffaa806b;
    private static final int LINE=SKIN-40*0x010101;

    private static void checkLine(int size,boolean horizontal,boolean landmarks){
        Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            int c=size/2;
            for(int i=c-size/8;i<=c+size/8;i++)b.setPixel(horizontal?i:c,horizontal?c:i,LINE);
            PointF left=landmarks?new PointF(.29f*size,.64f*size):null;
            PointF right=landmarks?new PointF(.71f*size,.64f*size):null;
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),left,right,0,1,1));
            assertEquals("crease at "+size,LINE,b.getPixel(c,c));
            assertTrue(Portrait.luminance(b.getPixel(c+size/10,c+size/10))>Portrait.luminance(SKIN));
            assertEquals(SKIN,b.getPixel(0,0));
        }finally{b.recycle();}
    }

    @Test public void detectedCheeksKeepFineLinesAcrossBothAxes(){
        for(int size:new int[]{96,512,800})for(boolean horizontal:new boolean[]{false,true})
            checkLine(size,horizontal,true);
    }

    @Test public void galleryBoxesKeepFineLinesAcrossBothAxes(){
        for(int size:new int[]{96,512,800})for(boolean horizontal:new boolean[]{false,true})
            checkLine(size,horizontal,false);
    }

    @Test public void editedRowMustNotTurnASoftShadowIntoAProtectedLine(){
        Bitmap b=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            // The upper neighbour is only 24 levels brighter before the fill.
            for(int x=30;x<65;x++){
                b.setPixel(x,47,SKIN-16*0x010101);
                b.setPixel(x,48,LINE);
            }
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,96,96),null,null,0,1,1));
            assertTrue(Portrait.luminance(b.getPixel(48,48))>Portrait.luminance(LINE));
        }finally{b.recycle();}
    }

    @Test public void captureProtectsTheSharedBandAfterRotationAndMirror(){
        java.util.List<NaturalFaceFinish.Features> group=new java.util.ArrayList<>();
        for(int left:new int[]{20,110}){
            RectF box=new RectF(left,20,left+160,180);
            group.add(new NaturalFaceFinish.Features(box,null,null,null,null,null,
                    new PointF(left+48,118),new PointF(left+112,118),0,0,0));
        }
        NaturalFaceFinish.Plan plan=new NaturalFaceFinish.Plan(300,200,group);
        for(int turn:new int[]{0,90,180,270})for(boolean mirror:new boolean[]{false,true}){
            int w=turn%180==0?300:200,h=500-w;
            Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            try{
                b.eraseColor(SKIN);
                assertTrue(plan.applyTo(b,turn,mirror));
                int first=0,second=0;
                for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                    int u=turn==0?x:turn==90?h-1-y:turn==180?w-1-x:y;
                    if(mirror)u=299-u;
                    if(b.getPixel(x,y)==SKIN)continue;
                    if(u<110)first++;
                    else if(u>=180)second++;
                    else fail("shared face area changed");
                }
                assertTrue(first>0&&second>0);
            }finally{b.recycle();}
        }
    }

    @Test public void lightPropagationAcrossStoredRowsIsMirrorSymmetric(){
        int w=97,h=127;
        Bitmap a=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                int level=(x/9+3*(y/11))%6;
                int pixel=SKIN+level*0x010101;
                if(x>28&&x<38&&y>75&&y<90)pixel=LINE;
                a.setPixel(x,y,pixel);
                b.setPixel(w-1-x,y,pixel);
            }
            RectF face=new RectF(0,0,w,h);
            assertTrue(PortraitComplexion.apply(a,face,null,null,0,1,1));
            assertTrue(PortraitComplexion.apply(b,face,null,null,0,1,1));
            for(int y=0;y<h;y++)for(int x=0;x<w;x++)
                assertEquals(a.getPixel(x,y),b.getPixel(w-1-x,y));
        }finally{a.recycle();b.recycle();}
    }

    @Test public void broadFlatFacesDoNotAcquireTwoLevelBands(){
        for(int size:new int[]{96,128,160,256}){
            Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            try{
                b.eraseColor(SKIN);
                assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),null,null,0,1,1));
                int[] pixels=new int[size*size];
                b.getPixels(pixels,0,size,0,0,size,size);
                for(int y=1;y<size;y++)for(int x=1;x<size;x++){
                    int k=y*size+x;
                    int light=Portrait.luminance(pixels[k]);
                    assertTrue(Math.abs(light-Portrait.luminance(pixels[k-1]))<=1);
                    assertTrue(Math.abs(light-Portrait.luminance(pixels[k-size]))<=1);
                }
                assertTrue(Portrait.luminance(b.getPixel(size/2,size/2))>=Portrait.luminance(SKIN)+18);
            }finally{b.recycle();}
        }
    }

    @Test public void overlapFadeDoesNotDrawAStripeAcrossFlatSkin(){
        for(int size:new int[]{32,64,128,192})for(boolean vertical:new boolean[]{true,false}){
            int gap=Math.round(size*.6f);
            RectF[] boxes={new RectF(0,0,size,size),new RectF(0,0,size,size)};
            boxes[1].offset(vertical?0:gap,vertical?gap:0);
            Bitmap b=Bitmap.createBitmap(size+gap,size+gap,Bitmap.Config.ARGB_8888);
            try{
                b.eraseColor(SKIN);
                for(int i=0;i<2;i++)assertTrue(PortraitComplexion.apply(b,boxes[i],null,null,
                        vertical?1:0,vertical?0:1,1,0,0,PortraitComplexion.Overlap.between(boxes,i)));
                int last=0,peak=0;
                for(int j=0;j<size+gap;j++){
                    int pixel=vertical?b.getPixel(size/2,j):b.getPixel(j,size/2);
                    int lift=Portrait.luminance(pixel)-Portrait.luminance(SKIN);
                    assertTrue("step at size "+size+" = "+Math.abs(lift-last),Math.abs(lift-last)<=1);
                    if(j>=gap&&j<size)assertEquals(0,lift);
                    peak=Math.max(peak,lift);
                    last=lift;
                }
                assertTrue("insufficient fill "+size+" peak "+peak,peak>=Math.min(16,size/4));
            }finally{b.recycle();}
        }
    }

    @Test public void overlappingFacesKeepSharedPixelsAndLightBothOuterCheeks(){
        RectF[] boxes={new RectF(20.25f,20,180.25f,180),new RectF(110.5f,20,270.5f,180)};
        for(boolean measured:new boolean[]{false,true})for(int order=0;order<=1;order++){
            Bitmap b=Bitmap.createBitmap(300,200,Bitmap.Config.ARGB_8888);
            try{
                b.eraseColor(SKIN);
                for(int i=0;i<2;i++){
                    int index=i^order;
                    RectF box=boxes[index];
                    PointF a=measured?new PointF(box.centerX()-32,118):null;
                    PointF c=measured?new PointF(box.centerX()+32,118):null;
                    assertTrue(PortraitComplexion.apply(b,box,a,c,0,1,1,0,0,
                            PortraitComplexion.Overlap.between(boxes,index)));
                }
                for(int y=20;y<180;y++)for(int x=110;x<180;x++)
                    assertEquals(SKIN,b.getPixel(x,y));
                for(int x:new int[]{68,222})assertTrue(Portrait.luminance(b.getPixel(x,118))>Portrait.luminance(SKIN));
            }finally{b.recycle();}
        }
    }

    @Test public void rejectedPairKeepsBothFaceFillsWithinFractionalBounds()throws Exception{
        Bitmap photo=Bitmap.createBitmap(400,400,Bitmap.Config.ARGB_8888);
        Bitmap mask=Bitmap.createBitmap(400,400,Bitmap.Config.ARGB_8888);
        try{
            photo.eraseColor(SKIN);
            mask.eraseColor(Color.WHITE); // no safe separation
            RectF a=new RectF(.05f,.0515f,.45f,.4485f);
            RectF b=new RectF(.55f,.0515f,.95f,.4485f);
            assertNull(PairPortrait.plan(photo,mask,java.util.Arrays.asList(
                    new GroupSelfie.Face(a,.99f),new GroupSelfie.Face(b,.99f)),
                    Proportions.BALANCED,crop->{throw new AssertionError();}));
            int[] samples=PreviewPyramid.meter(photo);
            AutoToneCurve curve=new AutoToneCurve(samples,true,PortraitTone.WINDOW,false);
            NativePhoto.applyTone(photo,PortraitTone.WINDOW.matrix,curve);
            int toned=Photo.tonePixel(SKIN,PortraitTone.WINDOW.matrix,curve);
            assertNotEquals(SKIN,toned);
            for(RectF face:new RectF[]{a,b}){
                RectF box=new RectF(face.left*400,face.top*400,face.right*400,face.bottom*400);
                assertTrue(PortraitComplexion.apply(photo,box,null,null,0,1,1));
                assertTrue(Portrait.luminance(photo.getPixel((int)box.centerX(),100))>Portrait.luminance(toned));
            }
            for(int y=0;y<400;y++)for(int x=0;x<400;x++){
                float u=(x+.5f)/400,v=(y+.5f)/400;
                if(!a.contains(u,v)&&!b.contains(u,v))assertEquals(toned,photo.getPixel(x,y));
            }
        }finally{mask.recycle();photo.recycle();}
    }

    private static void checkTexture(int size,int period,int amplitude,boolean measured){
        Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            int c=size/2;
            // Small alternating neutral steps on a uniform cheek. Neither
            // local texture nor a codec block should gain an extra outline.
            int radius=size/10;
            for(int y=c-radius;y<c+radius;y++)for(int x=c-radius;x<c+radius;x++){
                int sign=((x/period+y/period)&1)==0?1:-1;
                b.setPixel(x,y,SKIN+sign*amplitude*0x010101);
            }
            PointF left=measured?new PointF(.29f*size,.64f*size):null;
            PointF right=measured?new PointF(.71f*size,.64f*size):null;
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),left,right,0,1,1));
            int low=255,high=0;
            for(int y=c-radius/2;y<c+radius/2;y++)for(int x=c-radius/2;x<c+radius/2;x++){
                int value=Portrait.luminance(b.getPixel(x,y));
                low=Math.min(low,value);
                high=Math.max(high,value);
            }
            assertTrue("face still receives fill",low>Portrait.luminance(SKIN)-amplitude);
            assertEquals("texture range at "+size+" with blocks of "+period,2*amplitude,high-low,1);
        }finally{b.recycle();}
    }

    @Test public void fineTextureDoesNotGainSharpeningAfterGuideReduction(){
        for(boolean measured:new boolean[]{false,true})
            for(int size:new int[]{256,512})checkTexture(size,1,9,measured);
    }

    @Test public void smallBlockStepsStaySeparateFromBroadShading(){
        for(boolean measured:new boolean[]{false,true})
            for(int period:new int[]{2,4,8})checkTexture(256,period,8,measured);
    }

    @Test public void broadLightAndShadeStillModelTheFace(){
        Bitmap b=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            for(int y=40;y<88;y++)for(int x=32;x<96;x++)
                b.setPixel(x,y,SKIN+(x<64?-20:20)*0x010101);
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,128,128),null,null,0,1,1));
            int shadow=Portrait.luminance(b.getPixel(48,64)),light=Portrait.luminance(b.getPixel(80,64));
            assertTrue(shadow>Portrait.luminance(SKIN)-20);
            assertTrue(light-shadow>40 && light-shadow<=48);
        }finally{b.recycle();}
    }

    @Test public void chromaRoundingDoesNotAddGrainToFlatLight(){
        Bitmap b=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
        try{
            for(int tint:new int[]{Color.rgb(172,129,101),Color.rgb(174,126,111),
                    Color.rgb(176,126,106),Color.rgb(179,125,107)}){
                assertEquals(Portrait.luminance(SKIN),Portrait.luminance(tint));
                b.eraseColor(SKIN);
                for(int y=36;y<60;y++)for(int x=36;x<60;x++)
                    if(((x+y)&1)==0)b.setPixel(x,y,tint);
                assertTrue(PortraitComplexion.apply(b,new RectF(0,0,96,96),null,null,0,1,1));
                assertEquals(Portrait.luminance(b.getPixel(48,48)),Portrait.luminance(b.getPixel(49,48)));
            }
        }finally{b.recycle();}
    }

    @Test public void faintColorEdgesDoNotReverseAcrossRowsOrColumns(){
        Bitmap b=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
        try{
            int dark=Color.rgb(154,133,107),light=Color.rgb(153,135,107);
            assertEquals(1,Portrait.luminance(light)-Portrait.luminance(dark));
            for(int[] step:new int[][]{{0,1},{1,0},{0,-1},{-1,0}}){
                b.eraseColor(SKIN);
                int x=48+step[0],y=48+step[1];
                b.setPixel(48,48,dark);
                b.setPixel(x,y,light);
                assertTrue(PortraitComplexion.apply(b,new RectF(0,0,96,96),null,null,0,1,1));
                assertTrue(Portrait.luminance(b.getPixel(48,48))<=Portrait.luminance(b.getPixel(x,y)));
            }
        }finally{b.recycle();}
    }

    private static void checkSubtleEdges(boolean measured,boolean vertical){
        int size=256;
        Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            b.eraseColor(SKIN);
            // Similar luminance, different chroma confidence. The shallow ramp
            // crosses a row-buffer boundary and bends around several neighbours.
            int[] colors=new int[size*size];
            java.util.Arrays.fill(colors,SKIN);
            for(int y=88;y<168;y++)for(int x=88;x<168;x++){
                int i=vertical?y:x,j=vertical?x:y;
                int tint=(i*7+j*13)%32;
                int p=Color.rgb(170-tint,128+tint/3,107);
                int target=Portrait.luminance(SKIN)-4+(i+j/3)%7;
                colors[y*size+x]=p+(target-Portrait.luminance(p))*0x010101;
            }
            b.setPixels(colors,0,size,0,0,size,size);
            PointF left=measured?new PointF(70,164):null,right=measured?new PointF(186,164):null;
            assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),left,right,0,1,1));
            int[] result=new int[colors.length];
            b.getPixels(result,0,size,0,0,size,size);
            int reversed=0,lost=0,lift=0;
            for(int y=89;y<168;y++)for(int x=89;x<168;x++){
                int k=y*size+x;
                lift+=Portrait.luminance(result[k])-Portrait.luminance(colors[k]);
                for(int off:new int[]{1,size}){
                    int before=Portrait.luminance(colors[k])-Portrait.luminance(colors[k-off]);
                    int after=Portrait.luminance(result[k])-Portrait.luminance(result[k-off]);
                    if(before*after<0)reversed++;
                    if(Math.abs(before)>1&&after==0)lost++;
                }
            }
            assertEquals("reversed steps",0,reversed);
            assertEquals("lost multi-level edges",0,lost);
            assertTrue("keep local fill",lift>79*79);
        }finally{b.recycle();}
    }

    @Test public void galleryPreservesSubtleEdgesAcrossRows(){
        checkSubtleEdges(false,true);
    }

    @Test public void measuredCheeksPreserveSubtleEdgesAcrossColumns(){
        checkSubtleEdges(true,false);
    }

    @Test public void delayedWritesPreserveOffsetFaceAcrossUnsignedLumaBoundary(){
        int size=256,left=23,top=39;
        Bitmap image=Bitmap.createBitmap(320,320,Bitmap.Config.ARGB_8888);
        Bitmap crop=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        try{
            image.eraseColor(Color.DKGRAY);
            int[] source=new int[size*size];
            for(int y=0;y<size;y++)for(int x=0;x<size;x++){
                int tint=x>90&&x<166&&y>90&&y<166&&(y&1)==1?30:0;
                int p=Color.rgb(170-tint,128+tint/3,107);
                int target=127+(y&1);
                source[y*size+x]=p+(target-Portrait.luminance(p))*0x010101;
            }
            image.setPixels(source,0,size,left,top,size,size);
            crop.setPixels(source,0,size,0,0,size,size);
            assertTrue(PortraitComplexion.apply(image,new RectF(left,top,left+size,top+size),null,null,0,1,1));
            assertTrue(PortraitComplexion.apply(crop,new RectF(0,0,size,size),null,null,0,1,1));
            int[] result=new int[size*size];
            image.getPixels(result,0,size,left,top,size,size);
            crop.getPixels(source,0,size,0,0,size,size);
            assertArrayEquals(source,result);
            assertEquals(Color.DKGRAY,image.getPixel(left-1,top+128));
            for(int y=88;y<168;y+=2)for(int x=88;x<168;x++){
                int i=y*size+x;
                assertTrue(Portrait.luminance(result[i])<=Portrait.luminance(result[i+size]));
            }
        }finally{image.recycle();crop.recycle();}
    }

    @Test public void featheringDoesNotStarveSmallFaces(){
        for(int size:new int[]{22,48,96,256}){
            Bitmap b=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            try{
                b.eraseColor(SKIN);
                assertTrue(PortraitComplexion.apply(b,new RectF(0,0,size,size),null,null,0,1,1));
                int center=Portrait.luminance(b.getPixel(size/2,size/2));
                assertTrue("center fill at "+size,center>=Portrait.luminance(SKIN)+18);
                assertEquals(SKIN,b.getPixel(0,0));
            }finally{b.recycle();}
        }
    }
}
