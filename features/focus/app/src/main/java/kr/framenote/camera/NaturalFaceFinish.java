package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ColorSpace;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Looper;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceContour;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.face.FaceLandmark;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Local portrait finish in the actual still. Only measured landmarks and contours are eligible. */
final class NaturalFaceFinish {
    static final int AUTO=0,MASCULINE=1,FEMININE=2;
    // Exposure-relative targets from the original profile (75%) and the December portrait study (25%).
    // tools/refit_portrait_study.py reproduces the update from the release models and private study archive.
    private static final float REFERENCE_EYE_CONTRAST= .5298f, REFERENCE_LIP_CONTRAST= .1795f;
    private static final float REFERENCE_CHEEK_IMBALANCE= .1089f;
    private static final PointF[] NONE=new PointF[0];
    private static final FaceDetectorOptions GROUP=new FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
            .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL).setMinFaceSize(.035f).build();
    private static final FaceDetectorOptions DETAILS=new FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
            .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
            .setContourMode(FaceDetectorOptions.CONTOUR_MODE_ALL).setMinFaceSize(.16f).build();

    static final class Features {
        final RectF bounds;
        final PointF[] outline,leftEye,rightEye,nose,lips;
        final PointF leftCheek,rightCheek;
        final float yaw,pitch,roll;
        float downX,downY;

        Features(RectF bounds,PointF[] outline,PointF[] leftEye,PointF[] rightEye,PointF[] nose,PointF[] lips,
                 PointF leftCheek,PointF rightCheek,float yaw,float pitch,float roll){
            this.bounds=new RectF(bounds);
            RectF region=new RectF(bounds);
            float margin=.09f*Math.min(bounds.width(),bounds.height());
            region.inset(-margin,-margin);
            this.outline=points(outline,region);this.leftEye=points(leftEye,region);
            this.rightEye=points(rightEye,region);this.nose=points(nose,region);this.lips=points(lips,region);
            this.leftCheek=inside(leftCheek,region)?leftCheek:null;
            this.rightCheek=inside(rightCheek,region)?rightCheek:null;
            this.yaw=yaw;this.pitch=pitch;this.roll=roll;
            downX=(float)-Math.sin(Math.toRadians(roll));downY=(float)Math.cos(Math.toRadians(roll));
        }
        private static PointF[] points(PointF[] sequence,RectF region){
            return sequence!=null&&valid(sequence,region)?sequence:NONE;
        }
        boolean hasMeasurements(){
            return outline.length>0||leftEye.length>0||rightEye.length>0||nose.length>0||lips.length>0
                    ||leftCheek!=null||rightCheek!=null;
        }
        Features map(Matrix m){
            RectF box=new RectF(bounds);m.mapRect(box);
            Features f=new Features(box,mapped(outline,m),mapped(leftEye,m),mapped(rightEye,m),mapped(nose,m),
                    mapped(lips,m),mapPoint(leftCheek,m),mapPoint(rightCheek,m),yaw,pitch,roll);
            float[] axis={downX,downY};m.mapVectors(axis);
            float length=(float)Math.hypot(axis[0],axis[1]);
            if(length>0){f.downX=axis[0]/length;f.downY=axis[1]/length;}
            return f;
        }
    }
    private static PointF mapPoint(PointF p,Matrix m){
        if(p==null)return null;
        float[] xy={p.x,p.y};m.mapPoints(xy);return new PointF(xy[0],xy[1]);
    }
    private static PointF[] mapped(PointF[] pts,Matrix m){
        PointF[] out=new PointF[pts.length];
        for(int i=0;i<pts.length;i++)out[i]=mapPoint(pts[i],m);
        return out;
    }
    private static PointF[] landmark(Face f,int... ids){
        List<PointF> pts=new ArrayList<>(ids.length);
        for(int id:ids){FaceLandmark mark=f.getLandmark(id);if(mark!=null)pts.add(mark.getPosition());}
        return pts.toArray(NONE);
    }
    private static PointF first(PointF[] pts){return pts.length==0?null:pts[0];}
    private static PointF[] contour(Face f,int id,PointF[] fallback){
        FaceContour c=f.getContour(id);
        return c!=null&&!c.getPoints().isEmpty()?c.getPoints().toArray(NONE):fallback;
    }
    private static PointF[] join(PointF[] a,PointF[] b){
        PointF[] out=new PointF[a.length+b.length];System.arraycopy(a,0,out,0,a.length);
        System.arraycopy(b,0,out,a.length,b.length);return out;
    }
    private static PointF[] eye(Face face,int contour,int landmark){
        PointF[] measured=landmark(face,landmark);
        // A frontal contour can recover a weak landmark. In profile require a measured eye
        // on that side as well, so an occluded eye never receives a guessed contour finish.
        return measured.length==0&&Math.abs(face.getHeadEulerAngleY())>26?NONE:contour(face,contour,measured);
    }
    private static Features features(Face f){
        PointF[] nose=join(contour(f,FaceContour.NOSE_BRIDGE,NONE),contour(f,FaceContour.NOSE_BOTTOM,NONE));
        PointF[] lips=join(contour(f,FaceContour.UPPER_LIP_TOP,NONE),contour(f,FaceContour.LOWER_LIP_BOTTOM,NONE));
        return new Features(new RectF(f.getBoundingBox()),contour(f,FaceContour.FACE,NONE),
                eye(f,FaceContour.LEFT_EYE,FaceLandmark.LEFT_EYE),
                eye(f,FaceContour.RIGHT_EYE,FaceLandmark.RIGHT_EYE),
                nose.length==0?landmark(f,FaceLandmark.NOSE_BASE):nose,
                lips.length==0?landmark(f,FaceLandmark.MOUTH_LEFT,FaceLandmark.MOUTH_BOTTOM,FaceLandmark.MOUTH_RIGHT):lips,
                first(contour(f,FaceContour.LEFT_CHEEK,landmark(f,FaceLandmark.LEFT_CHEEK))),
                first(contour(f,FaceContour.RIGHT_CHEEK,landmark(f,FaceLandmark.RIGHT_CHEEK))),
                f.getHeadEulerAngleY(),f.getHeadEulerAngleX(),f.getHeadEulerAngleZ());
    }
    static final class Plan {
        final int width,height;
        final List<Features> faces;
        final int style;
        PairReplay pairReplay;
        // Small, duplicate or unconfirmed detections cannot authorize edits.
        // Retain the largest single scan as a veto, never sum overlapping crops.
        private int observed;
        void observeScan(int count){observed=Math.max(observed,count);}
        int people(){return Math.max(observed,faces.size());}
        Plan(int w,int h,List<Features> faces){this(w,h,faces,AUTO);}
        Plan(int w,int h,List<Features> faces,int style){width=w;height=h;this.faces=faces;this.style=style;}
        boolean hasFaces(){return !faces.isEmpty();}
        boolean applyInFrame(Bitmap image,Matrix composition){
            pairReplay=null;
            if(!hasFaces()||!image.isMutable()||width<=0||height<=0)return false;
            // Review coordinates already include the camera rotation and mirror.
            // Map landmarks and every exclusion box through exactly the same crop.
            Matrix back=new Matrix(composition);
            back.preScale(image.getWidth()/(float)width,image.getHeight()/(float)height);
            Matrix upright=new Matrix();
            return back.invert(upright)&&applyMapped(image,upright,back,null);
        }
        boolean applyTo(Bitmap image,int degrees,boolean mirrored){
            return applyTo(image,degrees,mirrored,null);
        }
        boolean applyTo(Bitmap image,int degrees,boolean mirrored,PointF origin){
            pairReplay=null;
            if(!hasFaces()||!image.isMutable())return false;
            int w=image.getWidth(),h=image.getHeight();
            Matrix upright=new Matrix();upright.setRotate(degrees);
            RectF extent=new RectF(0,0,w,h);upright.mapRect(extent);upright.postTranslate(-extent.left,-extent.top);
            if(mirrored)upright.postScale(-1,1,extent.width()*.5f,extent.height()*.5f);
            upright.postScale(width/extent.width(),height/extent.height());
            Matrix back=new Matrix();
            return upright.invert(back)&&applyMapped(image,upright,back,origin);
        }
        private boolean applyMapped(Bitmap image,Matrix upright,Matrix back,PointF origin){
            // Every measured face can use the inexpensive landmarks. Only the largest ones
            // incur another detector call for detailed contours and small/partially hidden features.
            FaceDetector details=null;
            try{
                try{if(Looper.myLooper()!=Looper.getMainLooper())details=FaceDetection.getClient(DETAILS);}catch(RuntimeException|LinkageError ignored){}
                FaceDetector detector=details;
                return applyMeasured(image,back,upright,detector==null?null:f->refine(image,f,upright,detector,faces),origin);
            }finally{if(details!=null)details.close();}
        }
        interface DetailScan {Features read(Features face)throws Exception;}
        boolean applyMeasured(Bitmap image,Matrix back,Matrix upright,DetailScan scan){
            return applyMeasured(image,back,upright,scan,null);
        }
        private boolean applyMeasured(Bitmap image,Matrix back,Matrix upright,DetailScan scan,PointF origin){
            pairReplay=null;
            // Each expanded crop can include a neighbor. Finish all measurements
            // before writing any pixels. Retain landmarks, not a full bitmap copy.
            Features[] details=new Features[scan==null?0:Math.min(8,faces.size())];
            for(int i=0;i<details.length;i++){
                try{details[i]=scan.read(faces.get(i));}
                catch(InterruptedException interrupted){Thread.currentThread().interrupt();return false;}
                catch(Exception|LinkageError unavailable){/* Fall back to the original landmarks. */}
            }
            boolean changed=false;
            PairReplay replay=faces.size()==2&&style==AUTO?new PairReplay(width,height):null;
            Matrix clip=back.rectStaysRect()?null:upright;
            RectF[] boxes=new RectF[faces.size()];
            for(int i=0;i<boxes.length;i++){
                boxes[i]=new RectF(faces.get(i).bounds);
                back.mapRect(boxes[i]);
            }
            for(int i=0;i<boxes.length;i++){
                Features original=faces.get(i);
                PortraitComplexion.Overlap overlap=replay!=null
                        ?PortraitComplexion.Overlap.forJpeg(boxes,i,origin,original.bounds,clip)
                        :PortraitComplexion.Overlap.between(boxes,i,original.bounds,clip);
                Features measured=i<details.length&&details[i]!=null?details[i]:original;
                int applied=paintFace(image,measured.map(back),style,overlap,1f,DETAIL|SKIN,null);
                changed|=applied!=0;
                if(replay!=null){
                    replay.faces[i]=measured;
                    replay.passes[i]=applied;
                }
            }
            if(changed)pairReplay=replay;
            return changed;
        }
    }

    interface CropScan {List<Features> read(Bitmap crop)throws Exception;}

    private static final int DETAIL=1,SKIN=2;
    private static int paintFace(Bitmap image,Features face,int style,PortraitComplexion.Overlap overlap,
                                 float amount,int allowed,Rect frame){
        int applied=0;
        if((allowed&DETAIL)!=0&&apply(image,face,style,overlap,amount,frame))applied|=DETAIL;
        if((allowed&SKIN)!=0&&style==AUTO&&Math.abs(face.yaw)<=55&&Math.abs(face.pitch)<=42
                &&(face.leftCheek!=null||face.rightCheek!=null)
                &&PortraitComplexion.apply(image,face.bounds,face.leftCheek,face.rightCheek,
                        face.downX,face.downY,amount,0,0,overlap))applied|=SKIN;
        return applied;
    }

    // The review always starts from the original, in display order. Never run
    // a second detector or let an inactive partner lose its exclusion box.
    static final class PairReplay {
        final int width,height;
        final Features[] faces=new Features[2];
        final int[] passes=new int[2];
        PairReplay(int w,int h){width=w;height=h;}

        // Only in the app-private review cache, never in the saved JPEG.
        void write(java.io.DataOutput out)throws java.io.IOException{
            out.writeInt(width);out.writeInt(height);
            for(int i=0;i<2;i++){
                Features f=faces[i];
                out.writeByte(passes[i]);
                out.writeFloat(f.bounds.left);out.writeFloat(f.bounds.top);
                out.writeFloat(f.bounds.right);out.writeFloat(f.bounds.bottom);
                if(passes[i]==0)continue; // Only the exclusion box is needed.
                out.writeFloat(f.yaw);out.writeFloat(f.pitch);out.writeFloat(f.roll);
                writePoint(out,f.leftCheek);writePoint(out,f.rightCheek);
                if((passes[i]&DETAIL)!=0){
                    for(PointF[] line:new PointF[][]{f.outline,f.leftEye,f.rightEye,f.nose,f.lips}){
                        out.writeByte(line.length);
                        for(PointF p:line){out.writeFloat(p.x);out.writeFloat(p.y);}
                    }
                }
            }
        }

        private static void writePoint(java.io.DataOutput out,PointF point)throws java.io.IOException{
            out.writeBoolean(point!=null);
            if(point!=null){out.writeFloat(point.x);out.writeFloat(point.y);}
        }

        private static float number(java.io.DataInput in)throws java.io.IOException{
            float value=in.readFloat();
            if(!Float.isFinite(value))throw new java.io.IOException("Invalid review coordinate");
            return value;
        }

        private static PointF point(java.io.DataInput in)throws java.io.IOException{
            return in.readBoolean()?new PointF(number(in),number(in)):null;
        }

        static PairReplay read(java.io.DataInput in)throws java.io.IOException{
            int w=in.readInt(),h=in.readInt();
            if(w<1||h<1||w>65535||h>65535)throw new java.io.IOException("Invalid review dimensions");
            PairReplay pair=new PairReplay(w,h);
            for(int i=0;i<2;i++){
                int bits=pair.passes[i]=in.readUnsignedByte();
                RectF b=new RectF(number(in),number(in),number(in),number(in));
                if(bits>3||b.isEmpty()||b.left< -w||b.top< -h||b.right>2*w||b.bottom>2*h)
                    throw new java.io.IOException("Invalid review face");
                float yaw=0,pitch=0,roll=0;
                PointF left=null,right=null;
                PointF[][] lines=new PointF[5][];
                if(bits!=0){
                    yaw=number(in);pitch=number(in);roll=number(in);
                    left=point(in);right=point(in);
                    if((bits&DETAIL)!=0)for(int j=0;j<lines.length;j++){
                        int n=in.readUnsignedByte();
                        if(n>96)throw new java.io.IOException("Invalid review contour");
                        lines[j]=new PointF[n];
                        for(int k=0;k<n;k++)lines[j][k]=new PointF(number(in),number(in));
                    }
                }
                Features face=new Features(b,lines[0],lines[1],lines[2],lines[3],lines[4],left,right,yaw,pitch,roll);
                // Detection may discard outliers, but replay must never silently change the masks.
                if(face.leftCheek!=left||face.rightCheek!=right
                        ||(bits&SKIN)!=0&&left==null&&right==null
                        ||(bits&DETAIL)!=0&&(!face.hasMeasurements()||face.outline.length!=lines[0].length
                        ||face.leftEye.length!=lines[1].length||face.rightEye.length!=lines[2].length
                        ||face.nose.length!=lines[3].length||face.lips.length!=lines[4].length))
                    throw new java.io.IOException("Invalid review measurements");
                pair.faces[i]=face;
            }
            if((pair.passes[0]|pair.passes[1])==0)throw new java.io.IOException("Empty review");
            return pair;
        }

        boolean hasSkin(){return ((passes[0]|passes[1])&SKIN)!=0;}
        boolean skinOnly(){return (passes[0]|passes[1])==SKIN;}

        boolean losesDetailAt(int w,int h,boolean subsampled){
            // Cheek samples and their local tone guides depend on the
            // original pixel grid even below the JPEG subsampling threshold.
            // needsSaveGrid already checked that the review is smaller.
            int applied=passes[0]|passes[1];
            if(hasSkin())return true;
            // Subsampling can erase eye texture. Overlap protection also
            // depends on native JPEG block boundaries at any reduction.
            if((applied&DETAIL)!=0&&(subsampled
                    ||RectF.intersects(faces[0].bounds,faces[1].bounds)))return true;
            for(int i=0;i<2;i++)if((passes[i]&DETAIL)!=0){
                RectF box=faces[i].bounds;
                if(box.width()*w/width<24||box.height()*h/height<24)return true;
            }
            return false;
        }

        // Both exclusion boxes stay active. When only outer padding is
        // shared, the partner is entirely outside this tile. Otherwise
        // accept only isolated landmarks that visibleChain drops on the
        // other tile, so no edits can be transferred twice.
        boolean independentFilters(Matrix scale,Rect[] patches){
            for(int i=0;i<2;i++){
                if(passes[i]==0)return false;
                Features f=faces[i].map(scale);
                RectF other=new RectF(patches[1-i]);
                RectF area=new RectF(f.bounds);
                float border=.09f*Math.min(area.width(),area.height())+2;
                area.inset(-border,-border);
                if(!RectF.intersects(area,other))continue;
                RectF support=detailSupport(i,f);
                if(support==null||RectF.intersects(support,other))return false;
            }
            return true;
        }

        private boolean sparse(int i,Features f){
            // Skin and jaw passes sample the entire face. Sparse landmarks
            // have compact support including the segments between points.
            return passes[i]==DETAIL&&f.leftCheek==null&&f.rightCheek==null
                    &&f.outline.length==0&&f.hasMeasurements();
        }

        RectF detailSupport(int i,Features f){
            if(!sparse(i,f))return null;
            RectF support=new RectF(Float.MAX_VALUE,Float.MAX_VALUE,-Float.MAX_VALUE,-Float.MAX_VALUE);
            for(PointF[] line:new PointF[][]{f.leftEye,f.rightEye,f.nose,f.lips})
                for(PointF p:line)support.union(p.x,p.y);
            // Cover the 0.132 maximum falloff, mask interpolation,
            // far taps, strip guard and review interpolation.
            float pad=.18f*Math.max(f.bounds.width(),f.bounds.height())+10;
            support.inset(-pad,-pad);
            return support;
        }

        void applyHalf(Bitmap image){
            applyHalf(image,null);
        }

        void applyHalf(Bitmap image,PointF origin){
            Matrix scale=new Matrix();
            scale.setScale(image.getWidth()/(float)width,image.getHeight()/(float)height);
            applyHalf(image,scale,origin,null);
        }

        void applyReview(Bitmap image,PointF origin,int fullWidth,int fullHeight){
            if(fullWidth<=image.getWidth()||fullHeight<=image.getHeight()
                    ||!RectF.intersects(faces[0].bounds,faces[1].bounds)){
                applyHalf(image,origin);
                return;
            }
            Matrix scale=new Matrix();
            scale.setScale(image.getWidth()/(float)width,image.getHeight()/(float)height);
            PointF nativeOrigin=new PointF(origin.x==0?0:fullWidth,origin.y==0?0:fullHeight);
            applyHalf(image,scale,nativeOrigin,null,fullWidth,fullHeight);
        }

        void applyHalf(Bitmap image,Matrix scale,PointF origin,Rect frame){
            applyHalf(image,scale,origin,frame,0,0);
        }

        private void applyHalf(Bitmap image,Matrix scale,PointF origin,Rect frame,int fullWidth,int fullHeight){
            Features[] mapped={faces[0].map(scale),faces[1].map(scale)};
            RectF[] boxes={mapped[0].bounds,mapped[1].bounds};
            for(int i=0;i<2;i++)if(passes[i]!=0){
                PortraitComplexion.Overlap overlap;
                if(fullWidth>0){
                    RectF partner=faces[1-i].bounds;
                    float x=fullWidth/(float)width,y=fullHeight/(float)height;
                    RectF nativeBox=new RectF(partner.left*x,partner.top*y,partner.right*x,partner.bottom*y);
                    overlap=PortraitComplexion.Overlap.forReducedPair(boxes,i,origin,nativeBox,
                            image.getWidth()/(float)fullWidth,image.getHeight()/(float)fullHeight);
                }else overlap=PortraitComplexion.Overlap.forJpeg(boxes,i,origin);
                paintFace(image,mapped[i],AUTO,overlap,.5f,passes[i],frame);
            }
        }
    }
    static Plan detect(Bitmap image){return detect(image,AUTO);}
    static Plan detect(Bitmap image,int style){return detect(image,style,false);}
    static Plan detect(Bitmap image,int style,boolean portraitExpected){
        return detect(image,style,portraitExpected,0);
    }
    static Plan detect(Bitmap image,int style,boolean portraitExpected,int previewPeople){
        int w=image.getWidth(),h=image.getHeight();
        List<Features> faces=new ArrayList<>();
        Plan plan=new Plan(w,h,faces,style);
        if(Math.min(w,h)<32||Looper.myLooper()==Looper.getMainLooper())return plan;
        float scale=Math.min(1,1280f/Math.max(w,h));
        Bitmap small=scale==1?image:Bitmap.createScaledBitmap(image,Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)),true);
        try(FaceDetector search=FaceDetection.getClient(GROUP)){
            List<Face> found=Tasks.await(search.process(InputImage.fromBitmap(small,0)));
            Matrix restore=new Matrix();restore.setScale(w/(float)small.getWidth(),h/(float)small.getHeight());
            plan.observeScan(found.size());
            addFaces(faces,found,restore);
            if(found.isEmpty()||(previewPeople==2&&found.size()==1&&faces.size()==1)){
                retryDim(small,faces,previewPeople,lifted->{
                    List<Features> result=new ArrayList<>();
                    List<Face> retry=Tasks.await(search.process(InputImage.fromBitmap(lifted,0)));
                    plan.observeScan(retry.size());
                    if(faces.isEmpty()||retry.size()==2)addFaces(result,retry,restore);
                    return result;
                });
            }
            if(faces.isEmpty()&&portraitExpected&&Math.min(small.getWidth(),small.getHeight())>=180){
                // A soft or distant person can disappear in a whole-frame detector resize.
                // Retry overlapping left/right windows only for a likely portrait.
                int fullW=small.getWidth(),fullH=small.getHeight();
                int cropW=Math.round(fullW*.68f),cropH=Math.round(fullH*.82f),y=(fullH-cropH)/2;
                for(int x:new int[]{0,fullW-cropW}){
                    Bitmap crop=Bitmap.createBitmap(small,x,y,cropW,cropH);
                    try{
                        Matrix back=new Matrix();back.setTranslate(x,y);back.postConcat(restore);
                        List<Face> window=Tasks.await(search.process(InputImage.fromBitmap(crop,0)));
                        plan.observeScan(window.size());
                        addFaces(faces,window,back);
                    }finally{crop.recycle();}
                }
            }
            Collections.sort(faces,(a,b)->Float.compare(b.bounds.width(),a.bounds.width()));
        }catch(InterruptedException e){Thread.currentThread().interrupt();}
        catch(Exception|LinkageError unavailable){/* The original remains usable without the local detector. */}
        finally{if(small!=image)small.recycle();}
        return plan;
    }
    private static void addFaces(List<Features> faces,List<Face> found,Matrix restore){
        for(Face f:found){
            if(f.getBoundingBox().width()<22||f.getBoundingBox().height()<24)continue;
            Features candidate=features(f).map(restore);
            boolean duplicate=false;
            for(Features prior:faces)if(overlap(prior.bounds,candidate.bounds)>.52f){duplicate=true;break;}
            if(!duplicate)faces.add(candidate);
        }
    }
    interface LiftedScan { List<Features> detect(Bitmap lifted)throws Exception; }

    // One extra pass only when a fresh pair lost a face, or the initial scan was empty.
    // Keep the original measurements. The lifted bitmap is never used to render the photo.
    static void retryDim(Bitmap small,List<Features> faces,int previewPeople,LiftedScan scan)throws Exception{
        if(!faces.isEmpty()&&(previewPeople!=2||faces.size()!=1))return;
        if(!dim(small))return;
        Bitmap lifted=null;
        try{
            lifted=Bitmap.createBitmap(small.getWidth(),small.getHeight(),Bitmap.Config.ARGB_8888);
            liftDetectionInput(small,lifted);
            List<Features> retry=scan.detect(lifted);
            if(faces.isEmpty()){faces.addAll(retry);return;}
            if(retry.size()!=2)return;
            RectF known=faces.get(0).bounds;
            Features a=retry.get(0),b=retry.get(1);
            Features match=overlap(known,a.bounds)>.52f?a:b;
            Features partner=match==a?b:a;
            RectF next=partner.bounds;
            if(overlap(known,match.bounds)>.52f&&Portrait.hasFillMarks(partner)
                    &&(next.right<Math.min(known.left,match.bounds.left)
                    ||next.left>Math.max(known.right,match.bounds.right)))faces.add(partner);
        }catch(OutOfMemoryError unavailable){
            // Preserve the first detection if the optional second pass cannot fit.
            if(faces.isEmpty())throw unavailable;
        }finally{if(lifted!=null)lifted.recycle();}
    }

    // The camera review is opaque sRGB. Apply the same channel transform
    // in short strips, without allocating a full-size intermediate pixel array.
    static void liftDetectionInput(Bitmap source,Bitmap target){
        if(source.getConfig()!=Bitmap.Config.ARGB_8888
                ||!ColorSpace.get(ColorSpace.Named.SRGB).equals(source.getColorSpace())
                ||source.getDensity()!=target.getDensity()||!liftOpaque(source,target)){
            target.eraseColor(0);
            Paint paint=new Paint();paint.setColorFilter(new ColorMatrixColorFilter(new ColorMatrix(
                    new float[]{1.20f,0,0,0,18,0,1.20f,0,0,18,0,0,1.20f,0,18,0,0,0,1,0})));
            new Canvas(target).drawBitmap(source,0,0,paint);
        }
    }
    private static boolean liftOpaque(Bitmap source,Bitmap target){
        int[] tone=new int[256];
        for(int i=0;i<256;i++)tone[i]=Math.min(255,18+(6*i+2)/5);
        int w=source.getWidth(),h=source.getHeight();
        int[] rows=new int[w*Math.min(h,16)];
        for(int y=0;y<h;y+=16){
            int count=Math.min(16,h-y);
            source.getPixels(rows,0,w,0,y,w,count);
            for(int i=0;i<count*w;i++){
                int v=rows[i];
                if((v>>>24)!=255)return false;
                rows[i]=0xff000000|tone[(v>>16)&255]<<16|tone[(v>>8)&255]<<8|tone[v&255];
            }
            target.setPixels(rows,0,w,0,y,w,count);
        }
        return true;
    }

    private static boolean dim(Bitmap small){
        int sum=0;
        for(int y=0;y<8;y++)for(int x=0;x<8;x++)sum+=luma(small.getPixel((2*x+1)*small.getWidth()/16,(2*y+1)*small.getHeight()/16));
        return sum>64*4&&sum<64*91;
    }
    private static float overlap(RectF a,RectF b){
        float area=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
        return area/Math.max(1,a.width()*a.height()+b.width()*b.height()-area);
    }
    static Features detailMatch(Features coarse,List<Features> group,List<Features> found){
        // A crop can contain a better view of the neighbor. Keep the coarse
        // measurements unless ownership is clear in both directions.
        Features best=null;
        for(Features local:found){
            float agree=overlap(local.bounds,coarse.bounds);
            if(!(agree>.41f))continue;
            boolean unique=true;
            for(Features other:group){
                if(other!=coarse&&overlap(local.bounds,other.bounds)+.10f>=agree){
                    unique=false;
                    break;
                }
            }
            if(!unique)continue;
            if(best!=null)return null;
            best=local;
        }
        return best;
    }

    // The gallery has normalized boxes but no pose or landmarks. Reuse the
    // shutter's local detector on two bounded crops before touching either face.
    static boolean galleryDetails(Bitmap image,RectF[] boxes,float amount,Photo.CaptureSubjects subjects,CropScan scan){
        if(boxes.length!=2||!(amount>0))return false;
        List<Features> group=new ArrayList<>(2);
        for(RectF b:boxes){
            if(!(Math.min(b.width(),b.height())>=24)||!b.intersects(0,0,image.getWidth(),image.getHeight()))return false;
            group.add(new Features(b,null,null,null,null,null,null,null,0,0,0));
        }
        Features[] measured=new Features[2];
        if(scan==null&&Looper.myLooper()==Looper.getMainLooper())return false;
        try(FaceDetector detector=scan==null?FaceDetection.getClient(DETAILS):null){
            Matrix upright=new Matrix();
            CropScan reader=scan==null?crop->readFeatures(detector,crop):scan;
            for(int i=0;i<2;i++){
                StudioEffects.check();
                List<Features> found=scanCrop(image,boxes[i],upright,reader);
                // A close-up may reveal a bystander the full-frame scan missed.
                // Keep this veto through the subsequent gallery body pass.
                for(Features local:found){
                    float x=local.bounds.centerX(),y=local.bounds.centerY();
                    if(!boxes[0].contains(x,y)&&!boxes[1].contains(x,y)){
                        subjects.observe(3);
                        return false;
                    }
                }
                Features best=detailMatch(group.get(i),group,found);
                if(best==null)continue;
                // Retain both original exclusion boxes, but never assume a frontal pose.
                measured[i]=new Features(boxes[i],best.outline,best.leftEye,best.rightEye,best.nose,best.lips,
                        best.leftCheek,best.rightCheek,best.yaw,best.pitch,best.roll);
            }
        }catch(InterruptedException interrupted){
            Thread.currentThread().interrupt();
            throw new java.util.concurrent.CancellationException();
        }catch(java.util.concurrent.CancellationException cancelled){
            throw cancelled;
        }catch(Exception|LinkageError|OutOfMemoryError unavailable){
            return false;
        }
        // A missing or ambiguous partner keeps the existing lighting-only path.
        PortraitComplexion.Overlap[] exclusions=new PortraitComplexion.Overlap[2];
        for(int i=0;i<2;i++){
            Features f=measured[i];
            exclusions[i]=PortraitComplexion.Overlap.forJpeg(boxes,i);
            if(f==null||!usablePose(f)||!hasVisibleDetail(f,exclusions[i],image))return false;
        }
        StudioEffects.check();
        boolean changed=false;
        for(int i=0;i<2;i++)changed|=apply(image,measured[i],AUTO,exclusions[i],amount,null);
        return changed;
    }

    // A point in crop padding or inside the partner's box cannot authorize
    // a two-person finish. Check both people before writing to either one.
    private static boolean hasVisibleDetail(Features face,PortraitComplexion.Overlap overlap,Bitmap image){
        RectF area=new RectF(face.bounds);
        if(!area.intersect(0,0,image.getWidth(),image.getHeight()))return false;
        if(visiblePoint(face.leftCheek,area,overlap)||visiblePoint(face.rightCheek,area,overlap))return true;
        for(PointF[] line:new PointF[][]{face.leftEye,face.rightEye,face.nose,face.lips,face.outline}){
            if(line==face.outline&&line.length<12)continue;
            int count=0;
            for(PointF p:line)if(visiblePoint(p,area,overlap)&&++count==Math.min(2,line.length))return true;
        }
        return false;
    }

    private static boolean visiblePoint(PointF p,RectF area,PortraitComplexion.Overlap overlap){
        return inside(p,area)&&(overlap==null||overlap.weight(p.x,p.y)>0);
    }

    private static Features refine(Bitmap image,Features coarse,Matrix upright,FaceDetector details,List<Features> group)throws Exception{
        List<Features> mapped=scanCrop(image,coarse.bounds,upright,crop->readFeatures(details,crop));
        Features best=detailMatch(coarse,group,mapped);
        if(best==null)return coarse;
        return new Features(coarse.bounds,best.outline,
                better(best.leftEye,coarse.leftEye),better(best.rightEye,coarse.rightEye),
                better(best.nose,coarse.nose),better(best.lips,coarse.lips),
                best.leftCheek!=null?best.leftCheek:coarse.leftCheek,best.rightCheek!=null?best.rightCheek:coarse.rightCheek,
                coarse.yaw,coarse.pitch,coarse.roll);
    }
    private static List<Features> scanCrop(Bitmap image,RectF bounds,Matrix upright,CropScan reader)throws Exception{
        RectF region=new RectF(bounds);region.inset(-region.width()*.24f,-region.height()*.20f);
        float scale=440f/Math.max(region.width(),region.height());int w=Math.max(1,Math.round(region.width()*scale)),h=Math.max(1,Math.round(region.height()*scale));
        Matrix crop=new Matrix(upright);crop.postTranslate(-region.left,-region.top);crop.postScale(scale,scale);
        Bitmap view=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            Canvas canvas=new Canvas(view);canvas.concat(crop);
            canvas.drawBitmap(image,null,new RectF(0,0,image.getWidth(),image.getHeight()),new Paint(Paint.FILTER_BITMAP_FLAG));
            List<Features> found=reader.read(view);
            Matrix toScene=new Matrix();toScene.setScale(1/scale,1/scale);toScene.postTranslate(region.left,region.top);
            List<Features> mapped=new ArrayList<>(found.size());
            for(Features f:found)mapped.add(f.map(toScene));
            return mapped;
        }finally{view.recycle();}
    }
    private static PointF[] better(PointF[] detailed,PointF[] coarse){return detailed.length>=coarse.length?detailed:coarse;}

    private static List<Features> readFeatures(FaceDetector detector,Bitmap crop)throws Exception{
        List<Face> found=Tasks.await(detector.process(InputImage.fromBitmap(crop,0)));
        List<Features> result=new ArrayList<>(found.size());
        for(Face face:found)result.add(features(face));
        return result;
    }

    private static int luma(int c){return (54*((c>>16)&255)+183*((c>>8)&255)+19*(c&255)+128)>>8;}
    private static float clamp(float v,float lo,float hi){return Math.max(lo,Math.min(hi,v));}
    private static float fade(float a,float b,float x){
        float t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);
    }
    private static boolean inside(PointF p,RectF box){return p!=null&&Float.isFinite(p.x)&&Float.isFinite(p.y)&&box.contains(p.x,p.y);}
    private static boolean valid(PointF[] chain,RectF region){
        if(chain.length==0||chain.length>96)return false;
        for(PointF p:chain)if(!inside(p,region))return false;
        return true;
    }
    // Features already validated each chain against the expanded face box.
    // Keep its original segments: dropping vertices would bridge the cut.
    private static PointF[] visibleChain(PointF[] chain,RectF area){
        int visible=0;
        for(PointF p:chain)if(inside(p,area)&&++visible==Math.min(2,chain.length))return chain;
        return NONE;
    }
    private static float distance(float x,float y,PointF[] chain,boolean closed){
        float best=Float.POSITIVE_INFINITY;
        int n=chain.length;
        for(int i=0;i<n;i++){
            PointF a=chain[i],b=chain[i==n-1?(closed?0:i):i+1];
            float dx=b.x-a.x,dy=b.y-a.y;
            float t=clamp(((x-a.x)*dx+(y-a.y)*dy)/Math.max(.0001f,dx*dx+dy*dy),0,1);
            float q=x-a.x-t*dx,r=y-a.y-t*dy;best=Math.min(best,q*q+r*r);
        }
        return (float)Math.sqrt(best);
    }
    private static boolean inPolygon(float x,float y,PointF[] polygon){
        boolean in=false;int j=polygon.length-1;
        for(int i=0;i<polygon.length;i++){
            PointF p=polygon[i],q=polygon[j];
            if((p.y>y)!=(q.y>y)&&x<(q.x-p.x)*(y-p.y)/(q.y-p.y)+p.x)in=!in;
            j=i;
        }
        return in;
    }
    // Every segment lies within the extrema of its endpoints. Even the
    // widest single eye fades to zero at .080 * 1.65 of the face size.
    static RectF featureBounds(PointF[] path,float size){
        if(path.length==0)return null;
        PointF first=path[0];
        RectF box=new RectF(first.x,first.y,first.x,first.y);
        for(PointF p:path)box.union(p.x,p.y);
        float margin=.132f*size+1;
        box.inset(-margin,-margin);
        return box;
    }

    private static float feature(float x,float y,PointF[] path,boolean closed,float size,RectF box){
        if(box==null||!box.contains(x,y))return 0;
        float width=path.length==1?.060f:.045f;
        // A single eye landmark lacks a contour. Aim for a three-pixel radius
        // on small faces without exceeding 8% of the face width.
        if(path.length==1&&closed)width=clamp(3f/size,.060f,.080f);
        float d=distance(x,y,path,closed&&path.length>=5)/size;
        return (1-fade(width*.25f,width*1.65f,d))*(path.length<3?.67f:1);
    }
    private static float cheek(float x,float y,PointF cheek,float size){
        if(cheek==null)return 0;
        float dx=(x-cheek.x)/size,dy=(y-cheek.y)/size;
        return 1-fade(.045f,.185f,(float)Math.hypot(dx,dy));
    }
    private static boolean usablePose(Features face){
        return Math.abs(face.yaw)<=68&&Math.abs(face.pitch)<=53&&Float.isFinite(face.roll);
    }

    static boolean apply(Bitmap image,Features face){return apply(image,face,AUTO);}
    static boolean apply(Bitmap image,Features face,int style){return apply(image,face,style,null,1f,null);}
    private static boolean apply(Bitmap image,Features face,int style,PortraitComplexion.Overlap overlap,float amount,Rect frame){
        if(image==null||face==null||!image.isMutable()||image.getConfig()!=Bitmap.Config.ARGB_8888)return false;
        RectF b=face.bounds;
        if(!Float.isFinite(b.left)||!Float.isFinite(b.top)||!Float.isFinite(b.right)||!Float.isFinite(b.bottom)
                ||!usablePose(face))return false;
        float size=Math.min(b.width(),b.height());
        if(size<24)return false;
        RectF area=new RectF(b);area.inset(-size*.09f,-size*.09f);
        // A tile can be smaller than the face. Build the mask on the same
        // grid as the save pass, clipping the pixel loop only after sampling.
        if(frame!=null){
            if(!area.intersect(frame.left,frame.top,frame.right,frame.bottom))return false;
        }else if(!area.intersect(0,0,image.getWidth(),image.getHeight()))return false;
        // The polygon still excludes hair and background even if a vertex
        // falls outside the frame. Only the output area is clipped.
        PointF[] outline=face.outline.length>=12?face.outline:NONE;
        RectF visible=frame==null?area:new RectF(area);
        if(frame!=null&&!visible.intersect(0,0,image.getWidth(),image.getHeight()))return false;
        PointF[] le=visibleChain(face.leftEye,visible),re=visibleChain(face.rightEye,visible);
        PointF[] nose=visibleChain(face.nose,visible),lips=visibleChain(face.lips,visible);
        PointF lc=inside(face.leftCheek,area)?face.leftCheek:null,rc=inside(face.rightCheek,area)?face.rightCheek:null;
        if(overlap!=null){
            if(lc!=null&&overlap.weight(lc.x,lc.y)==0)lc=null;
            if(rc!=null&&overlap.weight(rc.x,rc.y)==0)rc=null;
        }
        if(inside(lc,area)&&inside(rc,area)&&PointF.length(lc.x-rc.x,lc.y-rc.y)<size*.15f){lc=null;rc=null;}
        if(le.length+re.length+nose.length+lips.length==0&&lc==null&&rc==null&&outline.length==0)return false;
        int left=(int)Math.floor(area.left),top=(int)Math.floor(area.top),right=(int)Math.ceil(area.right),bottom=(int)Math.ceil(area.bottom);
        int w=right-left,h=bottom-top;
        float confidence=(1-.65f*fade(26,68,Math.abs(face.yaw)))*(1-.55f*fade(23,53,Math.abs(face.pitch)));
        float gridScale=Math.min(1,112f/Math.max(w,h));
        int gw=Math.max(2,Math.round(w*gridScale)),gh=Math.max(2,Math.round(h*gridScale));
        // Style is a selected finish. Automatic texture and contrast are measured on this face alone.
        float texture=style==MASCULINE||style==FEMININE?.5f:sourceTexture(image,size,lc,rc);
        float skinGain=style==MASCULINE?.105f:style==FEMININE?.245f:.214f-.09f*texture;
        float eyeGain=style==MASCULINE?.226f:style==FEMININE?.312f:.285f-.065f*texture;
        float noseGain=style==MASCULINE?.273f:style==FEMININE?.146f:.223f-.05f*texture;
        float lipGain=style==MASCULINE?.161f:style==FEMININE?.284f:.245f-.045f*texture;
        float jawGain=style==MASCULINE?.265f:style==FEMININE?.136f:.218f-.055f*texture;
        int radius=nearRadius(size);
        int refA=swatch(image,lc,radius),refB=swatch(image,rc,radius);
        float meanCheek=refA==0?luma(refB):refB==0?luma(refA):(luma(refA)+luma(refB))*.5f;
        float leftGain=eyeGain*referenceDetail(image,le,meanCheek,REFERENCE_EYE_CONTRAST);
        float rightGain=eyeGain*referenceDetail(image,re,meanCheek,REFERENCE_EYE_CONTRAST);
        lipGain*=referenceDetail(image,lips,meanCheek,REFERENCE_LIP_CONTRAST);

        // Soften unusually uneven side-light only on measured cheek tissue. Preserve lighting direction.
        float cheekDifference=luma(refA)-luma(refB);
        float imbalance=Math.abs(cheekDifference)/(meanCheek+24f);
        float shadowLift=refA!=0&&refB!=0?2f*fade(REFERENCE_CHEEK_IMBALANCE,.38f,imbalance):0;
        PointF shadowCheek=cheekDifference<0?lc:rc;
        float[] lifts=shadowLift>.05f?new float[gw*gh]:null;
        RectF leftBox=featureBounds(le,size),rightBox=featureBounds(re,size);
        RectF noseBox=featureBounds(nose,size),lipBox=featureBounds(lips,size);
        float[] masks=new float[gw*gh];boolean any=false;
        for(int j=0;j<gh;j++)for(int i=0;i<gw;i++){
            float x=left+i*w/(float)(gw-1),y=top+j*h/(float)(gh-1);
            if(!b.contains(x,y)||outline.length>0&&!inPolygon(x,y,outline))continue;
            float strength=Math.max(Math.max(leftGain*feature(x,y,le,true,size,leftBox),rightGain*feature(x,y,re,true,size,rightBox)),
                    Math.max(noseGain*feature(x,y,nose,false,size,noseBox),lipGain*feature(x,y,lips,false,size,lipBox)));
            if(outline.length>0){
                float depth=distance(x,y,outline,true)/size;
                float below=((x-b.centerX())*face.downX+(y-b.centerY())*face.downY)/size;
                // Inner jaw contrast follows the measured chin contour and tapers out before the silhouette.
                float jaw=fade(.04f,.23f,below)*fade(.008f,.038f,depth)*(1-fade(.052f,.115f,depth));
                strength=Math.max(strength,jawGain*jaw);
                strength*=fade(.004f,.024f,depth);
            }
            float skin=skinGain*Math.max(cheek(x,y,lc,size),cheek(x,y,rc,size));
            float value=(strength>=skin*.65f?strength:-skin)*confidence;
            masks[j*gw+i]=value;any|=Math.abs(value)>.015f;
            if(lifts!=null)lifts[j*gw+i]=shadowLift*cheek(x,y,shadowCheek,size)*confidence;
        }
        if(!any)return false;
        return finishPixels(image,b,left,top,w,h,size,masks,lifts,gw,gh,refA,refB,style==AUTO?2:3,overlap,amount);
    }
    private static float referenceDetail(Bitmap image,PointF[] contour,float cheekLuma,float target){
        if(contour.length<3||cheekLuma<16||cheekLuma>236)return 1;
        float cx=0,cy=0;
        int[] values=new int[contour.length+1];
        for(int i=0;i<contour.length;i++){
            PointF p=contour[i];
            // A clipped contour has no reliable full-eye or lip contrast.
            if(p.x<0||p.y<0||p.x>=image.getWidth()||p.y>=image.getHeight())return 1;
            cx+=p.x;cy+=p.y;
            values[i]=pointLuma(image,p.x,p.y);
        }
        values[contour.length]=pointLuma(image,cx/contour.length,cy/contour.length);
        java.util.Arrays.sort(values);
        float measured=(cheekLuma-values[values.length/4])/(cheekLuma+24f);
        return 1.06f+.29f*clamp((target-measured)/target,-1f,1f);
    }
    private static int pointLuma(Bitmap image,float x,float y){
        return luma(image.getPixel(Math.max(0,Math.min(image.getWidth()-1,Math.round(x))),
                Math.max(0,Math.min(image.getHeight()-1,Math.round(y)))));
    }
    private static int nearRadius(float size){return Math.max(1,Math.min(6,Math.round(size*.005f)));}
    private static int farRadius(float size,int near){return Math.max(near+2,Math.min(20,Math.round(size*.019f)));}
    private static int textureStep(float size){return Math.max(1,Math.round(size*.018f));}

    // Keep every skin pixel and the detail filter's complete input footprint.
    // The mask grid can extend farther without reading those pixels.
    static RectF faceSupport(Features face){
        RectF area=new RectF(face.bounds);
        float size=Math.min(area.width(),area.height());
        int near=nearRadius(size);
        int border=farRadius(size,near)+PortraitFinishGuard.HALO+2;
        area.inset(-border,-border);
        int radius=2*textureStep(size)+near+2;
        for(PointF p:new PointF[]{face.leftCheek,face.rightCheek})if(p!=null)
            area.union(p.x-radius,p.y-radius,p.x+radius,p.y+radius);
        // A partly clipped contour must still sample the same reference.
        for(PointF[] path:new PointF[][]{face.leftEye,face.rightEye,face.nose,face.lips})
            for(PointF p:path)area.union(p.x-3,p.y-3,p.x+3,p.y+3);
        return area;
    }

    private static float sourceTexture(Bitmap image,float size,PointF left,PointF right){
        int step=textureStep(size),near=nearRadius(size);
        float residual=0,contrast=0;int n=0;
        for(PointF p:new PointF[]{left,right})if(p!=null){
            int midX=Math.round(p.x),midY=Math.round(p.y);
            for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
                int x=midX+i*step,y=midY+j*step;
                if(x<near||y<near||x+near>=image.getWidth()||y+near>=image.getHeight())continue;
                int center=luma(image.getPixel(x,y)),a=luma(image.getPixel(x-near,y)),b=luma(image.getPixel(x+near,y));
                int c=luma(image.getPixel(x,y-near)),d=luma(image.getPixel(x,y+near));
                residual+=Math.min(22,Math.abs(center-(a+b+c+d)*.25f));
                contrast+=Math.min(45,Math.max(Math.abs(a-b),Math.abs(c-d)));n++;
            }
        }
        return n==0?.5f:.67f*fade(1.3f,11,residual/n)+.33f*fade(4,26,contrast/n);
    }
    private static int swatch(Bitmap image,PointF p,int radius){
        if(p==null)return 0;
        int x=Math.round(p.x),y=Math.round(p.y),r=0,g=0,b=0;
        for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
            int c=image.getPixel(Math.max(0,Math.min(image.getWidth()-1,x+dx*radius)),Math.max(0,Math.min(image.getHeight()-1,y+dy*radius)));
            r+=c>>16&255;g+=c>>8&255;b+=c&255;
        }
        return 0xff000000|(r/9<<16)|(g/9<<8)|b/9;
    }
    private static int chromaDistance(int rgb,int reference){
        if(reference==0)return 255;
        int dg=(rgb>>8&255)-(reference>>8&255);
        int dr=(rgb>>16&255)-(reference>>16&255)-dg,db=(rgb&255)-(reference&255)-dg;
        return Math.max(Math.abs(dr),Math.abs(db));
    }
    private static boolean finishPixels(Bitmap image,RectF bounds,int left,int top,int w,int h,float size,float[] mask,float[] lifts,int gw,int gh,int refA,int refB,int detailLimit,PortraitComplexion.Overlap overlap,float amount){
        int near=nearRadius(size),far=farRadius(size,near);
        int maskWidth=w,maskHeight=h,dx=Math.max(0,-left),dy=Math.max(0,-top);
        left+=dx;top+=dy;
        w=Math.min(w-dx,image.getWidth()-left);
        h=Math.min(h-dy,image.getHeight()-top);
        if(w<2*far+1||h<2*far+1)return false;
        // A small eye can span only a few pixels. Keep the central sample
        // instead of averaging it away before the strength slider is applied.
        float centerWeight=1-fade(32,64,size);
        final int strip=32, halo=PortraitFinishGuard.HALO;
        int[] src=new int[w*(strip+2*(far+halo))],dst=new int[w*strip],previous=new int[w*(far+halo)];
        byte[] shifts=new byte[w*(strip+2*halo)],limited=new byte[w*(strip+2*(halo-1))];
        boolean changed=false;
        for(int y=far;y<h-far;y+=strip){
            int rows=Math.min(strip,h-far-y);
            // Three overlapping rows keep the constraint at each strip boundary identical to the interior.
            int above=Math.min(halo,y-far), below=Math.min(halo,h-far-y-rows);
            int center=far+above;
            image.getPixels(src,0,w,left,top+y-center,w,rows+2*far+above+below);
            if(above!=0)System.arraycopy(previous,0,src,0,(far+above)*w);
            if(below!=0)System.arraycopy(src,(rows-halo+above)*w,previous,0,(far+halo)*w);
            System.arraycopy(src,center*w,dst,0,rows*w);
            java.util.Arrays.fill(shifts,(byte)0);
            boolean proposed=false;
            for(int j=-above;j<rows+below;j++){
                // Use the same pixel centers as the face and overlap tests.
                float fy=(dy+y+j+.5f)*(gh-1f)/maskHeight;int iy=(int)fy;fy-=iy;
                int y0=iy*gw,y1=(iy+1)*gw;
                if(top+y+j+.5f<bounds.top||top+y+j+.5f>=bounds.bottom)continue;
                for(int x=Math.max(far,(int)Math.ceil(bounds.left-left-.5f));x<w-far&&left+x+.5f<bounds.right;x++){
                    float fx=(dx+x+.5f)*(gw-1f)/maskWidth;int ix=(int)fx;fx-=ix;
                    float a=mask[y0+ix]+fx*(mask[y0+ix+1]-mask[y0+ix]);
                    float b=mask[y1+ix]+fx*(mask[y1+ix+1]-mask[y1+ix]);
                    float strength=a+fy*(b-a);
                    float lift=0;
                    if(lifts!=null){
                        float upper=lifts[y0+ix]+fx*(lifts[y0+ix+1]-lifts[y0+ix]);
                        float lower=lifts[y1+ix]+fx*(lifts[y1+ix+1]-lifts[y1+ix]);
                        lift=upper+fy*(lower-upper);
                    }
                    if(overlap!=null){
                        float weight=overlap.weight(left+x+.5f,top+y+j+.5f);
                        strength*=weight;
                        lift*=weight;
                    }
                    if(Math.abs(strength)<.018f&&lift<.5f)continue;
                    int k=(j+center)*w+x,c=src[k],lum=luma(c);
                    if(lum<13||lum>242)continue;
                    int n1=luma(src[k-near]),n2=luma(src[k+near]),n3=luma(src[k-near*w]),n4=luma(src[k+near*w]);
                    int f1=luma(src[k-far]),f2=luma(src[k+far]),f3=luma(src[k-far*w]),f4=luma(src[k+far*w]);
                    float inner=(2*lum+n1+n2+n3+n4)/6f,outer=(f1+f2+f3+f4)*.25f;
                    float microDetail=lum-(n1+n2+n3+n4)*.25f;
                    float texture=Math.abs(microDetail);
                    float tonal=fade(13,51,lum)*(1-fade(202,242,lum));
                    float protect=(1-fade(5,24,texture))*(1-fade(36,90,Math.abs(outer-inner)));
                    if(strength<0||lift>0){
                        int color=Math.min(chromaDistance(c,refA),chromaDistance(c,refB));
                        float skin=(1-fade(11,36,color))*(1-fade(15,28,Math.abs(inner-outer)));
                        if(strength<0)strength*=skin;
                        lift*=skin;
                    }
                    float local=(inner-outer)*strength;
                    if(strength>0)local+=(lum-inner)*strength*centerWeight;
                    if(strength<0){
                        // Bound the softer cheek texture to mid-amplitude detail; retain pores,
                        // hard freckles and strong edges such as eyeglasses and facial hair.
                        float moderate=fade(1,3,texture)*(1-fade(9,18,texture));
                        float edge=Math.max(Math.abs(n1-n2),Math.abs(n3-n4));
                        local+=1.25f*strength*microDetail*moderate*(1-fade(12,32,edge));
                    }
                    int shift=Math.round(amount*clamp((local+lift)*protect*tonal,-detailLimit,detailLimit));
                    if(shift==0)continue;
                    int red=c>>16&255,green=c>>8&255,blue=c&255;
                    shift=Math.max(-Math.min(red,Math.min(green,blue)),Math.min(shift,255-Math.max(red,Math.max(green,blue))));
                    if(shift!=0){shifts[(j+halo)*w+x]=(byte)shift;proposed=true;}
                }
            }
            if(proposed && PortraitFinishGuard.apply(src,center*w,shifts,limited,w,rows,dst)){
                image.setPixels(dst,0,w,left,top+y,w,rows);changed=true;
            }
        }
        return changed;
    }
}
