package kr.framenote.camera;

import android.graphics.*;
import java.io.DataInput;
import java.io.DataOutput;
import java.io.IOException;

/** Captured spatial decisions. Weaken the displacement itself so outlines remain single. */
final class ReviewGeometry {
    final SubjectStyle.Frame framing;
    final Proportions body;
    final byte[] blurMask;
    private static final int MASK=128;

    ReviewGeometry(SubjectStyle.Frame framing,Proportions body,byte[] blurMask){
        this.framing=framing;this.body=body;this.blurMask=blurMask;
    }
    static byte[] mask(Bitmap input){
        Bitmap reduced=Bitmap.createScaledBitmap(input,MASK,MASK,true);
        int[] row=new int[MASK];byte[] result=new byte[MASK*MASK];
        for(int y=0;y<MASK;y++){
            reduced.getPixels(row,0,MASK,0,y,MASK,1);
            for(int x=0;x<MASK;x++)result[y*MASK+x]=(byte)Color.alpha(row[x]);
        }
        if(reduced!=input)reduced.recycle();
        return result;
    }
    void write(DataOutput out)throws IOException{
        out.writeBoolean(framing!=null);
        if(framing!=null){out.writeFloat(framing.horizon);out.writeFloat(framing.slopeDegrees);}
        out.writeBoolean(body!=null);if(body!=null)body.write(out);
        out.writeBoolean(blurMask!=null);if(blurMask!=null)out.write(blurMask);
    }
    static ReviewGeometry read(DataInput in,boolean poseAware)throws IOException{
        SubjectStyle.Frame framing=null;
        if(in.readBoolean()){
            framing=new SubjectStyle.Frame(SubjectStyle.SEA);
            framing.horizon=in.readFloat();framing.slopeDegrees=in.readFloat();
        }
        Proportions body=in.readBoolean()?new Proportions(in,poseAware):null;
        byte[] mask=null;if(in.readBoolean()){mask=new byte[MASK*MASK];in.readFully(mask);}
        return new ReviewGeometry(framing,body,mask);
    }
    private void compose(Bitmap out,Bitmap source,int degrees,boolean reflect,boolean flipMask){
        int w=out.getWidth(),h=out.getHeight();
        Canvas canvas=new Canvas(out);
        if(framing!=null)framing.compose(canvas,w,h);
        if(reflect)canvas.scale(-1,1,w*.5f,h*.5f);
        Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
        Photo.drawUpright(canvas,source,degrees,w,h,paint);
        if(blurMask!=null){
            int[] pixels=new int[MASK*MASK];
            for(int y=0;y<MASK;y++)for(int x=0;x<MASK;x++)
                pixels[y*MASK+x]=blurMask[y*MASK+(flipMask?MASK-1-x:x)]<<24;
            Bitmap matte=Bitmap.createBitmap(pixels,MASK,MASK,Bitmap.Config.ARGB_8888);
            try{paint.setAlpha(128);PortraitBackground.draw(canvas,source,degrees,w,h,matte,paint);}
            finally{matte.recycle();}
        }
    }
    void finish(Bitmap upright,Portrait[] faces,float[] gains){
        for(int i=0;i<faces.length;i++)faces[i].fillShadows(upright,gains[i],framing);
        if(body!=null)body.apply(upright,.5f);
    }
    Bitmap preview(Bitmap toned,boolean sourceWasReflected,Portrait[] faces,float[] gains){
        Bitmap display=Bitmap.createBitmap(toned.getWidth(),toned.getHeight(),Bitmap.Config.ARGB_8888);
        compose(display,toned,0,false,sourceWasReflected);finish(display,faces,gains);return display;
    }
    void applyToNative(Bitmap base,int degrees,boolean reflect,Portrait[] faces,float[] gains){
        renderNative(base,degrees,reflect,faces,gains,false);
    }
    // Fresh captures have already received their lighting pass in sensor
    // coordinates. Reuse the review transform, but apply the complete pair once.
    static boolean applyNativePair(Bitmap base,int degrees,boolean reflect,Proportions pair){
        if(pair==null||!pair.isPair())return false;
        return new ReviewGeometry(null,pair,null).renderNative(base,degrees,reflect,null,null,true);
    }
    private boolean renderNative(Bitmap base,int degrees,boolean reflect,Portrait[] faces,float[] gains,
                                 boolean fullPair){
        if(degrees==0&&!reflect&&framing==null&&blurMask==null){
            if(fullPair)return body.apply(base);
            finish(base,faces,gains);return true;
        }
        boolean swap=degrees==90||degrees==270;
        int w=swap?base.getHeight():base.getWidth(),h=swap?base.getWidth():base.getHeight();
        Bitmap display=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            compose(display,base,degrees,reflect,false);
            if(fullPair){
                if(!body.apply(display))return false;
            }else finish(display,faces,gains);
            Matrix forward=new Matrix();
            forward.setRotate(degrees);
            forward.postTranslate(degrees==90||degrees==180?w:0,degrees==180||degrees==270?h:0);
            if(reflect)forward.postScale(-1,1,w*.5f,h*.5f);
            Matrix inverse=new Matrix();forward.invert(inverse);
            Canvas canvas=new Canvas(base);canvas.concat(inverse);
            canvas.drawBitmap(display,null,new Rect(0,0,w,h),new Paint(Paint.FILTER_BITMAP_FLAG));
            return true;
        }finally{display.recycle();}
    }
}
