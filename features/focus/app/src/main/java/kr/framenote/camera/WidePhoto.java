package kr.framenote.camera;

import android.util.Size;
import java.util.List;

/** A native widescreen preview and still pair that retains the detail of the standard camera. */
final class WidePhoto {
    final Size jpeg, preview;

    private WidePhoto(Size jpeg,Size preview){
        this.jpeg=jpeg;
        this.preview=preview;
    }

    static WidePhoto select(List<Size> photos,Size[] previews,Size normal){
        if(normal==null || previews==null || isWide(normal))return null;
        Size photo=null;
        for(Size size:photos){
            // A 16:9 crop of a 4:3 sensor keeps its long edge and 75% of its pixels.
            if(isWide(size) && size.getWidth()>=normal.getWidth()*.94
                    && pixels(size)>=pixels(normal)*.66)
                photo=StillQuality.prefer(photo,size);
        }
        if(photo==null)return null;
        Size preview=null;
        double best=Double.POSITIVE_INFINITY;
        for(Size size:previews){
            long area=pixels(size);
            if(!isWide(size) || Math.abs(aspect(size)-aspect(photo))>.012
                    || area<230_400 || area>2_100_000)continue;
            double distance=Math.abs(Math.log(area/(1280d*720)));
            if(distance<best){best=distance;preview=size;}
        }
        return preview==null?null:new WidePhoto(photo,preview);
    }

    private static double aspect(Size size){return size.getWidth()/(double)size.getHeight();}
    private static boolean isWide(Size size){return Math.abs(aspect(size)-16d/9)<.015;}
    private static long pixels(Size size){return (long)size.getWidth()*size.getHeight();}
}
