package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class DetailMeshSamplerTest {
    private static final int SIDE=192,N=6;
    private static final float DX=.37f,DY=.32f;
    private static float[] mesh(float dx,float dy){
        float[] result=new float[(N+1)*(N+1)*2];int at=0;
        for(int y=0;y<=N;y++)for(int x=0;x<=N;x++){
            boolean moved=x>1&&x<5&&y>1&&y<5;
            result[at++]=x*SIDE/(float)N+(moved?dx:0);
            result[at++]=y*SIDE/(float)N+(moved?dy:0);
        }
        return result;
    }
    @Test public void combinedSliderGuardPreservesSmallEditsAndKeepsStrongWarpsOriented() {
        float[] small = mesh(DX,DY), initial = small.clone();
        DetailMeshSampler.limitStretch(small,N,N,SIDE,SIDE);
        assertArrayEquals(initial,small,0f);
        float[] strong = mesh(110,-140);
        DetailMeshSampler.limitStretch(strong,N,N,SIDE,SIDE);
        for (int row=0; row<N; row++) for (int col=0; col<N; col++) {
            int a=2*(row*(N+1)+col), b=a+2, d=a+2*(N+1), c=d+2;
            assertTrue(orientedArea(strong,a,b,c)>0);
            assertTrue(orientedArea(strong,a,c,d)>0);
        }
        assertTrue(strong[2*(2*(N+1)+2)]>2*SIDE/(float)N);
    }

    private static float[] regular(int columns,int rows,int w,int h) {
        float[] v=new float[2*(columns+1)*(rows+1)];
        for (int y=0; y<=rows; y++) for (int x=0; x<=columns; x++) {
            int i=2*(y*(columns+1)+x);
            v[i]=x*(w/(float)columns); v[i+1]=y*(h/(float)rows);
        }
        return v;
    }

    @Test public void aPinchedContourDoesNotWeakenAnIndependentEdit() {
        int cols=24, rows=12, w=384, h=192, stride=cols+1;
        float[] vertices=regular(cols,rows,w,h);
        int pinch=2*(6*stride+4), remote=2*(6*stride+19);
        vertices[pinch]+=28;
        vertices[remote]+=2;
        DetailMeshSampler.limitStretch(vertices,cols,rows,w,h);
        assertTrue(vertices[pinch]>64 && vertices[pinch]<64+9);
        assertEquals(19*16+2,vertices[remote],0);
        assertEquals(19*16,vertices[remote+2*stride],0);
    }

    @Test public void aSubthresholdKinkInAStraightPhotographicEdgeIsLocallyReduced() {
        int size=192, n=12, i=2*(6*(n+1)+6);
        float[] raw=regular(n,n,size,size), repaired;
        raw[i]+=5.4f; repaired=raw.clone();
        // The former .62 global limit leaves this mesh unchanged (peak strain is .478).
        DetailMeshSampler.limitStretch(repaired,n,n,size,size);
        Bitmap source=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
        source.eraseColor(0xff202020);
        for (int y=0; y<size; y++) for (int x=95; x<=96; x++) source.setPixel(x,y,0xffeeeeee);
        Bitmap previous=source.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap improved=source.copy(Bitmap.Config.ARGB_8888,true);
        Rect all=new Rect(0,0,size,size);
        DetailMeshSampler.draw(source,previous,n,n,raw,all);
        DetailMeshSampler.draw(source,improved,n,n,repaired,all);
        float center=stripeCenter(source,96), originalBend=stripeCenter(previous,96)-center;
        float finalBend=stripeCenter(improved,96)-center;
        assertTrue(originalBend>4.5f);
        assertTrue(finalBend>1 && finalBend<originalBend*.62f);
        for (int y : new int[]{30,64,128,161}) assertEquals(center,stripeCenter(improved,y),0);
        source.recycle(); previous.recycle(); improved.recycle();
    }

    private static float stripeCenter(Bitmap image,int y) {
        int total=0,moment=0;
        for(int x=80; x<=112; x++) {
            int weight=(image.getPixel(x,y)&255)-32;
            total+=weight; moment+=x*weight;
        }
        return moment/(float)total;
    }

    @Test public void allTrianglesStayBoundedOnRectangularGridsWithCompetingEdits() {
        java.util.Random random=new java.util.Random(31207);
        for (int trial=0; trial<24; trial++) {
            int cols=20, rows=13, w=211+trial, h=191+trial, stride=cols+1;
            float[] source=regular(cols,rows,w,h), v=source.clone();
            for (int y=1; y<rows; y++) for (int x=1; x<cols; x++) {
                int i=2*(y*stride+x);
                v[i]+=(random.nextFloat()-.5f)*75;
                v[i+1]+=(random.nextFloat()-.5f)*75;
            }
            DetailMeshSampler.limitStretch(v,cols,rows,w,h);
            for (int y=0; y<rows; y++) for (int x=0; x<cols; x++) {
                int a=2*(y*stride+x),b=a+2,d=a+2*stride,c=d+2;
                for (int i=0;i<2;i++) {
                    int h0=i==0?a:d, h1=i==0?b:c, v0=i==0?b:a, v1=i==0?c:d;
                    float frobenius=0;
                    for(int axis=0;axis<2;axis++) {
                        float gx=((v[h1+axis]-source[h1+axis])-(v[h0+axis]-source[h0+axis]))*cols/w;
                        float gy=((v[v1+axis]-source[v1+axis])-(v[v0+axis]-source[v0+axis]))*rows/h;
                        frobenius+=gx*gx+gy*gy;
                    }
                    assertTrue(frobenius<.571f*.571f);
                }
                assertTrue(orientedArea(v,a,b,c)>0 && orientedArea(v,a,c,d)>0);
            }
        }
    }

    private static float orientedArea(float[] v, int a, int b, int c) {
        return (v[b]-v[a])*(v[c+1]-v[a+1]) - (v[b+1]-v[a+1])*(v[c]-v[a]);
    }

    private static double texture(double x,double y){
        return 136+11*Math.sin(1.63*x)+13*Math.cos(1.36*y)+5*Math.sin(1.84*(x+y));
    }
    @Test public void reducedSubpixelBlurWithPinnedBordersAndPreservedChroma(){
        int[] pixels=new int[SIDE*SIDE];
        for(int y=0;y<SIDE;y++)for(int x=0;x<SIDE;x++){
            int light=(int)Math.round(texture(x,y));
            pixels[y*SIDE+x]=0xff000000|((light+15)<<16)|(light<<8)|(light-12);
        }
        Bitmap original=Bitmap.createBitmap(pixels,SIDE,SIDE,Bitmap.Config.ARGB_8888);
        Bitmap out=original.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap linear=original.copy(Bitmap.Config.ARGB_8888,true);
        float[] mesh=mesh(DX,DY);
        new Canvas(linear).drawBitmapMesh(original,N,N,mesh,0,null,0,new Paint(Paint.FILTER_BITMAP_FLAG));
        DetailMeshSampler.draw(original,out,N,N,mesh,new Rect(0,0,SIDE,SIDE));
        double referenceError=0,resampledError=0;
        for(int y=0;y<SIDE;y++)for(int x=0;x<SIDE;x++){
            int c=out.getPixel(x,y);
            if(x<31||y<31||x>161||y>161)assertEquals(pixels[y*SIDE+x],c);
            if(x<66||x>125||y<66||y>125)continue;
            int g=c>>>8&255;
            assertEquals(15,(c>>>16&255)-g);assertEquals(12,g-(c&255));
            double truth=texture(x-DX,y-DY);
            referenceError+=Math.pow((linear.getPixel(x,y)>>>8&255)-truth,2);
            resampledError+=Math.pow(g-truth,2);
        }
        assertTrue("cubic "+resampledError+" vs bilinear "+referenceError,resampledError<referenceError*.75);
        original.recycle();out.recycle();linear.recycle();
    }

    @Test public void sharpBoundariesHaveNoHaloAndFlatSkinIsExact(){
        int[] pixels=new int[SIDE*SIDE];
        for(int y=0;y<SIDE;y++)for(int x=0;x<SIDE;x++)
            pixels[y*SIDE+x]=x<91?0xff433c36:0xffd7d0ca;
        Bitmap original=Bitmap.createBitmap(pixels,SIDE,SIDE,Bitmap.Config.ARGB_8888);
        Bitmap out=original.copy(Bitmap.Config.ARGB_8888,true);
        DetailMeshSampler.draw(original,out,N,N,mesh(.85f,-.34f),new Rect(0,0,SIDE,SIDE));
        for(int y=0;y<SIDE;y++)for(int x=0;x<SIDE;x++){
            int c=out.getPixel(x,y);
            if(x<90||x>92)assertEquals(pixels[y*SIDE+x],c);
            assertTrue((c>>>8&255)>=0x3c&&(c>>>8&255)<=0xd0);
        }
        Bitmap identity=original.copy(Bitmap.Config.ARGB_8888,true);
        DetailMeshSampler.draw(original,identity,N,N,mesh(0,0),new Rect(0,0,SIDE,SIDE));
        assertTrue(original.sameAs(identity));identity.recycle();original.recycle();out.recycle();
    }
    @Test public void compactPairMatchesFullSourceOnFractionalGridAndOffset(){
        int w=997,h=713,cols=31,rows=25;
        Rect area=new Rect(17,23,17+w,23+h);
        int width=area.right+7,height=area.bottom+9;
        Bitmap target=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        int[] rgb=new int[width*height];
        java.util.Random random=new java.util.Random(173);
        for(int i=0;i<rgb.length;i++)rgb[i]=0xff000000|random.nextInt(1<<24);
        target.setPixels(rgb,0,width,0,0,width,height);
        Bitmap reference=target.copy(Bitmap.Config.ARGB_8888,true);
        Bitmap full=Bitmap.createBitmap(target,area.left,area.top,w,h);
        try{
            float[] v=new float[(rows+1)*(cols+1)*2];
            for(int y=0,i=0;y<=rows;y++)for(int x=0;x<=cols;x++){
                v[i++]=x*(w/(float)cols);
                v[i++]=y*(h/(float)rows);
            }
            assertTrue(DetailMeshSampler.activeSource(w,h,cols,rows,v).isEmpty());
            for(int col:new int[]{6,24,1,30})for(int row:new int[]{10,13,1,24}){
                int i=(row*(cols+1)+col)*2;
                v[i]+=col<15?.75f:-.625f;
                v[i+1]+=.3f;
                Rect bounds=DetailMeshSampler.activeSource(w,h,cols,rows,v);
                if(col==6&&row==10)assertTrue(bounds.width()*bounds.height()<w*h/50);
                DetailMeshSampler.drawPatch(full,reference,cols,rows,v,new Rect(0,0,w,h),area.left,area.top);
                DetailMeshSampler.drawPair(target,cols,rows,v,area);
                assertTrue(reference.sameAs(target));
                target.setPixels(rgb,0,width,0,0,width,height);
                reference.setPixels(rgb,0,width,0,0,width,height);
            }
        }finally{full.recycle();target.recycle();reference.recycle();}
    }

}
