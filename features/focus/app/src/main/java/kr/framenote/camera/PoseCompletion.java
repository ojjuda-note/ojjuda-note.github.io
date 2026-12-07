package kr.framenote.camera;

/** Conservative two-dimensional joint estimates. Predicted joints are never treated as measured pixels. */
final class PoseCompletion {
    final Guide.Pose pose;
    final int inferred;
    final float confidence;
    private PoseCompletion(float[][] points,int inferred,float confidence){
        this.pose=new Guide.Pose(points);this.inferred=inferred;this.confidence=confidence;
    }
    private static boolean seen(Guide.Pose p,int i){return p.has(i)&&p.p[i][2]>=.36f;}
    private static boolean put(float[][] q,int i,float y,float x){
        if(!Float.isFinite(x)||!Float.isFinite(y)||x<.015f||y<.015f||x>.985f||y>.985f)return false;
        q[i]=new float[]{y,x,.45f};return true;
    }
    private static float length(float[] a,float[] b,float aspect){
        return (float)Math.hypot((a[1]-b[1])*aspect,a[0]-b[0]);
    }
    static PoseCompletion estimate(Guide.Pose p,float aspect){
        if(p==null||!Float.isFinite(aspect)||aspect<=0)return null;
        float[][] q=new float[17][3];for(int i=0;i<q.length;i++)q[i]=p.p[i].clone();
        int imputed=0;
        // Complete one side of the shoulder or hip using the orientation of the measured opposite pair.
        for(int first:new int[]{5,11}){
            int reference=first==5?11:5;
            if(!seen(p,reference)||!seen(p,reference+1)||seen(p,first)==seen(p,first+1))continue;
            int found=seen(p,first)?first:first+1, missing=found==first?first+1:first;
            float side=missing==first?-1:1;
            float scale=(first==5?1.12f:.84f)*side;
            float span=length(q[reference],q[reference+1],aspect);
            if(span<.035f||span>.65f)continue;
            float y=q[found][0]+scale*(q[reference+1][0]-q[reference][0]);
            float x=q[found][1]+scale*(q[reference+1][1]-q[reference][1]);
            if(!p.has(missing)&&put(q,missing,y,x))imputed|=1<<missing;
        }
        // If both hips are obscured, use measured shoulders and knees from both sides.
        // Refuse strongly flexed/reversed evidence or wildly asymmetric projections.
        if(!p.has(11)&&!p.has(12)&&seen(p,5)&&seen(p,6)&&seen(p,13)&&seen(p,14)){
            float a=length(q[5],q[13],aspect),b=length(q[6],q[14],aspect);
            if(Math.min(a,b)>.14f&&Math.min(a,b)>.70f*Math.max(a,b)
                    &&q[13][0]>q[5][0]+.12f&&q[14][0]>q[6][0]+.12f){
                for(int s=0;s<2;s++){
                    float y=.48f*q[5+s][0]+.52f*q[13+s][0];
                    float x=.48f*q[5+s][1]+.52f*q[13+s][1];
                    if(put(q,11+s,y,x))imputed|=1<<(11+s);
                }
            }
        }
        // Infer a hidden knee between reliable endpoints using the other leg's measured ratio.
        for(int side=0;side<2;side++){
            int o=1-side,k=13+side;
            if(p.has(k)||!seen(p,11+side)||!seen(p,15+side)||!seen(p,11+o)||!seen(p,13+o)||!seen(p,15+o))continue;
            float thigh=length(q[11+o],q[13+o],aspect),shin=length(q[13+o],q[15+o],aspect);
            float span=length(q[11+side],q[15+side],aspect);
            if(Math.min(thigh,shin)<.05f||span<.72f*(thigh+shin)||span>1.22f*(thigh+shin))continue;
            float t=Guide.clamp(thigh/(thigh+shin),.40f,.59f);
            float y=q[11+side][0]*(1-t)+q[15+side][0]*t;
            float x=q[11+side][1]*(1-t)+q[15+side][1]*t;
            if(put(q,k,y,x))imputed|=1<<k;
        }
        return imputed==0?null:new PoseCompletion(q,imputed,Integer.bitCount(imputed)==1?.56f:.38f);
    }
}
