package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Matrix;
import android.graphics.RectF;
import java.util.ArrayList;
import java.util.List;

/** Two independently measured bodies. Never split foreground inside the editable band. */
final class PairPortrait {
    interface Joints {
        float[][] read(Bitmap crop) throws Exception;
    }

    // Projected segment/shoulder span outlier fence, tools/fit_pair_arm_guard.py.
    private static final float ARM_LIMIT=1.32f;
    // Torso-normalized fences from the same unpaired study, not shape targets.
    private static final float NARROW_SPAN=.42f, RETRY_ARM_LIMIT=.77f, SIDE_LIMIT=1.20f;
    private static final float MIN_SCORE=.43f, MIN_TORSO_HEIGHT=.10f;

    private final Bitmap image;
    private final int profile,w,h;
    private final int[] pixels;
    private final Joints joints;
    private final RectF leftSource,rightSource;
    private final float leftChin,rightChin;
    // Per-person, per-arm uncertainty in units of image height. Zero for single reads.
    private final float[] leftDrift=new float[2],rightDrift=new float[2];

    // The left crop is always measured first. Keep its original reading
    // and at most two confirmations until the other crop is checked.
    private final List<Guide.Pose> leftReadings=new ArrayList<>(3);
    private int[] sleeveCuts;
    private final int[] guardedWrist={-1,-1};

    private PairPortrait(Bitmap image,Bitmap mask,int profile,Joints joints,RectF left,RectF right,
                         RectF fullLeft,RectF fullRight){
        leftSource=new RectF(left);
        rightSource=new RectF(right);
        // Both nose measurements must land in the overlap. Protect the lower chin.
        leftChin=Math.max(left.bottom,fullLeft.bottom);
        rightChin=Math.max(right.bottom,fullRight.bottom);
        leftSource.intersect(fullLeft);
        rightSource.intersect(fullRight);
        this.image=image;
        this.profile=profile;
        this.joints=joints;
        w=mask.getWidth();
        h=mask.getHeight();
        pixels=new int[w*h];
        mask.getPixels(pixels,0,w,0,0,w,h);
    }

    // The review already includes EXIF and the chosen selfie mirror. Composition
    // rotates in output pixels, so apply it before normalizing each axis.
    static RectF[] mapFaces(RectF first,RectF second,int reviewW,int reviewH,
                            int w,int h,Matrix composition){
        if(reviewW<=0||reviewH<=0||w<=0||h<=0)return null;
        RectF[] boxes={new RectF(first),new RectF(second)};
        for(RectF b:boxes){
            if(!(b.left>=0&&b.top>=0&&b.right<=reviewW&&b.bottom<=reviewH
                    &&b.width()>0&&b.height()>0))return null;
            b.set(b.left/reviewW*w,b.top/reviewH*h,b.right/reviewW*w,b.bottom/reviewH*h);
            if(composition!=null)composition.mapRect(b);
            if(!(b.left>=0&&b.top>=0&&b.right<=w&&b.bottom<=h
                    &&b.width()>0&&b.height()>0))return null;
            b.set(b.left/w,b.top/h,b.right/w,b.bottom/h);
        }
        return boxes;
    }

    static boolean matchesFaces(RectF[] source,List<GroupSelfie.Face> faces){
        if(source==null||source.length!=2||faces==null||faces.size()!=2)return false;
        RectF a=faces.get(0).bounds,b=faces.get(1).bounds;
        if(a.centerX()>b.centerX()){RectF swap=a;a=b;b=swap;}
        RectF left=source[0],right=source[1];
        if(left.centerX()>right.centerX()){RectF swap=left;left=right;right=swap;}
        return left.right<right.left&&a.right<b.left&&sameRegion(left,a)&&sameRegion(right,b);
    }

    static Proportions plan(Bitmap image, Bitmap mask, List<GroupSelfie.Face> faces,
                            int profile, Joints joints) throws Exception {
        return plan(image,mask,faces,null,profile,joints);
    }

    static Proportions plan(Bitmap image, Bitmap mask, List<GroupSelfie.Face> faces,
                            RectF[] source,int profile, Joints joints) throws Exception {
        return plan(image,mask,faces,source,null,profile,joints);
    }

    static Proportions plan(Bitmap image,Bitmap mask,List<GroupSelfie.Face> faces,RectF[] source,
                            List<GroupSelfie.Face> full,int profile,Joints joints)throws Exception{
        if(mask==null)return null;
        return measurePair(image,faces,source,full==null?null:()->full,profile,joints,()->mask,false,null);
    }

    interface FullFaces { List<GroupSelfie.Face> read() throws Exception; }
    interface Matte { Bitmap read() throws Exception; }
    interface Window { Bitmap read(Bitmap crop) throws Exception; }
    private Window window;


    // The detector returns a fresh owned bitmap. A supplied test or replay
    // mask belongs to the caller. Both paths use exactly the same face gates.
    static Proportions detect(Bitmap image,List<GroupSelfie.Face> faces,RectF[] source,FullFaces full,
                              int profile,Joints joints,Matte matte)throws Exception{
        return detect(image,faces,source,full,profile,joints,matte,null);
    }

    static Proportions detect(Bitmap image,List<GroupSelfie.Face> faces,RectF[] source,FullFaces full,
                              int profile,Joints joints,Matte matte,Window window)throws Exception{
        if(source==null&&full==null)return null;
        return measurePair(image,faces,source,full,profile,joints,matte,true,window);
    }

    private static Proportions measurePair(Bitmap image,List<GroupSelfie.Face> faces,RectF[] source,
                                           FullFaces recheck,int profile,Joints joints,
                                           Matte matte,boolean ownsMask,Window window)throws Exception{
        if(faces==null||faces.size()!=2)return null;
        GroupSelfie.Face a=faces.get(0),b=faces.get(1);
        if(a.bounds.centerX()>b.bounds.centerX()){GroupSelfie.Face swap=a;a=b;b=swap;}
        if(!(a.score>=.76f && b.score>=.76f && a.bounds.left>=0 && b.bounds.right<=1
                && a.bounds.top>=0 && b.bounds.top>=0 && a.bounds.bottom<=1 && b.bounds.bottom<=1
                && a.bounds.height()>0 && b.bounds.height()>0
                && a.bounds.width()>0 && b.bounds.width()>0 && a.bounds.right<b.bounds.left))return null;
        RectF left=a.bounds,right=b.bounds;
        if(source!=null){
            if(!matchesFaces(source,faces))return null;
            left=source[0];right=source[1];
            if(left.centerX()>right.centerX()){RectF swap=left;left=right;right=swap;}
        }
        RectF fullLeft=left,fullRight=right;
        if(recheck!=null){
            List<GroupSelfie.Face> full=recheck.read();
            if(!matchesFaces(new RectF[]{left,right},full))return null;
            fullLeft=full.get(0).bounds;
            fullRight=full.get(1).bounds;
            if(fullLeft.centerX()>fullRight.centerX()){
                RectF swap=fullLeft;fullLeft=fullRight;fullRight=swap;
            }
            if(source!=null&&(!sameRegion(a.bounds,fullLeft)||!sameRegion(b.bounds,fullRight)))return null;
        }
        Bitmap mask=matte.read();
        if(mask==null)return null;
        PairPortrait pair;
        try{
            pair=new PairPortrait(image,mask,profile,joints,left,right,fullLeft,fullRight);
        }finally{
            // Only the copied alpha pixels are needed during pose inference.
            if(ownsMask&&mask!=image)mask.recycle();
        }
        pair.window=window;
        return pair.splitPair(a.bounds,b.bounds);
    }

    // Two detections at each scale need not describe the same two people.
    // Match in normalized image space, independently of detector ordering.
    private static boolean sameRegion(RectF a,RectF b){
        return a.contains(b.centerX(),b.centerY())&&b.contains(a.centerX(),a.centerY())
                &&Math.max(a.width(),b.width())<=2*Math.min(a.width(),b.width())
                &&Math.max(a.height(),b.height())<=2*Math.min(a.height(),b.height());
    }

    private Proportions splitPair(RectF a,RectF b)throws Exception{
        // Inspect the original matte. Even a thin bridge might be fingers lost at 128px.
        int best=0,end=0,run=0;
        for(int x=(int)Math.ceil(a.right*w);x<(int)(b.left*w);x++){
            boolean clear=true;
            for(int y=0;y<h;y++)if((pixels[y*w+x]>>>24)>35){clear=false;break;}
            run=clear?run+1:0;
            if(run>best){best=run;end=x+1;}
        }
        int required=Math.max(4,(int)Math.ceil(.04f*w));
        if(best<required)return joinedPair(a,b,required);
        int split=end-best/2;
        int mid=Math.round(image.getWidth()*(split/(float)w));
        if(mid<16||image.getWidth()-mid<16)return null;
        Guide.Pose left=measure(a,0,mid,null);
        if(left==null)return null;
        Guide.Pose right=measure(b,mid,image.getWidth(),null);
        if(right==null)return null;
        return combine(a,b,left,right,split,0,1,0,0,0);
    }

    // A clasp above the heads can connect two otherwise separate figures. Let the
    // detector see across the join, but pin that entire band in both saved mattes.
    private static final class Clasp {
        final float center,margin,handScale;
        final int top,bottom;
        Clasp(float center,float margin,float handScale,int top,int bottom){
            this.handScale=handScale;
            this.center=center;
            this.margin=margin;
            this.top=top;
            this.bottom=bottom;
        }
    }

    // Trim only substantial empty margins for pose inference. Include the
    // overlapping hand strip on both sides, even at soft mask edges.
    private Clasp claspCrop(RectF face,int start,int end,float center,float margin,float handScale){
        int width=image.getWidth(),height=image.getHeight();
        int from=(int)Math.floor(start*(double)w/width);
        int to=(int)Math.ceil(end*(double)w/width);
        int first=0,last=h;
        while(first<(int)(face.top*h)&&emptyRow(first,from,to))first++;
        while(last>Math.ceil(face.bottom*h)&&emptyRow(last-1,from,to))last--;
        int padding=(int)Math.ceil(.5f*face.height()*height);
        int top=(int)(first*(double)height/h)-padding;
        int bottom=(int)Math.ceil(last*(double)height/h)+padding;
        if(top<2*padding)top=0;
        if(height-bottom<2*padding)bottom=height;
        // The model pads to a square. A wider crop cannot gain resolution
        // from further vertical trimming.
        if(bottom-top<=end-start)return new Clasp(center,margin,handScale,0,height);
        return new Clasp(center,margin,handScale,top,bottom);
    }

    private boolean emptyRow(int row,int from,int to){
        for(int x=from;x<to;x++)if((pixels[row*w+x]>>>24)>35)return false;
        return true;
    }

    // A pair of isolated specks below the subjects is not a torso gap.
    // Require the same two solid neighbours as the outer jacket probes.
    private boolean hasCloth(int y,int from,int to){
        int end=y*w+to;
        for(int i=y*w+from+1;i<end;i++){
            if((pixels[i]>>>24)>=155&&(pixels[i-1]>>>24)>=155)return true;
        }
        return false;
    }

    private boolean separatedRow(int y,int split,int pad){
        return emptyRow(y,split-pad,split+pad)
                &&hasCloth(y,0,split-pad)&&hasCloth(y,split+pad,w);
    }

    // The hand midpoint can fall inside one wide silhouette. Only consider a
    // lateral gap when the middle belongs continuously to one strong side.
    // A stray arm, soft island or isolated contact cannot move the divider.
    private boolean offsetRow(int y,int split,int pad,int offset){
        int start=split-Math.abs(offset)-pad,end=split+Math.abs(offset)+pad;
        int from=offset>0?start:split-1,to=offset>0?split+1:end;
        for(int x=from;x<to;x++)if((pixels[y*w+x]>>>24)<155)return false;
        return separatedRow(y,split+offset,pad);
    }

    // Each candidate must hold for one continuous interval. Before inference
    // require at least one torso's height, afterwards require every measured row.
    private int divider(int first,int end,int required,int split,int pad,int offset){
        int mid=0,left=0,right=0;
        for(int y=first;y<end;y++){
            if(separatedRow(y,split,pad)){
                if(++mid>=required)return split;
                left=right=0;
            }else{
                mid=0;
                if(offset<=pad)continue;
                left=offsetRow(y,split,pad,-offset)?left+1:0;
                right=offsetRow(y,split,pad,offset)?right+1:0;
                if(left>=required)return split-offset;
                if(right>=required)return split+offset;
            }
        }
        int inner=interiorDivider(first,end,required,split,pad,offset);
        if(inner>=0||offset<=pad)return inner;
        // A far jacket can stay entirely outside the probes. Require
        // the same outer lane and distant side for the full interval.
        // The whole overlap stays pinned, as in the offset case.
        left=right=0;
        for(int y=first;y<end;y++){
            left=wideRow(y,split,pad,offset,-1)?left+1:0;
            right=wideRow(y,split,pad,offset,1)?right+1:0;
            if(left>=required)return split-offset;
            if(right>=required)return split+offset;
        }
        return -1;
    }

    private boolean wideRow(int y,int split,int pad,int offset,int side){
        int row=y*w;
        int lane=split+side*offset;
        if(!emptyRow(y,lane-pad,lane+pad))return false;
        // Start at the two sides of the clear lane. On the far side
        // there must be no specks even beyond the usual cloth probe.
        int far=side>0?lane+pad:lane-pad-1;
        int limit=(int)((side>0?rightSource:leftSource).centerX()*w);
        int x=far;
        while((limit-x)*side>0&&(pixels[row+x]>>>24)<=35)x+=side;
        if((x-far)*side<=pad||!jacketEdge(row,x,limit,side,pad,false))return false;
        // The near silhouette must stay solid all the way back to the
        // opposite probe. Do not step past any isolated arm or finger.
        x=side>0?lane-pad-1:lane+pad;
        int near=side>0?split-offset-pad:split+offset+pad-1;
        while((x-near)*side>0&&(pixels[row+x]>>>24)<=35)x-=side;
        return jacketEdge(row,x,near,-side,pad,true);
    }

    private boolean jacketEdge(int row,int x,int limit,int step,int pad,boolean continuous){
        // An antialiased boundary must rise strictly towards the cloth.
        int previous=35,soft=0,solid=0;
        for(;(limit-x)*step>=0;x+=step){
            int alpha=pixels[row+x]>>>24;
            if(alpha>=155){
                if(++solid>=2&&!continuous)return true;
            }else{
                if(solid!=0||alpha<=previous||++soft>pad)return false;
                previous=alpha;
            }
        }
        return solid>=2;
    }

    // The probe bounds limit where we can split, not where a jacket
    // must start. Look just beyond a clear edge for two solid columns.
    // Never look past a weak island or move the editable boundary.
    private boolean clothBeyond(int row,int edge,int step,int pad){
        // A translucent last cell inside the probe can only be
        // antialiasing if the jacket touches it on the very next cell.
        int limit=(pixels[row+edge-step]>>>24)>35?0:pad;
        for(int i=0;i<=limit;i++,edge+=step){
            if(edge<1||edge>=w-1)return false;
            int alpha=pixels[row+edge]>>>24;
            if(alpha>35)return alpha>=155&&(pixels[row+edge+step]>>>24)>=155;
        }
        return false;
    }

    // A gap between the three probes can be wide enough even when neither
    // probe fits. Require strong clothing on both sides, a single clear run
    // and the SAME clear columns for the entire interval. Never stitch a path
    // around an arm. As for the outer probes the whole shared strip stays pinned.
    private int interiorDivider(int first,int end,int required,int split,int pad,int offset){
        if(offset<=pad+1)return -1;
        int from=split-offset-pad,to=split+offset+pad;
        if(from<1||to>=w)return -1;
        int[] runs=new int[2*offset+1];
        for(int y=first;y<end;y++){
            int row=y*w,left=from,right=to;
            while(left<to&&(pixels[row+left]>>>24)>=155)left++;
            while(right>left&&(pixels[row+right-1]>>>24)>=155)right--;
            // The midpoint can lie inside an asymmetric gap without the
            // full centered probe fitting. The run counters below still
            // require the same full-width corridor on every measured row.
            if(right-left<2*pad
                    ||(left==from+1&&(pixels[row+from-1]>>>24)<155)
                    ||(right==to-1&&(pixels[row+to]>>>24)<155)
                    ||(left==from&&!clothBeyond(row,from-1,-1,pad))
                    ||(right==to&&!clothBeyond(row,to,1,pad))){
                java.util.Arrays.fill(runs,0);
                continue;
            }
            // Exclude a single antialiased pixel at each fabric edge.
            if((pixels[row+left]>>>24)>35)left++;
            if((pixels[row+right-1]>>>24)>35)right--;
            if(right-left<2*pad||!emptyRow(y,left,right)){
                java.util.Arrays.fill(runs,0);
                continue;
            }
            // Select by distance, not scan order. The selected axis is
            // also used to verify that the two sides converge below.
            int best=-1;
            for(int i=0;i<runs.length;i++){
                int x=split-offset+i;
                if(x-pad<left||x+pad>right)runs[i]=0;
                else if(++runs[i]>=required&&(best<0||Math.abs(x-split)<Math.abs(best-split)))best=x;
            }
            if(best>=0)return best;
        }
        return -1;
    }

    // Only for detector crops. Track a single empty channel bounded by
    // two solid sleeves below the clasp, even when one sleeve crosses the
    // midpoint. Never assign these pixels to either editable silhouette.
    private int[] traceSleeves(RectF a,RectF b,int split,float margin){
        int radius=(int)(margin*w);
        int first=split-radius,end=split+radius;
        int chin=(int)(Math.min(a.bottom,b.bottom)*h);
        int limit=Math.min(h,chin+(int)(.5f*Math.min(a.height(),b.height())*h));
        int handEnd=(int)(Math.min(a.centerY(),b.centerY())*h);
        int[] cuts=null;
        int pinch=-1;
        int run=0,opening=-1,priorLeft=0,priorRight=0,older=0,previous=0;
        boolean joined=false;
        for(int y=0;y<limit;y++){
            // A sloped sleeve can cross the split below the chin. Only
            // continue a proven channel here, never start one on clothing.
            if(y>=chin&&run<3&&(pinch<0||opening<0))break;
            int base=y*w;
            if(!joined){
                joined=(pixels[base+split-1]>>>24)>=155&&(pixels[base+split]>>>24)>=155;
                continue;
            }
            // A continuous channel can straddle the midpoint between two
            // sloping sections. Test the entire gap, not just its center.
            int l=first,r=end;
            while(l<end&&(pixels[base+l]>>>24)>=155)l++;
            // Fingers may enclose an opening longer than three rows.
            // If the entire strip rejoins above both face centers, retain
            // the clasp until the sleeves actually separate below it.
            if(l==end&&opening>=0&&cuts!=null&&y<handEnd)
                java.util.Arrays.fill(cuts,opening,y,0);
            while(r>l&&(pixels[base+r-1]>>>24)>=155)r--;
            // A narrow neck interrupts the three-row evidence for a cut,
            // but can still connect both lobes of the same finger hole.
            if(opening>=0&&y<handEnd&&r-l<=2&&l<priorRight&&r>priorLeft){
                run=0;
                priorLeft=l;
                priorRight=r;
                continue;
            }
            // A confirmed gap may widen all the way to one crop edge.
            // Verify the missing sleeve just outside, but keep the cut
            // inside the shared strip. Never start a trace this way.
            if(l-first<2||end-r<2){
                boolean anchored=run>=3&&l<priorRight&&r>priorLeft;
                if(!anchored||!sleeveEdge(base,first,end,l,r)){
                    run=0;
                    opening=-1;
                    continue;
                }
            }
            // A one- or two-row neck may straddle the chin. Carry only
            // continuity, never a cut, until three wide rows confirm it.
            // bridgeSleeves checks the raw endpoints before filling it.
            if(y>=handEnd&&opening>=0&&r>l&&r-l<=2&&l<priorRight&&r>priorLeft
                    &&(run>=3||pinch==y-1)&&emptyRow(y,l,r)){
                if(run>=3)pinch=y;
                priorLeft=l;
                priorRight=r;
                run=0;
                continue;
            }
            if((pixels[base+l]>>>24)>35)l++;
            if(r>l&&(pixels[base+r-1]>>>24)>35)r--;
            if(r-l<3||!emptyRow(y,l,r)){run=0;opening=-1;continue;}
            if(opening<0||l>=priorRight||r<=priorLeft){
                if(y>=chin)break;
                run=0;
                opening=y;
                pinch=-1;
            }
            priorLeft=l;
            priorRight=r;
            int cut=Math.round((l+r)*.5f*image.getWidth()/w);
            // Do not cut into isolated holes in the joined hands.
            if(++run>=3){
                pinch=-1;
                if(cuts==null)cuts=new int[limit];
                if(run==3){
                    cuts[y-2]=older;
                    cuts[y-1]=previous;
                }
                cuts[y]=cut;
            }
            older=previous;
            previous=cut;
        }
        // Only bridge between two confirmed runs after removing enclosed
        // finger holes. A soft edge or a jump to a different gap is unsafe.
        if(cuts!=null)for(int y=1;y<limit-1;y++){
            if(cuts[y-1]==0||cuts[y]!=0)continue;
            int next=cuts[y+1]!=0?y+1:y+2;
            if(next<limit&&cuts[next]!=0)bridgeSleeves(cuts,y,next,first,end);
        }
        return cuts;
    }

    private boolean sleeveEdge(int base,int first,int end,int l,int r){
        if(l-first<2&&end-r<2)return false;
        boolean left=l-first<2;
        int step=left?-1:1;
        int edge=left?first-1:end;
        if(edge<2||edge>=w-2)return false;
        // One empty column is possible from rounding the overlapping
        // crops outwards. An isolated solid pixel must not be skipped.
        if((left?l==first:r==end)&&(pixels[base+edge]>>>24)<=35)edge+=step;
        return (pixels[base+edge]>>>24)>=155&&(pixels[base+edge+step]>>>24)>=155;
    }

    private void bridgeSleeves(int[] cuts,int from,int to,int first,int end){
        int priorLeft=first,priorRight=end,one=0,two=0;
        for(int y=from-1;y<=to;y++){
            int base=y*w,l=first,r=end;
            while(l<end&&(pixels[base+l]>>>24)>=155)l++;
            while(r>l&&(pixels[base+r-1]>>>24)>=155)r--;
            if(l-first<2||end-r<2||l>=r||l>=priorRight||r<=priorLeft||!emptyRow(y,l,r))return;
            priorLeft=l;
            priorRight=r;
            if(y<from||y==to)continue;
            if(r-l>2)return;
            int cut=Math.round((l+r)*.5f*image.getWidth()/w);
            if(y==from)one=cut;
            else two=cut;
        }
        cuts[from]=one;
        if(to==from+2)cuts[from+1]=two;
    }

    // Return the exact detector crop boundary, including straight rows
    // where a sleeve could not be traced. Negative means a shared row.
    private int cropCut(int y,int start,int split,int maskFrom){
        if(sleeveCuts!=null){
            int row=(int)((y+.5)*h/image.getHeight());
            if(row<sleeveCuts.length&&sleeveCuts[row]>0)return sleeveCuts[row]-start;
        }
        return y<maskFrom?-1:split;
    }

    private void hideSleeve(Canvas canvas,int start,int end,int top,int bottom,int split,int maskFrom){
        if(sleeveCuts==null){
            canvas.clipRect(start==0?split:0,maskFrom-top,start==0?end-start:split,bottom-top);
            canvas.drawColor(Color.BLACK);
            return;
        }
        android.graphics.Paint black=new android.graphics.Paint();
        int from=top,cut=-1;
        for(int y=top;y<=bottom;y++){
            int x=cropCut(y,start,split,maskFrom);
            if(cut==x&&y<bottom)continue;
            if(cut>=0)canvas.drawRect(start==0?cut:0,from-top,start==0?end-start:cut,y-top,black);
            from=y;
            cut=x;
        }
    }

    // A tall frame compressed to the square segmentation input can fill in
    // an open background between two raised sleeves. Only reconsider that
    // failure, never a rejected pose. All coordinates remain in the still.
    private Proportions upperWindow(RectF a,RectF b,float center,float margin,int split,int pad)throws Exception{
        int width=image.getWidth(),height=image.getHeight();
        if(window==null||width<128||height<2*width||w<128||h<128)return null;
        int start=Math.round((center-margin)*width),end=Math.round((center+margin)*width);
        int y0=Math.max(0,(int)((a.centerY()+b.centerY())*.5f*height-width*.30f));
        // Keep the second measurement close enough to retain the outside elbow
        // in a tall frame. Still require two independent, aligned pose reads.
        int large=width+width/16;
        if(y0+large>height||Math.min(a.top,b.top)*height<=y0||start<16||width-end<16)return null;
        Bitmap crop=Bitmap.createBitmap(image,0,y0,width,width);
        Bitmap local=null;
        try{
            local=window.read(crop);
            if(local==null||local.getWidth()!=w||local.getHeight()!=h)return null;
            int[] line=new int[w],support=new int[w];
            // Keep every source row of a narrow bridge in the gap. Elsewhere
            // require continuous support before allowing a torso pixel.
            for(int y=(int)(Math.max(a.bottom,b.bottom)*h);y<h;y++){
                int first=(int)Math.floor(((double)y*height/h-y0)*h/width);
                int stop=(int)Math.ceil(((double)(y+1)*height/h-y0)*h/width);
                if(first<0||stop>h)continue;
                local.getPixels(support,0,w,0,first,w,1);
                for(int row=first+1;row<stop;row++){
                    local.getPixels(line,0,w,0,row,w,1);
                    for(int x=0;x<w;x++){
                        boolean gap=x>=split-pad&&x<split+pad;
                        if(gap?(line[x]>>>24)>(support[x]>>>24):(line[x]>>>24)<(support[x]>>>24))
                            support[x]=line[x];
                    }
                }
                for(int x=0;x<w;x++)if((support[x]>>>24)<(pixels[y*w+x]>>>24))pixels[y*w+x]=support[x];
            }
        }finally{
            if(local!=null&&local!=crop&&local!=image)local.recycle();
            crop.recycle();
        }
        int first=(int)(Math.max(a.bottom,b.bottom)*h),last=(y0+width)*h/height;
        int run=0,needed=(int)Math.ceil(MIN_TORSO_HEIGHT*h);
        for(int y=first;y<last&&run<needed;y++)run=separatedRow(y,split,pad)?run+1:0;
        if(run<needed)return null;

        Guide.Pose[] poses=new Guide.Pose[2];
        float[] tops=new float[2],bottoms={(y0+width)/(float)height,(y0+width)/(float)height};
        float aspect=width/(float)height;
        for(int i=0;i<2;i++){
            RectF box=i==0?a:b;
            int x0=i==0?0:start,x1=i==0?end:width;
            float[] drift=i==0?leftDrift:rightDrift;
            for(int size:new int[]{width,large}){
                Guide.Pose p=windowPose(box,i==0?leftSource:rightSource,x0,x1,y0,size,center,margin);
                if(p==null)return null;
                tops[i]=Math.max(tops[i],shoulders(p,box));
                bottoms[i]=Math.min(bottoms[i],hipLine(p));
                if(poses[i]==null){poses[i]=p;continue;}
                float[][] prior=poses[i].p;
                if((p.p[5][1]-p.p[6][1])*(prior[5][1]-prior[6][1])<=0)return null;
                for(int k=0;k<=12;k++){
                    if(k>0&&k<5)continue;
                    float d=distance(p.p[k],poses[i].p[k],aspect);
                    if(d>.35f*box.height())return null;
                    prior[k][2]=Math.min(prior[k][2],p.p[k][2]);
                    if(k>=5&&k<=10)drift[(k-5)%2]=Math.max(drift[(k-5)%2],d);
                }
            }
        }
        float top=Math.min(tops[0],tops[1]),bottom=Math.max(bottoms[0],bottoms[1]);
        for(int i=0;i<2;i++)if(bottoms[i]-tops[i]<MIN_TORSO_HEIGHT)return null;
        for(int y=(int)(top*h);y<Math.ceil(bottom*h);y++)if(!separatedRow(y,split,pad))return null;
        if(!plainGap(top,bottom,split,pad,poses))return null;
        // Neither crop owns the clasp, including when two wrists coincide.
        // Pin the entire shared strip and everything above both shoulders.
        int pin=(int)Math.ceil(margin*w);
        return combine(a,b,poses[0],poses[1],split,tops[0],bottoms[0],pin,pin,0,
                tops[1],bottoms[1],true);
    }

    private Guide.Pose windowPose(RectF face,RectF source,int start,int end,int top,int height,
                                   float center,float margin)throws Exception{
        Bitmap crop=Bitmap.createBitmap(image,start,top,end-start,height);
        Guide.Pose local;
        try{local=new Guide.Pose(joints.read(crop));}finally{crop.recycle();}
        float[][] q=new float[17][3];
        for(int i=0;i<=12;i++){
            if(i>0&&i<5)continue;
            if(!local.has(i)||local.p[i][2]<MIN_SCORE||local.p[i][2]>1)return null;
            q[i][0]=(top+local.p[i][0]*height)/image.getHeight();
            q[i][1]=(start+local.p[i][1]*(end-start))/image.getWidth();
            q[i][2]=local.p[i][2];
        }
        Guide.Pose p=new Guide.Pose(q);
        float aspect=image.getWidth()/(float)image.getHeight(),span=distance(q[5],q[6],aspect);
        if(!face.contains(q[0][1],q[0][0])||!source.contains(q[0][1],q[0][0])
                ||!distinctArms(p)||!alignedTorso(p,face,aspect,span))return null;
        int dir=start==0?1:-1;
        for(int k:new int[]{5,6,11,12})if((center-q[k][1])*dir<=margin)return null;
        int inner=(q[5][1]-q[6][1])*dir>0?5:6,outer=11-inner;
        // Ignore the ownership of touching hands only inside the pinned area.
        // The outside arm must descend independently on connected foreground.
        if(q[inner+4][0]>=face.centerY()||q[inner+2][0]>=q[outer][0]
                ||q[inner+4][0]>=q[inner+2][0]||Math.abs(q[inner+4][1]-center)>margin
                ||Math.abs(q[inner+2][1]-center)>margin
                ||q[outer+2][0]<=q[outer][0]||q[outer+4][0]<=q[outer+2][0]
                ||(center-q[outer+2][1])*dir<=margin||(center-q[outer+4][1])*dir<=margin
                ||!armWithin(p,outer,aspect,Math.max(ARM_LIMIT*span,RETRY_ARM_LIMIT*torsoLength(p,aspect)))
                ||!visibleArms(p,outer==5,outer==6))return null;
        return p;
    }

    // Independent image evidence: a clear matte alone could miss a thin
    // finger, veil or a bar crossing the two torsos.
    private boolean plainGap(float top,float bottom,int split,int pad,Guide.Pose[] poses){
        int width=image.getWidth(),height=image.getHeight();
        int left=(split-pad)*width/w,right=(int)Math.ceil((split+pad)*(double)width/w);
        int first=(int)(top*height),end=(int)Math.ceil(bottom*height);
        int ref=image.getPixel((left+right)/2,first);
        for(int y=first;y<end;y++){
            for(int x=left;x<right;x++){
                int c=image.getPixel(x,y);
                if(Math.abs(Color.red(c)-Color.red(ref))>18||Math.abs(Color.green(c)-Color.green(ref))>18
                        ||Math.abs(Color.blue(c)-Color.blue(ref))>18)return false;
            }
            for(Guide.Pose p:poses){
                float axis=(p.mean(1,5,6)+p.mean(1,11,12))*.5f;
                if(Math.abs(Portrait.luminance(image.getPixel((int)(axis*width),y))-Portrait.luminance(ref))<36)return false;
            }
        }
        return true;
    }

    private Proportions joinedPair(RectF a,RectF b,int required)throws Exception{
        float center=(a.right+b.left)*.5f, margin=(b.left-a.right)*.25f;
        int split=Math.round(center*w),pad=(required+1)/2;
        if(margin*w<pad)return null;
        boolean overhead=false;
        for(int y=0;y<Math.min(a.centerY(),b.centerY())*h;y++){
            if((pixels[y*w+split]>>>24)>=155){overhead=true;break;}
        }
        if(!overhead)return lowPair(a,b,center,margin,split,pad);
        int offset=Math.min(3*pad,(int)(margin*w)-pad);
        if(divider((int)(Math.max(a.bottom,b.bottom)*h),h,
                (int)Math.ceil(MIN_TORSO_HEIGHT*h),split,pad,offset)<0)
            return upperWindow(a,b,center,margin,split,pad);
        int width=image.getWidth();
        int start=Math.round((center-margin)*width),end=Math.round((center+margin)*width);
        if(start<16||width-end<16)return null;
        float handScale=Math.min(a.height(),b.height());
        sleeveCuts=traceSleeves(a,b,split,margin);
        Guide.Pose left=measure(a,0,end,claspCrop(a,0,end,center,margin,handScale));
        if(left==null)return null;
        // A rejected arm cannot be rescued by another pose inference.
        if(raisedHand(left,a,center,margin,1)==null)return null;
        Guide.Pose right=measure(b,start,width,claspCrop(b,start,width,center,margin,handScale));
        if(right==null||raisedHand(right,b,center,margin,-1)==null)return null;
        float top=Math.max(shoulders(left,a),shoulders(right,b));
        float bottom=Math.min(hipLine(left),hipLine(right));
        if(bottom-top<MIN_TORSO_HEIGHT)return null;
        // Never allow a bridge in the editable band.
        int first=(int)(top*h),last=(int)Math.ceil(bottom*h);
        int overlap=(int)Math.ceil(margin*w);
        int gap=divider(first,last,last-first,split,pad,offset);
        if(gap<0)return upperPair(a,b,left,right,split,pad,top,bottom,overlap,offset);
        // Never move the pose crops or assign shared pixels to either body.
        // With an offset gap freeze the entire overlap below the shoulders.
        return combine(a,b,left,right,split,top,bottom,overlap,gap==split?0:overlap,0);
    }

    // A long continuous join below both outside wrists can be a skirt or
    // coat. Do not assign it to either person. Require clear upper bodies
    // and freeze everything from the higher outside elbow down.
    private Proportions upperPair(RectF a,RectF b,Guide.Pose left,Guide.Pose right,
                                  int split,int pad,float top,float hips,int overlap,int offset){
        if(guardedWrist[0]>=0||guardedWrist[1]>=0||split<overlap||split+overlap>w)return null;
        int l=left.p[5][1]<left.p[6][1]?5:6;
        int r=right.p[5][1]>right.p[6][1]?5:6;
        if(!hanging(left,l,1)||!hanging(right,r,-1)
                ||left.p[l+4][2]<MIN_SCORE||right.p[r+4][2]<MIN_SCORE)return null;
        float bottom=Math.min(left.p[l+2][0],right.p[r+2][0]);
        if(bottom-top<MIN_TORSO_HEIGHT)return null;
        int first=(int)(top*h);
        int wristEnd=1+(int)(Math.max(left.p[l+4][0],right.p[r+4][0])*h);
        if(wristEnd<=first||wristEnd>=hips*h)return null;
        // Keep one corridor through both wrists. A shifted gap must still
        // straddle the hand midpoint and stay on the same axis as it closes.
        int gap=divider(first,wristEnd,wristEnd-first,split,pad,offset);
        if(gap<0||Math.abs(gap-split)>=pad)return null;
        int join=wristEnd;
        while(join<h&&separatedRow(join,gap,pad))join++;
        if(join>=hips*h)return null;
        float lowerHip=Math.max(Math.max(left.p[11][0],left.p[12][0]),Math.max(right.p[11][0],right.p[12][0]));
        int end=(int)Math.ceil((lowerHip+.5f*Math.min(a.height(),b.height()))*h);
        if(end>h)return null;
        // The gap can taper towards the hips, but never widen, move to
        // another side or contain a third component. After closure the
        // entire strip must remain strong even below the lower hip.
        int from=split-overlap,to=split+overlap;
        // Compare the first narrowing row with the last open row too.
        int rowBefore=(join-1)*w;
        int previousLeft=gap-pad,previousRight=gap+pad;
        while(previousLeft>from&&(pixels[rowBefore+previousLeft-1]>>>24)<=35)previousLeft--;
        while(previousRight<to&&(pixels[rowBefore+previousRight]>>>24)<=35)previousRight++;
        for(int y=join;y<end;y++){
            int row=y*w,x=from,z=to;
            while(x<to&&(pixels[row+x]>>>24)>=155)x++;
            if(x==to){
                previousLeft=to;
                continue;
            }
            while(z>x&&(pixels[row+z-1]>>>24)>=155)z--;
            // The divider is between columns gap-1 and gap. While
            // open, both must be clear in either mirror orientation.
            if(y>=(int)(hips*h)||x==from||z==to||x>=gap||z<=gap
                    ||x<previousLeft||z>previousRight||!emptyRow(y,x,z))return null;
            previousLeft=x;
            previousRight=z;
        }
        return combine(a,b,left,right,split,top,bottom,overlap,overlap,0);
    }

    // A low clasp can connect the silhouettes without obscuring either upper
    // torso. Require a single compact contact, including a solid bridge. A
    // stray pixel elsewhere in the central strip still blocks the entire pair.
    private Proportions lowPair(RectF a,RectF b,float center,float margin,int split,int pad)throws Exception{
        int first=-1,last=-1,solid=0,longest=0;
        float handScale=Math.min(a.height(),b.height());
        for(int y=0;y<h;y++){
            if(emptyRow(y,split-pad,split+pad))continue;
            if(first<0)first=y;
            else if(y!=last+1)return null;
            last=y;
            boolean strong=true;
            for(int x=split-pad;x<split+pad;x++)if((pixels[y*w+x]>>>24)<155){strong=false;break;}
            solid=strong?solid+1:0;
            longest=Math.max(longest,solid);
        }
        if(longest<3||last-first+1>handScale*h||
                first<h*(Math.max(a.bottom,b.bottom)+MIN_TORSO_HEIGHT))return null;
        int width=image.getWidth();
        int start=Math.round((center-margin)*width),end=Math.round((center+margin)*width);
        if(start<16||width-end<16)return null;
        // Hide the opposite descending sleeve, but keep the complete
        // contact row on both crops, including a fractional mask cell.
        int seam=Math.round(center*width);
        int until=(int)(first*(double)image.getHeight()/h);
        Guide.Pose left=measure(a,0,end,null,new Rect(seam,0,end,until));
        float[] l=lowHand(left,center,margin,1,first,last);
        if(l==null)return null;
        Guide.Pose right=measure(b,start,width,null,new Rect(start,0,seam,until));
        float[] r=lowHand(right,center,margin,-1,first,last);
        if(r==null||distance(l,r,width/(float)image.getHeight())>handScale||!onForeground(l,r))return null;
        float top=Math.max(shoulders(left,a),shoulders(right,b));
        float bottom=Math.min(first/(float)h,Math.min(hipLine(left),hipLine(right)));
        for(int j=7;j<=8;j++)bottom=Math.min(bottom,Math.min(left.p[j][0],right.p[j][0]));
        if(bottom-top<MIN_TORSO_HEIGHT)return null;
        for(int y=(int)(top*h);y<Math.ceil(bottom*h);y++)if(!separatedRow(y,split,pad))return null;
        return combine(a,b,left,right,split,top,bottom,0,0,(int)Math.ceil(margin*w));
    }

    private float[] lowHand(Guide.Pose pose,float center,float margin,int direction,int first,int last){
        if(pose==null)return null;
        float[][] q=pose.p;
        int inner=(q[5][1]-q[6][1])*direction>0?5:6;
        int outer=inner==5?6:5;
        if(!hanging(pose,outer,direction)||!hanging(pose,inner,-direction))return null;
        for(int j=5;j<=12;j++)if(j!=inner+4&&(center-q[j][1])*direction<=margin)return null;
        float[] wrist=q[inner+4];
        float side=(center-wrist[1])*direction;
        if(side*w<1||side>=margin||wrist[0]*h<first||wrist[0]*h>=last+1)return null;
        return wrist;
    }

    private static float shoulders(Guide.Pose p,RectF b){
        return Math.max(b.bottom,Math.max(p.p[5][0],p.p[6][0]))+.15f*b.height();
    }

    private static float hipLine(Guide.Pose p){
        return Math.min(p.p[11][0],p.p[12][0]);
    }

    // Connectivity through joined fingers is insufficient if the measured
    // joint lies beyond a confirmed gap on the partner's sleeve.
    private boolean acrossSleeveGap(float[] joint,int direction){
        if(sleeveCuts==null)return false;
        int row=(int)(joint[0]*h);
        if(row<0||row>=sleeveCuts.length||sleeveCuts[row]==0)return false;
        return (joint[1]*image.getWidth()<sleeveCuts[row])!=(direction>0);
    }

    private float[] raisedInner(Guide.Pose p,RectF face,float center,float margin,int direction){
        float[][] q=p.p;
        for(int j:new int[]{5,6,11,12})if((center-q[j][1])*direction<=margin)return null;
        int inner=(q[5][1]-q[6][1])*direction>0?5:6;
        float[] shoulder=q[inner],elbow=q[inner+2],wrist=q[inner+4];
        if(wrist[0]>=Math.min(elbow[0],face.centerY())
                ||(elbow[1]-shoulder[1])*direction<=0||Math.abs(wrist[1]-center)>=margin)return null;
        // Both people share this foreground. A nearby joint in the second
        // crop can belong to the partner even inside the usual drift bound.
        // Hands can cross the center, elbows must stay on their own side.
        if((center-elbow[1])*direction<=0||(wrist[1]-elbow[1])*direction<=0)return null;
        if(acrossSleeveGap(elbow,direction)||acrossSleeveGap(wrist,direction))return null;
        // A lifted shoulder can put a level sleeve below its own joint.
        // Keep the elbow above the other shoulder and require a direct
        // upper-arm path, so a detour through hair cannot supply the sleeve.
        if(elbow[0]>=shoulder[0]&&(elbow[0]>=q[11-inner][0]
                ||elbow[0]-shoulder[0]>.25f*face.height()
                ||elbow[0]-wrist[0]<.5f*face.height()
                ||!onForeground(shoulder,elbow)))return null;
        // A continuous clasp can still belong to a different body. Require
        // a local path on both sides of this elbow, including on retries.
        // Keep the upper arm on its owner's side. Otherwise the flood
        // can leave a broken sleeve and return via the other person.
        int split=Math.round(center*w);
        int from=direction>0?0:split,to=direction>0?split:w;
        if(!connected(shoulder,elbow,face.height(),from,to))return null;
        // Crossed hands may extend the search up to the measured wrist,
        // but the partner's forearm beyond it is never evidence for ours.
        int hand=(int)(wrist[1]*w);
        if(hand<0||hand>=w)return null;
        if(direction>0)to=Math.max(to,hand+1);
        else from=Math.min(from,hand);
        return connected(elbow,wrist,face.height(),from,to)?wrist:null;
    }

    // An L-shaped route proves four-way connectivity without allocating
    // the flood queue. Both legs stay in the rectangle of the endpoints.
    private boolean clearBend(int x,int y,int targetX,int targetY){
        int dx=Integer.compare(targetX,x),dy=Integer.compare(targetY,y);
        while(x!=targetX){
            x+=dx;
            if((pixels[y*w+x]>>>24)<155)return false;
        }
        while(y!=targetY){
            y+=dy;
            if((pixels[y*w+x]>>>24)<155)return false;
        }
        return true;
    }

    // A single overhead pixel may be unrelated to either hand. Follow the
    // original matte locally so curved fingers can meet, but a connection
    // through a shoulder or the other torso cannot stand in for a clasp.
    private boolean connected(float[] a,float[] b,float faceHeight,int from,int to){
        int ax=(int)(a[1]*w),ay=(int)(a[0]*h),bx=(int)(b[1]*w),by=(int)(b[0]*h);
        if(ax<from||bx<from||ay<0||by<0||ax>=to||bx>=to||ay>=h||by>=h)return false;
        if((pixels[ay*w+ax]>>>24)<155||(pixels[by*w+bx]>>>24)<155)return false;
        if(clearBend(ax,ay,bx,by)||clearBend(bx,by,ax,ay))return true;
        // The inference matte is square even when the source photo is tall.
        int padX=Math.max(1,(int)Math.ceil(.5f*faceHeight*w*image.getHeight()/image.getWidth()));
        int padY=Math.max(1,(int)Math.ceil(.5f*faceHeight*h));
        int x0=Math.max(from,Math.min(ax,bx)-padX),x1=Math.min(to-1,Math.max(ax,bx)+padX);
        int y0=Math.max(0,Math.min(ay,by)-padY),y1=Math.min(h-1,Math.max(ay,by)+padY);
        // The empty perimeter stops row wrap and diagonal-only contacts.
        int stride=x1-x0+3;
        boolean[] open=new boolean[stride*(y1-y0+3)];
        for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++)
            open[(y-y0+1)*stride+x-x0+1]=(pixels[y*w+x]>>>24)>=155;
        int start=(ay-y0+1)*stride+ax-x0+1,goal=(by-y0+1)*stride+bx-x0+1;
        int[] queue=new int[open.length],steps={-1,1,-stride,stride};
        queue[0]=start;
        open[start]=false;
        int tail=1;
        for(int head=0;head<tail;head++){
            for(int step:steps){
                int next=queue[head]+step;
                if(next==goal)return true;
                if(!open[next])continue;
                open[next]=false;
                queue[tail++]=next;
            }
        }
        return false;
    }

    private float[] raisedHand(Guide.Pose p,RectF face,float center,float margin,int direction){
        float[] wrist=raisedInner(p,face,center,margin,direction);
        if(wrist==null)return null;
        float[][] q=p.p;
        int outer=(q[5][1]-q[6][1])*direction<0?5:6;
        if((center-q[outer+2][1])*direction<=margin||(center-q[outer+4][1])*direction<=margin)return null;
        return wrist;
    }

    private Guide.Pose readPose(int start,int end,int bottom,Clasp clasp,int maskFrom,Rect lowMask)throws Exception{
        int top=clasp==null?0:clasp.top;
        int height=bottom-top;
        boolean maskPartner=clasp!=null||lowMask!=null;
        Bitmap crop=!maskPartner?Bitmap.createBitmap(image,start,top,end-start,height)
                :Bitmap.createBitmap(end-start,height,Bitmap.Config.ARGB_8888);
        Guide.Pose local;
        int split=clasp==null?0:Math.round(clasp.center*image.getWidth())-start;
        try{
            if(maskPartner){
                // Only the detector sees this mask. Keep the shared hands
                // and exclude the opposite sleeve without rescaling our side.
                Canvas canvas=new Canvas(crop);
                canvas.drawBitmap(image,new Rect(start,top,end,bottom),new Rect(0,0,end-start,height),null);
                if(lowMask!=null){
                    canvas.clipRect(lowMask.left-start,0,lowMask.right-start,lowMask.bottom);
                    canvas.drawColor(Color.BLACK);
                }else{
                    hideSleeve(canvas,start,end,top,bottom,split,maskFrom);
                }
            }
            local=new Guide.Pose(joints.read(crop));
        }finally{if(crop!=image)crop.recycle();}
        // A detected arm outside its crop is evidence of clipping.
        // Do not erase it and let a later crop supply a different arm.
        for(int i=7;i<=10;i++){
            float[] joint=local.p[i];
            if(!Float.isFinite(joint[0])||!Float.isFinite(joint[1])||!Float.isFinite(joint[2])
                    ||(joint[2]>=.30f&&!local.has(i)))return null;
            // A retry can hallucinate a wrist in the blacked-out glove
            // and still pass connectivity on the unmasked original.
            if(clasp!=null&&local.has(i)){
                int cut=cropCut(top+(int)(joint[0]*height),start,split,maskFrom);
                if(cut>=0&&(joint[1]*(end-start)<cut)!=(start==0))return null;
            }
        }
        float[][] points=new float[17][3];
        for(int i=0;i<17;i++)if(local.has(i)){
            points[i][0]=top==0?local.p[i][0]*(height/(float)image.getHeight())
                    :(top+local.p[i][0]*height)/image.getHeight();
            points[i][1]=(start+local.p[i][1]*(end-start))/image.getWidth();
            points[i][2]=local.p[i][2];
        }
        Guide.Pose pose=new Guide.Pose(points);
        if(clasp!=null){
            if(start==0)leftReadings.add(pose);
            else for(Guide.Pose left:leftReadings){
                // Elbows and wrists share the overhead strip. Check every
                // label pairing, including when a retry alone borrows a joint.
                for(int j=7;j<=10;j++)if(left.has(j)){
                    for(int k=7;k<=10;k++)if(pose.has(k)&&!distinct(left.p[j],points[k]))return null;
                }
                // A retry may restore an outside arm, never the clasp.
                // Check every left/right combination as soon as it exists,
                // before spending another inference on an unrelated joint.
                float[] u=left.p[left.p[5][1]>left.p[6][1]?9:10];
                float[] v=points[points[5][1]<points[6][1]?9:10];
                if(distance(u,v,image.getWidth()/(float)image.getHeight())>clasp.handScale
                        ||!connected(u,v,clasp.handScale,0,w))return null;
            }
        }
        return pose;
    }

    private boolean distinct(float[] a,float[] b){
        return Math.abs(a[1]-b[1])*w>=1||Math.abs(a[0]-b[0])*h>=1;
    }

    // A single visible arm can receive both labels at high confidence.
    // Require separate evidence in the original matte, even across cell edges.
    private boolean distinctArms(Guide.Pose p){
        // Check across joint types too. A folded hand can be assigned
        // to either elbow without the two wrist labels coinciding.
        for(int j=7;j<10;j++){
            if(!p.has(j))continue;
            for(int k=j+1;k<=10;k++){
                if(p.has(k)&&!distinct(p.p[j],p.p[k]))return false;
            }
        }
        return true;
    }

    private Guide.Pose measure(RectF box,int start,int end,Clasp clasp)throws Exception{
        return measure(box,start,end,clasp,null);
    }

    private boolean solidJoin(int row,int split){
        int right=row*w+split;
        return (pixels[right-1]>>>24)>=155||(pixels[right]>>>24)>=155;
    }

    // Follow the solid hand bridge, then retain its first soft boundary
    // cell. A long translucent trail can otherwise expose the opposite
    // sleeve all the way down to the shoulder in the detector crop.
    private int partnerStart(RectF face,Clasp clasp){
        int split=Math.round(clasp.center*w);
        int row=0;
        int middle=(int)Math.ceil(face.centerY()*h);
        for(int y=(int)(face.top*h);y<middle;y++)if(solidJoin(y,split))row=y+1;
        if(row==0)return Math.round(face.top*image.getHeight());
        while(row<h&&solidJoin(row,split))row++;
        if(row<h&&!emptyRow(row,split-1,split+1))row++;
        return Math.min(clasp.bottom,(int)Math.ceil(row*(double)image.getHeight()/h));
    }

    // A tighter crop or restored context must not expose a sleeve that
    // was hidden on the first pass. Both limits use full image coordinates.
    private int retryMaskStart(Guide.Pose pose,RectF box,Clasp clasp){
        if(clasp==null)return 0;
        int shoulderRow=(int)Math.ceil(shoulders(pose,box)*image.getHeight());
        return Math.min(shoulderRow,partnerStart(box,clasp));
    }

    private Guide.Pose measure(RectF box,int start,int end,Clasp clasp,Rect lowMask)throws Exception{
        // A retry can mix original and remeasured joints. Validate the
        // final arm paths before spending an inference on the partner.
        Guide.Pose pose=measurePose(box,start,end,clasp,lowMask);
        if(pose==null||!distinctArms(pose))return null;
        // The raised arm has its own connectivity check in raisedHand.
        boolean outerFirst=start==0?pose.p[5][1]<pose.p[6][1]:pose.p[5][1]>pose.p[6][1];
        return visibleArms(pose,clasp==null||outerFirst,clasp==null||!outerFirst)?pose:null;
    }

    private Guide.Pose measurePose(RectF box,int start,int end,Clasp clasp,Rect lowMask)throws Exception{
        int direction=start==0?1:-1;
        Guide.Pose p=readPose(start,end,clasp==null?image.getHeight():clasp.bottom,clasp,
                clasp==null?0:partnerStart(box,clasp),lowMask);
        if(p==null||!distinctArms(p))return null;
        float[][] points=p.p;
        RectF source=start==0?leftSource:rightSource;
        if(!p.has(0)||!box.contains(points[0][1],points[0][0])
                ||!source.contains(points[0][1],points[0][0]))return null;
        if(clasp!=null&&(points[7][2]<MIN_SCORE||points[8][2]<MIN_SCORE||!p.has(9)||!p.has(10)))
            return recoverOutside(p,box,start,end,clasp);
        // Otherwise only one uncertain landmark may trigger a second crop.
        int weak=points[0][2]<MIN_SCORE?0:-1;
        for(int i=5;i<=12;i++){
            if(!p.has(i))return null;
            if(points[i][2]<MIN_SCORE){
                if(weak!=-1||(i!=9&&i!=10))return null;
                weak=i;
            }
        }
        float aspect=image.getWidth()/(float)image.getHeight();
        float span=distance(points[5],points[6],aspect);
        if(span<.045f||!alignedTorso(p,box,aspect,span))return null;
        // Overlapping low crops have no isolated retry. Never infer a missing hand.
        if(lowMask!=null)return weak<0&&armsWithin(p,aspect,ARM_LIMIT*span)?p:null;
        if(!armsWithin(p,aspect,ARM_LIMIT*span)){
            // A rotated torso can shorten the projected shoulder span. Only
            // retry with reliable landmarks and visible arm paths. A clear
            // split already isolates both crops, a clasp needs raisedHand too.
            float torso=torsoLength(p,aspect);
            if(weak>=0||span>=NARROW_SPAN*torso
                    ||!armsWithin(p,aspect,RETRY_ARM_LIMIT*torso))return null;
            // The outside arm crosses the editable band even if only the
            // raised arm triggered the retry. Trace it in both readings and
            // once more after mixing the new shoulder with the old elbow.
            boolean outerFirst=(points[5][1]-points[6][1])*direction<0;
            boolean first=clasp==null||outerFirst||!armWithin(p,5,aspect,ARM_LIMIT*span);
            boolean second=clasp==null||!outerFirst||!armWithin(p,6,aspect,ARM_LIMIT*span);
            if(!visibleArms(p,first,second))return null;
            Guide.Pose check=confirmPose(p,box,start,end,span,aspect,clasp,true);
            if(check==null||!visibleArms(check,first,second))return null;
            float confirmed=distance(check.p[5],check.p[6],aspect);
            if(confirmed<=span)return null;
            boolean sideViewRetry=!armsWithin(check,aspect,ARM_LIMIT*confirmed);
            if(sideViewRetry&&(!projectedArms(p,aspect,span)||!projectedArms(check,aspect,confirmed)))return null;
            // A wider crop can restore the ordinary length ratio without
            // moving the hand off the waist. Check ownership independently.
            boolean checkFold=clasp==null||sideViewRetry;
            int fold=checkFold?waistFold(p,aspect,span):0;
            if(checkFold&&(fold<0||fold!=waistFold(check,aspect,confirmed)
                    ||(fold>0&&clasp!=null)))return null;
            // Only replace shoulders. Keep the original hand guards and hip boundary.
            points[5]=check.p[5];
            points[6]=check.p[6];
            if(!alignedTorso(p,box,aspect,confirmed)
                    ||(checkFold&&waistFold(p,aspect,confirmed)!=fold)
                    ||!(sideViewRetry?projectedArms(p,aspect,confirmed):armsWithin(p,aspect,ARM_LIMIT*confirmed))
                    ||!visibleArms(p,first,second))return null;
            if(fold>0)guardedWrist[start==0?0:1]=fold;
            return p;
        }
        if(weak<0)return p;
        int outer=(points[5][1]-points[6][1])*direction<0?5:6;
        // A weak outside wrist can be checked even on a clear split. A
        // missing wrist or an uncertain arm facing the partner cannot.
        if(weak!=0&&(weak!=outer+4||!hanging(p,outer,direction)
                ||!visibleArms(p,outer==5,outer==6)))return null;
        Guide.Pose check=confirmPose(p,box,start,end,span,aspect,clasp,false);
        if(check==null)return null;
        if(weak==0){
            // The confirmed nose and retained shoulders form a new neck
            // segment. Neither independent reading has tested this path.
            points[0]=check.p[0];
            return alignedTorso(p,box,aspect,span)?p:null;
        }
        // Validate both measurements and the actual segment that will be
        // saved, from the first elbow to the confirmed wrist.
        if(!hanging(check,outer,direction)||!visibleArms(check,outer==5,outer==6)
                ||!sameDirection(points[outer+2],points[weak],points[outer+2],check.p[weak],aspect)
                ||!onForeground(points[outer+2],check.p[weak])
                ||check.p[weak][0]<=p.p[outer+2][0]
                ||(p.mean(1,5,6)-check.p[weak][1])*direction<=0
                ||distance(check.p[weak],p.p[outer+2],aspect)>ARM_LIMIT*span)return null;
        // Keep the lower confidence for the extra elbow guard in one().
        p.p[weak][0]=check.p[weak][0];
        p.p[weak][1]=check.p[weak][1];
        return p;
    }

    // Recovery retains this torso and the first available elbow. Their
    // protected interval can only shrink on confirmation or pairing.
    private static boolean hasRecoveryRoom(Guide.Pose p,RectF face,int joint){
        float bottom=Math.min(hipLine(p),p.p[joint][0]-.15f*face.height());
        return bottom-shoulders(p,face)>=MIN_TORSO_HEIGHT;
    }

    // A clasp fixes which arm is raised. Recover the other arm only when
    // a joint is absent or the outside elbow needs confirmation. Retain every
    // measured joint and require both masked crops to confirm it.
    private Guide.Pose recoverOutside(Guide.Pose p,RectF box,int start,int end,Clasp clasp)throws Exception{
        int direction=start==0?1:-1;
        int outer=(p.p[5][1]-p.p[6][1])*direction<0?5:6;
        int inner=outer==5?6:5,elbow=outer+2,wrist=outer+4;
        boolean knownElbow=p.has(elbow),knownWrist=p.has(wrist);
        // Two retries may agree on another arm when the original crop has
        // no outside-arm anchor. Never reshape from an entirely reconstructed arm.
        if(!knownElbow&&!knownWrist)return null;
        // A tight crop can lose the outside elbow and weaken its wrist.
        // Only a genuinely trimmed view can regain the original context.
        // Keep the first wrist as a constraint on BOTH strong readings.
        boolean restore=!knownElbow&&knownWrist&&p.p[wrist][2]<MIN_SCORE
                &&clasp.bottom-clasp.top<image.getHeight();
        boolean weakBend=knownElbow&&knownWrist&&p.p[elbow][2]<MIN_SCORE;
        if((knownElbow&&knownWrist&&!weakBend)||p.p[0][2]<MIN_SCORE)return null;
        for(int j=5;j<=12;j++){
            if((j==elbow&&(!knownElbow||weakBend))||(j==wrist&&(!knownWrist||restore)))continue;
            if(!p.has(j)||p.p[j][2]<MIN_SCORE)return null;
        }
        float aspect=image.getWidth()/(float)image.getHeight();
        float span=distance(p.p[5],p.p[6],aspect);
        if(span<.045f||!alignedTorso(p,box,aspect,span)
                ||raisedInner(p,box,clasp.center,clasp.margin,direction)==null
                ||!armWithin(p,inner,aspect,ARM_LIMIT*span))return null;

        // A weak but visible bend is evidence, never an invitation to
        // substitute a different arm. Check both original segments before
        // spending two inferences and keep the original elbow for replay.
        if(weakBend&&(!hanging(p,outer,direction)
                ||!onForeground(p.p[elbow],p.p[wrist])
                ||!armWithin(p,outer,aspect,ARM_LIMIT*span)))return null;

        float lowest=Math.max(p.p[11][0],p.p[12][0]);
        if(knownElbow){
            float[] bend=p.p[elbow];
            if(!hasRecoveryRoom(p,box,elbow)||bend[0]<=p.p[outer][0]||(p.mean(1,5,6)-bend[1])*direction<=0
                    ||(clasp.center-bend[1])*direction<=clasp.margin
                    ||distance(p.p[outer],bend,aspect)>ARM_LIMIT*span
                    ||!onForeground(p.p[outer],bend))return null;
            lowest=Math.max(lowest,bend[0]);
        }
        if(knownWrist){
            float[] hand=p.p[wrist];
            // A hanging elbow must be higher than the retained wrist. Even this
            // optimistic bound must leave enough torso for a safe edit.
            if(!knownElbow&&!hasRecoveryRoom(p,box,wrist))return null;
            if(hand[0]<=p.p[outer][0]||(p.mean(1,5,6)-hand[1])*direction<=0
                    ||distance(p.p[outer],hand,aspect)>2*ARM_LIMIT*span
                    ||!onForeground(hand,hand))return null;
            lowest=Math.max(lowest,hand[0]);
        }

        // Require two different scales, both with room for the hips and wrist.
        int available=clasp.bottom-clasp.top;
        int large=clasp.top+Math.round(.90f*available);
        int small=Math.max(clasp.top+Math.round(.75f*available),
                (int)Math.ceil((lowest+.50f*span)*image.getHeight()));
        if(end-start>small-clasp.top||large-small<.05f*available)return null;
        int maskFrom=retryMaskStart(p,box,clasp);
        Guide.Pose first=null;
        Clasp context=restore?new Clasp(clasp.center,clasp.margin,clasp.handScale,0,image.getHeight()):clasp;
        if(restore)large=image.getHeight();
        for(int bottom:new int[]{large,small}){
            Guide.Pose check=readPose(start,end,bottom,bottom==large?context:clasp,maskFrom,null);
            if(check==null)return null;
            // Preserve the initial torso and raised arm. The first measured
            // outside arm is provisional until the smaller crop confirms it.
            if(bottom==large){
                if(!knownElbow)p.p[elbow]=check.p[elbow];
                if(!knownWrist)p.p[wrist]=check.p[wrist];
                // The retained and recovered endpoints now form the final
                // arm. A second crop cannot repair a break in that path.
                if(!hasRecoveryRoom(p,box,elbow)||!hanging(p,outer,direction)
                        ||!armWithin(p,outer,aspect,ARM_LIMIT*span)
                        ||!visibleArms(p,outer==5,outer==6))return null;
                first=check;
            }else{
                // Two forearms may each agree with the retained endpoint
                // while pointing away from each other on opposite sides of it.
                if(distance(first.p[elbow],check.p[elbow],aspect)>.25f*span
                        ||distance(first.p[wrist],check.p[wrist],aspect)>.25f*span
                        ||!sameDirection(first.p[outer],first.p[elbow],check.p[outer],check.p[elbow],aspect)
                        ||!sameDirection(first.p[elbow],first.p[wrist],check.p[elbow],check.p[wrist],aspect))return null;
            }
            if(!consistentCrop(p,check,box,start,end,bottom,span,aspect,clasp,false)
                    ||!hanging(check,outer,direction)||!visibleArms(check,outer==5,outer==6))return null;
        }
        // Use the weak-wrist guard below the higher of the two elbow readings.
        guardedWrist[start==0?0:1]=wrist;
        return p;
    }

    private boolean alignedTorso(Guide.Pose p,RectF box,float aspect,float span){
        if(Math.abs(p.mean(1,5,6)-box.centerX())*aspect>.5f*span)return false;
        float[][] q=p.p;
        // Shoulders and hips must agree on left/right even when the photo is mirrored.
        if((q[5][1]-q[6][1])*(q[11][1]-q[12][1])<=0
                ||q[11][0]<=q[5][0]||q[12][0]<=q[6][0])return false;
        float a=distance(q[5],q[11],aspect), b=distance(q[6],q[12],aspect);
        if(Math.max(a,b)>SIDE_LIMIT*Math.min(a,b))return false;
        // A sleeve can connect unrelated landmarks around a missing neck
        // or waist. Check the body axis in the original, unscaled matte.
        float[] shoulders={p.mean(0,5,6),p.mean(1,5,6)};
        float[] hips={p.mean(0,11,12),p.mean(1,11,12)};
        return onForeground(q[0],shoulders)&&onForeground(shoulders,hips);
    }

    private static float torsoLength(Guide.Pose p,float aspect){
        return (float)Math.hypot(p.mean(0,11,12)-p.mean(0,5,6),
                aspect*(p.mean(1,11,12)-p.mean(1,5,6)));
    }

    private static boolean projectedArms(Guide.Pose p,float aspect,float span){
        float torso=torsoLength(p,aspect);
        return span<NARROW_SPAN*torso&&armsWithin(p,aspect,RETRY_ARM_LIMIT*torso)
                &&distance(p.p[5],p.p[7],aspect)>ARM_LIMIT*span
                &&distance(p.p[6],p.p[8],aspect)>ARM_LIMIT*span;
    }

    // -1 rejects the pose, 0 keeps both hands on their own sides, otherwise
    // return the wrist whose entire forearm must be excluded from the edit.
    private static int waistFold(Guide.Pose p,float aspect,float span){
        float center=p.mean(1,5,6);
        int fold=0;
        for(int j=5;j<=6;j++){
            float side=p.p[j][1]-center;
            float[] elbow=p.p[j+2],wrist=p.p[j+4];
            if((elbow[1]-center)*side<=0)return -1;
            if((wrist[1]-center)*side>0)continue;
            // One hand may reach just across the waist in an isolated crop.
            // The other arm must hang clear of the full central half-span.
            int other=11-j;
            if(fold!=0||elbow[0]<=p.p[j][0]||wrist[0]<elbow[0]||wrist[0]>=hipLine(p)
                    ||Math.abs(wrist[1]-center)*aspect>.25f*span
                    ||!hanging(p,other,side>0?1:-1)
                    ||Math.abs(p.p[other+2][1]-center)*aspect<.5f*span
                    ||Math.abs(p.p[other+4][1]-center)*aspect<.5f*span)return -1;
            fold=j+4;
        }
        return fold;
    }

    private static boolean armsWithin(Guide.Pose p,float aspect,float limit){
        return armWithin(p,5,aspect,limit)&&armWithin(p,6,aspect,limit);
    }

    private static boolean armWithin(Guide.Pose p,int i,float aspect,float limit){
        return distance(p.p[i],p.p[i+2],aspect)<=limit&&distance(p.p[i+2],p.p[i+4],aspect)<=limit;
    }

    // Connected endpoints alone can bridge a hole in the person mask.
    // Trace in original mask pixels before downsampling or isolating the torso.
    private boolean visibleArms(Guide.Pose p,boolean first,boolean second){
        for(int i=5;i<=6;i++){
            if(!(i==5?first:second))continue;
            if(!onForeground(p.p[i],p.p[i+2])||!onForeground(p.p[i+2],p.p[i+4]))return false;
        }
        return true;
    }

    private boolean onForeground(float[] a,float[] b){
        float x=a[1]*w,y=a[0]*h,dx=b[1]*w-x,dy=b[0]*h-y;
        int steps=Math.max(1,(int)Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
        boolean vertical=Math.abs(dy)>Math.abs(dx);
        boolean previousSoft=false;
        for(int i=0;i<=steps;i++){
            float t=i/(float)steps;
            float u=x+t*dx,v=y+t*dy;
            int col=(int)u,row=(int)v;
            if(col<0||col>=w||row<0||row>=h)return false;
            int alpha=pixels[row*w+col]>>>24;
            if(alpha>=155){
                previousSoft=false;
                continue;
            }
            // An isolated subpixel edge may straddle two mask cells. Only
            // interpolate across the arm, never along it across a missing row.
            if(alpha<=35||previousSoft||i==0||i==steps)return false;
            float offset=(vertical?u-col:v-row)-.5f;
            int step=offset<0?-1:1;
            int nx=vertical?col+step:col,ny=vertical?row:row+step;
            if(nx<0||nx>=w||ny<0||ny>=h)return false;
            int adjacent=pixels[ny*w+nx]>>>24;
            if(alpha+Math.abs(offset)*(adjacent-alpha)<155)return false;
            previousSoft=true;
        }
        return true;
    }

    // Re-measure at a different scale only if the crop contains both hips and arms.
    // Reject a confident face on a different body, or a second ambiguous measurement.
    private Guide.Pose confirmPose(Guide.Pose p,RectF box,int start,int end,
                                   float span,float aspect,Clasp clasp,boolean narrow)throws Exception{
        // Keep low hips and wrists in view without re-running the same crop.
        float lowest=0;
        for(int j=5;j<=12;j++)lowest=Math.max(lowest,p.p[j][0]);
        int top=clasp==null?0:clasp.top;
        int available=clasp==null?image.getHeight():clasp.bottom-top;
        int bottom=Math.min(top+Math.round(.90f*available),Math.max(top+Math.round(.75f*available),
                Math.round((lowest+.50f*span)*image.getHeight())));
        int direction=start==0?1:-1;
        if(clasp!=null){
            if(raisedHand(p,box,clasp.center,clasp.margin,direction)==null)return null;
            // If trimming lost confidence in the hanging wrist, restore the
            // vertical context instead of cropping even closer. Keep the same
            // hand strip and partner mask. Only one retry is allowed.
            if(available<image.getHeight()&&(p.p[9][2]<MIN_SCORE||p.p[10][2]<MIN_SCORE)){
                bottom=image.getHeight();
                clasp=new Clasp(clasp.center,clasp.margin,clasp.handScale,0,bottom);
            }
        }
        if(lowest+.25f*span>=bottom/(float)image.getHeight())return null;
        int maskFrom=retryMaskStart(p,box,clasp);
        Guide.Pose check=readPose(start,end,bottom,clasp,maskFrom,null);
        return check!=null&&consistentCrop(p,check,box,start,end,bottom,span,aspect,clasp,narrow)?check:null;
    }

    private boolean consistentCrop(Guide.Pose p,Guide.Pose check,RectF box,int start,int end,
                                   int bottom,float span,float aspect,Clasp clasp,boolean narrow){
        int direction=start==0?1:-1;
        RectF source=start==0?leftSource:rightSource;
        // A wide shoulder span must not allow the nose to jump across the face.
        float noseLimit=.25f*Math.min(span,Math.min(box.width()*aspect,box.height()));
        if(!distinctArms(check)||!check.has(0)||!source.contains(check.p[0][1],check.p[0][0])
                ||check.p[0][2]<MIN_SCORE||!box.contains(check.p[0][1],check.p[0][0])
                ||distance(check.p[0],p.p[0],aspect)>noseLimit)return false;
        for(int j=5;j<=12;j++){
            if(!check.has(j)||check.p[j][2]<MIN_SCORE||distance(check.p[j],p.p[j],aspect)>.25f*span)return false;
        }
        for(int j=5;j<=6;j++){
            if(!sameDirection(p.p[j],p.p[j+2],check.p[j],check.p[j+2],aspect))return false;
        }
        // Include both forearms and all cross-arm pairings. A nonpositive
        // dot product means exchanging these two labels would cost no more
        // squared motion than keeping them, even with small individual drift.
        for(int j=7;j<10;j++){
            for(int k=j+1;k<=10;k++){
                if(!sameDirection(p.p[j],p.p[k],check.p[j],check.p[k],aspect))return false;
            }
        }
        // The second pose must itself have clearance. Drift alone can accept a
        // clipped wrist or a hip that moved into the shared strip.
        if(clasp!=null&&raisedHand(check,box,clasp.center,clasp.margin,direction)==null)return false;
        float inset=.25f*span*image.getHeight();
        for(int j=5;j<=12;j++){
            if(check.p[j][0]*image.getHeight()+inset>=bottom)return false;
            float x=check.p[j][1]*image.getWidth();
            if(x-start<=inset||end-x<=inset)return false;
        }
        float newSpan=distance(check.p[5],check.p[6],aspect);
        if(!alignedTorso(check,box,aspect,newSpan))return false;
        if(!armsWithin(check,aspect,ARM_LIMIT*newSpan)){
            // Never substitute a torso length for a single suspect arm or
            // for a missing/weak landmark recovery. Both projected upper
            // arms must tell the same story in two independent crops.
            if(!narrow||distance(p.p[0],check.p[0],aspect)>noseLimit*.5f)return false;
            for(int j=5;j<=12;j++){
                if(distance(p.p[j],check.p[j],aspect)>.125f*span)return false;
            }
        }
        // A segment can move by at most the larger displacement of its endpoints.
        // Record this before replacing any landmark, including a weak wrist.
        float[] drift=start==0?leftDrift:rightDrift;
        for(int j=5;j<=10;j++){
            int side=(j-5)%2;
            drift[side]=Math.max(drift[side],distance(check.p[j],p.p[j],aspect));
        }
        return true;
    }

    // Short projected segments can reverse direction even when both endpoints
    // pass the distance gate. Compare vectors in image units, not normalized axes.
    private static boolean sameDirection(float[] a,float[] b,float[] c,float[] d,float aspect){
        return (b[0]-a[0])*(d[0]-c[0])+(b[1]-a[1])*(d[1]-c[1])*aspect*aspect>0;
    }

    private static boolean hanging(Guide.Pose pose,int outer,int direction){
        float[] shoulder=pose.p[outer],elbow=pose.p[outer+2],wrist=pose.p[outer+4];
        float axis=pose.mean(1,5,6);
        return elbow[0]>shoulder[0]&&wrist[0]>elbow[0]&&(axis-elbow[1])*direction>0
                &&(axis-wrist[1])*direction>0;
    }

    private Proportions combine(RectF a,RectF b,Guide.Pose left,Guide.Pose right,
                                int split,float top,float bottom,int overlap,int pin,int below){
        return combine(a,b,left,right,split,top,bottom,overlap,pin,below,top,bottom,false);
    }

    private Proportions combine(RectF a,RectF b,Guide.Pose left,Guide.Pose right,
                                int split,float top,float bottom,int overlap,int pin,int below,
                                float secondTop,float secondBottom,boolean confirmedWindow){
        Proportions.PairTexture texture=new Proportions.PairTexture(image,confirmedWindow);
        // pairTorso consumes the mask synchronously and only retains its
        // own downsampled weights. Never carry the first silhouette across.
        Bitmap isolated=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{
            Proportions first=one(a,left,0,split-pin,top,bottom,overlap+pin,below,texture,isolated);
            if(first==null)return null;
            isolated.eraseColor(Color.TRANSPARENT);
            Proportions second=one(b,right,split+pin,w,secondTop,secondBottom,overlap+pin,below,texture,isolated);
            return second==null?null:first.withPartner(second);
        }finally{isolated.recycle();}
    }

    private void copyBand(Bitmap target,int from,int to,int first,int end,int extra){
        if(first>=end)return;
        int left=Math.max(0,from-extra),right=Math.min(w,to+extra);
        target.setPixels(pixels,first*w+left,w,left,first,right-left,end-first);
    }

    private Proportions one(RectF box,Guide.Pose p,int from,int to,float top,float bottom,int overlap,int below,
                            Proportions.PairTexture texture,Bitmap mask){
        // Never reshape the side of the body below a rechecked elbow. Keep
        // the stricter of the original cutoff and the rechecked elbow guard.
        float[] drift=from==0?leftDrift:rightDrift;
        int guarded=guardedWrist[from==0?0:1];
        for(int wrist=9;wrist<=10;wrist++)if(wrist==guarded||p.p[wrist][2]<MIN_SCORE){
            bottom=Math.min(bottom,p.p[wrist-2][0]-drift[wrist-9]-.15f*box.height());
            if(bottom-top<MIN_TORSO_HEIGHT)return null;
        }
        // Exclusive endpoints match row < top*h and row >= bottom*h.
        int first=overlap==0?0:(int)Math.ceil(top*h);
        int end=below==0?h:(int)Math.ceil(bottom*h);
        copyBand(mask,from,to,0,first,overlap);
        copyBand(mask,from,to,first,end,0);
        copyBand(mask,from,to,end,h,below);
        float chin=from==0?leftChin:rightChin;
        return Proportions.pairTorso(image,p,box,mask,profile,Math.max(top,chin),bottom,drift,texture);
    }

    private static float distance(float[] a,float[] b,float aspect){
        return (float)Math.hypot(a[0]-b[0],(a[1]-b[1])*aspect);
    }
}
