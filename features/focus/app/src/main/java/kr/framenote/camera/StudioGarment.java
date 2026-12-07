package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.io.IOException;
import java.util.Arrays;

/** Transfers visible fabric on a continuous torso-aligned plane. Gaps never become texture samples. */
final class StudioGarment {
    private static final int EDGE=224;
    private static final String MISMATCH="두 의상의 형태나 자세 차이가 커요. 비슷한 방향의 사진이나 같은 종류의 옷을 선택해 주세요.";

    private static final class Matte {
        final int w,h;
        final int[] a;
        final boolean[] forearms;
        final float photoX,photoY;
        float xx=1,xy=0,waist=Float.NaN,torso=Float.NaN,shoulder=Float.NaN;
        float left,right,top,bottom;
        Matte(Bitmap photo,Bitmap mask,Guide.Pose pose)throws IOException{
            if(mask==null)throw new IOException("옷 영역을 확인할 수 없어요.");
            float scale=Math.min(1,EDGE/(float)Math.max(photo.getWidth(),photo.getHeight()));
            w=Math.max(1,Math.round(photo.getWidth()*scale));h=Math.max(1,Math.round(photo.getHeight()*scale));
            photoX=photo.getWidth()/(float)w;photoY=photo.getHeight()/(float)h;
            int[] colors=sample(mask,w,h);a=new int[w*h];forearms=new boolean[w*h];
            for(int i=0;i<a.length;i++){int alpha=Color.alpha(colors[i]);a[i]=alpha>=80?alpha:0;}
            if(pose!=null&&pose.person){
                protect(pose);
                if(pose.has(5)&&pose.has(6)&&pose.has(11)&&pose.has(12)){
                    float sx=pose.mean(1,5,6)*w,sy=pose.mean(0,5,6)*h;
                    float hx=pose.mean(1,11,12)*w,hy=pose.mean(0,11,12)*h;
                    float dx=hx-sx,dy=hy-sy,length=(float)Math.hypot(dx,dy);
                    if(dy>h*.06f && Math.abs(dx)<dy*.9f){
                        xx=dy/length;xy=-dx/length;
                        shoulder=-xy*sx+xx*sy;torso=length;waist=shoulder+.89f*length;
                    }
                }
            }
            cleanComponents();
            float[] us=new float[a.length],vs=new float[a.length];int count=0;
            for(int y=0;y<h;y++)for(int x=0;x<w;x++)if(a[y*w+x]>=128){
                us[count]=xx*x+xy*y;vs[count]=-xy*x+xx*y;count++;
            }
            if(count<54)throw new IOException("선명하고 넓게 보이는 옷을 선택해 주세요.");
            Arrays.sort(us,0,count);Arrays.sort(vs,0,count);
            int trim=count/100;
            left=us[trim];right=us[count-1-trim];top=vs[trim];bottom=vs[count-1-trim];
            if(right-left<6 || bottom-top<6)throw new IOException(MISMATCH);
        }
        private void protect(Guide.Pose p){
            float span=p.has(5)&&p.has(6)?(float)Math.hypot((p.p[5][1]-p.p[6][1])*w,(p.p[5][0]-p.p[6][0])*h):Math.min(w,h)*.22f;
            if(p.has(0))ellipse(p.p[0][1]*w,p.p[0][0]*h,span*.34f,span*.43f);
            for(int i:new int[]{9,10})if(p.has(i)){
                int elbow=i-2;
                float x=p.p[i][1]*w,y=p.p[i][0]*h;
                float dx=p.has(elbow)?(p.p[i][1]-p.p[elbow][1])*w:0;
                float dy=p.has(elbow)?(p.p[i][0]-p.p[elbow][0])*h:0;
                float length=(float)Math.hypot(dx,dy);
                if(length>0){
                    // Used only to explain missing reverse coverage. Cloth pixels on sleeves are still eligible for rendering.
                    float radius=span*.12f,ex=x-dx,ey=y-dy;
                    for(int row=Math.max(0,(int)(Math.min(y,ey)-radius));row<Math.min(h,Math.max(y,ey)+radius+1);row++)
                        for(int col=Math.max(0,(int)(Math.min(x,ex)-radius));col<Math.min(w,Math.max(x,ex)+radius+1);col++){
                            float t=Math.max(0,Math.min(1,((col-ex)*dx+(row-ey)*dy)/(length*length)));
                            if(Math.hypot(col-ex-t*dx,row-ey-t*dy)<=radius)forearms[row*w+col]=true;
                        }
                    x+=dx/length*span*.065f;y+=dy/length*span*.065f;
                }
                ellipse(x,y,span*.12f,span*.12f);
            }
            for(int ankle:new int[]{15,16})if(p.has(ankle)){
                float x=p.p[ankle][1]*w,y=p.p[ankle][0]*h;
                for(int row=Math.max(0,(int)y);row<h;row++)for(int col=Math.max(0,(int)(x-span*.42f));col<Math.min(w,x+span*.42f+1);col++)
                    a[row*w+col]=0;
            }
        }
        private void ellipse(float cx,float cy,float rx,float ry){
            if(rx<1||ry<1)return;
            for(int y=Math.max(0,(int)(cy-ry));y<Math.min(h,cy+ry+1);y++)for(int x=Math.max(0,(int)(cx-rx));x<Math.min(w,cx+rx+1);x++){
                float dx=(x-cx)/rx,dy=(y-cy)/ry;if(dx*dx+dy*dy<=1)a[y*w+x]=0;
            }
        }
        private void cleanComponents()throws IOException{
            int[] label=new int[a.length],queue=new int[a.length];
            int[] size=new int[a.length+1],x1=new int[size.length],x2=new int[size.length],y1=new int[size.length],y2=new int[size.length];
            int next=0,main=0;
            for(int i=0;i<a.length;i++){
                if(a[i]==0||label[i]!=0)continue;
                int id=++next,head=0,tail=1;queue[0]=i;label[i]=id;x1[id]=w;y1[id]=h;
                while(head<tail){
                    int n=queue[head++],x=n%w,y=n/w;
                    x1[id]=Math.min(x1[id],x);x2[id]=Math.max(x2[id],x);
                    y1[id]=Math.min(y1[id],y);y2[id]=Math.max(y2[id],y);
                    if(x>0&&label[n-1]==0&&a[n-1]>0){label[n-1]=id;queue[tail++]=n-1;}
                    if(x+1<w&&label[n+1]==0&&a[n+1]>0){label[n+1]=id;queue[tail++]=n+1;}
                    if(y>0&&label[n-w]==0&&a[n-w]>0){label[n-w]=id;queue[tail++]=n-w;}
                    if(y+1<h&&label[n+w]==0&&a[n+w]>0){label[n+w]=id;queue[tail++]=n+w;}
                }
                size[id]=tail;if(tail>size[main])main=id;
            }
            boolean[] keep=new boolean[next+1];
            for(int id=1;id<=next;id++){
                int gapX=Math.max(0,Math.max(x1[id]-x2[main],x1[main]-x2[id]));
                int gapY=Math.max(0,Math.max(y1[id]-y2[main],y1[main]-y2[id]));
                int width=x2[id]-x1[id]+1,height=y2[id]-y1[id]+1;
                keep[id]=id==main||size[id]>=Math.max(22,size[main]*.085f)&&gapX<=w*.055f&&gapY<=h*.085f
                        &&size[id]>=Math.max(width,height)*2.8f;
                if(!keep[id]&&size[id]>size[main]*.48f)throw new IOException("한 사람의 옷만 선택해 주세요.");
            }
            for(int i=0;i<a.length;i++)if(!keep[label[i]])a[i]=0;
            int[] original=a.clone();
            for(int y=1;y+1<h;y++)for(int x=1;x+1<w;x++){
                int i=y*w+x;
                a[i]=Math.min(original[i],(2*original[i]+original[i-1]+original[i+1]+original[i-w]+original[i+w])/6);
            }
        }
        float opacity(float x,float y){
            if(x<0||y<0||x>w-1||y>h-1)return 0;
            int ix=(int)x,iy=(int)y,jx=Math.min(w-1,ix+1),jy=Math.min(h-1,iy+1);
            float fx=x-ix,fy=y-iy;
            return ((1-fy)*((1-fx)*a[iy*w+ix]+fx*a[iy*w+jx])+fy*((1-fx)*a[jy*w+ix]+fx*a[jy*w+jx]))/255f;
        }
    }

    private static final class Warp {
        final Matte to;
        final float ux,uy,vx,vy,u0,v0,scaleX,upper,lower,fromWaist,toWaist;
        Warp(Matte from,Matte to,float across,float along)throws IOException{
            this.to=to;scaleX=across*(to.right-to.left)/(from.right-from.left);
            boolean anatomical=Float.isFinite(from.waist)&&Float.isFinite(to.waist);
            if(anatomical){
                float fromEnd=(from.bottom-from.shoulder)/from.torso,toEnd=(to.bottom-to.shoulder)/to.torso;
                if(Math.abs(fromEnd-toEnd)>.73f||Math.abs((from.top-from.shoulder)/from.torso-(to.top-to.shoulder)/to.torso)>.65f)
                    throw new IOException(MISMATCH);
            }
            boolean split=anatomical&&inside(from)&&inside(to);
            fromWaist=split?from.waist:(from.top+from.bottom)*.5f;
            toWaist=split?to.waist:(to.top+to.bottom)*.5f;
            upper=along*(toWaist-to.top)/(fromWaist-from.top);lower=along*(to.bottom-toWaist)/(from.bottom-fromWaist);
            if(scaleX/Math.min(upper,lower)>1.55f || Math.max(upper,lower)/scaleX>1.55f ||
                Math.max(lower/upper,upper/lower)>1.65f)throw new IOException(MISMATCH);
            ux=from.xx;uy=from.xy;vx=-from.xy;vy=from.xx;
            u0=(to.left+to.right-(from.left+from.right)*scaleX)*.5f;v0=fromWaist;
        }
        private boolean inside(Matte m){float t=(m.waist-m.top)/(m.bottom-m.top);return t>.17f&&t<.83f;}
        float u(float x,float y){return (ux*x+uy*y)*scaleX+u0;}
        float v(float x,float y){float d=vx*x+vy*y-v0;return toWaist+d*(d<0?upper:lower);}
        float x(float u,float v){return to.xx*u-to.xy*v;}
        float y(float u,float v){return to.xy*u+to.xx*v;}
        float coverage(Matte from,float minimum,boolean explainOcclusion){
            int[] area=new int[4],mapped=new int[4];int n=0,match=0,hidden=0;
            for(int y=0;y<from.h;y++)for(int x=0;x<from.w;x++)if(from.a[y*from.w+x]>=160){
                float v1=vx*x+vy*y,tu=u(x,y),tv=v(x,y);
                int band=Math.min(3,Math.max(0,(int)(4*(v1-from.top)/(from.bottom-from.top))));
                n++;area[band]++;
                float px=x(tu,tv),py=y(tu,tv);
                if(to.opacity(px,py)>=.56f){match++;mapped[band]++;}
                else if(explainOcclusion && px>=0 && py>=0 && px<=to.w-1 && py<=to.h-1 && to.forearms[Math.round(py)*to.w+Math.round(px)]){
                    hidden++;mapped[band]++;
                }
            }
            float covered=match+Math.min(hidden,n*.20f);
            if(n<40||covered<n*minimum)return -1;
            for(int i=0;i<4;i++)if(area[i]>=n*.10f&&mapped[i]<area[i]*(minimum-.16f))return -1;
            return covered/n;
        }
    }

    // Compare a few coherent fabric crops. Filling individual edge pixels from their nearest donor
    // would stretch the same stripe into a solid band. Each candidate remains continuous everywhere.
    private static Warp aligned(Matte target,Matte donor)throws IOException{
        Warp best=null;float bestScore=-1;
        for(float across:new float[]{1f,.95f,.90f,.85f})for(float along:new float[]{1f,.96f,.92f}){
            Warp forward,inverse;
            try{forward=new Warp(target,donor,across,along);inverse=new Warp(donor,target,1/across,1/along);}
            catch(IOException incompatible){continue;}
            float coverage=forward.coverage(target,.82f,false);
            if(coverage<0)continue;
            float reverse=inverse.coverage(donor,.70f,true);
            if(reverse<0)continue;
            float score=coverage+reverse*.15f-.12f*(2-across-along);
            if(score>bestScore){best=forward;bestScore=score;}
            if(across==1&&along==1&&coverage>=.995f)return forward;
        }
        if(best==null)throw new IOException(MISMATCH);
        return best;
    }

    private static final String SCOPE_HINT="상의인지 하의인지 확실하지 않아요. 세부 조정의 범위에서 상의나 하의를 선택해 주세요.";

    /** Try the intact outfit first. Only a recognizable isolated piece can select one half of a person. */
    static Bitmap transferOutfit(Bitmap target,Bitmap reference,Bitmap targetMask,Bitmap donorMask,Guide.Pose subject,Guide.Pose donor,int amount)throws IOException{
        try{return transfer(target,reference,targetMask,donorMask,subject,donor,amount);}
        catch(IOException wholeFailure){
            if(subject==null||!subject.person||!(subject.has(5)||subject.has(6))||!(subject.has(11)||subject.has(12)))throw wholeFailure;
            Matte body=new Matte(target,targetMask,subject),product=new Matte(reference,donorMask,donor);
            if(!Float.isFinite(body.waist)||body.bottom<body.waist+.32f*body.torso||body.top>body.waist-.40f*body.torso)throw wholeFailure;
            int part=recognizePart(product);
            if(part==0)throw new IOException(SCOPE_HINT,wholeFailure);
            Bitmap section=partMask(target,targetMask,subject,part>0);
            try{return transfer(target,reference,section,donorMask,subject,donor,amount);}
            catch(IOException incompatible){throw new IOException(SCOPE_HINT,incompatible);}
            finally{section.recycle();}
        }
    }
    // Positive = top, negative = bottom. Generic rectangles and long dresses are deliberately ambiguous.
    private static int recognizePart(Matte garment){
        if(Float.isFinite(garment.waist)){
            if(garment.bottom<garment.waist+.27f*garment.torso && garment.top<garment.waist-.45f*garment.torso)return 1;
            if(garment.top>garment.waist-.24f*garment.torso && garment.bottom>garment.waist+.5f*garment.torso)return -1;
            return 0;
        }
        int minY=garment.h,maxY=-1;
        int[] widths=new int[garment.h],gap=new int[garment.h];
        for(int y=0;y<garment.h;y++){
            int lo=garment.w,hi=-1;
            for(int x=0;x<garment.w;x++)if(garment.a[y*garment.w+x]>=128){lo=Math.min(lo,x);hi=x;}
            if(hi<=lo)continue;
            minY=Math.min(minY,y);maxY=y;widths[y]=hi-lo+1;
            for(int x=lo+widths[y]/3;x<=hi-widths[y]/3;x++)if(garment.a[y*garment.w+x]<80)gap[y]++;
        }
        int span=maxY-minY+1;
        if(span<8)return 0;
        float sleeve=spanQuantile(widths,minY,span,.18f,.62f,.8f);
        float hem=spanQuantile(widths,minY,span,.73f,.93f,.5f);
        float waistWidth=spanQuantile(widths,minY,span,.04f,.25f,.6f);
        float middle=spanQuantile(widths,minY,span,.36f,.60f,.5f);
        if(sleeve>hem*1.15f && sleeve>span*.88f)return 1;
        if(hem>waistWidth*1.23f && middle>waistWidth*1.05f && sleeve<hem*1.07f)return -1;
        int parted=0;for(int y=minY+span*2/3;y<=maxY;y++)if(gap[y]>widths[y]*.07f)parted++;
        return parted>span*.19f && sleeve<span*.80f?-1:0;
    }
    private static float spanQuantile(int[] values,int first,int length,float lo,float hi,float quantile){
        int[] selected=Arrays.copyOfRange(values,first+(int)(lo*length),first+Math.max((int)(lo*length)+1,(int)(hi*length)));
        Arrays.sort(selected);return selected[(int)((selected.length-1)*quantile)];
    }

    static Bitmap partMask(Bitmap target,Bitmap clothing,Guide.Pose pose,boolean upper){
        int w=clothing.getWidth(),h=clothing.getHeight();
        int[] alpha=new int[w*h];clothing.getPixels(alpha,0,w,0,0,w,h);
        float hip=pose.mean(0,11,12),shoulder=pose.mean(0,5,6),torso=Math.max(.04f,hip-shoulder);
        float cutoff=hip+(upper?-.10f:.05f)*torso;
        // Locate an actual change of cloth near the hips when multiple neighbouring columns agree.
        int grid=128;int[] rgb=sample(target,grid,grid),matte=sample(clothing,grid,grid);
        int cx=Math.round(grid*pose.mean(1,11,12)),half=Math.max(5,Math.round(grid*(pose.has(5)&&pose.has(6)?Math.abs(pose.p[5][1]-pose.p[6][1])*.36f:.09f)));
        int reach=Math.max(1,Math.round(grid*torso*.035f));
        float strongest=22;int split=-1;
        for(int y=Math.max(reach,Math.round(grid*(hip-.17f*torso)));y<=Math.min(grid-reach-1,Math.round(grid*(hip+.10f*torso)));y++){
            int[] contrast=new int[2*half+1];int seen=0;
            for(int x=Math.max(0,cx-half);x<=Math.min(grid-1,cx+half);x++){
                int before=(y-reach)*grid+x,after=(y+reach)*grid+x;
                if(Color.alpha(matte[before])>=160 && Color.alpha(matte[after])>=160)contrast[seen++]=distance(rgb[before],rgb[after]);
            }
            if(seen<half)continue;
            Arrays.sort(contrast,0,seen);float score=contrast[(seen-1)/3];
            if(score>strongest){strongest=score;split=y;}
        }
        if(split>=0)cutoff=(split+.5f)/grid;
        int line=Math.round(cutoff*h);
        for(int y=0;y<h;y++)if(upper?y>=line:y<line)Arrays.fill(alpha,y*w,(y+1)*w,0);
        return Bitmap.createBitmap(alpha,w,h,Bitmap.Config.ARGB_8888);
    }

    static Bitmap transfer(Bitmap target,Bitmap reference,Bitmap targetMask,Bitmap donorMask,Guide.Pose targetPose,Guide.Pose donorPose,int amount)throws IOException{
        if(amount<=0)return target.copy(Bitmap.Config.ARGB_8888,true);
        Matte dst=new Matte(target,targetMask,targetPose),src=new Matte(reference,donorMask,donorPose);
        Warp map=aligned(dst,src);
        if(map.scaleX*src.photoX/dst.photoX<.23f)throw new IOException("참고 의상을 더 크게 찍은 사진을 선택해 주세요.");
        int w=target.getWidth(),h=target.getHeight(),rw=reference.getWidth(),rh=reference.getHeight();
        int[] donor=new int[rw*rh],row=new int[w];reference.getPixels(donor,0,rw,0,0,rw,rh);
        int[] low=sample(target,dst.w,dst.h);float sum=0;int n=0;
        for(int i=0;i<low.length;i++)if(dst.a[i]>=160){sum+=StudioEffects.luma(low[i]);n++;}
        float average=sum/Math.max(1,n);
        Bitmap out=target.copy(Bitmap.Config.ARGB_8888,true);
        try{
            for(int y=0;y<h;y++){
                StudioEffects.check();float dy=(y+.5f)/dst.photoY-.5f;
                target.getPixels(row,0,w,0,y,w,1);
                for(int x=0;x<w;x++){
                    float dx=(x+.5f)/dst.photoX-.5f,alpha=dst.opacity(dx,dy);
                    if(alpha<=.28f)continue;
                    float u=map.u(dx,dy),v=map.v(dx,dy),sx=map.x(u,v),sy=map.y(u,v);
                    float confidence=src.opacity(sx,sy);
                    if(confidence<=.52f)continue;
                    int tintPixel=bilinear(donor,rw,rh,(sx+.5f)*src.photoX-.5f,(sy+.5f)*src.photoY-.5f);
                    int old=row[x],pixel=low[Math.max(0,Math.min(dst.h-1,Math.round(dy)))*dst.w+Math.max(0,Math.min(dst.w-1,Math.round(dx)))];
                    float light=1+Math.max(-.17f,Math.min(.17f,(StudioEffects.luma(pixel)-average)/290f));
                    int fabric=Color.rgb(StudioEffects.clamp(Color.red(tintPixel)*light),StudioEffects.clamp(Color.green(tintPixel)*light),StudioEffects.clamp(Color.blue(tintPixel)*light));
                    int blend=Math.round(Math.min(1,(alpha-.28f)/.64f)*Math.min(1,(confidence-.52f)/.38f)*2.55f*amount);
                    row[x]=StudioEffects.blend(old,fabric,Math.min(255,blend));
                }
                out.setPixels(row,0,w,0,y,w,1);
            }
            return out;
        }catch(RuntimeException|Error e){out.recycle();throw e;}
    }
    private static int bilinear(int[] pixels,int w,int h,float x,float y){
        x=Math.max(0,Math.min(w-1,x));y=Math.max(0,Math.min(h-1,y));
        int ix=(int)x,iy=(int)y,jx=Math.min(w-1,ix+1),jy=Math.min(h-1,iy+1),fx=Math.round((x-ix)*255);
        return StudioEffects.blend(StudioEffects.blend(pixels[iy*w+ix],pixels[iy*w+jx],fx),
                StudioEffects.blend(pixels[jy*w+ix],pixels[jy*w+jx],fx),Math.round((y-iy)*255));
    }
    private static int[] sample(Bitmap image,int w,int h){
        Bitmap small=Bitmap.createScaledBitmap(image,w,h,true);
        int[] pixels=new int[w*h];small.getPixels(pixels,0,w,0,0,w,h);if(small!=image)small.recycle();
        return pixels;
    }

    /** Conservative product-shot fallback. Border agreement and foreground size must both support it. */
    static Bitmap flatGarment(Bitmap photo)throws IOException{
        float factor=Math.min(1,EDGE/(float)Math.max(photo.getWidth(),photo.getHeight()));
        int w=Math.max(1,Math.round(photo.getWidth()*factor)),h=Math.max(1,Math.round(photo.getHeight()*factor));
        if(w<12||h<12)throw new IOException(MISMATCH);
        int[] pixels=sample(photo,w,h);int[] border=new int[2*w+2*h];int n=0;
        for(int x=0;x<w;x++){border[n++]=pixels[x];border[n++]=pixels[(h-1)*w+x];}
        for(int y=0;y<h;y++){border[n++]=pixels[y*w];border[n++]=pixels[y*w+w-1];}
        int[] channels=new int[n];int bg=0;
        for(int shift:new int[]{16,8,0}){
            for(int i=0;i<n;i++)channels[i]=(border[i]>>shift)&255;
            Arrays.sort(channels);bg|=channels[n/2]<<shift;
        }
        int stable=0;for(int c:border)if(distance(c,bg)<24)stable++;
        if(stable<n*.91f)throw new IOException("단색 배경의 의상 사진을 선택하거나 참고 영역을 칠해 주세요.");
        int area=0;
        for(int i=0;i<pixels.length;i++){
            int difference=distance(pixels[i],bg),a=StudioEffects.clamp((difference-21)*10);
            if(a>128)area++;pixels[i]=(a<<24)|0xffffff;
        }
        if(area<w*h*.05f||area>w*h*.82f)throw new IOException("의상 외곽이 잘 보이게 참고 영역을 칠해 주세요.");
        return Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
    }
    private static int distance(int c,int other){
        return Math.max(Math.abs(Color.red(c)-Color.red(other)),Math.max(Math.abs(Color.green(c)-Color.green(other)),Math.abs(Color.blue(c)-Color.blue(other))));
    }
}
