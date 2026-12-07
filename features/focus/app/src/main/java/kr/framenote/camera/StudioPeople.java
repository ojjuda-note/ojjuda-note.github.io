package kr.framenote.camera;

import android.graphics.*;
import java.io.IOException;
import java.util.*;

/** Only disconnected silhouettes can be selected without confusing overlapping people. */
final class StudioPeople {
    static Bitmap targets(Bitmap matte,Bitmap marks)throws IOException{
        return targets(matte,marks,false);
    }
    /** Smaller peripheral people only. People of a similar size may be companions. */
    static Bitmap backgroundTargets(Bitmap matte)throws IOException{
        return targets(matte,null,true);
    }
    private static Bitmap targets(Bitmap matte,Bitmap marks,boolean conservative)throws IOException{
        int w=matte.getWidth(),h=matte.getHeight();int[] px=new int[w*h],groups=new int[w*h],queue=new int[w*h],ink=new int[w*h];
        matte.getPixels(px,0,w,0,0,w,h);
        if(marks!=null){Bitmap scaled=Bitmap.createScaledBitmap(marks,w,h,true);scaled.getPixels(ink,0,w,0,0,w,h);if(scaled!=marks)scaled.recycle();}
        List<Integer> sizes=new ArrayList<>(),votes=new ArrayList<>();sizes.add(0);votes.add(0);int main=0;
        ArrayList<Rect> bounds=new ArrayList<>();bounds.add(new Rect());
        for(int start=0;start<px.length;start++){
            if(Color.alpha(px[start])<72||groups[start]!=0)continue;
            int group=sizes.size(),tail=1,hit=0;
            Rect box=new Rect(start%w,start/w,start%w+1,start/w+1);groups[start]=group;queue[0]=start;
            for(int k=0;k<tail;k++){
                int i=queue[k];box.union(i%w,i/w,i%w+1,i/w+1);if(Color.alpha(ink[i])>20)hit++;
                for(int side=0;side<4;side++){
                    int n=i+(side==0?-1:side==1?1:side==2?-w:w);
                    if(n<0||n>=px.length||(side<2&&n/w!=i/w)||groups[n]!=0||Color.alpha(px[n])<72)continue;
                    groups[n]=group;queue[tail++]=n;
                }
            }
            sizes.add(tail);votes.add(hit);bounds.add(box);if(tail>sizes.get(main))main=group;
        }
        boolean[] remove=new boolean[sizes.size()];boolean any=false;
        for(int i=1;i<remove.length;i++){
            remove[i]=sizes.get(i)>=12&&(marks==null?i!=main:votes.get(i)>0);
            if(conservative && remove[i]){
                Rect person=bounds.get(i),subject=bounds.get(main);
                int gap=Math.max(2,w/80);
                boolean aside=person.right+gap<=subject.left || person.left>=subject.right+gap;
                boolean atSide=person.exactCenterX()<w*.27f || person.exactCenterX()>w*.73f;
                remove[i]=aside && atSide && person.height()>=Math.max(5,h/32)
                    && person.height()<=subject.height()*.62f && person.height()>person.width()
                    && sizes.get(i)<=sizes.get(main)*.32f && sizes.get(i)>=w*h*.0008f;
            }
            any|=remove[i];
        }
        if(!any && conservative)return null;
        if(!any)throw new IOException("분리된 사람을 찾지 못했어요. 사람을 칠하거나 정밀 지우기를 사용하세요");
        int[] out=new int[px.length];for(int i=0;i<groups.length;i++){
            if(!remove[groups[i]])continue;
            int y=i/w,x=i%w;
            for(int dy=-2;dy<=2;dy++)for(int dx=-2;dx<=2;dx++){
                int yy=y+dy,xx=x+dx;if(yy<0||xx<0||yy>=h||xx>=w)continue;
                int n=yy*w+xx;if(groups[n]!=0&&!remove[groups[n]])continue;
                int a=dx*dx+dy*dy>4?120:255;if(Color.alpha(out[n])<a)out[n]=a<<24|0xffffff;
            }
        }
        // Include explicitly marked shadows or reflections while protecting other silhouettes.
        if(marks!=null)for(int i=0;i<out.length;i++)if(groups[i]==0 && Color.alpha(ink[i])>Color.alpha(out[i]))out[i]=ink[i];
        return Bitmap.createBitmap(out,w,h,Bitmap.Config.ARGB_8888);
    }
    static Rect subject(Bitmap alpha)throws IOException{
        int w=alpha.getWidth(),h=alpha.getHeight();int[] a=new int[w*h];alpha.getPixels(a,0,w,0,0,w,h);
        Rect box=new Rect(w,h,0,0);for(int i=0;i<a.length;i++)if(Color.alpha(a[i])>100){
            box.left=Math.min(box.left,i%w);box.right=Math.max(box.right,i%w+1);
            box.top=Math.min(box.top,i/w);box.bottom=Math.max(box.bottom,i/w+1);}
        if(box.isEmpty())throw new IOException("인물 윤곽이 뚜렷한 사진을 선택하세요");return box;
    }
    static Bitmap couple(Bitmap donor,Bitmap target,Bitmap firstMask,Bitmap secondMask)throws Exception{
        Rect a=subject(firstMask),b=subject(secondMask);
        int w=target.getWidth(),h=target.getHeight(),sw=donor.getWidth(),sh=donor.getHeight();
        RectF src=new RectF(a.left*sw/(float)firstMask.getWidth(),a.top*sh/(float)firstMask.getHeight(),
                a.right*sw/(float)firstMask.getWidth(),a.bottom*sh/(float)firstMask.getHeight());
        float left=b.left*w/(float)secondMask.getWidth(),right=w-b.right*w/(float)secondMask.getWidth();
        float scale=Math.min((b.height()*h/(float)secondMask.getHeight())/src.height(),Math.max(left,right)*.96f/src.width());
        if(scale*src.height()<h*.18f)throw new IOException("옆에 한 사람이 들어갈 여백이 있는 두 번째 사진을 선택하세요");
        float x=left>right?(left-src.width()*scale)/2:w-right+(right-src.width()*scale)/2;
        float y=b.bottom*h/(float)secondMask.getHeight()-src.height()*scale;
        Bitmap result=target.copy(Bitmap.Config.ARGB_8888,true);Canvas cv=new Canvas(result);Paint p=new Paint(Paint.FILTER_BITMAP_FLAG);
        int layer=cv.saveLayer(null,null);RectF frame=new RectF(x-src.left*scale,y-src.top*scale,x+(sw-src.left)*scale,y+(sh-src.top)*scale);
        cv.drawBitmap(donor,null,frame,p);p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));cv.drawBitmap(firstMask,null,frame,p);cv.restoreToCount(layer);return result;
    }
}
