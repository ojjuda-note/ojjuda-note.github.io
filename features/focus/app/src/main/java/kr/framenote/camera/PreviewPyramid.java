package kr.framenote.camera;

import android.graphics.*;
import java.util.ArrayList;

/** Filter fine detail before reducing it. The source and all crop coordinates stay at capture resolution. */
final class PreviewPyramid implements AutoCloseable {
    private static final long LEVEL_LIMIT=1_600_000;
    private final Bitmap original;
    private final ArrayList<Bitmap> levels=new ArrayList<>();
    PreviewPyramid(Bitmap original){this.original=original;levels.add(original);}

    private static Bitmap reduce(Bitmap src,int width,int height){
        // Camera review buffers fit under the limit after one halving. Cap the temporary for external large images.
        long area=(long)width*height;
        if(area>LEVEL_LIMIT){
            double k=Math.sqrt(LEVEL_LIMIT/(double)area);
            width=Math.max(1,(int)(width*k));height=Math.max(1,(int)(height*k));
        }
        return Bitmap.createScaledBitmap(src,width,height,true);
    }
    // Repeated filtered resizing rounds the two sides differently. A single
    // changed histogram bin can select a different grade for a mirrored JPEG.
    // Pair the original coordinates and round only once per output cell.
    private static int[][] meterAxis(int size){
        int[][] axis=new int[64][];
        for(int i=0;i<32;i++){
            int start=(int)(((long)i*size+32)/64);
            int end=(int)(((long)(i+1)*size+32)/64);
            int width=end-start;
            int n=Math.max(1,Math.min(8,width));
            int[] first=new int[n],last=new int[n];
            axis[i]=first;
            axis[63-i]=last;
            int spare=width-n;
            int inset=Math.max(0,spare/4);
            // For large cells use four adjacent pixels in each half.
            // A regular single-pixel stride can alias fine striped clothing.
            for(int k=0;k<n;k++){
                int offset=k+(k<4?inset:spare-inset);
                int pos=width==0?(2*i+1)*size/128:start+offset;
                first[k]=pos;
                last[n-1-k]=size-1-pos;
            }
        }
        return axis;
    }

    static int[] meter(Bitmap src){
        int w=src.getWidth();
        int[][] xs=meterAxis(w),ys=meterAxis(src.getHeight());
        int[] pixels=new int[64*64],row=new int[w],sum=new int[64*4];
        for(int y=0;y<64;y++){
            java.util.Arrays.fill(sum,0);
            for(int v:ys[y]){
                src.getPixels(row,0,w,0,v,w,1);
                for(int x=0;x<64;x++){
                    int i=x*4;
                    for(int u:xs[x]){
                        int p=row[u],a=p>>>24;
                        sum[i]+=a;
                        sum[i+1]+=a*((p>>16)&255);
                        sum[i+2]+=a*((p>>8)&255);
                        sum[i+3]+=a*(p&255);
                    }
                }
            }
            for(int x=0;x<64;x++){
                int i=x*4,n=xs[x].length*ys[y].length,a=sum[i];
                int alpha=(a+n/2)/n;
                if(alpha!=0)pixels[y*64+x]=Color.argb(alpha,(sum[i+1]+a/2)/a,
                        (sum[i+2]+a/2)/a,(sum[i+3]+a/2)/a);
            }
        }
        return pixels;
    }

    private Bitmap half(Bitmap parent,int index){
        if(levels.size()==index)levels.add(reduce(parent,(parent.getWidth()+1)/2,(parent.getHeight()+1)/2));
        return levels.get(index);
    }
    int[] sample(){return meter(original);}
    Bitmap crop(Rect area,int width,int height){
        Bitmap level=original;
        double minScale=Math.max(width/(double)area.width(),height/(double)area.height());
        for(int i=1;;i++){
            int w=(level.getWidth()+1)/2,h=(level.getHeight()+1)/2;
            if(w==level.getWidth() && h==level.getHeight())break;
            if(w+.001<original.getWidth()*minScale||h+.001<original.getHeight()*minScale)break;
            if((long)w*h>LEVEL_LIMIT)break; // A tight native crop should never allocate a large scene overview.
            level=half(level,i);
        }
        Bitmap out=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        try{
            Canvas canvas=new Canvas(out);
            Paint sampling=new Paint(Paint.FILTER_BITMAP_FLAG);
            if(level==original)canvas.drawBitmap(original,area,new Rect(0,0,width,height),sampling);
            else{
                canvas.scale(width/(float)area.width(),height/(float)area.height());
                canvas.translate(-area.left,-area.top);
                canvas.drawBitmap(level,null,new Rect(0,0,original.getWidth(),original.getHeight()),sampling);
            }
            return out;
        }catch(RuntimeException|Error failure){out.recycle();throw failure;}
    }
    @Override public void close(){for(int i=1;i<levels.size();i++)levels.get(i).recycle();levels.clear();}
}
