package kr.framenote.camera;

import android.graphics.*;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.*;
import java.io.IOException;
import java.util.*;

/** Warps a single measured donor face to the recipient's contours using a thin-plate spline. */
final class StudioFace {
    private static final int[] CONTOURS={FaceContour.FACE,FaceContour.LEFT_EYE,FaceContour.RIGHT_EYE,
            FaceContour.NOSE_BRIDGE,FaceContour.NOSE_BOTTOM,FaceContour.UPPER_LIP_TOP,FaceContour.LOWER_LIP_BOTTOM};
    private static final class Shape {
        final List<PointF> controls=new ArrayList<>(),outline=new ArrayList<>();
        final float yaw,pitch;
        Shape(Bitmap bitmap)throws Exception{
            int w=bitmap.getWidth(),h=bitmap.getHeight();
            float scale=Math.min(1f,1280f/Math.max(w,h));
            Bitmap small=Bitmap.createScaledBitmap(bitmap,Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)),true);
            try{
                if(NaturalFaceFinish.detect(small).faces.size()!=1)throw new IOException("얼굴이 한 명씩 보이는 두 사진을 선택하세요");
                FaceDetectorOptions options=new FaceDetectorOptions.Builder().setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                        .setContourMode(FaceDetectorOptions.CONTOUR_MODE_ALL).build();
                try(FaceDetector detector=FaceDetection.getClient(options)){
                    List<Face> hits=Tasks.await(detector.process(InputImage.fromBitmap(small,0)));
                    if(hits.size()!=1)throw new IOException("얼굴 윤곽이 선명한 사진이 필요해요");
                    Face f=hits.get(0);yaw=f.getHeadEulerAngleY();pitch=f.getHeadEulerAngleX();
                    if(f.getBoundingBox().width()<90||Math.abs(yaw)>32)throw new IOException("더 크고 정면에 가까운 얼굴을 골라 주세요");
                    for(int id:CONTOURS){
                        FaceContour contour=f.getContour(id);
                        if(contour==null||contour.getPoints().size()<2)throw new IOException("눈·코·입이 모두 보이는 사진이 필요해요");
                        List<PointF> points=contour.getPoints();
                        for(int i=0;i<points.size();i++){
                            PointF raw=points.get(i);PointF actual=new PointF(raw.x*w/small.getWidth(),raw.y*h/small.getHeight());
                            if(id==FaceContour.FACE)outline.add(actual);
                            if(i%((id==FaceContour.FACE)?3:2)==0)controls.add(actual);
                        }
                    }
                }
            }finally{if(small!=bitmap)small.recycle();}
        }
    }
    private static double basis(double r){return r<1e-10?0:r*Math.log(r);}
    static final class Warp {
        final int n;final double[] x,y;final double[][] weights;final double size,ox,oy;
        Warp(List<PointF> dest,List<PointF> src,RectF bounds)throws IOException{
            n=dest.size();if(n!=src.size()||n<3)throw new IOException("얼굴 기준점이 맞지 않아요");
            size=Math.max(bounds.width(),bounds.height());ox=bounds.left;oy=bounds.top;
            x=new double[n];y=new double[n];int m=n+3;weights=new double[m][m+2];
            for(int i=0;i<n;i++){x[i]=(dest.get(i).x-ox)/size;y[i]=(dest.get(i).y-oy)/size;}
            for(int i=0;i<n;i++){
                for(int j=0;j<n;j++){double dx=x[i]-x[j],dy=y[i]-y[j];weights[i][j]=basis(dx*dx+dy*dy);}
                weights[i][i]+=.001;
                weights[i][n]=weights[n][i]=1;weights[i][n+1]=weights[n+1][i]=x[i];weights[i][n+2]=weights[n+2][i]=y[i];
                weights[i][m]=src.get(i).x;weights[i][m+1]=src.get(i).y;
            }
            for(int i=0;i<m;i++){
                int pivot=i;for(int j=i+1;j<m;j++)if(Math.abs(weights[j][i])>Math.abs(weights[pivot][i]))pivot=j;
                if(Math.abs(weights[pivot][i])<1e-10)throw new IOException("얼굴 기준점을 정렬할 수 없어요");
                double[] swap=weights[i];weights[i]=weights[pivot];weights[pivot]=swap;
                double d=weights[i][i];for(int k=i;k<m+2;k++)weights[i][k]/=d;
                for(int j=0;j<m;j++){if(j==i)continue;double v=weights[j][i];for(int k=i;k<m+2;k++)weights[j][k]-=v*weights[i][k];}
            }
        }
        PointF map(float px,float py){
            int m=n+3;double u=(px-ox)/size,v=(py-oy)/size;
            double a=weights[n][m]+u*weights[n+1][m]+v*weights[n+2][m],b=weights[n][m+1]+u*weights[n+1][m+1]+v*weights[n+2][m+1];
            for(int i=0;i<n;i++){double dx=u-x[i],dy=v-y[i],k=basis(dx*dx+dy*dy);a+=k*weights[i][m];b+=k*weights[i][m+1];}
            return new PointF((float)a,(float)b);
        }
    }
    static Bitmap transfer(Bitmap donor,Bitmap target,int strength)throws Exception{
        Shape src=new Shape(donor),dst=new Shape(target);
        if(Math.abs(src.yaw-dst.yaw)>18||Math.abs(src.pitch-dst.pitch)>18)throw new IOException("얼굴 방향이 비슷한 사진으로 바꿔 주세요");
        Path path=new Path();PointF start=dst.outline.get(0);path.moveTo(start.x,start.y);
        for(PointF p:dst.outline)path.lineTo(p.x,p.y);path.close();
        RectF bounds=new RectF();path.computeBounds(bounds,true);Warp warp=new Warp(dst.controls,src.controls,bounds);
        Rect box=new Rect();bounds.roundOut(box);if(!box.intersect(0,0,target.getWidth(),target.getHeight()))throw new IOException("얼굴이 사진 밖에 있어요");
        int w=box.width(),h=box.height(),step=Math.max(4,Math.max(w,h)/128),cols=w/step+2,rows=h/step+2;
        PointF[][] grid=new PointF[rows][cols];
        for(int j=0;j<rows;j++)for(int i=0;i<cols;i++)grid[j][i]=warp.map(box.left+i*step,box.top+j*step);
        Bitmap mask=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            Canvas cv=new Canvas(mask);cv.translate(-box.left,-box.top);
            Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);pen.setColor(Color.WHITE);
            float margin=Math.max(2,bounds.width()*.035f);
            pen.setMaskFilter(new BlurMaskFilter(margin,BlurMaskFilter.Blur.NORMAL));
            cv.scale(.92f,.92f,bounds.centerX(),bounds.centerY());cv.drawPath(path,pen);
            int sw=donor.getWidth(),sh=donor.getHeight();int[] source=new int[sw*sh];
            donor.getPixels(source,0,sw,0,0,sw,sh);
            int[] dest=new int[w*h],warped=new int[w*h],opacity=new int[w*h];
            target.getPixels(dest,0,w,box.left,box.top,w,h);mask.getPixels(opacity,0,w,0,0,w,h);
            long[] shifts=new long[3];int count=0;
            int cells=5;double[][] illumination=new double[cells][cells],support=new double[cells][cells];
            for(int y=0;y<h;y++){
                StudioEffects.check();
                for(int x=0;x<w;x++){
                    int idx=y*w+x;if(Color.alpha(opacity[idx])==0)continue;
                    int i=x/step,j=y/step;float fx=(x%step)/(float)step,fy=(y%step)/(float)step;
                    PointF a=grid[j][i],b=grid[j][i+1],c=grid[j+1][i],d=grid[j+1][i+1];
                    float sx=(a.x+(b.x-a.x)*fx)*(1-fy)+(c.x+(d.x-c.x)*fx)*fy;
                    float sy=(a.y+(b.y-a.y)*fx)*(1-fy)+(c.y+(d.y-c.y)*fx)*fy;
                    if(sx<0||sy<0||sx>=sw-1||sy>=sh-1){opacity[idx]=0;continue;}
                    int off=(int)sy*sw+(int)sx,dx=Math.round((sx-(int)sx)*255),dy=Math.round((sy-(int)sy)*255);
                    int v=StudioEffects.blend(StudioEffects.blend(source[off],source[off+1],dx),
                            StudioEffects.blend(source[off+sw],source[off+sw+1],dx),dy);
                    warped[idx]=v;
                    if(Color.alpha(opacity[idx])>220){int t=dest[idx];shifts[0]+=Color.red(t)-Color.red(v);
                        shifts[1]+=Color.green(t)-Color.green(v);shifts[2]+=Color.blue(t)-Color.blue(v);count++;
                        int gx=Math.min(cells-1,x*cells/w),gy=Math.min(cells-1,y*cells/h);
                        illumination[gy][gx]+=StudioEffects.luma(t)-StudioEffects.luma(v);support[gy][gx]++;}
                }
            }
            if(count<100)throw new IOException("합성에 필요한 얼굴 영역이 부족해요");
            for(int k=0;k<3;k++)shifts[k]=Math.max(-48,Math.min(48,shifts[k]/count));
            double mean=(54*shifts[0]+183*shifts[1]+19*shifts[2])/256.;
            for(int gy=0;gy<cells;gy++)for(int gx=0;gx<cells;gx++)
                illumination[gy][gx]=support[gy][gx]<6?0:Math.max(-20,Math.min(20,illumination[gy][gx]/support[gy][gx]-mean));
            for(int i=0;i<dest.length;i++){
                int alpha=Color.alpha(opacity[i]);if(alpha==0)continue;int v=warped[i];
                float gx=Math.max(0,Math.min(cells-1,(i%w+.5f)*cells/w-.5f)),gy=Math.max(0,Math.min(cells-1,(i/w+.5f)*cells/h-.5f));
                int ax=(int)gx,ay=(int)gy,bx=Math.min(cells-1,ax+1),by=Math.min(cells-1,ay+1);
                float dx=gx-ax,dy=gy-ay;
                float lift=(float)((illumination[ay][ax]*(1-dx)+illumination[ay][bx]*dx)*(1-dy)+(illumination[by][ax]*(1-dx)+illumination[by][bx]*dx)*dy);
                int tone=Color.rgb(StudioEffects.clamp(Color.red(v)+shifts[0]+lift),StudioEffects.clamp(Color.green(v)+shifts[1]+lift),StudioEffects.clamp(Color.blue(v)+shifts[2]+lift));
                dest[i]=StudioEffects.blend(dest[i],tone,alpha*strength/100);
            }
            Bitmap result=target.copy(Bitmap.Config.ARGB_8888,true);result.setPixels(dest,0,w,box.left,box.top,w,h);return result;
        }finally{mask.recycle();}
    }
}
