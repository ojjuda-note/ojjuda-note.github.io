package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import ai.onnxruntime.*;
import java.io.IOException;
import java.nio.*;
import java.util.*;

/** Reconstructs the marked part of a photograph using MI-GAN, entirely on device. */
final class StudioInpaint {
    private static final int EDGE=512,PIXELS=EDGE*EDGE;
    static Bitmap render(Context ctx,Bitmap photo,Bitmap brush,Bitmap silhouettes)throws Exception{
        if(brush==null)throw new IOException("지울 사람이나 물건을 칠해 주세요");
        try{return generate(ctx,photo,brush);}
        catch(OrtException|LinkageError unavailable){return StudioRepair.repair(photo,brush,silhouettes);}
    }
    private static Bitmap generate(Context ctx,Bitmap photo,Bitmap brush)throws Exception{
        int mw=brush.getWidth(),mh=brush.getHeight(),w=photo.getWidth(),h=photo.getHeight();
        int[] ink=new int[mw*mh];brush.getPixels(ink,0,mw,0,0,mw,mh);
        int x0=mw,y0=mh,x1=-1,y1=-1,count=0;
        for(int i=0;i<ink.length;i++)if(Color.alpha(ink[i])>8){
            int x=i%mw,y=i/mw;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);count++;
        }
        if(count<3||count>ink.length*.8f)throw new IOException("주변 배경이 보이도록 지울 영역을 다시 정해 주세요");
        RectF box=new RectF(x0*w/(float)mw,y0*h/(float)mh,(x1+1)*w/(float)mw,(y1+1)*h/(float)mh);
        float side=Math.max(48f,Math.max(box.width(),box.height())*1.9f);
        float left=position(box.centerX(),side,w),top=position(box.centerY(),side,h);
        Bitmap view=Bitmap.createBitmap(EDGE,EDGE,Bitmap.Config.ARGB_8888);
        try{
            Paint sampler=new Paint(Paint.FILTER_BITMAP_FLAG);
            BitmapShader shader=new BitmapShader(photo,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP);
            Matrix transform=new Matrix();transform.setScale(EDGE/side,EDGE/side);transform.postTranslate(-left*EDGE/side,-top*EDGE/side);
            shader.setLocalMatrix(transform);sampler.setShader(shader);
            new Canvas(view).drawRect(0,0,EDGE,EDGE,sampler);
            int[] rgb=new int[PIXELS];view.getPixels(rgb,0,EDGE,0,0,EDGE,EDGE);
            ByteBuffer data=ByteBuffer.allocateDirect(3*PIXELS).order(ByteOrder.nativeOrder());
            ByteBuffer mask=ByteBuffer.allocateDirect(PIXELS).order(ByteOrder.nativeOrder());
            for(int y=0;y<EDGE;y++)for(int x=0;x<EDGE;x++){
                int i=y*EDGE+x,color=rgb[i], mx=(int)Math.floor((left+(x+.5f)*side/EDGE)*mw/w),
                    my=(int)Math.floor((top+(y+.5f)*side/EDGE)*mh/h);
                boolean fill=mx>=0&&mx<mw&&my>=0&&my<mh&&Color.alpha(ink[my*mw+mx])>8;
                data.put(i,(byte)Color.red(color));data.put(i+PIXELS,(byte)Color.green(color));data.put(i+2*PIXELS,(byte)Color.blue(color));
                mask.put(i,fill?(byte)0:(byte)255);
            }
            OrtEnvironment env=HardwareModel.environment();
            try(OrtSession session=Vision.load(ctx.getAssets(),"migan_pipeline_v2.onnx",new ArrayList<ByteBuffer>());
                OnnxTensor pixelTensor=OnnxTensor.createTensor(env,data,new long[]{1,3,EDGE,EDGE},OnnxJavaType.UINT8);
                OnnxTensor maskTensor=OnnxTensor.createTensor(env,mask,new long[]{1,1,EDGE,EDGE},OnnxJavaType.UINT8)){
                Map<String,OnnxTensor> supplied=new HashMap<>();supplied.put("image",pixelTensor);supplied.put("mask",maskTensor);
                try(OrtSession.Result result=session.run(supplied)){
                    ByteBuffer bytes=((OnnxTensor)result.get(0)).getByteBuffer();
                    if(bytes.remaining()!=3*PIXELS)throw new IOException("복원 결과 크기를 확인할 수 없어요");
                    for(int i=0;i<PIXELS;i++)rgb[i]=Color.rgb(bytes.get(i)&255,bytes.get(i+PIXELS)&255,bytes.get(i+2*PIXELS)&255);
                }
            }
            view.setPixels(rgb,0,EDGE,0,0,EDGE,EDGE);
            Bitmap out=photo.copy(Bitmap.Config.ARGB_8888,true);Canvas cv=new Canvas(out);
            Paint blend=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
            int layer=cv.saveLayer(box,null);
            cv.drawBitmap(view,null,new RectF(left,top,left+side,top+side),blend);
            blend.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));cv.drawBitmap(brush,null,new RectF(0,0,w,h),blend);
            cv.restoreToCount(layer);return out;
        }finally{view.recycle();}
    }
    private static float position(float center,float side,int extent){
        return side<=extent?Math.max(0,Math.min(extent-side,center-side/2)):(extent-side)/2;
    }
}
