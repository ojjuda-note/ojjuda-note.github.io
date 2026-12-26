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
    final NaturalFaceFinish.PairReplay finishPair;
    private static final int MASK=128;

    ReviewGeometry(SubjectStyle.Frame framing,Proportions body,byte[] blurMask){
        this(framing,body,blurMask,null);
    }
    ReviewGeometry(SubjectStyle.Frame framing,Proportions body,byte[] blurMask,NaturalFaceFinish.PairReplay finishPair){
        this.finishPair=finishPair;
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
        finish(upright,faces,gains,0,0,null);
    }
    private void finish(Bitmap upright,Portrait[] faces,float[] gains,int pairWidth,int pairHeight,PointF origin){
        for(int i=0;i<faces.length;i++)faces[i].fillShadows(upright,gains[i],framing);
        if(body!=null)body.applyReview(upright,.5f,pairWidth,pairHeight);
        if(finishPair!=null)finishPair.applyReview(upright,origin,pairWidth,pairHeight);
    }
    Bitmap preview(Bitmap toned,boolean sourceWasReflected,Portrait[] faces,float[] gains){
        return preview(toned,sourceWasReflected,faces,gains,0,0);
    }
    Bitmap preview(Bitmap toned,boolean sourceWasReflected,Portrait[] faces,float[] gains,int pairWidth,int pairHeight){
        return preview(toned,sourceWasReflected,faces,gains,pairWidth,pairHeight,0);
    }
    Bitmap preview(Bitmap toned,boolean sourceWasReflected,Portrait[] faces,float[] gains,int pairWidth,int pairHeight,int degrees){
        Bitmap display=Bitmap.createBitmap(toned.getWidth(),toned.getHeight(),Bitmap.Config.ARGB_8888);
        compose(display,toned,0,false,sourceWasReflected);
        finishReview(display,faces,gains,pairWidth,pairHeight,degrees,sourceWasReflected);
        return display;
    }
    void finishReview(Bitmap display,Portrait[] faces,float[] gains,int pairWidth,int pairHeight,int degrees,boolean reflected){
        finish(display,faces,gains,pairWidth,pairHeight,
                sensorOrigin(degrees,reflected,display.getWidth(),display.getHeight()));
    }
    // Preview never needs a second transform back to the sensor grid.
    Bitmap previewNative(Bitmap base,int degrees,boolean reflect,Portrait[] faces,float[] gains){
        return previewNative(base,degrees,reflect,faces,gains,false);
    }

    Bitmap previewNative(Bitmap base,int degrees,boolean reflect,Portrait[] faces,float[] gains,
                         boolean releaseSensor){
        Bitmap[] review=new Bitmap[1];
        boolean opaque=!base.hasAlpha();
        renderNative(base,degrees,reflect,display->{
            // Only a private decode may be released. The callback returns
            // false, so renderNative will never draw back onto this sensor.
            if(releaseSensor&&display!=base)base.recycle();
            finish(display,faces,gains,0,0,sensorOrigin(degrees,reflect,display.getWidth(),display.getHeight()));
            // As in the JPEG path, sample the opaque camera pixels in display order.
            if(display!=base&&opaque)display.setHasAlpha(false);
            review[0]=Photo.reviewBitmap(display,0,false);
            return false;
        });
        return review[0];
    }

    void applyToNative(Bitmap base,int degrees,boolean reflect,Portrait[] faces,float[] gains){
        renderNative(base,degrees,reflect,display->{
            finish(display,faces,gains,0,0,sensorOrigin(degrees,reflect,display.getWidth(),display.getHeight()));
            return true;
        });
    }

    static final class CaptureChanges {
        boolean lighting,body,face;
    }

    // Filter in display order just like an ordinary capture. Running the
    // complexion passes on the sensor axes changes their rounding and order.
    static CaptureChanges applyNativePair(Bitmap base,int degrees,boolean reflect,Proportions pair,
                                          Portrait[] faces,float[] gains,NaturalFaceFinish.Plan finish){
        CaptureChanges changed=new CaptureChanges();
        new ReviewGeometry(null,pair,null).renderNative(base,degrees,reflect,display->{
            if(faces!=null&&gains!=null)for(int i=0;i<faces.length;i++){
                if(gains[i]>0)changed.lighting|=faces[i].fillShadows(display,gains[i]);
            }
            changed.body=pair.apply(display);
            changed.face=finish!=null&&finish.applyTo(display,0,false,
                    sensorOrigin(degrees,reflect,display.getWidth(),display.getHeight()));
            return changed.lighting||changed.body||changed.face;
        });
        return changed;
    }

    private interface DisplayEdit {boolean apply(Bitmap display);}

    private void renderNative(Bitmap base,int degrees,boolean reflect,DisplayEdit edit){
        if(degrees==0&&!reflect&&framing==null&&blurMask==null){
            edit.apply(base);
            return;
        }
        boolean swap=degrees==90||degrees==270;
        int w=swap?base.getHeight():base.getWidth(),h=swap?base.getWidth():base.getHeight();
        Bitmap display=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            compose(display,base,degrees,reflect,false);
            if(!edit.apply(display))return;
            Matrix inverse=toSensor(degrees,reflect,w,h);
            Canvas canvas=new Canvas(base);canvas.concat(inverse);
            canvas.drawBitmap(display,null,new Rect(0,0,w,h),new Paint(Paint.FILTER_BITMAP_FLAG));
        }finally{display.recycle();}
    }

    // Reversed axes start at the far edge. Odd dimensions shift the JPEG
    // lattice in display space, even for a lossless quarter turn.
    static PointF sensorOrigin(int degrees,boolean reflect,int w,int h){
        return new PointF(((degrees==90||degrees==180)^reflect)?w:0,
                degrees==180||degrees==270?h:0);
    }

    static Matrix toSensor(int degrees,boolean reflect,int w,int h){
        Matrix forward=new Matrix();
        forward.setRotate(degrees);
        forward.postTranslate(degrees==90||degrees==180?w:0,degrees==180||degrees==270?h:0);
        if(reflect)forward.postScale(-1,1,w*.5f,h*.5f);
        Matrix inverse=new Matrix();forward.invert(inverse);
        return inverse;
    }
}
