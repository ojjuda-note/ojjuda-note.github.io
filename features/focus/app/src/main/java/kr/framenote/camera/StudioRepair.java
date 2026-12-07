package kr.framenote.camera;

import android.graphics.*;
import java.io.IOException;
import java.util.ArrayList;

/** Match surrounding photographic texture at low resolution and copy from the original at full resolution. */
final class StudioRepair {
    static Bitmap repair(Bitmap original,Bitmap brush)throws IOException{
        return repair(original,brush,null);
    }
    static Bitmap repair(Bitmap original,Bitmap brush,Bitmap avoid)throws IOException{
        if(brush==null)throw new IOException("지울 부분과 그림자를 함께 칠해 주세요");
        int w=original.getWidth(),h=original.getHeight();
        float scale=Math.min(1,384f/Math.max(w,h));int sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
        Bitmap thumb=Bitmap.createScaledBitmap(original,sw,sh,true), mask=Bitmap.createScaledBitmap(brush,sw,sh,true);
        int[] px=new int[sw*sh],m=new int[sw*sh];thumb.getPixels(px,0,sw,0,0,sw,sh);mask.getPixels(m,0,sw,0,0,sw,sh);
        if(thumb!=original)thumb.recycle();if(mask!=brush)mask.recycle();
        int l=sw,r=-1,t=sh,b=-1,area=0;
        for(int y=0;y<sh;y++)for(int x=0;x<sw;x++)if(Color.alpha(m[y*sw+x])>6){
            l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);area++;
        }
        if(area<3)throw new IOException("지울 곳을 조금 더 넓게 칠해 주세요");
        if(area>sw*sh*.28)throw new IOException("넓은 영역은 휴대폰 편집기의 생성형 지우개를 사용하세요");
        int[] blocked=m;
        if(avoid!=null){Bitmap a=Bitmap.createScaledBitmap(avoid,sw,sh,true);blocked=new int[sw*sh];a.getPixels(blocked,0,sw,0,0,sw,sh);if(a!=avoid)a.recycle();
            for(int i=0;i<m.length;i++)if(Color.alpha(m[i])>6)blocked[i]=m[i];}
        ArrayList<Integer> rim=new ArrayList<>(),inside=new ArrayList<>();
        for(int y=t;y<=b;y++)for(int x=l;x<=r;x++){
            int i=y*sw+x;if(Color.alpha(m[i])<=6)continue;
            if(inside.size()<1 || (x+3*y)%3==0)inside.add(i);
            if(x>0&&Color.alpha(m[i-1])<=6)rim.add(i-1);
            if(x<sw-1&&Color.alpha(m[i+1])<=6)rim.add(i+1);
            if(y>0&&Color.alpha(m[i-sw])<=6)rim.add(i-sw);
            if(y<sh-1&&Color.alpha(m[i+sw])<=6)rim.add(i+sw);
        }
        int dx=0,dy=0,stride=Math.max(2,Math.min(sw,sh)/70);
        double best=Double.MAX_VALUE;
        for(int sy=1-t;sy<sh-b-1;sy+=stride){
            StudioEffects.check();
            for(int sx=1-l;sx<sw-r-1;sx+=stride){
                int delta=sy*sw+sx;
                boolean clear=true;
                for(int i=0;i<inside.size();i+=Math.max(1,inside.size()/120))
                    if(Color.alpha(blocked[inside.get(i)+delta])>6){clear=false;break;}
                if(!clear)continue;
                double error=0;int n=0;
                for(int i=0;i<rim.size();i+=Math.max(1,rim.size()/220)){
                    int k=rim.get(i),a=px[k],v=px[k+delta];
                    error+=Math.abs(Color.red(a)-Color.red(v))+Math.abs(Color.green(a)-Color.green(v))+Math.abs(Color.blue(a)-Color.blue(v));n++;
                }
                if(n==0)continue;
                double score=error/(3*n)+.025*Math.hypot(sx,sy);
                if(score>=best)continue;
                for(int y=t;y<=b&&clear;y++)for(int x=l;x<=r;x++){
                    int k=y*sw+x;if(Color.alpha(m[k])>6&&Color.alpha(blocked[k+delta])>6){clear=false;break;}
                }
                if(clear){best=score;dx=sx;dy=sy;}
            }
        }
        if(best>46)throw new IOException("어울리는 주변 무늬를 찾지 못했어요. 선택을 줄이거나 휴대폰 지우개를 사용하세요");
        Bitmap out=original.copy(Bitmap.Config.ARGB_8888,true);
        int ox=Math.round(dx*w/(float)sw),oy=Math.round(dy*h/(float)sh);
        int mw=brush.getWidth(),mh=brush.getHeight();int[] alpha=new int[mw],base=new int[w],sample=new int[w];
        for(int y=0;y<h;y++){
            if(y+oy<0||y+oy>=h)continue;
            int my=Math.min(mh-1,y*mh/h);
            brush.getPixels(alpha,0,mw,0,my,mw,1);original.getPixels(base,0,w,0,y,w,1);original.getPixels(sample,0,w,0,y+oy,w,1);
            for(int x=Math.max(0,-ox);x<Math.min(w,w-ox);x++){
                int weight=Color.alpha(alpha[Math.min(mw-1,x*mw/w)]);
                if(weight!=0)base[x]=StudioEffects.blend(base[x],sample[x+ox],weight);
            }
            out.setPixels(base,0,w,0,y,w,1);
        }
        return out;
    }
}
