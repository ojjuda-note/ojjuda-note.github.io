package kr.framenote.camera;

import android.graphics.RectF;

/** Licensed apparel campaign references, fitted by tools/fit_campaign.py. */
final class CampaignStudy {
    static final int NONE=0, MODEL=1, BACK=2, FABRIC=3;
    final float[][] rows={new float[512],new float[512],new float[512],new float[3],new float[3]};

    int match(float[] vector,float norm){
        int pick=NONE;
        float best=Float.NEGATIVE_INFINITY;
        for(int i=0;i<3;i++){
            float dot=0;
            for(int j=0;j<vector.length;j++)dot+=rows[i][j]*vector[j];
            float score=dot/norm;
            if(score>=rows[3][i]&&score>best){best=score;pick=i+1;}
        }
        return pick;
    }

    /** Keep the whole fitted outline; leave extra room around the shoes in a walking pose. */
    RectF modelCrop(PhotoEdit.Subject s,float aspect){
        RectF body=s.body;
        float head=rows[4][0],foot=rows[4][1],target=rows[4][2];
        float h=Math.max(body.height()/(1-head-foot),(body.width()+.06f)*aspect/target);
        float w=Math.max(body.width()+.06f,h*target/aspect);
        if(w>1||h>1||w*h<.22f)return null;
        float left=Guide.clamp(body.centerX()-w*.5f,0,1-w);
        float top=Guide.clamp(body.top-head*h,0,1-h);
        return new RectF(left,top,left+w,top+h);
    }
}
