package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import java.io.IOException;

/** A small two-dimensional pose adjustment for photographs with comparable visible joints. */
final class StudioPose {
    static Bitmap transfer(Context context,Bitmap subject,Bitmap reference,int strength) throws Exception {
        try(Vision vision=new Vision(context);Vision.Mask detector=new Vision.Mask(context)){
            Guide.Pose current=new Guide.Pose(vision.studioJoints(subject));
            Guide.Pose guide=new Guide.Pose(vision.studioJoints(reference));
            Bitmap matte=detector.personAlpha(subject);
            if(matte==null)throw new IOException("전신이 잘 보이는 인물 사진을 선택하세요");
            try{return apply(subject,matte,current,guide,reference.getWidth()/(float)reference.getHeight(),strength);}
            finally{matte.recycle();}
        }
    }
    static Bitmap apply(Bitmap photo,Bitmap matte,Guide.Pose current,Guide.Pose guide,float referenceAspect,int amount) throws IOException {
        for(int landmark:new int[]{5,6,11,12})if(!current.has(landmark)||!guide.has(landmark))
            throw new IOException("두 사진 모두 어깨와 골반이 보이게 선택하세요");
        int w=photo.getWidth(),h=photo.getHeight();
        float ax=current.mean(1,5,6)*w,ay=current.mean(0,5,6)*h;
        float bx=guide.mean(1,5,6)*referenceAspect,by=guide.mean(0,5,6);
        float torso=(float)Math.hypot(current.mean(1,11,12)*w-ax,current.mean(0,11,12)*h-ay);
        float guideTorso=(float)Math.hypot(guide.mean(1,11,12)*referenceAspect-bx,guide.mean(0,11,12)-by);
        if(torso<20||guideTorso<.06f||(current.p[5][1]-current.p[6][1])*(guide.p[5][1]-guide.p[6][1])<=0)
            throw new IOException("비슷한 방향에서 찍은 두 인물을 선택하세요");
        float radius=torso*.49f,limit=torso*.16f,scale=torso/guideTorso;
        float[] vx=new float[17],vy=new float[17],px=new float[17],py=new float[17];
        boolean[] usable=new boolean[17];int moving=0;
        for(int i=0;i<17;i++){
            if(!current.has(i)||!guide.has(i))continue;
            usable[i]=true;px[i]=current.p[i][1]*w;py[i]=current.p[i][0]*h;
            if(i<7||i==11||i==12)continue;
            float x=ax+(guide.p[i][1]*referenceAspect-bx)*scale-px[i];
            float y=ay+(guide.p[i][0]-by)*scale-py[i];
            float distance=(float)Math.hypot(x,y);
            if(distance>torso*.8f)throw new IOException("자세 차이가 커요. 팔과 다리 방향이 비슷한 사진을 선택하세요");
            float gain=Math.min(1f,limit/Math.max(.001f,distance))*amount/100f;
            vx[i]=gain*x;vy[i]=gain*y;if(distance>1f)moving++;
        }
        if(moving<1)throw new IOException("두 사진에서 움직일 팔이나 다리 관절을 확인할 수 없어요");
        int cols=72,rows=72;float[] mesh=new float[2*(cols+1)*(rows+1)];
        int mw=matte.getWidth(),mh=matte.getHeight();int[] alpha=new int[mw*mh];matte.getPixels(alpha,0,mw,0,0,mw,mh);
        for(int j=0;j<=rows;j++)for(int i=0;i<=cols;i++){
            float x=i*w/(float)cols,y=j*h/(float)rows,sum=.05f,dx=0,dy=0;int index=(j*(cols+1)+i)*2;
            if(i>0&&j>0&&i<cols&&j<rows){
                int mx=Math.min(mw-1,i*mw/cols),my=Math.min(mh-1,j*mh/rows);
                int pad=Math.max(1,Math.round(limit*Math.max(mw/(float)w,mh/(float)h)));
                float nearby=Color.alpha(alpha[my*mw+mx])/255f;
                for(int sy=-1;sy<=1;sy++)for(int sx=-1;sx<=1;sx++){
                    int nx=Math.max(0,Math.min(mw-1,mx+sx*pad)),ny=Math.max(0,Math.min(mh-1,my+sy*pad));
                    nearby=Math.max(nearby,Color.alpha(alpha[ny*mw+nx])/510f);
                }
                for(int k=0;k<17;k++)if(usable[k]){
                    float u=(x-px[k])/radius,v=(y-py[k])/radius,q=1-u*u-v*v;
                    if(q<=0)continue;
                    float weight=q*q*q*q;dx+=vx[k]*weight;dy+=vy[k]*weight;sum+=weight;
                }
                dx*=nearby/sum;dy*=nearby/sum;
            }
            mesh[index]=x+dx;mesh[index+1]=y+dy;
        }
        Bitmap out=photo.copy(Bitmap.Config.ARGB_8888,true);
        new Canvas(out).drawBitmapMesh(photo,cols,rows,mesh,0,null,0,new Paint(Paint.FILTER_BITMAP_FLAG));return out;
    }
}
