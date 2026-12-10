package kr.framenote.camera;

import android.util.Size;
import java.util.ArrayList;
import java.util.List;

/** Ordered combinations of sizes actually advertised by this lens. */
final class CameraStreams {
    static final class Pair{
        final Size jpeg,preview;
        final boolean wide;
        Pair(Size jpeg,Size preview,boolean wide){this.jpeg=jpeg;this.preview=preview;this.wide=wide;}
        boolean matches(Pair other){return other!=null && jpeg.equals(other.jpeg)&&preview.equals(other.preview);}
    }
    final List<Pair> choices=new ArrayList<>();
    int index;
    private void add(Size photo,Size preview,boolean wide){
        if(photo==null||preview==null)return;
        Pair pair=new Pair(photo,preview,wide);
        for(Pair entry:choices)if(entry.matches(pair))return;
        choices.add(pair);
    }
    Pair current(){return choices.get(index);}
    boolean advance(){if(index+1>=choices.size())return false;index++;return true;}
    void prefer(Pair known){
        for(int i=1;i<choices.size();i++)if(choices.get(i).matches(known)){
            choices.add(0,choices.remove(i));return;
        }
    }

    static CameraStreams plan(Size[] regular,Size[] previews,Size bestPhoto,WidePhoto wide,long previewBudget){
        if(regular==null||regular.length==0||previews==null||previews.length==0||bestPhoto==null)
            throw new IllegalArgumentException("Camera has no preview/JPEG combination");
        CameraStreams result=new CameraStreams();
        if(wide!=null){
            result.add(wide.jpeg,wide.preview,true);
            Size lighter=preview(previews,wide.jpeg,640L*480);
            if(aspectError(lighter,wide.jpeg)<.025)result.add(wide.jpeg,lighter,true);
        }
        Size firstPreview=preview(previews,bestPhoto,previewBudget);
        Size normal=bestPhoto;
        if(aspectError(firstPreview,bestPhoto)>.055){
            Size matched=null;
            for(Size size:regular)if(aspectError(firstPreview,size)<.035)matched=StillQuality.prefer(matched,size);
            if(matched!=null)normal=matched;
        }
        result.add(normal,firstPreview,false);
        result.add(normal,preview(previews,normal,640L*480),false);
        // Non-stalling JPEGs can work even when a high-resolution stream fails to configure.
        Size bestRegular=null;
        for(Size size:regular)bestRegular=StillQuality.prefer(bestRegular,size);
        result.add(bestRegular,preview(previews,bestRegular,Math.min(previewBudget,1280L*720)),false);
        result.add(bestRegular,preview(previews,bestRegular,640L*480),false);
        for(long target:new long[]{8_000_000,3_000_000,640L*480}){
            Size jpeg=closest(regular,bestRegular,target,false);
            result.add(jpeg,preview(previews,jpeg,640L*480),false);
        }
        return result;
    }
    private static long pixels(Size size){return (long)size.getWidth()*size.getHeight();}
    private static double aspectError(Size a,Size b){
        return Math.abs(Math.log(((double)a.getWidth()*b.getHeight())/((double)a.getHeight()*b.getWidth())));
    }
    private static Size preview(Size[] sizes,Size ratio,long target){return closest(sizes,ratio,target,true);}
    private static Size closest(Size[] sizes,Size ratio,long target,boolean preview){
        Size best=null;double lowest=Double.POSITIVE_INFINITY;
        for(Size size:sizes){
            long area=pixels(size);
            double cost=8*aspectError(size,ratio)+Math.abs(Math.log((double)area/target));
            if(preview && (size.getWidth()>1920||size.getHeight()>1080))cost+=5;
            if(cost<lowest){lowest=cost;best=size;}
        }
        return best;
    }
}
