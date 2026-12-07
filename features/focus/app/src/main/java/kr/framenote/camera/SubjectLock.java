package kr.framenote.camera;

import android.graphics.RectF;
import java.util.List;

/** Short-lived visual tracking in displayed preview coordinates, on the vision worker. */
final class SubjectLock {
    private final float tapX,tapY;
    private RectF last;
    private int[] appearance;
    private long lastSeen;
    private boolean first=true;
    SubjectLock(float x,float y){tapX=x;tapY=y;}

    private static float tapDistance(RectF b,float x,float y){
        float dx=Math.abs(x-b.centerX())/b.width();
        float dy=(y-b.centerY())/b.height();
        if (dx<=.56f&&Math.abs(dy)<=.58f)return dx*.4f+Math.abs(dy)*.4f;
        // A chest tap must fall under this face. Direct face hits take precedence.
        if(dx<.94f&&dy>.45f&&dy<2.8f)return 1+dx*.9f+dy*.13f;
        return Float.POSITIVE_INFINITY;
    }
    private static int[] swatches(RectF b,int[] pixels,int w,int h){
        int[] values=new int[18];int at=0;
        for(float v:new float[]{.4f,.8f,1.48f})for(float u:new float[]{.28f,.72f}){
            int red=0,green=0,blue=0;
            for(int k=-1;k<=1;k++){
                int x=Math.round(Guide.clamp(b.left+(u+k*.09f)*b.width(),0,1)*(w-1));
                int y=Math.round(Guide.clamp(b.top+v*b.height(),0,1)*(h-1));
                int rgb=pixels[y*w+x];red+=rgb>>16&255;green+=rgb>>8&255;blue+=rgb&255;
            }
            values[at++]=red/3;values[at++]=green/3;values[at++]=blue/3;
        }
        return values;
    }
    private static float difference(int[] a,int[] b){
        float sum=0;for(int i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);
        return sum/(255*a.length);
    }
    GroupSelfie.Face update(List<GroupSelfie.Face> faces,int[] pixels,int w,int h,long now){
        if(!first&&(last==null||now-lastSeen>1550))return null;
        float best=Float.POSITIVE_INFINITY,second=Float.POSITIVE_INFINITY;
        GroupSelfie.Face pick=null;int[] sample=null;
        for(GroupSelfie.Face face:faces){
            RectF b=face.bounds;
            float cost;int[] colors=null;
            if(first)cost=tapDistance(b,tapX,tapY);
            else {
                float travel=(float)Math.hypot((b.centerX()-last.centerX())/Math.max(.085f,last.width()),
                        (b.centerY()-last.centerY())/Math.max(.085f,last.height()));
                float size=Math.abs((float)Math.log(b.width()/last.width()));
                if(travel>.85f||size>.43f)continue;
                colors=swatches(b,pixels,w,h);float color=difference(colors,appearance);
                if(color>.16f)continue;
                cost=travel*.52f+size*.30f+color*2.1f;
            }
            if(cost<best){second=best;best=cost;pick=face;sample=colors;}
            else if(cost<second)second=cost;
        }
        boolean acquisition=first;first=false;
        if(pick==null||second-best<(acquisition?.095f:.16f))return null;
        if(sample==null)sample=swatches(pick.bounds,pixels,w,h);
        if(appearance==null)appearance=sample;
        else for(int i=0;i<sample.length;i++)appearance[i]=(appearance[i]*7+sample[i])/8;
        last=new RectF(pick.bounds);lastSeen=now;return pick;
    }
}
