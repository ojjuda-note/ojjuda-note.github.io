package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.RectF;
import java.io.File;
import java.io.IOException;

/** Select one full-resolution development for planning, thumbnails, inspection and delivery. */
final class EditSession {
    static final RectF FRAME=new RectF(0,0,1,1);
    final PhotoEdit.Source original,camera;
    final CameraFilter deferred;
    final CaptureFinish recipe;
    final boolean hasCamera,developed;
    EditSession(EditDraft draft)throws IOException{
        hasCamera=draft.original.isFile();
        original=new PhotoEdit.Source(draft.source());
        camera=hasCamera?new PhotoEdit.Source(draft.finished):original;
        deferred=hasCamera?draft.deferredFilter():null;
        developed=hasCamera && (deferred!=null || original.uprightW==camera.uprightW && original.uprightH==camera.uprightH);
        recipe=developed && deferred==null?CaptureFinish.load(draft):null;
    }
    Bitmap render(PhotoEdit.Plan plan,PhotoEdit.Look look,int edge)throws IOException{
        if(look.kind==PhotoEdit.ORIGINAL)return original.decode(FRAME,edge,null);
        boolean cameraView=look.kind==PhotoEdit.CAMERA;
        if(cameraView && deferred==null)return camera.decode(FRAME,edge,null);
        Bitmap result;
        if(deferred!=null){
            result=original.decode(look.crop,edge,null);
            try{PhotoEdit.applyFilter(result,deferred);}catch(RuntimeException|Error e){result.recycle();throw e;}
        }else if(recipe!=null && recipe.body!=null && edge>0){
            // The gallery development already contains its native warp, including subpixel shifts.
            result=camera.decode(look.crop,edge,null);
        }else if(recipe!=null){
            try{result=recipe.render(original,look.crop,edge);}
            catch(IOException|OutOfMemoryError problem){
                // The saved full-resolution development already contains the identical spatial edit.
                result=camera.decode(look.crop,edge,null);
            }
        }
        else result=(developed?camera:original).decode(look.crop,edge,null);
        try{PhotoEdit.finish(result,plan,look);return result;}
        catch(RuntimeException|Error e){result.recycle();throw e;}
    }
    static final class Previews implements AutoCloseable {
        private final Bitmap source,current,base;
        private final java.util.IdentityHashMap<Bitmap,PreviewPyramid> pyramids=new java.util.IdentityHashMap<>();
        Previews(Bitmap source,Bitmap current,Bitmap base){this.source=source;this.current=current;this.base=base;}
        private PreviewPyramid levels(Bitmap src){
            PreviewPyramid levels=pyramids.get(src);
            if(levels==null){levels=new PreviewPyramid(src);pyramids.put(src,levels);}
            return levels;
        }
        int[] colors(){return levels(base).sample();}
        Bitmap thumbnail(PhotoEdit.Plan plan,int index,int edge){
            PhotoEdit.Look look=plan.looks.get(index);
            Bitmap src=look.kind==PhotoEdit.ORIGINAL?source:look.kind==PhotoEdit.CAMERA?current:base;
            Bitmap result=PhotoEdit.cropBitmap(src,levels(src),look.crop,edge);
            try{PhotoEdit.finish(result,plan,look);return result;}
            catch(RuntimeException|Error e){result.recycle();throw e;}
        }
        @Override public void close(){for(PreviewPyramid p:pyramids.values())p.close();pyramids.clear();}
    }
    Batch batch(int editedCount){return new Batch(editedCount>1 && recipe!=null && recipe.body!=null?editedCount:0);}
    final class Batch implements AutoCloseable {
        private int remaining;
        private Bitmap master;
        private Batch(int count){remaining=count;}
        void export(File destination,PhotoEdit.Plan plan,PhotoEdit.Look look)throws IOException{
            if(remaining>0 && look.kind!=PhotoEdit.CAMERA && look.kind!=PhotoEdit.ORIGINAL){
                remaining--;
                Bitmap cut=null;
                try{
                    if(master==null)master=recipe.render(original,FRAME,0);
                    if(remaining==0 && FRAME.equals(look.crop)){
                        // The last uncropped export owns the master and can finish it in place.
                        cut=master;master=null;
                    }else cut=PhotoEdit.cropBitmap(master,look.crop,0);
                }catch(IOException|OutOfMemoryError unavailable){
                    close(); // Keep the individual export path on memory-constrained devices.
                }
                if(cut!=null){
                    try{
                        PhotoEdit.finish(cut,plan,look);
                        PhotoEdit.encode(cut,destination);
                    }catch(OutOfMemoryError pressure){
                        cut.recycle();close();
                        EditSession.this.export(destination,plan,look);return;
                    }finally{if(!cut.isRecycled())cut.recycle();}
                    PhotoEdit.copyCaptureTags(original.file,destination,true);return;
                }
            }
            EditSession.this.export(destination,plan,look);
        }
        @Override public void close(){remaining=0;if(master!=null){master.recycle();master=null;}}
    }
    void export(File destination,PhotoEdit.Plan plan,PhotoEdit.Look look)throws IOException{
        if(look.kind==PhotoEdit.CAMERA && deferred!=null){
            PhotoEdit.exportFilter(original.file,destination,deferred);return;
        }
        Bitmap result=render(plan,look,0);
        try{PhotoEdit.encode(result,destination);}finally{result.recycle();}
        PhotoEdit.copyCaptureTags(original.file,destination,true);
    }
}
