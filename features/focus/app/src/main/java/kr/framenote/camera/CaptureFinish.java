package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Rect;
import android.graphics.RectF;
import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** Reapply the actual SDR capture decisions to sensor pixels before a crop is encoded. */
final class CaptureFinish {
    private static final int FORMAT=0x4f464631;
    final float[] matrix;
    final AutoToneCurve curve;
    final Portrait[] faces;
    final float[] gains;
    final Proportions body;

    CaptureFinish(float[] matrix,AutoToneCurve curve,Portrait[] faces,float[] gains,Proportions body){
        this.matrix=matrix;this.curve=curve;this.faces=faces;this.gains=gains;this.body=body;
    }
    void store(EditDraft draft)throws IOException{
        File record=new File(draft.directory,"finish"),temp=new File(draft.directory,"finish.part");
        try{
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(temp)))){
                out.writeInt(FORMAT);out.writeBoolean(matrix!=null);
                if(matrix!=null)for(float v:matrix)out.writeFloat(v);
                out.writeBoolean(curve!=null && curve.changes);
                if(curve!=null && curve.changes)curve.write(out,1f);
                int count=faces==null||gains==null?0:Math.min(faces.length,gains.length);
                out.writeInt(count);
                for(int i=0;i<count;i++){
                    out.writeFloat(faces[i].x);out.writeFloat(faces[i].y);out.writeFloat(faces[i].radius);
                    out.writeFloat(faces[i].aspect);out.writeFloat(gains[i]);
                }
                out.writeBoolean(body!=null);if(body!=null)body.write(out);
            }
            Files.move(temp.toPath(),record.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{temp.delete();}
    }
    static CaptureFinish load(EditDraft d){
        File f=new File(d.directory,"finish");if(!f.isFile())return null;
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(f)))){
            if(in.readInt()!=FORMAT)return null;
            float[] m=null;
            if(in.readBoolean()){m=new float[20];for(int i=0;i<20;i++)m[i]=in.readFloat();}
            AutoToneCurve curve=in.readBoolean()?new AutoToneCurve(in):null;
            int n=in.readInt();if(n<0||n>64)return null;
            Portrait[] faces=new Portrait[n];float[] gains=new float[n];
            for(int i=0;i<n;i++){
                faces[i]=new Portrait(in.readFloat(),in.readFloat(),in.readFloat(),in.readFloat(),false);
                gains[i]=in.readFloat();
            }
            Proportions body=in.readBoolean()?new Proportions(in,true):null;
            return new CaptureFinish(m,curve,faces,gains,body);
        }catch(IOException ignored){return null;}
    }
    Bitmap render(PhotoEdit.Source source,RectF crop,int edge)throws IOException{
        // Geometry needs its original coordinate system, whereas colour can run on a single region.
        boolean whole=body!=null;
        RectF area=whole?new RectF(0,0,1,1):crop;
        int decodeEdge=edge;
        if(whole && edge>0){
            Rect r=PhotoEdit.rect(crop,source.uprightW,source.uprightH);
            decodeEdge=(int)Math.ceil((double)edge*Math.max(source.uprightW,source.uprightH)/Math.max(r.width(),r.height()));
        }
        Bitmap working=source.decode(area,decodeEdge,null);
        try{
            if(android.os.Build.VERSION.SDK_INT>=34&&working.hasGainmap())working.setGainmap(null);
            if(matrix!=null||curve!=null&&curve.changes)NativePhoto.applyTone(working,matrix,curve);
            applyFaces(working,area,faces,gains);
            if(body!=null)body.apply(working);
            if(whole && (!area.equals(crop)||edge>0)){
                Bitmap cut=PhotoEdit.cropBitmap(working,crop,edge);
                working.recycle();return cut;
            }
            return working;
        }catch(RuntimeException|Error error){working.recycle();throw error;}
    }
    static void applyFaces(Bitmap image,RectF crop,Portrait[] faces,float[] gains){
        if(gains==null||faces==null)return;
        // The crop changes the output aspect, not the original light ellipses.
        // Use the taller vertical reach if a legacy record mixes aspects.
        float aspect=0;
        for(Portrait face:faces)aspect=Math.max(aspect,face.aspect);
        Portrait[] fills=Portrait.separateFills(faces,aspect);
        for(int i=0;i<gains.length;i++)applyFace(image,crop,fills[i],gains[i]);
    }

    static void applyFace(Bitmap image,RectF crop,Portrait face,float gain){
        if(gain<=0)return;
        float w=image.getWidth()/crop.width(),h=image.getHeight()/crop.height();
        Portrait.fillShadows(image,gain,(face.x-crop.left)*w,(face.y-crop.top)*h,
                face.radius*w,face.radius*face.aspect*1.25f*h);
    }
}
