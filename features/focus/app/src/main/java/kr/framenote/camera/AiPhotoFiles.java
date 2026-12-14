package kr.framenote.camera;

import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.*;

/** Decodes selected photos and publishes separate edited copies. */
final class AiPhotoFiles {
    private AiPhotoFiles(){}
    static Bitmap decode(Context context,Uri source,int maxEdge)throws IOException{
        if(source==null||!"content".equals(source.getScheme()))throw new IOException("사진 접근 권한이 없어요");
        return decodeUpright(DetailPhotoSource.input(context,source),maxEdge);
    }
    static Bitmap decodeUpright(ImageDecoder.Source image,int maxEdge)throws IOException{
        return ImageDecoder.decodeBitmap(image,(decoder,info,s)->{
            int w=info.getSize().getWidth(),h=info.getSize().getHeight();
            if(w<1||h<1||w>24000||h>24000)throw new IllegalArgumentException("사진 크기를 확인해 주세요");
            double ratio=Math.min(1.0,maxEdge/(double)Math.max(w,h));
            decoder.setTargetSize(Math.max(1,(int)Math.round(w*ratio)),Math.max(1,(int)Math.round(h*ratio)));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
        });
    }
    static void result(byte[] raw)throws IOException{
        if(raw==null||raw.length>AiQualityRules.MAX_OUTPUT_BYTES||!AiQualityRules.safeImageHeader(raw))throw new IOException("AI 결과 형식 오류");
        BitmapFactory.Options size=new BitmapFactory.Options();size.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(raw,0,raw.length,size);
        if(size.outWidth<1||size.outHeight<1||Math.max(size.outWidth,size.outHeight)>AiQualityRules.MAX_LONG_EDGE)throw new IOException("사진 크기를 확인해 주세요");
        // Dimensions validated without allocating the full image.
    }
    static Bitmap preview(byte[] raw)throws IOException{
        result(raw);
        BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(raw,0,raw.length,options);
        int edge=Math.max(options.outWidth,options.outHeight);
        int sample=1;while(sample*2<=edge/1600)sample*=2;
        options.inJustDecodeBounds=false;options.inSampleSize=sample;
        Bitmap bitmap=BitmapFactory.decodeByteArray(raw,0,raw.length,options);
        if(bitmap==null)throw new IOException("AI 결과를 표시할 수 없어요");return bitmap;
    }
    static Uri publish(Context ctx,byte[] result,String tool)throws IOException{
        result(result);
        boolean jpg=(result[0]&255)==0xff&&(result[1]&255)==0xd8;
        String ext=jpg?"jpg":"png",mime=jpg?"image/jpeg":"image/png";
        String name="AI_"+tool+"_"+System.currentTimeMillis()+"."+ext;
        ContentValues values=new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME,name);values.put(MediaStore.Images.Media.MIME_TYPE,mime);
        values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/"+ctx.getString(R.string.app_name)+"/AI 편집/");
        values.put(MediaStore.Images.Media.IS_PENDING,1);
        Uri uri=ctx.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
        if(uri==null)throw new IOException("갤러리 저장 공간을 확인해 주세요");
        boolean done=false;
        try{
            try(OutputStream os=ctx.getContentResolver().openOutputStream(uri,"w")){
                if(os==null)throw new IOException("갤러리를 열 수 없어요");os.write(result);
            }
            values.clear();values.put(MediaStore.Images.Media.IS_PENDING,0);
            if(ctx.getContentResolver().update(uri,values,null,null)!=1)throw new IOException("사진 저장 오류");
            done=true;return uri;
        }finally{if(!done)try{ctx.getContentResolver().delete(uri,null,null);}catch(RuntimeException ignored){}}
    }
}
