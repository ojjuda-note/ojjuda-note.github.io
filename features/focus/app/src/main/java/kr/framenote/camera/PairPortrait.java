package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.RectF;
import java.util.List;

/** Only two independently measured, separated upper bodies. No split through foreground. */
final class PairPortrait {
    interface Joints {
        float[][] read(Bitmap crop) throws Exception;
    }

    // Projected segment/shoulder span outlier fence, tools/fit_pair_arm_guard.py.
    private static final float ARM_LIMIT=1.32f;

    static Proportions plan(Bitmap image, Bitmap mask, List<GroupSelfie.Face> faces,
                            int profile, Joints joints) throws Exception {
        if(mask==null || faces.size()!=2)return null;
        GroupSelfie.Face a=faces.get(0),b=faces.get(1);
        if(a.bounds.centerX()>b.bounds.centerX()){GroupSelfie.Face swap=a;a=b;b=swap;}
        if(!(a.score>=.76f && b.score>=.76f && a.bounds.left>=0 && b.bounds.right<=1
                && a.bounds.width()>0 && b.bounds.width()>0 && a.bounds.right<b.bounds.left))return null;
        int w=mask.getWidth(),h=mask.getHeight();
        int[] pixels=new int[w*h];
        mask.getPixels(pixels,0,w,0,0,w,h);
        // Inspect the original matte. Even a thin bridge might be fingers lost at 128px.
        int best=0,end=0,run=0;
        for(int x=(int)Math.ceil(a.bounds.right*w);x<(int)(b.bounds.left*w);x++){
            boolean clear=true;
            for(int y=0;y<h;y++)if((pixels[y*w+x]>>>24)>35){clear=false;break;}
            run=clear?run+1:0;
            if(run>best){best=run;end=x+1;}
        }
        if(best<Math.max(4,Math.ceil(.04f*w)))return null;
        int split=end-best/2;
        int mid=Math.round(image.getWidth()*(split/(float)w));
        if(mid<16||image.getWidth()-mid<16)return null;
        Proportions left=one(image,a,0,mid,pixels,w,h,0,split,profile,joints);
        if(left==null)return null;
        Proportions right=one(image,b,mid,image.getWidth(),pixels,w,h,split,w,profile,joints);
        return right==null?null:left.withPartner(right);
    }

    private static Proportions one(Bitmap image, GroupSelfie.Face face, int start, int end,
                                   int[] pixels, int w, int h, int from, int to,
                                   int profile, Joints joints) throws Exception {
        Bitmap crop=Bitmap.createBitmap(image,start,0,end-start,image.getHeight());
        Guide.Pose local;
        try{local=new Guide.Pose(joints.read(crop));}
        finally{crop.recycle();}
        float[][] points=new float[17][3];
        for(int i=0;i<17;i++)if(local.has(i)){
            points[i][0]=local.p[i][0];
            points[i][1]=(start+local.p[i][1]*(end-start))/image.getWidth();
            points[i][2]=local.p[i][2];
        }
        Guide.Pose p=new Guide.Pose(points);
        RectF box=face.bounds;
        if(!p.has(0)||points[0][2]<.43f||!box.contains(points[0][1],points[0][0]))return null;
        for(int i=5;i<=12;i++)if(!p.has(i)||points[i][2]<.43f)return null;
        float aspect=image.getWidth()/(float)image.getHeight();
        float span=distance(points[5],points[6],aspect);
        if(Math.abs(p.mean(1,5,6)-box.centerX())*aspect>.5f*span)return null;
        for(int i=5;i<=8;i++)if(distance(points[i],points[i+2],aspect)>ARM_LIMIT*span)return null;
        int[] isolated=new int[w*h];
        for(int row=0;row<h;row++)System.arraycopy(pixels,row*w+from,isolated,row*w+from,to-from);
        Bitmap mask=Bitmap.createBitmap(isolated,w,h,Bitmap.Config.ARGB_8888);
        try{
            return Proportions.pairTorso(image,p,box,mask,profile);
        }finally{mask.recycle();}
    }

    private static float distance(float[] a,float[] b,float aspect){
        return (float)Math.hypot(a[0]-b[0],(a[1]-b[1])*aspect);
    }
}
