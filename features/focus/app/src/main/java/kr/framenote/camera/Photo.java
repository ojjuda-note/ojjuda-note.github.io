package kr.framenote.camera;

import android.content.*;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;

final class Photo {
    static final String[] LOOKS={"자동 톤","자연광","따뜻한 필름","차분한 톤"};
    static String lookName(int style){
        CameraFilter filter=CameraFilter.fromKey(style);
        return filter==null?LOOKS[style]:filter.title;
    }
    static int toneKey(int style,Guide.Light l,int scene,boolean selfieFace){
        if(CameraFilter.fromKey(style)!=null)return style;
        if(style==0&&l!=null&&l.fireworkSky)return 32;
        if(style==0&&(scene==Holiday.MODE||l!=null&&l.holiday))return Holiday.TONE;
        if(style==0&&Food.mode(scene)&&l!=null&&l.foodTone>=Food.TONE_BASE)return l.foodTone;
        if(style==0&&l!=null&&l.subjectFrame!=null)return l.subjectFrame.style.toneKey();
        float mean=l==null?0:l.mean;
        if(style==0&&scene==14)return 32;
        int selected=style==0?4:style;
        int lift=selfieFace&&style==0&&l!=null&&l.face>0&&l.faceBlown<.12f?
                Math.round(Guide.clamp((.48f-l.face)*10,0,3)):0;
        return (selected*2+((mean>0&&mean<.31&&scene!=14)?1:0))*4+lift;
    }
    static ColorMatrixColorFilter color(int key){
        CameraFilter chosen=CameraFilter.fromKey(key);
        if(chosen!=null)return chosen.color();
        if(key==Holiday.TONE)return Holiday.tone();
        if(key>=Food.TONE_BASE)return Food.color(key);
        if(key>=SubjectStyle.TONE_BASE&&key<SubjectStyle.TONE_BASE+SubjectStyle.STYLES.length)
            return SubjectStyle.STYLES[key-SubjectStyle.TONE_BASE].color();
        int shadowLift=(key%4)*2;key/=4;int selected=key/2;
        if(selected==4){
            float lift=shadowLift+((key&1)!=0?1.5f:0);
            float slope=1-lift/255f;
            return new ColorMatrixColorFilter(new float[]{slope,0,0,0,lift,0,slope,0,0,lift,0,0,slope,0,lift,0,0,0,1,0});
        }
        float saturation=selected==2?.92f:selected==3?.89f:1.035f;
        float contrast=selected==2?1.055f:selected==3?.965f:1.015f;
        if((key&1)!=0)contrast-=.065f;
        float lift=(1-contrast)*115+(selected==2?3:0);
        float r=selected==2?1.042f:selected==3?.985f:1;
        float b=selected==2?.95f:selected==3?1.035f:1;
        ColorMatrix m=new ColorMatrix();m.setSaturation(saturation);
        m.postConcat(new ColorMatrix(new float[]{contrast*r,0,0,0,lift,0,contrast,0,0,lift,0,0,contrast*b,0,lift,0,0,0,1,0}));
        if(shadowLift>0){
            float slope=1-shadowLift/255f;
            m.postConcat(new ColorMatrix(new float[]{slope,0,0,0,shadowLift,0,slope,0,0,shadowLift,0,0,slope,0,shadowLift,0,0,0,1,0}));
        }
        return new ColorMatrixColorFilter(m);
    }
    static class Saved{
        final Uri uri;final Bitmap thumb,review,originalReview;final String shutterText;
        final boolean proportions;
        Saved(Uri u,Bitmap b,Bitmap review,String shutterText){this(u,b,review,shutterText,false);}
        Saved(Uri u,Bitmap b,Bitmap review,String shutterText,boolean proportions){
            this(u,b,review,shutterText,proportions,null);
        }
        Saved(Uri u,Bitmap b,Bitmap review,String shutterText,boolean proportions,Bitmap originalReview){
            uri=u;thumb=b;this.review=review;this.shutterText=shutterText;
            this.proportions=proportions;this.originalReview=originalReview;
        }
    }
    static String shutterText(double seconds){
        if(!(seconds>0)||!Double.isFinite(seconds))return null;
        if(seconds<=.5)return "1/"+Math.round(1/seconds)+"초";
        return String.format(Locale.KOREA,"%.1f초",seconds);
    }
    static String captureSettings(double seconds,double aperture,int iso){
        List<String> actual=new ArrayList<>(3);
        String time=shutterText(seconds);
        if(time!=null)actual.add(time);
        if(Double.isFinite(aperture)&&aperture>0)actual.add(String.format(Locale.KOREA,"f/%.1f",aperture));
        if(iso>0)actual.add("ISO "+iso);
        return actual.isEmpty()?null:String.join(" · ",actual);
    }
    /** Read only the JPEG header before publishing. Keep the camera's compressed pixels and HDR data. */
    static final class CameraJpeg {
        final byte[] bytes;
        final BitmapFactory.Options bounds = new BitmapFactory.Options();
        final JpegSource source;
        final int orientation, degrees, direction, iso;
        final boolean reflect, rewrite;
        final String shutter;
        private byte[] orientedBytes;
        private boolean attemptedOrientation;
        private Uri galleryUri;
        private String captureId;
        long takenAt;
        boolean deferred;
        private PendingPhotoRecipe recipe;
        void retainOriginal(Context context,Uri published,MainActivity.Shot shot)throws IOException{
            if(published!=null){galleryUri=published;return;}
            byte[] oriented=displayBytes();
            if(recipe==null)recipe=new PendingPhotoRecipe(context,shot);
            galleryUri=Uri.fromFile(PendingPhotos.begin(context,captureId,takenAt,oriented==null?bytes:oriented,recipe));
            deferred=true;
        }
        void resumeDeferred(PendingPhotoRecipe recipe,File original,String id,long time){
            this.recipe=recipe;
            galleryUri=Uri.fromFile(original);captureId=id;takenAt=time;deferred=true;
        }
        String fallback;

        CameraJpeg(byte[] bytes,int rotation,boolean mirror) throws IOException {
            this.bytes=bytes;
            bounds.inJustDecodeBounds=true;
            BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
            if(bounds.outWidth<1||bounds.outHeight<1)throw new IOException("JPEG header");
            source=new JpegSource(bytes);
            int tag=ExifInterface.ORIENTATION_UNDEFINED;
            String settings=null;
            int sensitivity=0;
            try{
                ExifInterface ex=new ExifInterface(new ByteArrayInputStream(bytes));
                tag=ex.getAttributeInt(ExifInterface.TAG_ORIENTATION,0);
                sensitivity=ex.getAttributeInt(ExifInterface.TAG_ISO_SPEED_RATINGS,0);
                settings=captureSettings(ex.getAttributeDouble(ExifInterface.TAG_EXPOSURE_TIME,0),
                        ex.getAttributeDouble(ExifInterface.TAG_F_NUMBER,0),
                        sensitivity);
            }catch(IOException ignored){}
            orientation=tag;iso=sensitivity;
            shutter=settings;
            boolean fallback=tag==0 && bounds.outWidth>bounds.outHeight && (rotation==90||rotation==270);
            degrees=fallback?rotation:rotationDegrees(tag);
            reflect=mirror^isReflected(tag);
            rewrite=mirror||fallback;
            direction=degrees==90?(reflect?5:6):degrees==270?(reflect?7:8):degrees==180?(reflect?4:3):(reflect?2:1);
        }

        byte[] displayBytes() {
            if(!rewrite)return bytes;
            if(!attemptedOrientation){
                attemptedOrientation=true;
                try{orientedBytes=source.oriented(direction);}
                catch(OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Keeping camera orientation",e);}
            }
            return orientedBytes;
        }

        Uri publishOriginal(Context context,String captureId,MainActivity.Shot shot) throws Exception {
            // Persist only development settings. Once MediaStore commits, the JPEG itself is recoverable there.
            try{
                byte[] data=displayBytes();
                recipe=new PendingPhotoRecipe(context,shot);
                recipe.expectOriginal(data==null?bytes:data);
                PendingPhotos.track(context,captureId,takenAt,recipe);
            }catch(IOException|RuntimeException|OutOfMemoryError unavailable){
                android.util.Log.w("OjjudaFocus","Recovery settings unavailable; continuing capture",unavailable);
            }
            return publishOriginal(context,captureId);
        }

        Uri publishOriginal(Context context,String captureId) throws Exception {
            this.captureId=captureId;
            if(galleryUri==null){
                byte[] data=displayBytes();
                galleryUri=publishCaptureVariant(context,null,data==null?bytes:data,captureId,"original");
            }
            return galleryUri;
        }
        Uri publishCorrected(Context context,Bitmap pixels,byte[] encoded)throws Exception{
            if(captureId==null)return publish(context,pixels,encoded,"_보정");
            if(!deferred){
                try{return publishCaptureVariant(context,pixels,encoded,captureId,"보정");}
                catch(Exception unavailable){
                    if(takenAt<=0)throw unavailable;
                    PendingPhotos.startCorrection(captureId,takenAt);
                    deferred=true;
                }
            }
            Uri pending=Uri.fromFile(PendingPhotos.keepCorrected(context,captureId,takenAt,pixels,encoded));
            deferred=true;
            return pending;
        }
        Saved commitDraft(Context context,EditDraft draft,Saved rendered)throws Exception{
            if(!deferred){
                try{return draft.commitCapture(context,rendered);}
                catch(Exception unavailable){
                    if(takenAt<=0)throw unavailable;
                    PendingPhotos.startCorrection(captureId,takenAt);
                    deferred=true;
                }
            }
            File ready=PendingPhotos.keep(context,captureId,takenAt,".corrected",file->{
                if(draft.deferredFilter()==null){
                    java.nio.file.Files.copy(draft.finished.toPath(),file.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                }else{
                    EditSession session=new EditSession(draft);
                    session.export(file,null,new PhotoEdit.Look("camera","촬영 보정",EditSession.FRAME,PhotoEdit.CAMERA));
                }
            });
            deferred=true;
            return new Saved(Uri.fromFile(ready),rendered.thumb,rendered.review,rendered.shutterText,rendered.proportions,rendered.originalReview);
        }
    }

    static Saved save(Context context,byte[] jpeg,int rotation,int style,Guide.Light light,int id,Vision.Mask v,boolean blur,boolean selfieFace,boolean mirror,Portrait[] fills) throws Exception{
        return save(context,jpeg,rotation,style,light,id,v,blur,selfieFace,mirror,fills,null);
    }
    static Saved save(Context context,byte[] jpeg,int rotation,int style,Guide.Light light,int id,Vision.Mask v,boolean blur,boolean selfieFace,boolean mirror,Portrait[] fills,Vision stillVision) throws Exception{
        return save(context,jpeg,rotation,style,light,id,v,blur,selfieFace,mirror,fills,stillVision,null);
    }
    static Saved save(Context context,byte[] jpeg,int rotation,int style,Guide.Light light,int id,Vision.Mask v,boolean blur,boolean selfieFace,boolean mirror,Portrait[] fills,Vision stillVision,ReferenceLook reference)throws Exception{
        return save(context,jpeg,rotation,style,light,id,v,blur,selfieFace,mirror,fills,stillVision,reference,null);
    }
    static Saved save(Context context,byte[] jpeg,int rotation,int style,Guide.Light light,int id,Vision.Mask v,
                      boolean blur,boolean selfieFace,boolean mirror,Portrait[] fills,Vision stillVision,
                      ReferenceLook reference,SceneFilter sceneFilter)throws Exception{
        return save(context,jpeg,rotation,style,light,id,v,blur,selfieFace,mirror,fills,stillVision,reference,sceneFilter,null);
    }
    static Saved save(Context context,byte[] jpeg,int rotation,int style,Guide.Light light,int id,Vision.Mask v,
                      boolean blur,boolean selfieFace,boolean mirror,Portrait[] fills,Vision stillVision,
                      ReferenceLook reference,SceneFilter sceneFilter,EditDraft draft)throws Exception{
        return finishCapture(context,new CameraJpeg(jpeg,rotation,mirror),style,light,id,v,blur,selfieFace,fills,stillVision,reference,sceneFilter,draft);
    }
    static Saved finishCapture(Context context,CameraJpeg capture,int style,Guide.Light light,int id,Vision.Mask v,
                               boolean blur,boolean selfieFace,Portrait[] fills,Vision stillVision,
                               ReferenceLook reference,SceneFilter sceneFilter,EditDraft draft)throws Exception{
        return finishCapture(context,capture,style,light,id,v,blur,selfieFace,fills,stillVision,reference,sceneFilter,draft,
                PersonalRetouch.snapshot(CommunityLearning.preferences(context)),0);
    }
    static Saved finishCapture(Context context,CameraJpeg capture,int style,Guide.Light light,int id,Vision.Mask v,
                               boolean blur,boolean selfieFace,Portrait[] fills,Vision stillVision,
                               ReferenceLook reference,SceneFilter sceneFilter,EditDraft draft,PersonalRetouch personalRetouch,int previewPeople)throws Exception{
        Guide.Light framingLight=light;
        CameraFilter chosen=CameraFilter.fromKey(style);
        if(chosen!=null){
            // A shot keeps its chosen effect even if a reference or a scene preset changes during saving.
            reference=null;light=null;id=-1;blur=false;fills=null;stillVision=null;
        }
        byte[] jpeg=capture.bytes;
        BitmapFactory.Options bounds=capture.bounds;
        int width=bounds.outWidth,height=bounds.outHeight,deg=capture.degrees;
        boolean reflect=capture.reflect;
        String shutter=capture.shutter;
        int previewSample=1;
        while(Math.max(width,height)/(previewSample*2)>=REVIEW_EDGE)previewSample*=2;
        Bitmap small=decode(jpeg,previewSample,false);
        JpegSource source=capture.source;
        boolean linkedPixels=source.auxiliaryImage || (android.os.Build.VERSION.SDK_INT>=34&&small.hasGainmap());
        boolean protectSource=linkedPixels
                || (bounds.outColorSpace!=null&&bounds.outColorSpace.isWideGamut()) || editSampleSize(width,height)>1;
        float noise=style==0&&!protectSource?ShadowChroma.measureCapture(capture,previewSample==1?small:null):0;
        Bitmap original;
        try{original=reviewBitmap(small,deg,reflect,width,height);}finally{small.recycle();}
        boolean orient=capture.rewrite;
        int originalDirection=capture.direction;
        int[] samples=ReferenceLook.sample(original);
        if(style==0&&Food.mode(id)){
            light=new Guide.Light();
            light.foodTone=Food.sample(samples,64,64,id,true).tone;
        }
        int key=toneKey(style,light,id,selfieFace);
        boolean neutral=key>=32&&key<40;
        boolean fireworkSky=light!=null&&light.fireworkSky;
        ColorMatrixColorFilter filter=neutral?null:color(key);
        if(reference!=null){
            filter=referenceFilter(style,key,reference,ReferenceLook.Stats.measure(samples,64,64),
                    reference.kind==ReferenceLook.PORTRAIT||reference.kind==ReferenceLook.FULL||selfieFace
                            ||fills!=null&&fills.length>0||id>=0&&id<=GroupSelfie.MODE);
        }
        NaturalFaceFinish.Plan detected=null;
        boolean naturalFace=capture.recipe!=null?capture.recipe.naturalFace:CommunityLearning.preferences(context).getBoolean("naturalFace",true);
        if(chosen!=CameraFilter.ORIGINAL&&naturalFace){
            try{
                int finishStyle=capture.recipe!=null?capture.recipe.faceStyle:CommunityLearning.preferences(context).getInt("faceFinishStyle",NaturalFaceFinish.AUTO);
                boolean portraitExpected=selfieFace||fills!=null&&fills.length>0||id>=0&&id<=GroupSelfie.MODE;
                detected=NaturalFaceFinish.detect(original,finishStyle,portraitExpected,previewPeople);
            }catch(RuntimeException|OutOfMemoryError unavailable){android.util.Log.w("OjjudaFocus","Still face analysis unavailable",unavailable);}
        }
        // Keep count evidence even if no face is large enough for local retouching.
        NaturalFaceFinish.Plan facePlan=detected!=null&&detected.hasFaces()?detected:null;
        // The stock camera can return a JPEG without a metered preview.
        if(style==0 && reference==null && sceneFilter==null && light==null && facePlan!=null
                && id!=14 && id!=Holiday.MODE && !Food.mode(id))
            sceneFilter=SceneFilter.fromPortrait(PortraitTone.measure(samples,64,64));
        boolean sceneApplied=style==0&&reference==null&&sceneFilter!=null;
        boolean scenery=!selfieFace && facePlan==null && (fills==null||fills.length==0)
                && (id<0||id>GroupSelfie.MODE) && !Food.mode(id) && !fireworkSky && sceneFilter!=SceneFilter.NIGHT
                && (light==null||light.venue==null && !light.almostBlack());
        AutoToneCurve curve=style==0 && reference==null && id!=14 && key!=Holiday.TONE
                ?new AutoToneCurve(samples,neutral&&!fireworkSky,sceneApplied?sceneFilter.portrait:null,scenery):null;
        if(sceneApplied)filter=sceneFilter.color();
        if(style==0 && reference==null && !fireworkSky && id!=14 && key!=Holiday.TONE && sceneFilter!=SceneFilter.NIGHT)
            filter=SceneMeter.measure(samples,64,64).forScene(light,id).apply(filter);
        boolean tone=sceneApplied||style!=0?changesSample(samples,filter,curve):visibleTone(samples,filter,curve);
        if(!tone){filter=null;curve=null;}
        boolean keepFraming=chosen==CameraFilter.ORIGINAL || framingLight!=null&&framingLight.keepReferenceHorizon(reference);
        SubjectStyle.Frame geometry=keepFraming?null:composition(original,framingLight);
        CaptureSubjects subjects=captureSubjects(Selfie.groupPose(id),previewPeople,detected,fills);
        boolean rotated=deg==90||deg==270;
        geometry=safeFraming(geometry,facePlan,subjects,rotated?height:width,rotated?width:height);
        if(style==0&&id!=14&&naturalFace)
            fills=captureFills(facePlan,original,fills,subjects);
        float[] gains=null;
        boolean faceLift=false;
        if(style==0&&fills!=null&&fills.length>0){
            gains=new float[fills.length];
            for(int i=0;i<fills.length;i++){
                float measured=fills[i].measureGain(original,naturalFace&&id!=14);
                // Less than a few 8-bit levels at the face center fades to zero at its edge.
                if(measured>=.055f){gains[i]=measured;faceLift=true;}
            }
        }
        ApprovedDetailModel learned=null;
        if(!subjects.multiple()){
            int[] learnedValues=null;
            if(style==0&&!Food.mode(id))learnedValues=capture.recipe!=null?capture.recipe.learned(samples):
                    ApprovedDetailModel.cached(CommunityLearning.preferences(context),System.currentTimeMillis(),samples);
            if(style==0 && naturalFace && id!=14 && !Food.mode(id) && sceneFilter!=SceneFilter.NIGHT)
                learnedValues=PortraitLightBalance.apply(original,facePlan,samples,learnedValues);
            learnedValues=PersonalRetouch.forScene(learnedValues,personalRetouch,style,id,samples);
            learned=ApprovedDetailModel.forPhoto(learnedValues,facePlan,original,stillVision);
        }
        // A colour-only edit can keep the camera's EXIF and JPEG dimensions in its original coordinates.
        boolean nativeNoise=noise>0&&geometry==null&&!(blur&&v!=null)
                &&(stillVision==null||v==null||Food.mode(id));
        if((protectSource&&(style==0||chosen!=null||facePlan!=null))||nativeNoise){
            NativePhoto.Edited edited=null;
            // Spatial edits change the base/gain-map alignment; keep these paired pixels at
            // their original coordinates and size. Reserve headroom for the camera while saving.
            long pixels=(long)width*height;
            Runtime runtime=Runtime.getRuntime();
            long available=runtime.maxMemory()-runtime.totalMemory()+runtime.freeMemory();
            boolean measuredPortrait=naturalFace&&fills!=null&&fills.length>0;
            boolean fits=editSampleSize(width,height)==1 || (chosen!=null||facePlan!=null||measuredPortrait||learned!=null) && pixels<=50_000_000L
                    && available>pixels*6L+(long)jpeg.length*3+32L*1024*1024;
            Proportions pair=null;
            if(fits&&style==0&&stillVision!=null&&v!=null&&!Food.mode(id)&&geometry==null&&!blur){
                RectF[] boxes=nativePairSource(facePlan,subjects,bounds.outColorSpace,linkedPixels,
                        pixels,jpeg.length,available);
                if(boxes!=null)try{
                    Proportions candidate=stillVision.portraitProportionPlan(original,v,true,boxes,false,subjects);
                    if(candidate!=null&&candidate.isPair())pair=candidate;
                }catch(Exception|LinkageError|OutOfMemoryError unavailable){
                    android.util.Log.w("OjjudaFocus","Native pair detection unavailable",unavailable);
                }
            }
            if(fits&&(tone||faceLift||facePlan!=null||learned!=null||nativeNoise)){
                edited=editCapture(jpeg,source,bounds.outColorSpace,deg,reflect,filter,curve,fills,gains,
                        orient,originalDirection,facePlan,learned,noise,pair);
            }
            if(edited!=null){
                Bitmap thumb=thumbnail(edited.review);
                Saved result=new Saved(draft==null?capture.publishCorrected(context,null,edited.jpeg):draft.write(null,edited.jpeg,jpeg,orient,originalDirection),thumb,edited.review,shutter,edited.pairChange,original);
                if(draft!=null&&capture.galleryUri!=null)result=capture.commitDraft(context,draft,result);
                ReviewGeometry shape=edited.pairChange?new ReviewGeometry(null,pair,null):null;
                if(edited.faceChange){
                    shape=pairReview(facePlan,shape,subjects,bounds.outColorSpace,linkedPixels,learned,1);
                    if(shape==null)return remember(context,result,jpeg,originalDirection,orient,null,null,null,null,null,0);
                }
                return remember(context,result,jpeg,originalDirection,orient,filter,curve,fills,gains,
                        shape,edited.noiseChanged?noise:0);
            }
            if(protectSource&&(chosen==null||chosen==CameraFilter.ORIGINAL)){
                if(tone||faceLift)capture.fallback="원본 화질을 유지하려고 보정본을 저장하지 못했어요";
                return saveOriginal(context,draft,capture,original);
            }
        }
        boolean localEdits=noise>0||learned!=null||facePlan!=null||blur&&v!=null||faceLift||stillVision!=null&&v!=null&&!Food.mode(id);
        boolean mayKeep=!tone&&geometry==null;
        if(mayKeep&&!localEdits){
            return saveOriginal(context,draft,capture,original);
        }
        int initialSample=editSampleSize(width,height);
        for(int sample=initialSample;;sample*=2){
            try{
                if(sample>1 && draft!=null && chosen!=null && chosen!=CameraFilter.ORIGINAL)
                    draft.rememberFilter(chosen);
                return render(context,draft,capture,sample,id,v,blur,fills,gains,stillVision,
                        filter,curve,geometry,mayKeep,original,facePlan,learned,subjects,noise);
            }catch(OutOfMemoryError allocation){
                if(style==0){
                    capture.fallback="메모리가 부족해 원본만 저장했어요";
                    return saveOriginal(context,draft,capture,original);
                }
                if(Math.max(width,height)/sample<=1280)throw allocation;
                android.util.Log.w("OjjudaFocus","Retrying photo edit at smaller size");
            }
        }
    }

    private static boolean changesSample(int[] samples,ColorMatrixColorFilter filter,AutoToneCurve curve){
        if(filter==null&&(curve==null||!curve.changes))return false;
        float[] transform=filter==null?null:matrix(filter);
        for(int pixel:samples)if(tonePixel(pixel,transform,curve)!=pixel)return true;
        return false;
    }

    private static Saved remember(Context context,Saved result,byte[] jpeg,int direction,boolean rewrite,
                                  ColorMatrixColorFilter filter,AutoToneCurve curve,Portrait[] faces,float[] gains,ReviewGeometry geometry,float noise){
        if(result.originalReview!=null && EditDraft.from(context,result.uri)==null){
            try{ReviewEdits.remember(context,result.uri,jpeg,direction,rewrite,filter==null?null:matrix(filter),curve,faces,gains,geometry,noise);}
            catch(IOException|RuntimeException|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Comparison source unavailable",e);}
        }
        return result;
    }

    static Saved saveOriginal(Context context,EditDraft draft,CameraJpeg capture,Bitmap original)throws Exception{
        byte[] jpeg=capture.displayBytes();
        boolean raw=jpeg==null;
        if(raw)jpeg=capture.bytes;
        Uri uri=capture.galleryUri;
        if(draft!=null){Uri working=draft.write(null,jpeg,null,false,1);if(uri==null)uri=working;}
        else if(uri==null)uri=publish(context,null,jpeg,"");
        if(raw){
            // The gallery sees only the sensor EXIF when a rewrite fails. Undo the
            // additional selfie flip and/or missing-tag rotation on the small review.
            // A reflected quarter turn is its own inverse. Never decode the JPEG again.
            boolean flip=capture.reflect!=isReflected(capture.orientation);
            int extra=capture.degrees-rotationDegrees(capture.orientation);
            Bitmap stored=reviewBitmap(original,flip?extra:(360-extra)%360,flip);
            original.recycle();
            original=stored;
        }
        return new Saved(uri,thumbnail(original),original,capture.shutter,false);
    }

    // Compare the complete proposed automatic tone, including food, holiday and subject matrices.
    // Ignore changes of a few code values, unless a stronger adjustment covers a visible region.
    static boolean visibleTone(int[] pixels,ColorMatrixColorFilter profile,AutoToneCurve curve){
        if(profile==null&&(curve==null||!curve.changes))return false;
        float[] a=profile==null?null:matrix(profile);
        int moderate=0,strong=0;
        for(int before:pixels){
            int r=Color.red(before),g=Color.green(before),b=Color.blue(before);
            int after=tonePixel(before,a,curve);
            int diff=Math.max(Math.abs(Color.red(after)-r),Math.max(Math.abs(Color.green(after)-g),Math.abs(Color.blue(after)-b)));
            if(diff>=4)moderate++;
            if(diff>=9)strong++;
        }
        return moderate*100>=pixels.length*12||strong*100>=pixels.length*3;
    }

    private static float[] matrix(ColorMatrixColorFilter filter){
        ColorMatrix m=new ColorMatrix();filter.getColorMatrix(m);return m.getArray();
    }
    static int tonePixel(int rgb,float[] profile,AutoToneCurve curve){
        if(profile!=null){
            int r=Color.red(rgb),g=Color.green(rgb),b=Color.blue(rgb);
            rgb=Color.rgb(component(profile,0,r,g,b),component(profile,5,r,g,b),component(profile,10,r,g,b));
        }
        return curve!=null&&curve.changes?curve.apply(rgb):rgb;
    }
    private static int component(float[] m,int row,int r,int g,int b){
        return Math.min(255,Math.max(0,Math.round(m[row]*r+m[row+1]*g+m[row+2]*b+m[row+4])));
    }

    private static SubjectStyle.Frame composition(Bitmap original,Guide.Light light){
        if(light==null||light.fireworkSky||light.subjectFrame==null)return null;
        // Automatic horizon shifts only suit the thirds exemplar. Preserve, for example, a centred reflection.
        if(light.landscapeGuide>=0&&light.landscapeGuide!=LandscapeComposition.HORIZON)return null;
        SubjectStyle style=light.subjectFrame.style;
        if(style!=SubjectStyle.SEA&&style!=SubjectStyle.FIELD)return null;
        float ratio=Math.min(1f,120f/Math.max(original.getWidth(),original.getHeight()));
        int w=Math.max(1,Math.round(original.getWidth()*ratio)),h=Math.max(1,Math.round(original.getHeight()*ratio));
        Bitmap probe=Bitmap.createScaledBitmap(original,w,h,true);
        int[] pixels=new int[w*h];
        try{probe.getPixels(pixels,0,w,0,0,w,h);}finally{if(probe!=original)probe.recycle();}
        SubjectStyle.Frame frame=style.sample(pixels,w,h);
        float target=frame.horizon<.49f?1f/3:2f/3;
        return Float.isFinite(frame.horizon)&&(Math.abs(frame.horizon-target)>=.008f||Math.abs(frame.slopeDegrees)>=.35f)?frame:null;
    }

    static int editSampleSize(int width,int height){
        int sample=1;
        // Typical 4000x3000 and 4032x3024 JPEGs must keep every sensor pixel.
        while((long)width*height/sample/sample>20_000_000L)sample*=2;
        return sample;
    }

    private static Bitmap decode(byte[] data,int sample,boolean mutable)throws IOException{
        BitmapFactory.Options opt=new BitmapFactory.Options();
        opt.inSampleSize=sample;opt.inMutable=mutable;
        opt.inPreferredConfig=Bitmap.Config.ARGB_8888;
        opt.inPreferredColorSpace=ColorSpace.get(ColorSpace.Named.SRGB);
        Bitmap image=BitmapFactory.decodeByteArray(data,0,data.length,opt);
        if(image==null)throw new IOException("JPEG decode");
        return image;
    }

    static ColorMatrixColorFilter referenceFilter(int style,int key,ReferenceLook reference,ReferenceLook.Stats from,boolean portrait){
        return referenceFilter(style,key,reference.filter(from,portrait));
    }
    static ColorMatrixColorFilter referenceFilter(int style,int key,ColorMatrixColorFilter match){
        if(style==0)return match;
        ColorMatrixColorFilter chosen=color(key);
        if(match==null)return chosen;
        ColorMatrix combined=new ColorMatrix(),last=new ColorMatrix();
        chosen.getColorMatrix(combined);match.getColorMatrix(last);combined.postConcat(last);
        return new ColorMatrixColorFilter(combined);
    }

    static final int REVIEW_EDGE=1280;
    static Bitmap readReview(Context context,Uri saved)throws IOException{
        return readReview(context,saved,false);
    }
    static Bitmap readReview(Context context,Uri saved,boolean software)throws IOException{
        if("file".equals(saved.getScheme()))return PhotoEdit.read(new File(saved.getPath()),REVIEW_EDGE,null);
        ImageDecoder.Source source=ImageDecoder.createSource(context.getContentResolver(),saved);
        return ImageDecoder.decodeBitmap(source,(decoder,info,unused)->{
            if(software)decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            android.util.Size size=info.getSize();
            float scale=Math.min(1f,REVIEW_EDGE/(float)Math.max(size.getWidth(),size.getHeight()));
            decoder.setTargetSize(Math.max(1,Math.round(size.getWidth()*scale)),Math.max(1,Math.round(size.getHeight()*scale)));
        });
    }
    static Bitmap reviewBitmap(Bitmap image,int degrees,boolean reflect){
        return reviewBitmap(image,degrees,reflect,image.getWidth(),image.getHeight());
    }

    // A sampled JPEG rounds each axis separately. Use the header for the
    // destination grid shared by shutter, cache and export, and the decoded
    // dimensions only for reading the source pixels.
    static Bitmap reviewBitmap(Bitmap image,int degrees,boolean reflect,int rawWidth,int rawHeight){
        boolean swap=degrees==90||degrees==270;
        int w=swap?image.getHeight():image.getWidth(),h=swap?image.getWidth():image.getHeight();
        float ratio=Math.min(1f,REVIEW_EDGE/(float)Math.max(rawWidth,rawHeight));
        int cols=Math.max(1,Math.round((swap?rawHeight:rawWidth)*ratio));
        int rows=Math.max(1,Math.round((swap?rawWidth:rawHeight)*ratio));
        Bitmap result=Bitmap.createBitmap(cols,rows,Bitmap.Config.ARGB_8888);
        if(cols<=w&&rows<=h&&(cols<w||rows<h)&&!image.hasAlpha()&&image.getConfig()==Bitmap.Config.ARGB_8888
                &&ColorSpace.get(ColorSpace.Named.SRGB).equals(image.getColorSpace())
                &&(android.os.Build.VERSION.SDK_INT<34||!image.hasGainmap())){
            sampleReview(image,result,degrees,reflect,swap);
            return result;
        }
        Canvas canvas=new Canvas(result);
        canvas.scale(result.getWidth()/(float)w,result.getHeight()/(float)h);
        if(reflect)canvas.scale(-1,1,w*.5f,h*.5f);
        drawUpright(canvas,image,degrees,w,h,new Paint(Paint.FILTER_BITMAP_FLAG));
        return result;
    }

    // A rotated Canvas can round filter taps differently from an upright one.
    // Index in display order and round only once, even when axes are exchanged.
    static final class ReviewAxis {
        final int[] first,second,weight;
        ReviewAxis(int size,int count,boolean reverse){
            first=new int[count];second=new int[count];weight=new int[count];
            for(int i=0;i<count;i++){
                long fixed=((2L*i+1)*size*128+count/2)/count-128;
                int lo=(int)(fixed>>8),hi=Math.min(size-1,lo+1);
                first[i]=reverse?size-1-lo:lo;
                second[i]=reverse?size-1-hi:hi;
                weight[i]=(int)fixed&255;
            }
        }
    }

    private static long redBlue(int rgb){
        return ((long)(rgb&0xff0000)<<8)|(rgb&255);
    }

    static int reviewPixel(int a,int b,int c,int d,int u,int v){
        int tl=(256-u)*(256-v),tr=u*(256-v),bl=(256-u)*v,br=u*v;
        // Each sum fits in 24 bits. Keep red and blue in independent
        // lanes until the final rounding to avoid a second interpolation.
        long rb=redBlue(a)*tl+redBlue(b)*tr+redBlue(c)*bl+redBlue(d)*br+0x8000008000L;
        int green=(a&0xff00)*tl+(b&0xff00)*tr+(c&0xff00)*bl+(d&0xff00)*br;
        return 0xff000000|((int)(rb>>>24)&0xff0000)
                |(((green+0x800000)>>>16)&0xff00)|((int)(rb>>>16)&255);
    }

    private static void sampleReview(Bitmap image,Bitmap result,int degrees,boolean reflect,boolean swap){
        int width=image.getWidth(),height=image.getHeight();
        int cols=swap?result.getHeight():result.getWidth(),rows=swap?result.getWidth():result.getHeight();
        ReviewAxis x=new ReviewAxis(width,cols,swap?degrees==270:(degrees==180)^reflect);
        ReviewAxis y=new ReviewAxis(height,rows,swap?(degrees==90)^reflect:degrees==180);
        // Group transposed columns to avoid a strided bitmap write per pixel.
        int stride=swap?Math.min(16,rows):1;
        int[] top=new int[width],bottom=new int[width],line=new int[cols*stride];
        for(int j=0;j<rows;j++){
            if(j>0&&y.first[j]==y.second[j-1]){
                int[] reuse=top;top=bottom;bottom=reuse;
            }else image.getPixels(top,0,width,0,y.first[j],width,1);
            image.getPixels(bottom,0,width,0,y.second[j],width,1);
            int v=y.weight[j],offset=j%stride;
            for(int i=0;i<cols;i++){
                int l=x.first[i],r=x.second[i],u=x.weight[i];
                int a=top[l],b=top[r],c=bottom[l],d=bottom[r];
                line[offset+i*stride]=reviewPixel(a,b,c,d,u,v);
            }
            if(!swap)result.setPixels(line,0,cols,0,j,cols,1);
            else if(offset+1==stride||j+1==rows)result.setPixels(line,0,stride,j-offset,0,offset+1,cols);
        }
    }

    static final long GROUP_MEMORY_MS=2100;

    static final class PreviewGroup {
        final int people;
        final boolean stablePair;

        PreviewGroup(int visible,boolean stable,int recent,long age){
            people=age>=0&&age<GROUP_MEMORY_MS?Math.max(visible,recent):visible;
            stablePair=stable&&visible==2&&people==2;
        }
    }

    // DetailedRetouch has a single target. A missed face on a later pass must not
    // promote the first face of a group to that target, even if no warp was applied.
    static CaptureSubjects captureSubjects(boolean groupMode,int previewPeople,NaturalFaceFinish.Plan plan,Portrait[] fills){
        CaptureSubjects subjects=new CaptureSubjects(groupMode,plan==null?0:plan.people(),fills==null?0:fills.length);
        subjects.observe(previewPeople);
        return subjects;
    }

    static final class CaptureSubjects {
        private int count;

        CaptureSubjects(boolean groupMode,int faces,int fills){
            count=Math.max(groupMode?2:0,Math.max(faces,fills));
        }

        void observe(int faces){count=Math.max(count,faces);}
        boolean multiple(){return count>1;}
        boolean crowded(){return count>2;}
    }

    // Replay only an upright pair on the same source grid. A learned solo
    // finish or a crop needs its own transform and cannot reuse these points.
    static ReviewGeometry pairReview(NaturalFaceFinish.Plan plan,ReviewGeometry shape,CaptureSubjects subjects,
                                     ColorSpace space,boolean linked,ApprovedDetailModel learned,int sample){
        if(plan==null||plan.pairReplay==null||subjects.crowded()||learned!=null||sample!=1||linked
                ||!ColorSpace.get(ColorSpace.Named.SRGB).equals(space))return null;
        if(shape!=null&&(shape.framing!=null||shape.blurMask!=null||shape.body!=null&&!shape.body.isPair()))
            return null;
        return new ReviewGeometry(null,shape==null?null:shape.body,null,plan.pairReplay);
    }

    // Never trade sensor resolution or HDR registration for a body edit.
    // Reserve the base, an upright copy, the mesh patch and JPEG buffers.
    static RectF[] nativePairSource(NaturalFaceFinish.Plan plan,CaptureSubjects subjects,
                                    ColorSpace space,boolean linkedPixels,long pixels,int bytes,long available){
        if(plan==null||plan.faces.size()!=2||subjects.crowded()||linkedPixels
                ||!ColorSpace.get(ColorSpace.Named.SRGB).equals(space)
                ||available<=pixels*12L+bytes*3L+32L*1024*1024)return null;
        return PairPortrait.mapFaces(plan.faces.get(0).bounds,plan.faces.get(1).bounds,
                plan.width,plan.height,plan.width,plan.height,null);
    }

    // A failed warp or face pass may have already changed the working bitmap.
    // Decode the untouched JPEG once more without the optional pair warp.
    static NativePhoto.Edited editCapture(byte[] jpeg,JpegSource source,ColorSpace space,int degrees,boolean reflect,
                                           ColorMatrixColorFilter filter,AutoToneCurve curve,Portrait[] fills,float[] gains,
                                           boolean orient,int direction,NaturalFaceFinish.Plan facePlan,
                                           ApprovedDetailModel learned,float noise,Proportions pair){
        for(;;){
            try{
                return NativePhoto.edit(jpeg,source,space,degrees,reflect,filter==null?null:matrix(filter),
                        curve,fills,gains,orient,direction,null,facePlan,learned,noise,pair);
            }catch(RuntimeException|OutOfMemoryError failure){
                android.util.Log.w("OjjudaFocus","Native photo edit unavailable",failure);
                if(pair==null)return null;
                pair=null;
            }
        }
    }

    static SubjectStyle.Frame safeFraming(SubjectStyle.Frame frame,NaturalFaceFinish.Plan plan,
                                           CaptureSubjects subjects,int w,int h){
        if(frame==null||subjects.count==0)return frame;
        // Horizon correction is optional. A bright partner can be absent from
        // the fill list, so check every still box before cropping any pixels.
        if(plan==null||plan.faces.size()<subjects.count||plan.width<=0||plan.height<=0)return null;
        Matrix transform=frame.compositionMatrix(w,h);
        transform.preScale(w/(float)plan.width,h/(float)plan.height);
        RectF mapped=new RectF();
        for(NaturalFaceFinish.Features face:plan.faces){
            RectF b=face.bounds;
            if(!(b.left>=0&&b.top>=0&&b.right<=plan.width&&b.bottom<=plan.height
                    &&b.width()>0&&b.height()>0))return null;
            transform.mapRect(mapped,b);
            if(!(mapped.left>=1&&mapped.top>=1&&mapped.right<=w-1&&mapped.bottom<=h-1))return null;
        }
        return frame;
    }

    static boolean needsFaceRefresh(boolean reframed,Proportions applied,int faces){
        // A checked group crop is affine and a verified pair warp pins both
        // faces. Keep the known boundaries even if another scan could miss one.
        if(reframed&&faces<2)return true;
        return applied!=null&&(!applied.isPair()||faces!=2);
    }

    static Portrait[] captureFills(NaturalFaceFinish.Plan plan,Bitmap review,Portrait[] preview,CaptureSubjects subjects){
        // A group may have just one metered shadow. Missing faces remove
        // the boundaries needed to keep a fill away from the other person.
        if(subjects.multiple()&&(plan==null||plan.faces.size()<subjects.count))return new Portrait[0];
        if(plan==null||!plan.hasFaces())return preview;
        if(preview==null||preview.length==0)return Portrait.stillFills(plan,review);
        if(plan.faces.size()==1)return preview;
        Portrait[] measured=Portrait.stillFills(plan,review);
        // Holiday lighting describes the scene, not the order of the faces.
        if(preview[0].nightLights)for(int i=0;i<measured.length;i++){
            Portrait f=measured[i];
            measured[i]=new Portrait(f.x,f.y,f.radius,f.aspect,true);
        }
        return measured;
    }

    private static Bitmap thumbnail(Bitmap review){
        return Bitmap.createScaledBitmap(review,95,Math.max(1,Math.round(95f*review.getHeight()/review.getWidth())),true);
    }
    private static Saved render(Context context,EditDraft draft,CameraJpeg capture,int sample,int id,Vision.Mask mask,boolean blur,Portrait[] fills,float[] gains,
                                Vision stillVision,ColorMatrixColorFilter filter,AutoToneCurve curve,SubjectStyle.Frame geometry,
                                boolean keepEncoding,Bitmap original,NaturalFaceFinish.Plan facePlan,ApprovedDetailModel learned,CaptureSubjects subjects,float noise)throws Exception{
        byte[] jpeg=capture.bytes;
        int deg=capture.degrees,originalDirection=capture.direction;
        boolean reflect=capture.reflect,orient=capture.rewrite;
        String shutter=capture.shutter;
        boolean applyProfile=filter!=null;
        boolean inPlace=deg==0&&!reflect&&geometry==null&&!applyProfile;
        Bitmap raw=decode(jpeg,sample,inPlace||noise>0),out=null;
        try{
            boolean noiseChanged=sample==1&&ShadowChroma.apply(raw,noise);
            boolean swap=deg==90||deg==270;
            int w=swap?raw.getHeight():raw.getWidth(),h=swap?raw.getWidth():raw.getHeight();
            out=inPlace?raw:Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(out);
            Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
            if(applyProfile)paint.setColorFilter(filter);
            if(geometry!=null)geometry.compose(canvas,w,h);
            if(reflect)canvas.scale(-1,1,w*.5f,h*.5f);
            if(!inPlace)drawUpright(canvas,raw,deg,w,h,paint);
            boolean localChange=noiseChanged;
            byte[] reducedMask=null;
            if(blur&&mask!=null){
                Bitmap alpha=null;
                try{
                    alpha=mask.personAlpha(raw,deg);
                    if(alpha!=null){
                        if(PortraitBackground.draw(canvas,raw,deg,w,h,alpha,paint)){
                            localChange=true;reducedMask=ReviewGeometry.mask(alpha);
                        }
                    }
                }catch(Exception|LinkageError|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Background softening unavailable",e);}
                finally{if(alpha!=null)alpha.recycle();}
            }
            if(out!=raw){raw.recycle();raw=null;}
            if(curve!=null&&curve.changes)NativePhoto.applyTone(out,null,curve);
            if(gains!=null)for(int i=0;i<gains.length;i++)localChange|=fills[i].fillShadows(out,gains[i],geometry);
            boolean proportions=false;
            Proportions body=null;
            if(stillVision!=null&&mask!=null&&!Food.mode(id)&&!subjects.crowded()){
                try{
                    int knownFaces=facePlan==null?0:facePlan.faces.size();
                    RectF[] source=null;
                    if(knownFaces==2){
                        source=PairPortrait.mapFaces(facePlan.faces.get(0).bounds,facePlan.faces.get(1).bounds,
                                facePlan.width,facePlan.height,w,h,geometry==null?null:geometry.compositionMatrix(w,h));
                    }
                    // A clipped pair must not fall back to two unrelated detections in the new frame.
                    if(knownFaces<2||source!=null)body=stillVision.portraitProportionPlan(out,mask,
                            subjects.multiple(),source,geometry!=null,subjects);
                    proportions=body!=null&&body.apply(out);
                }catch(Exception|LinkageError|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Portrait proportions unavailable",e);}
            }
            boolean faceChange=false;
            if(facePlan!=null){
                boolean refresh=needsFaceRefresh(geometry!=null,proportions?body:null,facePlan.faces.size());
                if(refresh)facePlan=NaturalFaceFinish.detect(out,facePlan.style);
                faceChange=geometry!=null&&!refresh
                        ?facePlan.applyInFrame(out,geometry.compositionMatrix(w,h))
                        :facePlan.applyTo(out,0,false);
                localChange|=faceChange;
            }
            if(facePlan!=null)subjects.observe(facePlan.people());
            if(learned!=null&&!subjects.multiple()){
                try {
                    // Cropping or a previous warp changes which coordinates correspond to this person.
                    if(geometry!=null || proportions)
                        learned=ApprovedDetailModel.forPhoto(learned.values,facePlan,out,stillVision);
                    if(learned!=null){
                        Bitmap adjusted=DetailedRetouch.render(out,learned.target,learned.values);
                        if(adjusted!=out){
                            if(raw==out)raw=null;
                            out.recycle();out=adjusted;
                            faceChange=true;localChange=true;
                        }
                    }
                } catch(OutOfMemoryError unavailable){
                    android.util.Log.w("OjjudaFocus","Retaining finished photo without learned details",unavailable);
                }
            }
            if(keepEncoding&&!proportions&&!localChange){
                return saveOriginal(context,draft,capture,original);
            }
            // An HDR gain map from the source no longer describes the edited pixels.
            if(android.os.Build.VERSION.SDK_INT>=34&&out.hasGainmap())out.setGainmap(null);
            Bitmap review=reviewBitmap(out,0,false);
            Bitmap thumb=thumbnail(review);
            boolean visibleEdit=applyProfile||curve!=null&&curve.changes||geometry!=null||localChange||proportions;
            if(draft!=null && sample==1 && visibleEdit && !faceChange && !noiseChanged && geometry==null && reducedMask==null){
                try{new CaptureFinish(filter==null?null:matrix(filter),curve,fills,gains,proportions?body:null).store(draft);}
                catch(IOException e){android.util.Log.w("OjjudaFocus","Using rendered capture for edits",e);}
            }
            Saved saved=new Saved(draft==null?capture.publishCorrected(context,out,null):draft.write(out,null,jpeg,orient,originalDirection),thumb,review,shutter,proportions,visibleEdit?original:null);
            ReviewGeometry shape=geometry!=null||proportions||reducedMask!=null
                    ?new ReviewGeometry(geometry,proportions?body:null,reducedMask):null;
            if(draft!=null&&capture.galleryUri!=null)saved=capture.commitDraft(context,draft,saved);
            if(faceChange){
                shape=pairReview(facePlan,shape,subjects,capture.bounds.outColorSpace,capture.source.auxiliaryImage,learned,sample);
                if(shape==null)return remember(context,saved,jpeg,originalDirection,orient,null,null,null,null,null,0);
            }
            return remember(context,saved,jpeg,originalDirection,orient,filter,curve,fills,gains,shape,noiseChanged?noise:0);
        }finally{
            if(raw!=null&&raw!=out)raw.recycle();
            if(out!=null)out.recycle();
        }
    }

    static void drawUpright(Canvas canvas,Bitmap source,int degrees,int w,int h,Paint paint){
        int original=canvas.save();
        if(degrees==90)canvas.translate(w,0);else if(degrees==270)canvas.translate(0,h);else if(degrees==180)canvas.translate(w,h);
        canvas.rotate(degrees);
        canvas.drawBitmap(source,null,new Rect(0,0,source.getWidth(),source.getHeight()),paint);
        canvas.restoreToCount(original);
    }
    static Uri publish(Context context,Bitmap out,byte[] jpeg,String suffix)throws Exception{
        String time=new SimpleDateFormat("yyyyMMdd_HHmmss_SSS",Locale.US).format(new Date());
        return publishNamed(context,out,jpeg,context.getString(R.string.app_name)+"_"+time+suffix+".jpg");
    }
    // A redelivered camera result can follow process recreation. Reuse its published
    // row, or finish the pending row left by a process that died during the write.
    static Uri publishStockOriginal(Context context,File file,String id)throws Exception{
        return publishStoredOriginal(context,file,id,0);
    }
    static Uri publishStoredOriginal(Context context,File file,String id,long takenAt)throws Exception{
        return publishCaptureVariant(context,null,null,id,"original",file,takenAt);
    }
    static Uri publishStoredCorrection(Context context,File file,String id,long takenAt)throws Exception{
        return publishCaptureVariant(context,null,null,id,"보정",file,takenAt);
    }
    static Uri publishDetailCopy(Context context,Bitmap bitmap,String editId)throws Exception{
        return publishCaptureVariant(context,bitmap,null,editId,"상세보정");
    }
    private static Uri publishCaptureVariant(Context context,Bitmap out,byte[] jpeg,String id,String variant)throws Exception{
        return publishCaptureVariant(context,out,jpeg,id,variant,null,0);
    }
    private static synchronized Uri publishCaptureVariant(Context context,Bitmap out,byte[] jpeg,String id,String variant,File sourceFile,long takenAt)throws Exception{
        String name=EditDraft.galleryName(id,variant);
        Uri collection=MediaStore.Images.Media.EXTERNAL_CONTENT_URI,pending=null;
        try(android.database.Cursor rows=EditDraft.galleryRows(context,name)){
            if(rows.moveToFirst()){
                pending=ContentUris.withAppendedId(collection,rows.getLong(0));
                if(rows.getInt(1)==0)return pending;
            }
        }
        return publishNamed(context,out,jpeg,name,pending,sourceFile,takenAt);
    }

    private static Uri publishNamed(Context context,Bitmap out,byte[] jpeg,String name)throws Exception{
        return publishNamed(context,out,jpeg,name,null,null,0);
    }
    private static Uri publishNamed(Context context,Bitmap out,byte[] jpeg,String name,Uri pending,File sourceFile,long takenAt)throws Exception{
        ContentResolver resolver=context.getContentResolver();String album=context.getString(R.string.app_name);
        ContentValues cv=new ContentValues();
        cv.put(MediaStore.Images.Media.DISPLAY_NAME,name);cv.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
        cv.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/"+album+"/");cv.put(MediaStore.Images.Media.IS_PENDING,1);
        if(takenAt>0)cv.put(MediaStore.Images.Media.DATE_TAKEN,takenAt);
        Uri outUri=pending!=null?pending:resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,cv);if(outUri==null)throw new IOException("MediaStore");
        boolean published=false;
        try{
            try(OutputStream os=resolver.openOutputStream(outUri,"wt")){
                if(os==null)throw new IOException("Gallery stream");
                if(sourceFile!=null)java.nio.file.Files.copy(sourceFile.toPath(),os);
                else if(jpeg!=null)os.write(jpeg);
                else if(!out.compress(Bitmap.CompressFormat.JPEG,97,os))throw new IOException("JPEG save");
            }
            cv.clear();cv.put(MediaStore.Images.Media.IS_PENDING,0);
            if(takenAt>0)cv.put(MediaStore.Images.Media.DATE_TAKEN,takenAt);
            if(resolver.update(outUri,cv,null,null)!=1)throw new IOException("Gallery publish");
            published=true;
            return outUri;
        }finally{
            if(!published){
                try{resolver.delete(outUri,null,null);}
                catch(RuntimeException e){android.util.Log.w("OjjudaFocus","Pending photo cleanup failed",e);}
            }
        }
    }

    static int rotationDegrees(int orientation){
        return orientation==5||orientation==6?90:orientation==7||orientation==8?270:orientation==3||orientation==4?180:0;
    }
    static boolean isReflected(int orientation){
        return orientation==2||orientation==4||orientation==5||orientation==7;
    }
    private static InputStream openPhoto(Context context,Uri uri)throws IOException{
        InputStream stream=context.getContentResolver().openInputStream(uri);
        if(stream==null)throw new IOException("Missing photo");
        return stream;
    }

    // The user-requested SDR copy is stored separately; the capture keeps its HDR and EXIF.
    static Uri saveShadowCopy(Context context,Uri original)throws Exception{
        int orientation;
        try(InputStream input=openPhoto(context,original)){
            orientation=new ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION,1);
        }
        BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;
        try(InputStream input=openPhoto(context,original)){BitmapFactory.decodeStream(input,null,options);}
        if(options.outWidth<1||options.outHeight<1)throw new IOException("JPEG decode");
        options.inSampleSize=editSampleSize(options.outWidth,options.outHeight);
        options.inJustDecodeBounds=false;options.inMutable=true;
        options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        options.inPreferredColorSpace=ColorSpace.get(ColorSpace.Named.SRGB);
        Bitmap image;
        try(InputStream input=openPhoto(context,original)){image=BitmapFactory.decodeStream(input,null,options);}
        if(image==null)throw new IOException("JPEG decode");
        try{
            if(android.os.Build.VERSION.SDK_INT>=34&&image.hasGainmap())image.setGainmap(null);
            int deg=rotationDegrees(orientation);
            if(deg!=0||isReflected(orientation)){
                Matrix transform=new Matrix();transform.setRotate(deg);
                if(isReflected(orientation))transform.postScale(-1f,1f);
                Bitmap upright=Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),transform,false);
                if(upright!=image){image.recycle();image=upright;}
                if(!image.isMutable()){
                    Bitmap mutable=image.copy(Bitmap.Config.ARGB_8888,true);
                    image.recycle();image=mutable;
                }
            }
            int[] lut=new int[256];
            for(int i=0;i<256;i++){
                double shadow=Math.sin(Math.PI*Math.min(i,205)/205)*(1-i/255.0);
                lut[i]=Math.min(255,i+(int)Math.round(23*shadow));
            }
            int width=image.getWidth();int[] row=new int[width];
            for(int y=0;y<image.getHeight();y++){
                image.getPixels(row,0,width,0,y,width,1);
                for(int x=0;x<width;x++){
                    int c=row[x];row[x]=Color.rgb(lut[c>>16&255],lut[c>>8&255],lut[c&255]);
                }
                image.setPixels(row,0,width,0,y,width,1);
            }
            return publish(context,image,null,"_그림자보정");
        }finally{image.recycle();}
    }

}
