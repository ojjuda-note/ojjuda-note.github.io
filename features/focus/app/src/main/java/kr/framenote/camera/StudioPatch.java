package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.io.IOException;
import java.util.Arrays;

/** Maps the selected reference outline onto the selected target outline, row by row. */
final class StudioPatch {
    private static final class Region {
        final int width,height;
        final int[] pixels,left,right;
        int top,bottom=-1;
        Region(Bitmap mask) throws IOException {
            if(mask==null)throw new IOException("두 사진에서 적용할 영역을 각각 칠해 주세요");
            width=mask.getWidth();height=mask.getHeight();top=height;
            pixels=new int[width*height];mask.getPixels(pixels,0,width,0,0,width,height);
            left=new int[height];right=new int[height];
            Arrays.fill(left,width);Arrays.fill(right,-1);
            for(int y=0;y<height;y++)for(int x=0;x<width;x++){
                if(Color.alpha(pixels[y*width+x])<8)continue;
                left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);
                top=Math.min(top,y);bottom=Math.max(bottom,y);
            }
            if(bottom-top<2)throw new IOException("사진에서 조금 더 넓은 영역을 칠해 주세요");
        }
        int opacity(int x,int y){return Color.alpha(pixels[y*width+x]);}
    }
    static Bitmap transfer(Bitmap target,Bitmap reference,Bitmap targetMask,Bitmap referenceMask,int strength) throws IOException {
        Region dst=new Region(targetMask),src=new Region(referenceMask);
        int width=target.getWidth(),height=target.getHeight(),rw=reference.getWidth(),rh=reference.getHeight();
        int[] donor=new int[rw*rh],row=new int[width];
        reference.getPixels(donor,0,rw,0,0,rw,rh);
        long total=0,count=0;
        for(int y=dst.top;y<=dst.bottom;y+=2){
            target.getPixels(row,0,width,0,Math.min(height-1,y*height/dst.height),width,1);
            for(int x=dst.left[y];x<=dst.right[y];x+=2){
                if(dst.opacity(x,y)<128)continue;
                total+=StudioEffects.luma(row[x*width/dst.width]);count++;
            }
        }
        if(count==0)throw new IOException("대상 사진의 적용 영역을 넓혀 주세요");
        float luminance=(float)total/count;
        Bitmap output=target.copy(Bitmap.Config.ARGB_8888,true);
        try{
            for(int y=0;y<height;y++){
                StudioEffects.check();
                int dy=y*dst.height/height;
                if(dy<dst.top||dy>dst.bottom||dst.right[dy]<=dst.left[dy])continue;
                float sy=src.top+(src.bottom-src.top)*(dy-dst.top)/(float)(dst.bottom-dst.top);
                int ry=Math.round(sy);
                if(src.right[ry]<=src.left[ry])continue;
                target.getPixels(row,0,width,0,y,width,1);
                int start=dst.left[dy]*width/dst.width,end=Math.min(width,(dst.right[dy]+1)*width/dst.width+1);
                for(int x=start;x<end;x++){
                    int dx=x*dst.width/width,alpha=dst.opacity(dx,dy);
                    if(alpha==0)continue;
                    float u=Math.max(0f,Math.min(1f,((x+.5f)*dst.width/width-.5f-dst.left[dy])/(dst.right[dy]-dst.left[dy])));
                    float sx=src.left[ry]+u*(src.right[ry]-src.left[ry]);
                    alpha=alpha*src.opacity(Math.round(sx),ry)/255;
                    if(alpha==0)continue;
                    float px=Math.max(0f,Math.min(rw-1,(sx+.5f)*rw/src.width-.5f));
                    float py=Math.max(0f,Math.min(rh-1,(sy+.5f)*rh/src.height-.5f));
                    int ix=(int)px,iy=(int)py,jx=Math.min(ix+1,rw-1),jy=Math.min(iy+1,rh-1);
                    int fx=Math.round((px-ix)*255),fy=Math.round((py-iy)*255);
                    int color=StudioEffects.blend(StudioEffects.blend(donor[iy*rw+ix],donor[iy*rw+jx],fx),
                        StudioEffects.blend(donor[jy*rw+ix],donor[jy*rw+jx],fx),fy);
                    int old=row[x];
                    float light=Math.max(.75f,Math.min(1.25f,1f+(StudioEffects.luma(old)-luminance)/245f));
                    int shaded=Color.rgb(StudioEffects.clamp(Color.red(color)*light),
                        StudioEffects.clamp(Color.green(color)*light),StudioEffects.clamp(Color.blue(color)*light));
                    row[x]=StudioEffects.blend(old,shaded,alpha*strength/100);
                }
                output.setPixels(row,0,width,0,y,width,1);
            }
            return output;
        }catch(RuntimeException|Error err){output.recycle();throw err;}
    }
}
