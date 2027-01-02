package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.util.concurrent.CancellationException;

/** Full output is generated from the selected photo, independent of preview size. */
final class StudioEffects {
    static final int OUTPUT_EDGE=4096;
    private static final int STANDARD_EDGE=3072;
    interface PreviewReader { Bitmap decode(int edge)throws IOException; }

    static Bitmap originalPreview(long available,PreviewReader reader)throws IOException{
        // Keep space for two standard ARGB render buffers and an encoded result.
        // This estimates heap pressure, not the native detector's peak memory.
        long reserve=8L*STANDARD_EDGE*STANDARD_EDGE+AiQualityRules.MAX_OUTPUT_BYTES;
        int edge=AiPhotoFiles.PREVIEW_EDGE;
        if(available<reserve+8L*edge*edge)edge=1280;
        check();
        try{return reader.decode(edge);}
        catch(OutOfMemoryError limited){
            check();
            return reader.decode(edge==1280?960:1280);
        }
    }

    static byte[] render(Context ctx,AiEditOperation op,Uri first,Uri second,int amount,String scope,
                         Bitmap strokes,Bitmap protectedMask,int edge) throws Exception {
        if(edge>STANDARD_EDGE){
            Runtime runtime=Runtime.getRuntime();
            long available=runtime.maxMemory()-(runtime.totalMemory()-runtime.freeMemory());
            // Full-frame auto uses two full-size bitmaps. Leave room for the decoder,
            // native face model, JPEG and the editor's already-visible preview.
            if(op.id.equals("auto") && "전체".equals(scope) && available>=192L*1024*1024){
                try {
                    return renderAtSize(ctx,op,first,second,amount,scope,strokes,protectedMask,
                            Math.min(edge,OUTPUT_EDGE));
                } catch(OutOfMemoryError limitedMemory){ check(); }
            }
            edge=STANDARD_EDGE;
        }
        return renderAtSize(ctx,op,first,second,amount,scope,strokes,protectedMask,edge);
    }

    private static byte[] renderAtSize(Context ctx,AiEditOperation op,Uri first,Uri second,int amount,
                                       String scope,Bitmap strokes,Bitmap protectedMask,int edge)throws Exception{
        if(op.id.equals("suggest"))return suggest(ctx,first,amount,edge).bytes;
        Bitmap photo=AiPhotoFiles.decode(ctx,op.secondImage?second:first,edge), ref=null, output=null;
        try {
            if(op.secondImage)ref=AiPhotoFiles.decode(ctx,first,512);
            if(op.id.equals("clean"))output=StudioAuto.clean(ctx,photo,amount);
            else if(op.id.equals("people")){
                try(Vision.Mask segmenter=new Vision.Mask(ctx)){
                    Bitmap alpha=segmenter.personAlpha(photo), targets=null;
                    if(alpha==null)throw new IOException("인물 윤곽을 확인할 수 없어요");
                    try{
                        targets=StudioPeople.targets(alpha,strokes);
                        output=StudioInpaint.render(ctx,photo,targets);
                        if(protectedMask!=null)applyMask(photo,output,protectedMask,true);
                    }finally{alpha.recycle();if(targets!=null)targets.recycle();}
                }
            }else if(op.id.equals("repair"))output=StudioInpaint.render(ctx,photo,strokes);
            else output=apply(ctx,photo,ref,op,amount);
            if(op.supportsScope() && !scope.equals("전체")){
                Bitmap mask=null;
                try{
                    if(scope.equals("칠한 곳"))mask=strokes;
                    else try(Vision.Mask segmenter=new Vision.Mask(ctx)){mask=segmenter.personAlpha(photo);}
                    if(mask==null)throw new IOException("적용할 영역을 확인할 수 없어요");
                    applyMask(photo,output,mask,scope.equals("배경"));
                }finally{if(mask!=null && mask!=strokes)mask.recycle();}
            }
            return jpeg(output, op.id.equals("auto") || op.id.equals("selfie"));
        }finally{if(output!=null&&output!=photo)output.recycle();photo.recycle();if(ref!=null)ref.recycle();}
    }
    static final class Suggestion {
        final byte[] bytes;
        final boolean tone,clean;
        Suggestion(byte[] bytes,boolean tone,boolean clean){
            this.bytes=bytes;
            this.tone=tone;
            this.clean=clean;
        }
    }

    static Suggestion suggest(Context context,Uri source,int amount)throws Exception {
        return suggest(context,source,amount,STANDARD_EDGE);
    }
    private static Suggestion suggest(Context context,Uri source,int amount,int edge)throws Exception{
        check();
        if(amount<=0)throw new StudioAuto.NoChange("강도가 0이에요. 원본을 유지했어요");
        Bitmap photo=AiPhotoFiles.decode(context,source,edge);
        try{
            return suggest(context,photo,Math.min(100,amount),(image,strength)->StudioAuto.clean(context,image,strength));
        }finally{photo.recycle();}
    }

    interface Cleanup {
        Bitmap apply(Bitmap photo,int amount)throws Exception;
    }

    static Suggestion suggest(Context context,Bitmap photo,int amount,Cleanup cleanup)throws Exception {
        check();
        if(amount<=0)throw new StudioAuto.NoChange("강도가 0이에요. 원본을 유지했어요");
        int strength=Math.min(amount,100);
        Bitmap result=null;
        boolean cleaned=false,toned=false;
        Throwable unavailable=null;
        try {
            try {
                result=cleanup.apply(photo,strength);
                check();
                cleaned=result!=null && result!=photo && !photo.sameAs(result);
                if(!cleaned && result!=null){
                    if(result!=photo)result.recycle();
                    result=null;
                }
            }catch(StudioAuto.NoChange noTarget){
                // The remaining tone pass can still improve a photo with a clean background.
            }catch(InterruptedException|InterruptedIOException interrupted){
                Thread.currentThread().interrupt();
                throw interrupted;
            }catch(CancellationException cancelled){
                throw cancelled;
            }catch(Exception|LinkageError|OutOfMemoryError failure){
                if(result!=null && result!=photo)result.recycle();
                result=null;
                cleaned=false;
                unavailable=failure;
            }
            check();
            try {
                result=StudioAuto.enhance(context,cleaned?result:photo,strength,cleaned);
                toned=true;
            }catch(StudioAuto.NoChange balanced){
                if(!cleaned){
                    if(unavailable!=null)throw new IOException("밝기와 색감은 그대로예요. 자동 지우기 분석을 마치지 못했어요",unavailable);
                    throw new StudioAuto.NoChange("지금 밝기와 색감이 자연스럽고, 지울 대상도 뚜렷하지 않아요");
                }
            }
            check();
            byte[] bytes=jpeg(result, toned);
            check();
            return new Suggestion(bytes,toned,cleaned);
        }finally{
            if(result!=null && result!=photo)result.recycle();
        }
    }

    static byte[] jpeg(Bitmap image, boolean preserveTexture)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        if(!image.compress(Bitmap.CompressFormat.JPEG,preserveTexture ? 99 : 96,bytes))
            throw new IOException("결과를 저장할 수 없어요");
        if(preserveTexture && bytes.size()>AiQualityRules.MAX_OUTPUT_BYTES){
            bytes.reset();
            if(!image.compress(Bitmap.CompressFormat.JPEG,96,bytes))throw new IOException("결과를 저장할 수 없어요");
        }
        return bytes.toByteArray();
    }

    static Bitmap apply(Context context,Bitmap photo,Bitmap reference,AiEditOperation op,int amount)throws Exception{
        if(op.id.equals("auto"))return StudioAuto.enhance(context,photo,amount);

        Bitmap out=photo.copy(Bitmap.Config.ARGB_8888,true);
        try{
            if(op.id.equals("tone")){
                if(reference==null)throw new IOException("색감을 가져올 참고 사진이 필요해요");
                ReferenceLook look=ReferenceLook.analyze(reference,null,true);
                ReferenceLook.Stats from=ReferenceLook.Stats.measure(ReferenceLook.sample(photo),64,64);
                Paint p=new Paint(Paint.FILTER_BITMAP_FLAG);p.setColorFilter(look.filter(from,false));
                p.setAlpha(Math.round(amount*2.55f));new Canvas(out).drawBitmap(photo,null,new Rect(0,0,out.getWidth(),out.getHeight()),p);
            }else if(op.id.equals("selfie")){
                NaturalFaceFinish.Plan faces=NaturalFaceFinish.detect(photo);
                if(!faces.hasFaces())throw new IOException("얼굴을 확인할 수 있는 사진을 선택하세요");
                NativePhoto.applyTone(out,null,new AutoToneCurve(ReferenceLook.sample(photo)));
                faces.applyTo(out,0,false);
                Paint p=new Paint();p.setAlpha(255-Math.round(amount*2.55f));new Canvas(out).drawBitmap(photo,null,new Rect(0,0,out.getWidth(),out.getHeight()),p);
            }else throw new IllegalArgumentException("지원하지 않는 편집 도구");
            return out;
        }catch(Exception|OutOfMemoryError e){out.recycle();throw e;}
    }
    private static void applyMask(Bitmap original,Bitmap changed,Bitmap mask,boolean invert){
        int w=original.getWidth(),h=original.getHeight();int[] a=new int[w],b=new int[w];
        int mw=mask.getWidth(),mh=mask.getHeight();int[] m=new int[mw*mh];mask.getPixels(m,0,mw,0,0,mw,mh);
        for(int y=0;y<h;y++){
            check();original.getPixels(a,0,w,0,y,w,1);changed.getPixels(b,0,w,0,y,w,1);
            for(int x=0;x<w;x++){
                int alpha=Color.alpha(m[Math.min(mh-1,y*mh/h)*mw+Math.min(mw-1,x*mw/w)]);
                b[x]=blend(a[x],b[x],invert?255-alpha:alpha);
            }
            changed.setPixels(b,0,w,0,y,w,1);
        }
    }
    static void check(){if(Thread.currentThread().isInterrupted())throw new CancellationException();}
    static int blend(int a,int b,int k){
        int j=255-k;return Color.argb(Color.alpha(a),(Color.red(a)*j+Color.red(b)*k+127)/255,
               (Color.green(a)*j+Color.green(b)*k+127)/255,(Color.blue(a)*j+Color.blue(b)*k+127)/255);
    }
    static int luma(int c){return (54*Color.red(c)+183*Color.green(c)+19*Color.blue(c))>>8;}
}
