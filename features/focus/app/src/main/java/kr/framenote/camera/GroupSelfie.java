package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.*;
import ai.onnxruntime.*;
import java.nio.*;
import java.util.*;

final class GroupSelfie implements AutoCloseable {
    static final int MODE=16;
    private static final int W=320,H=240;
    static final class Face {
        final RectF bounds;
        final float score;
        float light;
        Face(RectF bounds,float score){this.bounds=bounds;this.score=score;}
    }
    static final class Frame {
        final List<Face> faces;
        final RectF bounds=new RectF();
        final Face focus;
        final boolean stable;
        float meanLight,blown;
        Frame(List<Face> faces,List<Face> previous) {
            this.faces=faces;
            for(Face face:faces)bounds.union(face.bounds);
            boolean[] matched=new boolean[previous.size()];
            boolean settled=previous.size()==faces.size()&&faces.size()>=2;
            float meanWidth=0;
            for(Face current:faces){
                RectF a=current.bounds;meanWidth+=a.width();
                int best=-1;double distance=.05;
                for(int i=0;i<previous.size();i++){
                    RectF b=previous.get(i).bounds;
                    double delta=Math.hypot(a.centerX()-b.centerX(),a.centerY()-b.centerY());
                    if(!matched[i]&&delta<distance&&Math.abs(a.width()-b.width())<.045f){best=i;distance=delta;}
                }
                if(best<0)settled=false;else matched[best]=true;
            }
            stable=settled;meanWidth/=Math.max(1,faces.size());
            Face pick=null;float best=Float.MAX_VALUE;
            for(Face f:faces){
                float rank=Math.abs(f.bounds.width()-meanWidth)*2+Math.abs(f.bounds.centerX()-bounds.centerX())*.20f;
                if(rank<best){best=rank;pick=f;}
            }
            focus=pick;
        }
        Guide.Advice advice(){
            Guide.Advice a=new Guide.Advice();a.id=MODE;
            if(faces.size()<2){a.message="모두 화면 안으로 모여주세요";return a;}
            if(!a.marginFits(.045f-bounds.left)||!a.marginFits(bounds.right-.955f)
                    ||!a.marginFits(.055f-bounds.top)||!a.marginFits(bounds.bottom-.95f)){
                a.move=MotionCoach.Move.BACK;a.message="폰을 더 멀리 · 바깥쪽 얼굴에 여백을 남겨요";return a;
            }
            if(!a.positionFits(Math.abs(bounds.centerX()-.50f)-.14f)){
                a.message="모두 함께 화면 가운데로 모여요";return a;
            }
            if(!a.positionFits(bounds.centerY()-.68f)){a.message="얼굴들이 화면 중앙에 오게 맞춰요";return a;}
            a.ready=stable;a.message=stable?"모두 들어왔어요 · 렌즈를 봐요":"그대로 잠깐 · 얼굴 위치를 확인해요";
            return a;
        }
        void meter(int[] pixels,int width,int height,Guide.Light light){
            if(faces.isEmpty())return;
            float sum=0,blown=0;
            for(Face f:faces){
                float total=0;
                for(int y=1;y<=3;y++)for(int x=1;x<=3;x++){
                    int px=Math.min(width-1,(int)((f.bounds.left+f.bounds.width()*x*.25f)*width));
                    int py=Math.min(height-1,(int)((f.bounds.top+f.bounds.height()*y*.25f)*height));
                    int value=Portrait.luminance(pixels[py*width+px]);total+=value;if(value>240)blown++;
                }
                f.light=total/(9*255f);sum+=f.light;
            }
            meanLight=light.face=sum/faces.size();this.blown=light.faceBlown=blown/(9*faces.size());
        }
    }
    private final OrtSession model;
    private final Bitmap bitmap=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
    private final Canvas canvas=new Canvas(bitmap);
    private final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final int[] pixels=new int[W*H];
    private final float[] inputRows=new float[W*8];
    private final FloatBuffer input=ByteBuffer.allocateDirect(3*W*H*4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    private final long[] shape={1,3,H,W};
    GroupSelfie(AssetManager assets,List<ByteBuffer> retained) throws Exception {
        model=Vision.load(assets,"group_faces.onnx",retained);
    }
    List<Face> detect(Bitmap frame)throws OrtException{
        float scale=Math.min(W/(float)frame.getWidth(),H/(float)frame.getHeight());
        float w=frame.getWidth()*scale,h=frame.getHeight()*scale,left=(W-w)*.5f,top=(H-h)*.5f;
        canvas.drawColor(0xff7f7f7f);canvas.drawBitmap(frame,null,new RectF(left,top,left+w,top+h),paint);
        bitmap.getPixels(pixels,0,W,0,0,W,H);input.clear();
        for(int shift=16;shift>=0;shift-=8){
            for(int start=0;start<pixels.length;start+=inputRows.length){
                int n=Math.min(inputRows.length,pixels.length-start);
                for(int i=0;i<n;i++)inputRows[i]=(((pixels[start+i]>>shift&255)-127)/128f);
                input.put(inputRows,0,n);
            }
        }
        input.flip();
        try(OnnxTensor tensor=OnnxTensor.createTensor(HardwareModel.environment(),input,shape);
            OrtSession.Result result=model.run(Collections.singletonMap("input",tensor))){
            FloatBuffer scores=((OnnxTensor)result.get("scores").get()).getFloatBuffer();
            FloatBuffer boxes=((OnnxTensor)result.get("boxes").get()).getFloatBuffer();
            List<Face> candidates=new ArrayList<>();
            for(int i=0;i<scores.remaining()/2;i++){
                float score=scores.get(2*i+1);if(score<.76f)continue;
                RectF b=new RectF((W*boxes.get(4*i)-left)/w,(H*boxes.get(4*i+1)-top)/h,
                    (W*boxes.get(4*i+2)-left)/w,(H*boxes.get(4*i+3)-top)/h);
                if(!b.intersect(0,0,1,1)||b.width()<.027f||b.height()<.029f)continue;
                candidates.add(new Face(b,score));
            }
            candidates.sort((a,b)->Float.compare(b.score,a.score));List<Face> keep=new ArrayList<>();
            for(Face candidate:candidates){
                boolean duplicate=false;
                for(Face f:keep)if(overlap(candidate.bounds,f.bounds)>.32f){duplicate=true;break;}
                if(!duplicate)keep.add(candidate);
            }
            return keep;
        }
    }
    static float overlap(RectF a,RectF b){
        float w=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));
        float h=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
        return w*h/(a.width()*a.height()+b.width()*b.height()-w*h);
    }
    public void close(){try{model.close();}catch(OrtException ignored){}bitmap.recycle();}
}
