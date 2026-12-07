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
    static int[] meter(Bitmap src){
        Bitmap level=src;
        try{
            while(level.getWidth()>=128||level.getHeight()>=128){
                int w=level.getWidth(),h=level.getHeight();
                Bitmap next=reduce(level,w>=128?(w+1)/2:w,h>=128?(h+1)/2:h);
                if(level!=src && next!=level)level.recycle();level=next;
            }
            Bitmap last=Bitmap.createScaledBitmap(level,64,64,true);
            try{
                int[] pixels=new int[4096];last.getPixels(pixels,0,64,0,0,64,64);return pixels;
            }finally{if(last!=level)last.recycle();}
        }finally{if(level!=src)level.recycle();}
    }
    private Bitmap half(Bitmap parent,int index){
        if(levels.size()==index)levels.add(reduce(parent,(parent.getWidth()+1)/2,(parent.getHeight()+1)/2));
        return levels.get(index);
    }
    int[] sample(){
        Bitmap level=original;
        for(int i=1;level.getWidth()>=128 && level.getHeight()>=128;i++){
            if((long)((level.getWidth()+1)/2)*((level.getHeight()+1)/2)>LEVEL_LIMIT)break;
            level=half(level,i);
        }
        return meter(level);
    }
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
