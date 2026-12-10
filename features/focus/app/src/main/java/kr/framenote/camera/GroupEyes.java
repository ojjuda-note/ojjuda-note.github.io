package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.CancellationSignal;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.*;
import java.util.List;

/** Score actual stored exposures on demand, independently of the shutter and JPEG queues. */
final class GroupEyes {
    static boolean confidentlyOpen(Float left,Float right,float yaw,float roll,int faceWidth){
        return faceWidth>=90 && Math.abs(yaw)<=18 && Math.abs(roll)<=23 && left!=null && right!=null
                && left>=.75f && right>=.75f;
    }
    static void assess(Context context,String batch,CancellationSignal stop){
        BurstAlbum db=BurstAlbum.get(context);
        List<Uri> pending=db.unrated(batch);
        if(pending.isEmpty()||stop.isCanceled())return;
        FaceDetectorOptions options=new FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
                .setMinFaceSize(.05f).build();
        try(FaceDetector model=FaceDetection.getClient(options)){
            for(Uri uri:pending){
                if(stop.isCanceled())return;
                Bitmap bmp=null;
                try{
                    ReviewEdits original=ReviewEdits.find(context,uri);
                    EditDraft draft=EditDraft.from(context,uri);
                    bmp=draft!=null?PhotoEdit.read(draft.source(),Photo.REVIEW_EDGE,null):
                            original!=null?original.preview():Photo.readReview(context,uri,true);
                    List<Face> faces=Tasks.await(model.process(InputImage.fromBitmap(bmp,0)));
                    int open=0;
                    for(Face face:faces)if(confidentlyOpen(face.getLeftEyeOpenProbability(),face.getRightEyeOpenProbability(),
                            face.getHeadEulerAngleY(),face.getHeadEulerAngleZ(),face.getBoundingBox().width()))open++;
                    db.rate(uri,faces.size(),open);
                }catch(InterruptedException e){Thread.currentThread().interrupt();return;}
                catch(Exception e){android.util.Log.w("OjjudaFocus","Cannot assess eyes for this frame",e);}
                finally{if(bmp!=null)bmp.recycle();}
            }
        }
    }
}
