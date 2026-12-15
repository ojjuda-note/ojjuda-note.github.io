package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;

/** Local fill light and edge-aware skin tone adjustment inside a measured face. */
final class PortraitComplexion {
    private static final int[] GUIDE_OFFSETS = {-5, -2, 0, 2, 5};

    private PortraitComplexion() {}

    private static float smooth(float a,float b,float value){
        float t=Math.max(0,Math.min(1,(value-a)/(b-a)));
        return t*t*(3-2*t);
    }

    private static int colorGap(int a,int b){
        int dg=(a>>8&255)-(b>>8&255);
        return Math.max(Math.abs((a>>16&255)-(b>>16&255)-dg),Math.abs((a&255)-(b&255)-dg));
    }

    private static int cheek(int[] guide,int w,int h,Rect box,float x,float y){
        int col=Math.round((x-box.left)*w/box.width()-.5f);
        int row=Math.round((y-box.top)*h/box.height()-.5f);
        if(col<1||col>=w-1||row<1||row>=h-1)return 0;
        int r=0,g=0,b=0;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
            int p=guide[(row+j)*w+col+i];r+=p>>16&255;g+=p>>8&255;b+=p&255;
        }
        return 0xff000000|(r/9<<16)|(g/9<<8)|b/9;
    }

    private static float match(int pixel,int reference,int light){
        if(reference==0)return 0;
        int diff=Math.abs(light-Portrait.luminance(reference));
        return (1-smooth(14,47,colorGap(pixel,reference)))*(1-smooth(37,85,diff));
    }

    static boolean apply(Bitmap image, RectF bounds, PointF leftCheek, PointF rightCheek,
                         float downX,float downY,float amount){
        return apply(image,bounds,leftCheek,rightCheek,downX,downY,amount,0,0);
    }

    static boolean apply(Bitmap image, RectF bounds, PointF leftCheek, PointF rightCheek,
                         float downX,float downY,float amount,float tone,float warmth){
        if(amount<=0 || Math.min(bounds.width(),bounds.height())<22)return false;
        Rect box=new Rect();bounds.roundOut(box);
        if(!box.intersect(0,0,image.getWidth(),image.getHeight()))return false;
        boolean sideways=Math.abs(downX)>Math.abs(downY);
        float fw=sideways?bounds.height():bounds.width(),fh=sideways?bounds.width():bounds.height();
        float cx=bounds.centerX(),cy=bounds.centerY();
        float scale=Math.min(1,128f/Math.max(box.width(),box.height()));
        int w=Math.max(3,Math.round(box.width()*scale)),h=Math.max(3,Math.round(box.height()*scale));
        Bitmap small=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        int[] guide=new int[w*h];
        try {
            new Canvas(small).drawBitmap(image,box,new Rect(0,0,w,h),new Paint(Paint.FILTER_BITMAP_FLAG));
            small.getPixels(guide,0,w,0,0,w,h);
        } finally {small.recycle();}
        float cheekY=.14f*fh,offset=.21f*fw;
        boolean boxOnly=leftCheek==null&&rightCheek==null;
        int left=leftCheek==null&&!boxOnly?0:cheek(guide,w,h,box,leftCheek==null?cx-offset*downY+cheekY*downX:leftCheek.x,
                leftCheek==null?cy+offset*downX+cheekY*downY:leftCheek.y);
        int right=rightCheek==null&&!boxOnly?0:cheek(guide,w,h,box,rightCheek==null?cx+offset*downY+cheekY*downX:rightCheek.x,
                rightCheek==null?cy-offset*downX+cheekY*downY:rightCheek.y);
        if(left==0 && right==0)return false;
        boolean useSkinColor=tone!=0||warmth!=0;
        FaceDetailExtras.Swatch leftSample=useSkinColor&&left!=0?new FaceDetailExtras.Swatch(left):null;
        FaceDetailExtras.Swatch rightSample=useSkinColor&&right!=0?new FaceDetailExtras.Swatch(right):null;
        float cheekLight=left==0?Portrait.luminance(right):right==0?Portrait.luminance(left):
                .5f*(Portrait.luminance(left)+Portrait.luminance(right));
        float fill=24f*(1-.80f*smooth(116,201,cheekLight));

        // Estimate the local base tone at a face-relative scale, before changing any pixels.
        // Neighbours across hair, eyes and strong contours contribute little or nothing.
        int[] base=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int k=y*w+x,p=guide[k],lum=Portrait.luminance(p),r=0,g=0,b=0,total=0;
            for(int j : GUIDE_OFFSETS)for(int i : GUIDE_OFFSETS){
                int q=guide[Math.max(0,Math.min(h-1,y+j))*w+Math.max(0,Math.min(w-1,x+i))];
                int weight=Math.max(0,32-Math.abs(Portrait.luminance(q)-lum)-colorGap(p,q)/2);
                r+=weight*(q>>16&255);g+=weight*(q>>8&255);b+=weight*(q&255);total+=weight;
            }
            base[k]=0xff000000|(r/total<<16)|(g/total<<8)|b/total;
        }
        int[] output=new int[box.width()];
        int near=Math.max(1,Math.min(5,Math.round(Math.min(fw,fh)*.006f)));
        // Keep original rows on both sides of a crease. Reading the previous
        // row back from the bitmap would compare against already lifted skin.
        int[][] rows=new int[2*near+1][box.width()];
        for(int y=0;y<Math.min(near,box.height());y++)
            image.getPixels(rows[y],0,box.width(),box.left,box.top+y,box.width(),1);
        boolean changed=false;
        for(int y=0;y<box.height();y++){
            int[] row=rows[y%rows.length];
            int[] above=y>=near?rows[(y-near)%rows.length]:null;
            int[] below=y+near<box.height()?rows[(y+near)%rows.length]:null;
            if(below!=null)image.getPixels(below,0,row.length,box.left,box.top+y+near,row.length,1);
            // roundOut covers the guide, but the outermost pixel centres
            // can still lie beyond the detected face.
            if(box.top+y+.5f<bounds.top||box.top+y+.5f>=bounds.bottom)continue;
            System.arraycopy(row,0,output,0,row.length);
            float gy=Math.max(0,Math.min(h-1,(y+.5f)*h/box.height()-.5f));
            int y0=(int)gy,y1=Math.min(h-1,y0+1);float ty=gy-y0;
            for(int x=0;x<row.length;x++){
                if(box.left+x+.5f<bounds.left||box.left+x+.5f>=bounds.right)continue;
                float dx=box.left+x+.5f-cx,dy=box.top+y+.5f-cy;
                float u=(dx*downY-dy*downX)/(.49f*fw),v=(dy*downY+dx*downX)/(.52f*fh);
                float mask=1-smooth(.46f,1,u*u+v*v);
                if(mask==0)continue;
                int p=row[x],lum=Portrait.luminance(p);
                if(x>=near&&x+near<row.length && Math.min(Portrait.luminance(row[x-near]),
                        Portrait.luminance(row[x+near]))-lum>32)continue;
                if(above!=null&&below!=null&&Math.min(Portrait.luminance(above[x]),
                        Portrait.luminance(below[x]))-lum>32)continue;
                float leftMatch=match(p,left,lum),rightMatch=match(p,right,lum);
                float weight=amount*mask*Math.max(leftMatch,rightMatch);
                if(weight<=.002f)continue;
                float gx=Math.max(0,Math.min(w-1,(x+.5f)*w/row.length-.5f));
                int x0=(int)gx,x1=Math.min(w-1,x0+1);float tx=gx-x0;
                int a=base[y0*w+x0],b=base[y0*w+x1],c=base[y1*w+x0],d=base[y1*w+x1];
                float mean=interpolate(Portrait.luminance(a),Portrait.luminance(b),Portrait.luminance(c),Portrait.luminance(d),tx,ty);
                float difference=Math.abs(mean-lum);
                // Correct chroma separately from luminance. Use the local base for fill
                // so adjacent pores receive the same illumination and keep their contrast.
                float blend=.26f*(1-smooth(9,27,difference));
                float lift=fill*smooth(24,76,mean)*(1-smooth(183,242,mean))*(1-smooth(28,58,difference));
                // Keep the gentle modelling of lit and shaded skin. Bound the adjustment
                // and taper it at strong edges so eyelashes and point highlights gain no halo.
                float relief = Math.max(-4f,Math.min(4f,(lum - mean)*.24f))
                        * smooth(4f,9f,difference) * (1-smooth(14f,30f,difference));
                float toneOffset = mean - cheekLight;
                float contour = Math.max(-5f,Math.min(3f,toneOffset*.14f)) * smooth(5f,15f,Math.abs(toneOffset));
                lift = Math.max(0,lift + contour) + relief;
                int adjusted=p&0xff000000;
                for(int shift=0;shift<=16;shift+=8){
                    int value=p>>shift&255;
                    float nearby=interpolate(a>>shift&255,b>>shift&255,c>>shift&255,d>>shift&255,tx,ty);
                    float chromaCorrection = (nearby - mean) - (value - lum);
                    int channel=Math.round(value+weight*(blend*chromaCorrection+lift*Math.min(1,(255-value)/35f)));
                    adjusted|=Math.max(0,Math.min(255,channel))<<shift;
                }
                if(useSkinColor){
                    FaceDetailExtras.Swatch nearest=leftMatch>=rightMatch?leftSample:rightSample;
                    adjusted=FaceDetailExtras.skinColor(adjusted,nearest,tone,warmth,weight);
                }
                changed|=p!=adjusted;output[x]=adjusted;
            }
            image.setPixels(output,0,row.length,box.left,box.top+y,row.length,1);
        }
        return changed;
    }

    private static float interpolate(int a,int b,int c,int d,float tx,float ty){
        float top=a+(b-a)*tx;
        return top+(c+(d-c)*tx-top)*ty;
    }
}
