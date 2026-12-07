package kr.framenote.camera;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.ColorSpace;
import android.graphics.ImageDecoder;
import android.net.Uri;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.channels.FileChannel;

final class DetailPhotoSource {
    static ImageDecoder.Source input(Context context,Uri uri)throws IOException{
        if("file".equals(uri.getScheme())&&uri.getPath()!=null){
            try(FileInputStream stream=new FileInputStream(uri.getPath())){
                FileChannel channel=stream.getChannel();
                return ImageDecoder.createSource(channel.map(FileChannel.MapMode.READ_ONLY,0,channel.size()));
            }
        }
        if(!"content".equals(uri.getScheme()))throw new IOException("Unsupported image URI");
        // A provider may expose either a seekable file slice or a stream from online storage.
        try(AssetFileDescriptor item=context.getContentResolver().openAssetFileDescriptor(uri,"r")){
            if(item!=null&&item.getLength()>0){
                try(FileInputStream stream=item.createInputStream()){
                    return ImageDecoder.createSource(stream.getChannel().map(
                            FileChannel.MapMode.READ_ONLY,item.getStartOffset(),item.getLength()));
                }
            }
        }catch(IOException|UnsupportedOperationException ignored){/* Reopen stream-only providers below. */}
        return ImageDecoder.createSource(context.getContentResolver(),uri);
    }

    static Bitmap read(Context context,Uri uri,int maxEdge)throws IOException{
        return ImageDecoder.decodeBitmap(input(context,uri),(decoder,info,source)->{
            int w=info.getSize().getWidth(),h=info.getSize().getHeight();
            int longer=Math.max(w,h);
            if(maxEdge>0&&longer>maxEdge){
                double scale=maxEdge/(double)longer;
                decoder.setTargetSize(Math.max(1,(int)Math.round(w*scale)),Math.max(1,(int)Math.round(h*scale)));
            }
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            decoder.setMutableRequired(true);
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
        });
    }
    private DetailPhotoSource(){}
}
