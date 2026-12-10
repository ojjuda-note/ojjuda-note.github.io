package kr.framenote.camera;

import android.graphics.*;
import java.io.IOException;

/** Measured, low-light chroma speckle removal. Luminance and strong colour boundaries are preserved. */
final class ShadowChroma {
    private static final float MAX_STRENGTH=.55f,MIN_VISIBLE=.10f;
    private static int y(int c){return (54*(c>>16&255)+183*(c>>8&255)+19*(c&255)+128)>>8;}
    private static int redDiff(int c){return (c>>16&255)-(c>>8&255);}
    private static int blueDiff(int c){return (c&255)-(c>>8&255);}
    static float measure(int[] px,int w,int h){
        int[] hist=new int[49];int n=0;
        for(int row=1;row<h-1;row+=2)for(int x=1;x<w-1;x+=2){
            int i=row*w+x,c=px[i],l=px[i-1],r=px[i+1],u=px[i-w],d=px[i+w],lum=y(c);
            if(lum<10||lum>107||Math.abs(y(l)-y(r))+Math.abs(y(u)-y(d))>12)continue;
            if(Math.abs(4*lum-y(l)-y(r)-y(u)-y(d))>25)continue;
            // A coherent colour boundary can have constant luminance, for instance two stripes of fabric.
            int horizontal=Math.abs(redDiff(l)-redDiff(r))+Math.abs(blueDiff(l)-blueDiff(r));
            int vertical=Math.abs(redDiff(u)-redDiff(d))+Math.abs(blueDiff(u)-blueDiff(d));
            if(Math.min(horizontal,vertical)<3 && Math.max(horizontal,vertical)>16)continue;
            int a=Math.abs(4*redDiff(c)-redDiff(l)-redDiff(r)-redDiff(u)-redDiff(d));
            int b=Math.abs(4*blueDiff(c)-blueDiff(l)-blueDiff(r)-blueDiff(u)-blueDiff(d));
            hist[Math.min(48,(a+b+4)/8)]++;n++;
        }
        if(n<60)return 0;
        int cumulative=0,level=0;
        for(;level<48;level++){cumulative+=hist[level];if(cumulative>=n*.70f)break;}
        return Guide.clamp((level-2)/10f,0,1)*MAX_STRENGTH;
    }
    private static final int PATCH=96;
    private static final float[][] CENTRES={{.25f,.25f},{.75f,.25f},{.5f,.5f},{.25f,.75f},{.75f,.75f}};

    static float measure(PhotoEdit.Source source){
        if(source.iso<640||Math.min(source.width,source.height)<PATCH)return 0;
        try{
            Bitmap whole=(long)source.width*source.height<=1_000_000?BitmapFactory.decodeFile(source.file.toString()):null;
            BitmapRegionDecoder decoder=whole==null?BitmapRegionDecoder.newInstance(source.file.toString(),false):null;
            try{return patches(whole,decoder,source.width,source.height);}
            finally{if(whole!=null)whole.recycle();if(decoder!=null)decoder.recycle();}
        }catch(IOException|RuntimeException|OutOfMemoryError unavailable){return 0;}
    }

    static float measureCapture(Photo.CameraJpeg capture,Bitmap fullSizePreview){
        int width=capture.bounds.outWidth,height=capture.bounds.outHeight;
        if(capture.iso<640||Math.min(width,height)<PATCH)return 0;
        try{
            if(fullSizePreview!=null)return patches(fullSizePreview,null,fullSizePreview.getWidth(),fullSizePreview.getHeight());
            BitmapRegionDecoder decoder=BitmapRegionDecoder.newInstance(capture.bytes,0,capture.bytes.length,false);
            try{return patches(null,decoder,width,height);}
            finally{if(decoder!=null)decoder.recycle();}
        }catch(IOException|RuntimeException|OutOfMemoryError unavailable){return 0;}
    }

    private static float patches(Bitmap image,BitmapRegionDecoder decoder,int width,int height){
        if(image==null&&decoder==null||Math.max(width,height)<2*PATCH)return 0;
        int[] pixels=new int[PATCH*PATCH];
        float[] values=new float[CENTRES.length];
        int[] left=new int[CENTRES.length],top=new int[CENTRES.length];
        BitmapFactory.Options opt=new BitmapFactory.Options();opt.inPreferredConfig=Bitmap.Config.ARGB_8888;
        float confirmed=0,highest=0;
        for(int i=0;i<CENTRES.length;i++){
            // One remaining patch cannot provide two independent visible readings.
            if(i==CENTRES.length-1&&highest<MIN_VISIBLE)return 0;
            int x=Math.min(width-PATCH,Math.max(0,Math.round(width*CENTRES[i][0])-PATCH/2));
            int y=Math.min(height-PATCH,Math.max(0,Math.round(height*CENTRES[i][1])-PATCH/2));
            left[i]=x;top[i]=y;
            if(image!=null)image.getPixels(pixels,0,PATCH,x,y,PATCH,PATCH);
            else{
                Bitmap tile=decoder.decodeRegion(new Rect(x,y,x+PATCH,y+PATCH),opt);
                if(tile==null)continue;
                try{tile.getPixels(pixels,0,PATCH,0,0,PATCH,PATCH);}finally{tile.recycle();}
            }
            values[i]=measure(pixels,PATCH,PATCH);
            highest=Math.max(highest,values[i]);
            for(int j=0;j<i;j++){
                if(Math.abs(left[i]-left[j])>=PATCH||Math.abs(top[i]-top[j])>=PATCH)
                    confirmed=Math.max(confirmed,Math.min(values[i],values[j]));
            }
            if(confirmed==MAX_STRENGTH)return confirmed;
        }
        // A marginal one-level residual is too small to justify a new JPEG.
        return confirmed>=MIN_VISIBLE?confirmed:0;
    }

    private static boolean matchesLine(int red,int blue,int a,int b){
        // Both sides agree with the centre: keep continuous thin fibres, even on diagonals.
        return Math.abs(red-redDiff(a))+Math.abs(blue-blueDiff(a))<=4
                && Math.abs(red-redDiff(b))+Math.abs(blue-blueDiff(b))<=4;
    }

    static boolean apply(Bitmap image,float strength){
        int w=image.getWidth(),h=image.getHeight();
        if(strength<=0||w<3||h<3)return false;
        boolean changed=false;
        int block=Math.min(32,h-2);
        int[] source=new int[(block+2)*w],out=new int[block*w];
        image.getPixels(source,0,w,0,0,w,1);
        for(int top=1;top<h-1;top+=block){
            int n=Math.min(block,h-1-top);
            boolean blockChanged=false;
            image.getPixels(source,w,w,0,top,w,n+1);
            System.arraycopy(source,w,out,0,n*w);
            for(int row=0;row<n;row++)for(int x=1;x<w-1;x++){
                int i=(row+1)*w+x,c=source[i],lum=y(c);
                if(lum<8||lum>117)continue;
                int a=source[i-1],b=source[i+1],u=source[i-w],d=source[i+w];
                if(Math.max(Math.max(Math.abs(lum-y(a)),Math.abs(lum-y(b))),
                        Math.max(Math.abs(lum-y(u)),Math.abs(lum-y(d))))>10)continue;
                int rc=redDiff(c),bc=blueDiff(c);
                int ar=redDiff(a),br=redDiff(b),ur=redDiff(u),dr=redDiff(d);
                int ab=blueDiff(a),bb=blueDiff(b),ub=blueDiff(u),db=blueDiff(d);
                if(Math.abs(ar-br)+Math.abs(ur-dr)>44||Math.abs(ab-bb)+Math.abs(ub-db)>44)continue;
                int rr=ar+br+ur+dr-4*rc,bl=ab+bb+ub+db-4*bc;
                if(Math.abs(rr)>112||Math.abs(bl)>112)continue;
                if(matchesLine(rc,bc,a,b)||matchesLine(rc,bc,u,d)||
                        matchesLine(rc,bc,source[i-w-1],source[i+w+1])||
                        matchesLine(rc,bc,source[i-w+1],source[i+w-1]))continue;
                float k=strength*.25f*Math.min(1,(118-lum)/36f);
                int rd=Math.round(rr*k),bd=Math.round(bl*k),gd=-Math.round((54*rd+19*bd)/256f);
                int r=(c>>16&255)+rd+gd,g=(c>>8&255)+gd,blue=(c&255)+bd+gd;
                if((rd!=0||bd!=0)&&r>=0&&g>=0&&blue>=0&&r<=255&&g<=255&&blue<=255){
                    out[row*w+x]=Color.rgb(r,g,blue);blockChanged=true;
                }
            }
            System.arraycopy(source,n*w,source,0,w);
            if(blockChanged){
                image.setPixels(out,0,w,0,top,w,n);
                changed=true;
            }
        }
        return changed;
    }
}
