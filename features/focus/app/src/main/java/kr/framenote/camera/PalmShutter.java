package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.vision.gesturerecognizer.GestureRecognizer;
import com.google.mediapipe.tasks.components.containers.Category;

/** Detector is confined to the vision executor. The latch lives on the UI thread. */
final class PalmShutter implements AutoCloseable {
    private GestureRecognizer recognizer;
    boolean failed;
    boolean open(Context context,Bitmap preview){
        if(failed)return false;
        try{
            if(recognizer==null)recognizer=GestureRecognizer.createFromFile(context,"gesture_recognizer.task");
            // MPImage takes ownership of its bitmap. The live analyzer reuses the source.
            try(MPImage image=new BitmapImageBuilder(preview.copy(Bitmap.Config.ARGB_8888,false)).build()){
                for(java.util.List<Category> hand:recognizer.recognize(image).gestures())
                    for(Category gesture:hand)
                        if("Open_Palm".equals(gesture.categoryName()) && gesture.score()>=.78f)return true;
            }
        }catch(RuntimeException|LinkageError e){failed=true;android.util.Log.w("OjjudaFocus","Palm detector unavailable",e);}
        return false;
    }
    public void close(){if(recognizer!=null){recognizer.close();recognizer=null;}}

    static final class Latch {
        private boolean latched;
        private long raised=-1,lowered=-1,last=-1;
        boolean update(boolean open,long time){
            if(last>=0 && (time<=last || time-last>1200)){raised=lowered=-1;}
            last=time;
            if(!open){
                raised=-1;
                if(lowered<0)lowered=time;
                if(time-lowered>=550)latched=false;
            }else{
                lowered=-1;
                if(raised<0)raised=time;
                if(!latched && time-raised>=380){latched=true;return true;}
            }
            return false;
        }
        void reset(){last=raised=lowered=-1;latched=false;}
    }
}
