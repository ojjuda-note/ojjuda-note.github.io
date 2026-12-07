package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import java.io.IOException;
import java.nio.*;
import org.tensorflow.lite.Interpreter;

/** Official six-class MediaPipe portrait model. Only the requested region is retained. */
final class StudioParts implements AutoCloseable {
    private static final int EDGE=256,N=EDGE*EDGE,CLASSES=6;
    private final Interpreter model;
    private boolean humanPixels;
    private final FloatBuffer input=buffer(N*3),output=buffer(N*CLASSES);
    private static FloatBuffer buffer(int size){return ByteBuffer.allocateDirect(size*4).order(ByteOrder.nativeOrder()).asFloatBuffer();}
    StudioParts(Context c)throws IOException {
        model=new Interpreter(HardwareModel.map(c.getAssets(),"selfie_multiclass_256x256.tflite"),
                new Interpreter.Options().setNumThreads(2).setUseXNNPACK(true));
    }
    Bitmap mask(Bitmap image,boolean hair)throws IOException{
        return mask(image,hair?1:4);
    }
    Bitmap mask(Bitmap image,int category)throws IOException{
        Bitmap small=Bitmap.createScaledBitmap(image,EDGE,EDGE,true);int[] rgb=new int[N];
        small.getPixels(rgb,0,EDGE,0,0,EDGE,EDGE);if(small!=image)small.recycle();
        input.rewind();for(int color:rgb){input.put(Color.red(color)/255f);input.put(Color.green(color)/255f);input.put(Color.blue(color)/255f);}
        input.rewind();output.rewind();model.run(input,output);output.rewind();
        int[] alpha=new int[N];int selected=0,human=0;
        for(int i=0;i<N;i++){
            float bestOther=-Float.MAX_VALUE,score=0,winningScore=-Float.MAX_VALUE;int winner=0;
            for(int j=0;j<CLASSES;j++){
                float v=output.get();if(j==category)score=v;else bestOther=Math.max(bestOther,v);
                if(v>winningScore){winningScore=v;winner=j;}
            }
            if(winner>=1&&winner<=3)human++;
            // A small transition near the winning class softens the selection at hair and sleeve boundaries.
            int value=StudioEffects.clamp((score-bestOther+.1f)*360f);
            if(value>128)selected++;alpha[i]=(value<<24)|0xffffff;
        }
        humanPixels=human>N*.015f;
        if(selected<18||selected>N*.96)throw new IOException(category==3?"얼굴이 선명하게 보이는 사진을 선택하세요":category==1?"머리를 찾지 못했어요. 헤어 영역을 직접 칠해 주세요":"옷을 찾지 못했어요. 의상 영역을 직접 칠해 주세요");
        return Bitmap.createBitmap(alpha,EDGE,EDGE,Bitmap.Config.ARGB_8888);
    }
    static Bitmap maskForTool(Context context,StudioParts net,Bitmap photo,boolean hair,String scope)throws Exception{
        Bitmap full=net.mask(photo,hair);
        if(hair||(!scope.equals("상의")&&!scope.equals("하의")))return full;
        try(Vision vision=new Vision(context)){
            Guide.Pose pose=new Guide.Pose(vision.studioJoints(photo));
            if(!pose.has(11)&&!pose.has(12))throw new IOException("허리가 보이지 않아요. 전체 의상을 선택하거나 바꿀 부분을 칠해 주세요");
            float waist=pose.mean(0,11,12),shoulder=pose.mean(0,5,6);
            int line=Math.round((waist-.12f*Math.max(0,waist-shoulder))*EDGE);
            int[] rgba=new int[EDGE*EDGE];full.getPixels(rgba,0,EDGE,0,0,EDGE,EDGE);
            int count=0;
            for(int y=0;y<EDGE;y++)for(int x=0;x<EDGE;x++){int i=y*EDGE+x;
                if(scope.equals("상의")?y>line:y<=line)rgba[i]=0;
                if(Color.alpha(rgba[i])>128)count++;
            }
            if(count<18)throw new IOException("선택할 옷이 보이지 않아요. 영역을 직접 칠해 주세요");
            return Bitmap.createBitmap(rgba,EDGE,EDGE,Bitmap.Config.ARGB_8888);
        }finally{full.recycle();}
    }
    static Bitmap render(Context ctx,Bitmap dst,Bitmap ref,Bitmap marks,Bitmap refMarks,boolean hair,String scope,int amount)throws Exception{
        if(!hair)return garment(ctx,dst,ref,marks,refMarks,scope,amount);
        Bitmap target=marks,source=refMarks;
        try{
            if(target==null||source==null)try(StudioParts net=new StudioParts(ctx)){
                if(target==null)target=maskForTool(ctx,net,dst,hair,scope);
                if(source==null)source=maskForTool(ctx,net,ref,hair,scope);
            }
            return StudioPatch.transfer(dst,ref,target,source,amount);
        }finally{if(target!=null&&target!=marks)target.recycle();if(source!=null&&source!=refMarks)source.recycle();}
    }
    private static Bitmap garment(Context ctx,Bitmap dst,Bitmap ref,Bitmap marks,Bitmap refMarks,String scope,int amount)throws Exception{
        if(amount<=0)return dst.copy(Bitmap.Config.ARGB_8888,true);
        Guide.Pose subject=null,donor=null;
        try(Vision vision=new Vision(ctx)){
            subject=new Guide.Pose(vision.studioJoints(dst));
            donor=new Guide.Pose(vision.studioJoints(ref));
        }catch(Exception|LinkageError unavailable){StudioEffects.check();}
        Bitmap target=null,source=null;
        try(StudioParts net=new StudioParts(ctx)){
            target=garmentMask(net,dst,marks,subject,scope,false);
            source=garmentMask(net,ref,refMarks,donor,scope,true);
            if(marks==null && "전체".equals(scope))return StudioGarment.transferOutfit(dst,ref,target,source,subject,donor,amount);
            return StudioGarment.transfer(dst,ref,target,source,subject,donor,amount);
        }finally{
            if(target!=null)target.recycle();
            if(source!=null)source.recycle();
        }
    }
    private static Bitmap garmentMask(StudioParts net,Bitmap photo,Bitmap marks,Guide.Pose pose,String scope,boolean reference)throws IOException{
        Bitmap classified=null,selection=null;
        try{
            try{classified=net.mask(photo,false);}
            catch(IOException e){
                if(!reference||net.humanPixels||pose!=null&&pose.person)throw e;
            }
            boolean worn=net.humanPixels||pose!=null&&pose.person;
            if(!reference || worn)selection=classified;
            else if(marks!=null)selection=marks;
            else {
                // A catalog picture may contain no person for the portrait model to segment.
                try{selection=StudioGarment.flatGarment(photo);}
                catch(IOException e){if(classified==null)throw e;selection=classified;}
            }
            if(selection==null)throw new IOException("옷이 잘 보이는 사진을 선택해 주세요.");
            int w=selection.getWidth(),h=selection.getHeight();int[] alpha=new int[w*h];
            selection.getPixels(alpha,0,w,0,0,w,h);
            if(marks!=null&&selection!=marks){
                Bitmap scaled=Bitmap.createScaledBitmap(marks,w,h,true);int[] painted=new int[w*h];scaled.getPixels(painted,0,w,0,0,w,h);
                if(scaled!=marks)scaled.recycle();
                for(int i=0;i<alpha.length;i++)alpha[i]=(Math.min(Color.alpha(alpha[i]),Color.alpha(painted[i]))<<24)|0xffffff;
            }
            if((scope.equals("상의")||scope.equals("하의")) && (!reference || worn)){
                if(pose!=null&&pose.person&&(pose.has(11)||pose.has(12))&&(pose.has(5)||pose.has(6))){
                    float hip=pose.mean(0,11,12),shoulder=pose.mean(0,5,6);
                    int line=Math.round((hip-.12f*(hip-shoulder))*h);
                    for(int y=0;y<h;y++)if(scope.equals("상의")?y>line:y<=line)
                        java.util.Arrays.fill(alpha,y*w,(y+1)*w,0);
                }else if(marks==null)throw new IOException("허리가 보이는 사진을 선택하거나 의상 영역을 직접 칠해 주세요.");
            }
            return Bitmap.createBitmap(alpha,w,h,Bitmap.Config.ARGB_8888);
        }finally{
            if(classified!=null)classified.recycle();
            if(selection!=null&&selection!=classified&&selection!=marks)selection.recycle();
        }
    }
    @Override public void close(){model.close();}
}
