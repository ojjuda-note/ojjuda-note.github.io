package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ColorSpace;
import java.io.ByteArrayOutputStream;

/** Edits the gamma-encoded base in its native RGB coordinates; the gain map stays registered. */
final class NativePhoto {
    static final class Edited {
        final byte[] jpeg;
        final Bitmap review;
        final boolean faceChange,noiseChanged,pairChange;
        Edited(byte[] jpeg,Bitmap review,boolean faceChange,boolean noiseChanged,boolean pairChange){
            this.jpeg=jpeg;this.review=review;this.faceChange=faceChange;this.noiseChanged=noiseChanged;this.pairChange=pairChange;
        }
    }

    static Edited edit(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                       float[] profile,AutoToneCurve curve,Portrait[] faces,float[] gains,
                       boolean orient,int direction){
        return edit(jpeg,source,space,degrees,reflect,profile,curve,faces,gains,orient,direction,null);
    }

    static Edited edit(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                       float[] profile,AutoToneCurve curve,Portrait[] faces,float[] gains,
                       boolean orient,int direction,ReviewGeometry geometry){
        return edit(jpeg,source,space,degrees,reflect,profile,curve,faces,gains,orient,direction,geometry,null);
    }
    static Edited edit(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                       float[] profile,AutoToneCurve curve,Portrait[] faces,float[] gains,
                       boolean orient,int direction,ReviewGeometry geometry,NaturalFaceFinish.Plan finish){
        return edit(jpeg,source,space,degrees,reflect,profile,curve,faces,gains,orient,direction,geometry,finish,null,0);
    }
    static Edited edit(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                       float[] profile,AutoToneCurve curve,Portrait[] faces,float[] gains,
                       boolean orient,int direction,ReviewGeometry geometry,NaturalFaceFinish.Plan finish,ApprovedDetailModel learned,float noise){
        return edit(jpeg,source,space,degrees,reflect,profile,curve,faces,gains,orient,direction,
                geometry,finish,learned,noise,null);
    }

    static Edited edit(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                       float[] profile,AutoToneCurve curve,Portrait[] faces,float[] gains,
                       boolean orient,int direction,ReviewGeometry geometry,NaturalFaceFinish.Plan finish,ApprovedDetailModel learned,float noise,
                       Proportions pair){
        if(geometry!=null&&source.auxiliaryImage)return null;
        // The common tone and face curves use the sRGB transfer function. Display P3 shares it.
        ColorSpace srgb=ColorSpace.get(ColorSpace.Named.SRGB),p3=ColorSpace.get(ColorSpace.Named.DISPLAY_P3);
        if(!srgb.equals(space)&&!p3.equals(space))return null;
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inMutable=true;options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        options.inPreferredColorSpace=space;
        Bitmap base=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,options);
        if(base==null)return null;
        try{
            if(base.getConfig()!=Bitmap.Config.ARGB_8888||!space.equals(base.getColorSpace()))return null;
            boolean hasGainMap=android.os.Build.VERSION.SDK_INT>=34&&base.hasGainmap();
            if(hasGainMap&&geometry!=null)return null;
            if(hasGainMap)base.setGainmap(null);
            // setColorSpace changes the tag only. getPixels/setPixels thus read and write the
            // original channel codes, even for P3 colors outside sRGB. Never convert through sRGB.
            base.setColorSpace(srgb);
            boolean noiseChanged=!source.auxiliaryImage&&!hasGainMap&&srgb.equals(space)&&ShadowChroma.apply(base,noise);
            boolean changed=profile!=null||curve!=null&&curve.changes;
            if(changed)applyTone(base,profile,curve);
            ReviewGeometry.CaptureChanges capture=null;
            if(pair!=null&&pair.isPair()&&geometry==null&&learned==null&&!source.auxiliaryImage
                    &&!hasGainMap&&srgb.equals(space)){
                capture=ReviewGeometry.applyNativePair(base,degrees,reflect,pair,faces,gains,finish);
                changed|=capture.lighting||capture.body;
            }else if(geometry!=null){
                geometry.applyToNative(base,degrees,reflect,faces,gains);
                changed=true;
            }else if(faces!=null&&gains!=null)for(int i=0;i<faces.length;i++){
                if(gains[i]<=0)continue;
                Portrait face=faces[i];float x=reflect?1-face.x:face.x,y=face.y;
                int w=base.getWidth(),h=base.getHeight();
                boolean swap=degrees==90||degrees==270;
                float rx=face.radius*(swap?h:w),ry=rx*1.25f;
                float nx=degrees==90?y:degrees==270?1-y:degrees==180?1-x:x;
                float ny=degrees==90?1-x:degrees==270?x:degrees==180?1-y:y;
                changed|=Portrait.fillShadows(base,gains[i],nx*w,ny*h,swap?ry:rx,swap?rx:ry);
            }
            boolean pairChange=capture!=null&&capture.body;
            boolean faceChange=capture!=null?capture.face:finish!=null&&finish.applyTo(base,degrees,reflect);
            // HDR auxiliary pixels must stay aligned with the original primary image.
            if(learned!=null && !source.auxiliaryImage && !hasGainMap && geometry==null){
                try {
                    Bitmap adjusted=DetailedRetouch.renderEncoded(base,learned.target,learned.values,degrees,reflect);
                    if(adjusted!=base){base.recycle();base=adjusted;faceChange=true;}
                } catch(OutOfMemoryError unavailable){
                    android.util.Log.w("OjjudaFocus","Retaining native finish without learned details",unavailable);
                }
            }
            if(!changed&&!faceChange&&!noiseChanged)return null;
            // Encode stored native channel values. The container restores the exact camera ICC.
            ByteArrayOutputStream compressed=new ByteArrayOutputStream(Math.max(4096,jpeg.length));
            if(!base.compress(Bitmap.CompressFormat.JPEG,98,compressed))return null;
            byte[] result=source.withPrimary(compressed.toByteArray());
            if(result==null)return null;
            if(orient){result=new JpegSource(result).oriented(direction);if(result==null)return null;}
            base.setColorSpace(space);
            return new Edited(result,Photo.reviewBitmap(base,degrees,reflect),faceChange,noiseChanged,pairChange);
        }finally{base.recycle();}
    }

    static void applyTone(Bitmap image,float[] profile,AutoToneCurve curve){
        boolean useCurve=curve!=null&&curve.changes;
        if(profile==null&&!useCurve)return;
        int w=image.getWidth(),h=image.getHeight();
        int[] strip=new int[w*Math.min(h,16)];
        // Many automatic exposure and white-balance matrices act independently on R, G and B.
        // Pre-round their 256 possible input levels exactly as the scalar transform does.
        int[] channels=null;
        if(profile!=null&&profile[1]==0&&profile[2]==0&&profile[5]==0&&profile[7]==0&&profile[10]==0&&profile[11]==0){
            channels=new int[3*256];
            for(int v=0;v<256;v++){
                int result=Photo.tonePixel(0xff000000|v*0x010101,profile,null);
                channels[v]=result&0xffff0000;
                channels[256+v]=result&0xff00;
                channels[512+v]=result&255;
            }
        }
        // JPEG blocks often reuse colours. Cache only exact mixed-matrix
        // results for this invocation, never quantize neighbouring shades.
        // The output is opaque, so zero marks an unused slot.
        int[] cache=profile!=null&&channels==null&&(long)w*h>=16384?new int[8192]:null;
        for(int y=0;y<h;y+=16){
            int rows=Math.min(16,h-y),count=w*rows;
            image.getPixels(strip,0,w,0,y,w,rows);
            if(channels!=null){
                for(int i=0;i<count;i++){
                    int c=strip[i];
                    strip[i]=channels[(c>>>16)&255]|channels[256+((c>>>8)&255)]|channels[512+(c&255)];
                }
                if(useCurve)curve.applyStrip(strip,count);
            }else if(cache!=null){
                for(int i=0;i<count;i++){
                    int c=strip[i],slot=((c*0x9e3779b9)>>>20)*2;
                    if(cache[slot]!=c||cache[slot+1]==0){
                        cache[slot]=c;
                        cache[slot+1]=Photo.tonePixel(c,profile,curve);
                    }
                    strip[i]=cache[slot+1];
                }
            }else if(profile!=null){
                for(int i=0;i<count;i++)strip[i]=Photo.tonePixel(strip[i],profile,curve);
            }else if(!curve.applyStrip(strip,count)){
                continue;
            }
            image.setPixels(strip,0,w,0,y,w,rows);
        }
    }
}
