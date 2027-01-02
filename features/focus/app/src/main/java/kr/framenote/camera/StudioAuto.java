package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.io.IOException;

/** Conservative suggestions, evaluated locally on the editor's worker thread. */
final class StudioAuto {
    private static final String NO_TARGET="자동으로 지울 대상이 뚜렷하지 않아요. 원본을 유지했어요";

    static final class NoChange extends IOException {
        NoChange(String message){super(message);}
    }

    static Bitmap enhance(Context context,Bitmap photo,int amount) throws NoChange {
        return enhance(context,photo,amount,false);
    }

    // A freshly created cleanup result can be toned in place to keep large photos within budget.
    static Bitmap enhance(Context context,Bitmap photo,int amount,boolean inPlace) throws NoChange {
        StudioEffects.check();
        int[] samples=ReferenceLook.sample(photo);
        int strength=Math.round(Math.max(0,Math.min(100,amount))*2.55f);
        if(strength==0)throw new NoChange("지금 밝기와 색감이 자연스러워요. 원본을 유지했어요");
        List<GroupSelfie.Face> faces;
        Photo.CaptureSubjects subjects=new Photo.CaptureSubjects(false,0,0);
        try(GroupSelfie detector=new GroupSelfie(context.getAssets(),new ArrayList<>())){
            faces=detector.detectPhoto(photo,subjects);
        }catch(Exception|LinkageError unavailable){faces=Collections.emptyList();}
        PortraitTone portrait=faces.isEmpty()?null:PortraitTone.measure(samples,64,64);
        AutoToneCurve curve=new AutoToneCurve(samples,true,portrait,faces.isEmpty());
        SharedPreferences prefs=CommunityLearning.preferences(context);
        boolean retouchFaces=!faces.isEmpty()&&prefs.getBoolean("naturalFace",true);
        float skinTone=0,skinWarmth=0;
        if(retouchFaces && faces.size()==1&&!subjects.multiple()){
            int[] approved=ApprovedDetailModel.cached(prefs,System.currentTimeMillis(),samples);
            int[] settings=PersonalRetouch.forScene(approved,PersonalRetouch.snapshot(prefs),0,-1,samples);
            if(settings!=null){
                skinTone=settings[DetailControl.SKIN_TONE.ordinal()]*.01f;
                skinWarmth=settings[DetailControl.SKIN_WARMTH.ordinal()]*.01f;
            }
        }
        if(!curve.changes && portrait==null && !retouchFaces)throw new NoChange("지금 밝기와 색감이 자연스러워요. 원본을 유지했어요");
        Bitmap result=inPlace?photo:photo.copy(Bitmap.Config.ARGB_8888,true);
        try {
            // Measure on the unedited pixels, including in-place cleanup.
            // Otherwise changing tone or face strength changes pose confidence.
            Proportions pair=null;
            if(allowPair(faces,subjects)&&prefs.getBoolean("naturalProportions",true)){
                StudioEffects.check();
                try(Vision vision=new Vision(context);Vision.Mask mask=new Vision.Mask(context)){
                    pair=vision.portraitProportionPlan(photo,mask,true,
                            new RectF[]{faces.get(0).bounds,faces.get(1).bounds},false,subjects);
                }catch(java.util.concurrent.CancellationException cancelled){
                    throw cancelled;
                }catch(Exception|LinkageError|OutOfMemoryError unavailable){
                    pair=null;
                }
                StudioEffects.check();
            }
            boolean changed=applyTone(photo,result,portrait,curve,strength);
            if(retouchFaces)changed|=applyFaceLight(result,faces,strength,skinTone,skinWarmth,subjects,null);
            // Detail scanning can discover a third face. Its veto still wins.
            if(pair!=null&&pair.isPair()&&allowPair(faces,subjects)){
                StudioEffects.check();
                try{changed|=pair.apply(result,strength/255f);}
                catch(OutOfMemoryError unavailable){/* Preserve finished tone and complexion. */}
            }
            if(!changed)throw new NoChange("현재 강도에서 밝기와 색감이 그대로예요");
            return result;
        }catch(RuntimeException|NoChange|OutOfMemoryError e){if(result!=photo)result.recycle();throw e;}
    }

    static boolean applyTone(Bitmap photo,Bitmap result,PortraitTone portrait,AutoToneCurve curve,int strength){
        if(!curve.changes&&portrait==null)return false;
        int w=result.getWidth(),h=result.getHeight();
        // Bound the working buffer even on wide panoramas.
        int rows=Math.min(h,Math.max(1,Math.min(16,65536/w)));
        int[] strip=new int[w*rows];
        boolean changed=false;
        for(int y=0;y<h;y+=rows){
            StudioEffects.check();
            int height=Math.min(h-y,rows),count=w*height;
            photo.getPixels(strip,0,w,0,y,w,height);
            int diff=0;
            for(int i=0;i<count;i++){
                int original=strip[i];
                int toned=portrait==null?curve.apply(original):Photo.tonePixel(original,portrait.matrix,curve);
                strip[i]=strength==255?(original&0xff000000)|(toned&0xffffff):StudioEffects.blend(original,toned,strength);
                diff|=strip[i]^original;
            }
            if(diff==0)continue;
            result.setPixels(strip,0,w,0,y,w,height);
            changed=true;
        }
        return changed;
    }

    static boolean allowPair(List<GroupSelfie.Face> faces,Photo.CaptureSubjects subjects){
        return faces.size()==2&&!subjects.crowded();
    }

    static boolean applyFaceLight(Bitmap result,List<GroupSelfie.Face> faces,int strength,
                                  float skinTone,float skinWarmth){
        return applyFaceLight(result,faces,strength,skinTone,skinWarmth,
                new Photo.CaptureSubjects(false,faces.size(),0),null);
    }

    static boolean applyFaceLight(Bitmap result,List<GroupSelfie.Face> faces,int strength,
                                  float skinTone,float skinWarmth,Photo.CaptureSubjects subjects,
                                  NaturalFaceFinish.CropScan scan){
        boolean changed=false;
        RectF[] boxes=new RectF[faces.size()];
        for(int i=0;i<boxes.length;i++){
            RectF b=faces.get(i).bounds;
            boxes[i]=new RectF(b.left*result.getWidth(),b.top*result.getHeight(),
                    b.right*result.getWidth(),b.bottom*result.getHeight());
        }
        for(int i=0;i<boxes.length;i++){
            StudioEffects.check();
            changed|=PortraitComplexion.apply(result,boxes[i],null,null,0,1,strength/255f,skinTone,skinWarmth,
                    PortraitComplexion.Overlap.forJpeg(boxes,i));
        }
        // Light both faces first. Detail contrast must not feed back into
        // the broad complexion guide or alter pixels far from a landmark.
        if(allowPair(faces,subjects))changed|=NaturalFaceFinish.galleryDetails(result,boxes,strength/255f,subjects,scan);
        return changed;
    }

    static Bitmap clean(Context context,Bitmap photo,int amount)throws Exception {
        StudioEffects.check();
        if(amount<=0)throw new NoChange("지우기 강도가 0이에요. 원본을 유지했어요");
        if(featureless(photo))throw new NoChange(NO_TARGET);
        try(Vision.Mask segmenter=new Vision.Mask(context)){
            Bitmap silhouettes=segmenter.cleanupMatte(photo),target=null;
            try {
                StudioEffects.check();
                target=targets(photo,silhouettes);
                StudioEffects.check();
                if(target==null)throw new NoChange(NO_TARGET);
                Bitmap out=StudioInpaint.render(context,photo,target);
                try {
                    StudioEffects.check();
                    if(amount<100){
                        Paint blend=new Paint();
                        blend.setAlpha(255-Math.round(amount*2.55f));
                        new Canvas(out).drawBitmap(photo,null,new Rect(0,0,out.getWidth(),out.getHeight()),blend);
                    }
                    return out;
                }catch(RuntimeException|OutOfMemoryError e){out.recycle();throw e;}
            }finally{
                if(target!=null)target.recycle();
                if(silhouettes!=null)silhouettes.recycle();
            }
        }
    }

    /** Returns null instead of selecting something merely because the user opened this tool. */
    static Bitmap targets(Bitmap photo,Bitmap silhouettes)throws IOException {
        Bitmap people=silhouettes==null?null:StudioPeople.backgroundTargets(silhouettes);
        Bitmap specks=specks(photo,silhouettes);
        if(specks==null)return people;
        if(people==null)return specks;
        Bitmap combined=people.copy(Bitmap.Config.ARGB_8888,true);
        new Canvas(combined).drawBitmap(specks,null,new Rect(0,0,combined.getWidth(),combined.getHeight()),
                new Paint(Paint.FILTER_BITMAP_FLAG));
        people.recycle();
        specks.recycle();
        return combined;
    }

    private static boolean featureless(Bitmap photo){
        float scale=Math.min(1f,256f/Math.max(photo.getWidth(),photo.getHeight()));
        int[] sample=pixels(photo,Math.max(1,Math.round(photo.getWidth()*scale)),
                Math.max(1,Math.round(photo.getHeight()*scale)));
        for(int color:sample)if(distance(sample[0],color)>6)return false;
        return true;
    }

    // Look for isolated dark blemishes on a smooth, bright surface near the picture's edge.
    // Texture, lettering, clusters, bright lights and anything near a person remain untouched.
    private static Bitmap specks(Bitmap photo,Bitmap silhouettes){
        float scale=Math.min(1f,224f/Math.max(photo.getWidth(),photo.getHeight()));
        int w=Math.max(1,Math.round(photo.getWidth()*scale)),h=Math.max(1,Math.round(photo.getHeight()*scale));
        int radius=Math.max(3,Math.min(w,h)/28);
        if(w<22 || h<22)return null;
        int[] rgb=pixels(photo,w,h);
        int[] alpha=silhouettes==null?null:pixels(silhouettes,w,h);
        boolean[] anomaly=new boolean[w*h];
        for(int y=radius;y<h-radius;y++){
            StudioEffects.check();
            for(int x=radius;x<w-radius;x++){
                if(x>w*.24f && x<w*.76f && y>h*.18f && y<h*.82f)continue;
                int i=y*w+x;
                if(alpha!=null && Color.alpha(alpha[i])>8)continue;
                int north=rgb[i-radius*w],south=rgb[i+radius*w],west=rgb[i-radius],east=rgb[i+radius];
                if(distance(north,south)>22 || distance(north,west)>22 || distance(north,east)>22)continue;
                int light=StudioEffects.luma(north);
                anomaly[i]=light>=88 && light-StudioEffects.luma(rgb[i])>=48;
            }
        }
        int[] ink=new int[w*h],queue=new int[w*h];
        int candidates=0;
        for(int i=0;i<anomaly.length;i++){
            if(!anomaly[i])continue;
            int end=1;queue[0]=i;anomaly[i]=false;
            Rect box=new Rect(i%w,i/w,i%w+1,i/w+1);
            for(int k=0;k<end;k++){
                int pos=queue[k],x=pos%w,y=pos/w;
                box.union(x,y,x+1,y+1);
                for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
                    int nx=x+dx,ny=y+dy;
                    if(nx<0||nx>=w||ny<0||ny>=h)continue;
                    int next=ny*w+nx;
                    if(anomaly[next]){anomaly[next]=false;queue[end++]=next;}
                }
            }
            int lo=Math.min(box.width(),box.height()),hi=Math.max(box.width(),box.height());
            if(end<3 || hi>radius || hi>2*lo || end<.56f*box.width()*box.height())continue;
            Rect rim=new Rect(box);rim.inset(-radius,-radius);
            if(rim.left<0||rim.top<0||rim.right>w||rim.bottom>h)continue;
            // A second check around the whole component rejects parts of a word or patterned tile.
            int ambient=rgb[rim.top*w+rim.left];boolean clear=true;
            for(int y=rim.top;y<rim.bottom && clear;y++)for(int x=rim.left;x<rim.right;x++){
                int pos=y*w+x;
                if(alpha!=null && Color.alpha(alpha[pos])>8){clear=false;break;}
                if(x>=box.left-1 && x<=box.right && y>=box.top-1 && y<=box.bottom)continue;
                if(distance(ambient,rgb[pos])>25){clear=false;break;}
            }
            if(!clear)continue;
            if(++candidates>5)return null;
            for(int k=0;k<end;k++){
                int pos=queue[k];
                for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++)ink[pos+dy*w+dx]=Color.WHITE;
            }
        }
        if(candidates==0)return null;
        return Bitmap.createBitmap(ink,w,h,Bitmap.Config.ARGB_8888);
    }

    private static int distance(int a,int b){
        return Math.max(Math.abs(Color.red(a)-Color.red(b)),
                Math.max(Math.abs(Color.green(a)-Color.green(b)),Math.abs(Color.blue(a)-Color.blue(b))));
    }

    private static int[] pixels(Bitmap source,int w,int h){
        Bitmap scaled=Bitmap.createScaledBitmap(source,w,h,true);
        int[] result=new int[w*h];
        scaled.getPixels(result,0,w,0,0,w,h);
        if(scaled!=source)scaled.recycle();
        return result;
    }
}
