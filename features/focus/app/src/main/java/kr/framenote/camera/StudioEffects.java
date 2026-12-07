package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.util.concurrent.CancellationException;

/** Full output is generated from the selected photo, independent of preview size. */
final class StudioEffects {
    static final int OUTPUT_EDGE=3072;
    static byte[] render(Context ctx, AiEditOperation op, Uri first, Uri second, int amount,
                         String scope, Bitmap strokes, int wallW, int wallH) throws Exception {
        return render(ctx,op,first,second,amount,scope,strokes,null,wallW,wallH);
    }
    static byte[] render(Context ctx,AiEditOperation op,Uri first,Uri second,int amount,String scope,
                         Bitmap strokes,Bitmap referenceMask,int wallW,int wallH) throws Exception {
        return render(ctx,op,first,second,amount,scope,strokes,referenceMask,wallW,wallH,OUTPUT_EDGE);
    }
    static byte[] render(Context ctx,AiEditOperation op,Uri first,Uri second,int amount,String scope,
                         Bitmap strokes,Bitmap referenceMask,int wallW,int wallH,int edge) throws Exception {
        if(op.id.equals("suggest"))return suggest(ctx,first,amount,edge).bytes;
        if(op.id.equals("background")||op.id.equals("cutout")) return FocusLocalEditor.render(ctx,first,op.secondImage?second:null,edge);
        Uri destination=op.referenceFirst()||op.id.equals("couple")?second:first;
        Bitmap photo=AiPhotoFiles.decode(ctx,destination,edge), ref=null, output=null;
        try {
            if(op.secondImage)ref=AiPhotoFiles.decode(ctx,op.patch()||op.id.equals("pose")?second:first,op.id.equals("tone")?512:edge);
            if(op.id.equals("clean"))output=StudioAuto.clean(ctx,photo,amount);
            else if(op.patch())output=StudioParts.render(ctx,photo,ref,strokes,referenceMask,op.id.equals("hair"),scope,amount);
            else if(op.id.equals("face")){
                try(StudioParts net=new StudioParts(ctx)){
                    Bitmap skin=net.mask(photo,3);
                    try{output=StudioFace.transfer(ref,photo,amount);applyMask(photo,output,skin,false);}
                    finally{skin.recycle();}
                }
            }
            else if(op.id.equals("hairfinish")){
                try(StudioParts net=new StudioParts(ctx)){
                    Bitmap hair=net.mask(photo,true);
                    try{output=photo.copy(Bitmap.Config.ARGB_8888,true);filter(photo,output,"hairfinish",amount);applyMask(photo,output,hair,false);}
                    finally{hair.recycle();}
                }
            }
            else if(op.id.equals("pose"))output=StudioPose.transfer(ctx,photo,ref,amount);
            else if(op.id.equals("people")||op.id.equals("couple")){
                try(Vision.Mask segmenter=new Vision.Mask(ctx)){
                    Bitmap alpha=segmenter.personAlpha(photo),aux=null;
                    if(alpha==null)throw new IOException("인물 윤곽을 확인할 수 없어요");
                    try{
                        if(op.id.equals("people")){aux=StudioPeople.targets(alpha,strokes);output=StudioInpaint.render(ctx,photo,aux,alpha);if(referenceMask!=null)applyMask(photo,output,referenceMask,true);}
                        else {aux=segmenter.personAlpha(ref);if(aux==null)throw new IOException("첫 사진의 인물이 보이지 않아요");output=StudioPeople.couple(ref,photo,aux,alpha);}
                    }finally{alpha.recycle();if(aux!=null)aux.recycle();}
                }
            }else output=op.id.equals("repair") ? StudioInpaint.render(ctx,photo,strokes,null) : apply(photo,ref,op,amount,wallW,wallH);
            if((op.style()||op.id.equals("face")) && !scope.equals("전체")){
                Bitmap mask=null;
                try{
                    if(scope.equals("칠한 곳"))mask=strokes;
                    else try(Vision.Mask segmenter=new Vision.Mask(ctx)){mask=segmenter.personAlpha(photo);}
                    if(mask==null)throw new IOException("적용할 영역을 확인할 수 없어요");
                    applyMask(photo,output,mask,scope.equals("배경"));
                }finally{if(mask!=null && mask!=strokes)mask.recycle();}
            }
            return jpeg(output);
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
        return suggest(context,source,amount,OUTPUT_EDGE);
    }
    private static Suggestion suggest(Context context,Uri source,int amount,int edge)throws Exception{
        check();
        if(amount<=0)throw new StudioAuto.NoChange("강도가 0이에요. 원본을 유지했어요");
        Bitmap photo=AiPhotoFiles.decode(context,source,edge);
        try{
            return suggest(photo,Math.min(100,amount),(image,strength)->StudioAuto.clean(context,image,strength));
        }finally{photo.recycle();}
    }

    interface Cleanup {
        Bitmap apply(Bitmap photo,int amount)throws Exception;
    }

    static Suggestion suggest(Bitmap photo,int amount,Cleanup cleanup)throws Exception {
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
                result=StudioAuto.enhance(cleaned?result:photo,strength,cleaned);
                toned=true;
            }catch(StudioAuto.NoChange balanced){
                if(!cleaned){
                    if(unavailable!=null)throw new IOException("밝기와 색감은 그대로예요. 자동 지우기 분석을 마치지 못했어요",unavailable);
                    throw new StudioAuto.NoChange("지금 밝기와 색감이 자연스럽고, 지울 대상도 뚜렷하지 않아요");
                }
            }
            check();
            byte[] bytes=jpeg(result);
            check();
            return new Suggestion(bytes,toned,cleaned);
        }finally{
            if(result!=null && result!=photo)result.recycle();
        }
    }

    private static byte[] jpeg(Bitmap image)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        if(!image.compress(Bitmap.CompressFormat.JPEG,96,bytes))throw new IOException("결과를 저장할 수 없어요");
        return bytes.toByteArray();
    }

    static Bitmap apply(Bitmap photo,Bitmap reference,AiEditOperation op,int amount,int wallW,int wallH)throws Exception{
        if(op.crop())return crop(photo,op.id,wallW,wallH);
        if(op.id.equals("auto"))return StudioAuto.enhance(photo,amount);

        Bitmap out=photo.copy(Bitmap.Config.ARGB_8888,true);
        try{
            if(op.id.equals("tone")){
                if(reference==null)throw new IOException("색감을 가져올 참고 사진이 필요해요");
                ReferenceLook look=ReferenceLook.analyze(reference,null,true);
                ReferenceLook.Stats from=ReferenceLook.Stats.measure(ReferenceLook.sample(photo),64,64);
                Paint p=new Paint(Paint.FILTER_BITMAP_FLAG);p.setColorFilter(look.filter(from,false));
                p.setAlpha(Math.round(amount*2.55f));new Canvas(out).drawBitmap(photo,null,new Rect(0,0,out.getWidth(),out.getHeight()),p);
            }else if(op.id.equals("selfie")){
                if(!NaturalFaceFinish.detect(photo).applyTo(out,0,false))throw new IOException("얼굴을 확인할 수 있는 사진을 선택하세요");
                Paint p=new Paint();p.setAlpha(255-Math.round(amount*2.55f));new Canvas(out).drawBitmap(photo,null,new Rect(0,0,out.getWidth(),out.getHeight()),p);
            }else filter(photo,out,op.id,amount);
            return out;
        }catch(Exception|OutOfMemoryError e){out.recycle();throw e;}
    }
    static Bitmap crop(Bitmap photo,String id,int wallW,int wallH){
        int w=photo.getWidth(),h=photo.getHeight();
        float ratio=id.equals("wall")?Math.min(wallW,wallH)/(float)Math.max(wallW,wallH)
                :id.equals("insta")?.8f:id.equals("thumb")?16f/9:id.equals("banner")?3f:1f;
        if(!Float.isFinite(ratio)||ratio<=0)ratio=9f/16;
        int cw=Math.max(1,Math.min(w,Math.round(h*ratio))),ch=Math.max(1,Math.min(h,Math.round(w/ratio)));
        float cx=w*.5f,cy=h*.5f;
        if(id.equals("profile")||id.equals("thumb")){
            NaturalFaceFinish.Plan plan=NaturalFaceFinish.detect(photo);
            if(plan.hasFaces()){
                RectF faces=new RectF(plan.faces.get(0).bounds);
                for(NaturalFaceFinish.Features f:plan.faces)faces.union(f.bounds);
                if(id.equals("profile")){
                    cw=ch=Math.min(cw,Math.max(1,Math.round(Math.max(faces.width()*1.9f,faces.height()*1.85f))));
                }
                cx=faces.centerX();cy=faces.centerY()+ch*.09f;
            }
        }
        return Bitmap.createBitmap(photo,Math.max(0,Math.min(w-cw,Math.round(cx-cw*.5f))),
                Math.max(0,Math.min(h-ch,Math.round(cy-ch*.5f))),cw,ch);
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
    static int clamp(float v){return Math.max(0,Math.min(255,Math.round(v)));}
    static int luma(int c){return (54*Color.red(c)+183*Color.green(c)+19*Color.blue(c))>>8;}
    // Range-weighted smoothing preserves boundaries before cel shading or paper washes.
    private static void filter(Bitmap input,Bitmap out,String id,int amount){
        int w=input.getWidth(),h=input.getHeight(),radius=Math.max(1,Math.max(w,h)/650);
        int[] pixels=new int[w*h],row=new int[w];input.getPixels(pixels,0,w,0,0,w,h);
        boolean film=id.equals("film"),night=id.equals("night"),travel=id.equals("travel");
        boolean water=id.equals("watercolor"),anime=id.equals("anime"),web=id.equals("webtoon"),ink=id.equals("comic");
        int levels=water?27:anime?24:web?19:ink?32:16;
        int[] weights=new int[256];for(int i=0;i<256;i++)weights[i]=Math.round(32f/(1+i*i/230f));
        for(int y=0;y<h;y++){
            check();
            for(int x=0;x<w;x++){
                int c=pixels[y*w+x],lum=luma(c),r=Color.red(c),g=Color.green(c),b=Color.blue(c);
                float rr=r,gg=g,bb=b;
                if(film||travel){
                    float sat=film?.88f:1.12f, contrast=film?.93f:1.05f;
                    rr=(lum+(r-lum)*sat-128)*contrast+134;gg=(lum+(g-lum)*sat-128)*contrast+130;bb=(lum+(b-lum)*sat-128)*contrast+(film?125:129);
                }else{
                    int sr=64*r,sg=64*g,sb=64*b,sum=64;
                    for(int dy=-radius;dy<=radius;dy+=radius){
                        int base=Math.max(0,Math.min(h-1,y+dy))*w;
                        for(int dx=-radius;dx<=radius;dx+=radius){
                            int n=pixels[base+Math.max(0,Math.min(w-1,x+dx))],weight=weights[Math.abs(luma(n)-lum)];
                            sr+=Color.red(n)*weight;sg+=Color.green(n)*weight;sb+=Color.blue(n)*weight;sum+=weight;
                        }
                    }
                    rr=(float)sr/sum;gg=(float)sg/sum;bb=(float)sb/sum;
                    if(id.equals("hairfinish")){
                        rr=.68f*rr+.32f*r;gg=.68f*gg+.32f*g;bb=.68f*bb+.32f*b;
                    }else if(night){
                        float shadow=1f-lum/255f,lift=19*shadow*shadow*(1-shadow)*4;
                        float detail=(lum-(.2126f*rr+.7152f*gg+.0722f*bb))*.55f;
                        rr+=lift+detail;gg+=lift+detail;bb+=lift+detail;
                    }else{
                        int dx=luma(pixels[y*w+Math.min(w-1,x+radius)])-luma(pixels[y*w+Math.max(0,x-radius)]);
                        int dy=luma(pixels[Math.min(h-1,y+radius)*w+x])-luma(pixels[Math.max(0,y-radius)*w+x]);
                        float edge=Math.min(1f,Math.max(0,(Math.abs(dx)+Math.abs(dy)-16)/96f));
                        float outline=edge*(water?.10f:ink?.78f:web?.56f:anime?.40f:.22f);
                        float value=.213f*rr+.715f*gg+.072f*bb, step=255f/levels;
                        float shift=(Math.round(value/step)*step-value)*(water?.55f:.85f);
                        float sat=water?.85f:anime?1.15f:ink?.42f:1.08f;
                        float paper=water?.13f:0f;
                        rr=(value+(rr-value)*sat+shift)*(1-outline)*(1-paper)+250*paper;
                        gg=(value+(gg-value)*sat+shift)*(1-outline)*(1-paper)+247*paper;
                        bb=(value+(bb-value)*sat+shift)*(1-outline)*(1-paper)+239*paper;
                    }
                }
                row[x]=blend(c,Color.rgb(clamp(rr),clamp(gg),clamp(bb)),Math.round(amount*2.55f));
            }
            out.setPixels(row,0,w,0,y,w,1);
        }
    }
}
