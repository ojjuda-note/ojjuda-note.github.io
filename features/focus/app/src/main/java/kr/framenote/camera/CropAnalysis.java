package kr.framenote.camera;

import android.graphics.RectF;

/** Integral maps of scene detail, clipped light and colour boundaries on the common upright frame. */
final class CropAnalysis {
    private static final int N=64,S=N+1;
    private final int[] detail=new int[S*S],clipped=new int[S*S];
    private final int total;
    private final float cx,cy;
    CropAnalysis(int[] pixels){
        long xsum=0,ysum=0;
        for(int y=0;y<N;y++)for(int x=0;x<N;x++){
            int pos=y*N+x,c=pixels[pos],l=luma(c);
            int left=pixels[y*N+Math.max(0,x-1)],right=pixels[y*N+Math.min(63,x+1)];
            int up=pixels[Math.max(0,y-1)*N+x],down=pixels[Math.min(63,y+1)*N+x];
            int edge=Math.abs(luma(left)-luma(right))+Math.abs(luma(up)-luma(down));
            int color=Math.abs(chroma(left)-chroma(right))+Math.abs(chroma(up)-chroma(down));
            float border=Math.min(1,Math.min(Math.min(x+1,N-x),Math.min(y+1,N-y))/5f);
            int weight=Math.round(Math.min(100,Math.max(0,edge+color/5-6))*(.58f+.42f*border));
            int at=(y+1)*S+x+1;
            detail[at]=weight+detail[at-S]+detail[at-1]-detail[at-S-1];
            clipped[at]=(l<7||l>248?1:0)+clipped[at-S]+clipped[at-1]-clipped[at-S-1];
            xsum+=(long)weight*(2*x+1);ysum+=(long)weight*(2*y+1);
        }
        total=detail[detail.length-1];
        cx=total>0?xsum/(128f*total):.5f;cy=total>0?ysum/(128f*total):.5f;
    }
    private static int luma(int c){return (54*(c>>16&255)+183*(c>>8&255)+19*(c&255)+128)>>8;}
    private static int chroma(int c){return (c>>16&255)-(c&255);}
    private static int sum(int[] map,int l,int t,int r,int b){
        return map[b*S+r]-map[b*S+l]-map[t*S+r]+map[t*S+l];
    }
    void locate(PhotoEdit.Subject subject){
        // Pull the weighted centre towards a coherent cluster, not an isolated high-contrast pixel.
        int best=0,bx=32,by=32;
        for(int y=10;y<=54;y+=4)for(int x=10;x<=54;x+=4){
            int energy=sum(detail,x-8,y-8,x+8,y+8);
            float dx=x/64f-cx,dy=y/64f-cy;
            int score=Math.round(energy*(1-.5f*(dx*dx+dy*dy)));
            if(score>best){best=score;bx=x;by=y;}
        }
        float concentrated=total==0?0:Guide.clamp((best/(float)total-.08f)*2,0,.65f);
        subject.x=Guide.clamp(cx*(1-concentrated)+bx/64f*concentrated,.12f,.88f);
        subject.y=Guide.clamp(cy*(1-concentrated)+by/64f*concentrated,.12f,.88f);
    }
    boolean leafyPortrait(PhotoEdit.Subject s,int[] pixels){
        // The surrounding trees and ground are part of this composition. Preserve the captured frame.
        if(s.people!=1||s.body==null||s.headUnseen||!s.visibleLeg||s.body.top<.10f
                ||s.body.height()<.26f||s.body.height()>.76f||s.body.width()>.55f)return false;
        int[] votes=new int[6],counts=new int[6];
        for(int y=1;y<N-1;y+=2)for(int x=1;x<N-1;x+=2){
            if(s.body.contains((x+.5f)/N,(y+.5f)/N))continue;
            int region=(y*3/N)*2+x*2/N,c=pixels[y*N+x];
            int r=c>>16&255,g=c>>8&255,b=c&255;
            counts[region]++;
            boolean green=g>r*.90f&&g>b*1.18f&&g>40;
            boolean autumn=r>60&&g>35&&r>g&&g>b*1.22f&&r>b+30;
            int edges=Math.abs(luma(pixels[y*N+x-1])-luma(pixels[y*N+x+1]))
                    +Math.abs(luma(pixels[(y-1)*N+x])-luma(pixels[(y+1)*N+x]));
            if((green||autumn)&&edges>=16)votes[region]++;
        }
        int textured=0;
        for(int i=0;i<6;i++)if(counts[i]>=15&&votes[i]>.13f*counts[i])textured++;
        return textured>=3&&(votes[0]>.12f*counts[0]||votes[1]>.12f*counts[1]);
    }
    float quality(RectF box){
        int l=Math.min(63,Math.max(0,Math.round(box.left*N))),t=Math.min(63,Math.max(0,Math.round(box.top*N)));
        int r=Math.max(l+1,Math.min(64,Math.round(box.right*N))),b=Math.max(t+1,Math.min(64,Math.round(box.bottom*N)));
        int area=(r-l)*(b-t);
        float retained=total==0?1:sum(detail,l,t,r,b)/(float)total;
        int border=0,count=0;
        if(l>0){border+=sum(detail,l,t,l+1,b);count+=b-t;}
        if(r<N){border+=sum(detail,r-1,t,r,b);count+=b-t;}
        if(t>0){border+=sum(detail,l,t,r,t+1);count+=r-l;}
        if(b<N){border+=sum(detail,l,b-1,r,b);count+=r-l;}
        return .60f*retained+.23f*(1-sum(clipped,l,t,r,b)/(float)area)
                +.17f*(1-border/(100f*Math.max(1,count)));
    }
}
