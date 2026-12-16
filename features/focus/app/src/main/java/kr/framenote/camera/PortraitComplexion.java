package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;
import java.util.Arrays;

/** Local fill light and edge-aware skin tone adjustment inside a measured face. */
final class PortraitComplexion {
    private static final int[] GUIDE_OFFSETS = {-5, -2, 0, 2, 5};

    private PortraitComplexion() {}

    private static float smooth(float a,float b,float value){
        float t=Math.max(0,Math.min(1,(value-a)/(b-a)));
        return t*t*(3-2*t);
    }

    private static int colorGap(int a,int b){
        int dg=(a>>8&255)-(b>>8&255);
        return Math.max(Math.abs((a>>16&255)-(b>>16&255)-dg),Math.abs((a&255)-(b&255)-dg));
    }

    // Anchor the guide to the face, not to the bitmap's origin. A scaled
    // Canvas can round taps differently on a translated JPEG crop. Use
    // the review sampler's fixed-point weights without copying a full face.
    private static int[] faceGuide(Bitmap image,Rect box,int w,int h){
        int[] guide=new int[w*h];
        int width=box.width(),height=box.height();
        if(width==w&&height==h){
            image.getPixels(guide,0,w,box.left,box.top,w,h);
        }else if(width>=w&&height>=h){
            Photo.ReviewAxis x=new Photo.ReviewAxis(width,w,false);
            Photo.ReviewAxis y=new Photo.ReviewAxis(height,h,false);
            int[] rows=new int[2*width];
            for(int j=0;j<h;j++){
                int count=y.second[j]-y.first[j]+1;
                image.getPixels(rows,0,width,box.left,box.top+y.first[j],width,count);
                int down=count==1?0:width;
                for(int i=0;i<w;i++){
                    int a=x.first[i],b=x.second[i];
                    guide[j*w+i]=Photo.reviewPixel(rows[a],rows[b],rows[down+a],rows[down+b],x.weight[i],y.weight[j]);
                }
            }
        }else{
            // A clipped sliver can be narrower than the 3x3 cheek sample.
            Bitmap small=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            try{
                new Canvas(small).drawBitmap(image,box,new Rect(0,0,w,h),new Paint(Paint.FILTER_BITMAP_FLAG));
                small.getPixels(guide,0,w,0,0,w,h);
            }finally{small.recycle();}
        }
        return guide;
    }

    private static int cheek(int[] guide,int w,int h,Rect box,float x,float y){
        int col=Math.round((x-box.left)*w/box.width()-.5f);
        int row=Math.round((y-box.top)*h/box.height()-.5f);
        if(col<1||col>=w-1||row<1||row>=h-1)return 0;
        int r=0,g=0,b=0;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
            int p=guide[(row+j)*w+col+i];r+=p>>16&255;g+=p>>8&255;b+=p&255;
        }
        return 0xff000000|(r/9<<16)|(g/9<<8)|b/9;
    }

    private static float match(int pixel,int reference,int light){
        if(reference==0)return 0;
        int diff=Math.abs(light-Portrait.luminance(reference));
        return (1-smooth(14,47,colorGap(pixel,reference)))*(1-smooth(37,85,diff));
    }

    static boolean apply(Bitmap image, RectF bounds, PointF leftCheek, PointF rightCheek,
                         float downX,float downY,float amount){
        return apply(image,bounds,leftCheek,rightCheek,downX,downY,amount,0,0);
    }

    static boolean apply(Bitmap image, RectF bounds, PointF leftCheek, PointF rightCheek,
                         float downX,float downY,float amount,float tone,float warmth){
        return apply(image,bounds,leftCheek,rightCheek,downX,downY,amount,tone,warmth,null);
    }

    static final class Overlap {
        private final RectF[] neighbors;
        private final float feather;
        private final Overlap sampleGuard;

        private final RectF original;
        private final float[] inverse;
        private final float scaleX,scaleY;

        private Overlap(RectF[] neighbors,RectF face,RectF original,Matrix upright){
            this.sampleGuard=null;
            this.neighbors=neighbors;
            this.original=original;
            inverse=upright==null?null:new float[9];
            if(inverse!=null)upright.getValues(inverse);
            // Convert distances to the review edges back to output pixels.
            scaleX=inverse==null?1:1f/(float)Math.hypot(inverse[0],inverse[1]);
            scaleY=inverse==null?1:1f/(float)Math.hypot(inverse[3],inverse[4]);
            feather=Math.max(3,.14f*Math.min(face.width(),face.height()));
        }

        // Use the final bitmap coordinates for both directions of the exclusion.
        // The overlap belongs to neither pass, independent of detection order.
        static Overlap between(RectF[] boxes,int index){
            return between(boxes,index,null,null);
        }

        // A JPEG luminance block can carry a one-level edit into otherwise
        // untouched pixels. Protect shared blocks on the final encoding grid.
        static Overlap forJpeg(RectF[] boxes,int index){
            return forJpeg(boxes,index,null);
        }

        static Overlap forJpeg(RectF[] boxes,int index,PointF origin){
            return forJpeg(boxes,index,origin,null,null);
        }

        static Overlap forJpeg(RectF[] boxes,int index,PointF origin,RectF original,Matrix upright){
            Overlap measured=between(boxes,index,original,upright);
            if(measured==null||measured.neighbors.length==0)return measured;
            return new Overlap(measured,origin,null,1,1);
        }

        // Round in sensor pixels before projecting the protected blocks.
        // Sample selection still uses the unexpanded review rectangles.
        static Overlap forReducedPair(RectF[] boxes,int index,PointF sensorOrigin,
                                      RectF sensorPartner,float sx,float sy){
            Overlap measured=between(boxes,index);
            return measured==null?null:new Overlap(measured,sensorOrigin,sensorPartner,sx,sy);
        }

        private Overlap(Overlap measured,PointF origin,RectF sensorPartner,float sx,float sy){
            // Preserve the inverse clip for tilted crops. Only expand the
            // partner's exclusion on output, never the cheek sampling mask.
            sampleGuard=measured;
            original=measured.original;
            inverse=measured.inverse;
            scaleX=measured.scaleX;
            scaleY=measured.scaleY;
            feather=measured.feather;
            float x=origin==null?0:origin.x,y=origin==null?0:origin.y;
            neighbors=new RectF[measured.neighbors.length];
            for(int i=0;i<neighbors.length;i++){
                RectF b=sensorPartner==null?measured.neighbors[i]:sensorPartner;
                neighbors[i]=new RectF(x+(float)Math.floor((b.left-x)/8)*8,y+(float)Math.floor((b.top-y)/8)*8,
                        x+(float)Math.ceil((b.right-x)/8)*8,y+(float)Math.ceil((b.bottom-y)/8)*8);
                if(sensorPartner!=null){
                    RectF n=neighbors[i];
                    n.set(n.left*sx,n.top*sy,n.right*sx,n.bottom*sy);
                }
            }
        }

        static Overlap between(RectF[] boxes,int index,RectF original,Matrix upright){
            RectF face=boxes[index];
            RectF[] others=null;
            int count=0;
            for(int i=0;i<boxes.length;i++)if(i!=index&&RectF.intersects(face,boxes[i])){
                if(others==null)others=new RectF[boxes.length-1];
                others[count++]=boxes[i];
            }
            if(others==null&&upright==null)return null;
            return new Overlap(others==null?new RectF[0]:Arrays.copyOf(others,count),face,original,upright);
        }

        float weight(float x,float y){
            return smooth(0,feather,distance(x,y));
        }

        private float distance(float x,float y){
            float distance=Float.POSITIVE_INFINITY;
            // mapRect encloses a tilted face in a larger rectangle. The
            // corners of that rectangle can belong to hair or background.
            if(inverse!=null){
                float u=inverse[0]*x+inverse[1]*y+inverse[2];
                float v=inverse[3]*x+inverse[4]*y+inverse[5];
                distance=Math.min(Math.min(u-original.left,original.right-u)*scaleX,
                        Math.min(v-original.top,original.bottom-v)*scaleY);
            }
            for(RectF b:neighbors){
                float dx=Math.max(b.left-x,x-b.right);
                float dy=Math.max(b.top-y,y-b.bottom);
                distance=Math.min(distance,Math.max(dx,dy));
            }
            return Math.max(0,distance);
        }
    }

    static boolean apply(Bitmap image, RectF bounds, PointF leftCheek, PointF rightCheek,
                         float downX,float downY,float amount,float tone,float warmth,Overlap overlap){
        if(amount<=0 || Math.min(bounds.width(),bounds.height())<22)return false;
        Rect box=new Rect();bounds.roundOut(box);
        if(!box.intersect(0,0,image.getWidth(),image.getHeight()))return false;
        boolean sideways=Math.abs(downX)>Math.abs(downY);
        float fw=sideways?bounds.height():bounds.width(),fh=sideways?bounds.width():bounds.height();
        float cx=bounds.centerX(),cy=bounds.centerY();
        // Compute the mask center after removing the integer crop offset.
        float localX=((bounds.left-box.left)+(bounds.right-box.left))*.5f;
        float localY=((bounds.top-box.top)+(bounds.bottom-box.top))*.5f;
        float scale=Math.min(1,128f/Math.max(box.width(),box.height()));
        int w=Math.max(3,Math.round(box.width()*scale)),h=Math.max(3,Math.round(box.height()*scale));
        int[] guide=faceGuide(image,box,w,h);
        float cheekY=.14f*fh,offset=.21f*fw;
        boolean boxOnly=leftCheek==null&&rightCheek==null;
        float lx=leftCheek==null?cx-offset*downY+cheekY*downX:leftCheek.x;
        float ly=leftCheek==null?cy+offset*downX+cheekY*downY:leftCheek.y;
        float rx=rightCheek==null?cx+offset*downY+cheekY*downX:rightCheek.x;
        float ry=rightCheek==null?cy-offset*downX+cheekY*downY:rightCheek.y;
        Overlap samples=overlap!=null&&overlap.sampleGuard!=null?overlap.sampleGuard:overlap;
        int left=(leftCheek==null&&!boxOnly)||(samples!=null&&samples.weight(lx,ly)==0)?0:cheek(guide,w,h,box,lx,ly);
        int right=(rightCheek==null&&!boxOnly)||(samples!=null&&samples.weight(rx,ry)==0)?0:cheek(guide,w,h,box,rx,ry);
        if(left==0 && right==0)return false;
        boolean useSkinColor=tone!=0||warmth!=0;
        FaceDetailExtras.Swatch leftSample=useSkinColor&&left!=0?new FaceDetailExtras.Swatch(left):null;
        FaceDetailExtras.Swatch rightSample=useSkinColor&&right!=0?new FaceDetailExtras.Swatch(right):null;
        float cheekLight=left==0?Portrait.luminance(right):right==0?Portrait.luminance(left):
                .5f*(Portrait.luminance(left)+Portrait.luminance(right));
        float fill=24f*(1-.80f*smooth(116,201,cheekLight));

        // Estimate the local base tone at a face-relative scale, before changing any pixels.
        // Neighbours across hair, eyes and strong contours contribute little or nothing.
        int[] base=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int k=y*w+x,p=guide[k],lum=Portrait.luminance(p),r=0,g=0,b=0,total=0;
            for(int j : GUIDE_OFFSETS)for(int i : GUIDE_OFFSETS){
                int q=guide[Math.max(0,Math.min(h-1,y+j))*w+Math.max(0,Math.min(w-1,x+i))];
                int weight=Math.max(0,32-Math.abs(Portrait.luminance(q)-lum)-colorGap(p,q)/2);
                r+=weight*(q>>16&255);g+=weight*(q>>8&255);b+=weight*(q&255);total+=weight;
            }
            base[k]=0xff000000|(r/total<<16)|(g/total<<8)|b/total;
        }
        // Reuse the small guide after sampling. Smooth only the proposed
        // lighting correction, never the original luminance or skin texture.
        contourMap(base,guide,w,h,cheekLight,left,right);
        int near=Math.max(1,Math.min(5,Math.round(Math.min(fw,fh)*.006f)));
        // Broad faces have enough room for a one-level transition to the rim.
        // Keep the original falloff on small, isolated faces.
        boolean limitRim=overlap!=null||(!useSkinColor&&Math.min(fw,fh)>=96);
        OrderGuard guard=useSkinColor?null:new OrderGuard(box.width(),box.height(),limitRim);
        int[] manual=useSkinColor?new int[box.width()]:null;
        // Keep original rows on both sides of a crease. Reading the previous
        // row back from the bitmap would compare against already lifted skin.
        int[][] rows=new int[2*near+1][box.width()];
        for(int y=0;y<Math.min(near,box.height());y++)
            image.getPixels(rows[y],0,box.width(),box.left,box.top+y,box.width(),1);
        boolean changed=false;
        for(int y=0;y<box.height();y++){
            int[] row=rows[y%rows.length];
            int[] output=useSkinColor?manual:guard.output[y%guard.depth];
            byte[] envelope=useSkinColor?null:guard.envelope[y%guard.depth];
            if(envelope!=null)Arrays.fill(envelope,(byte)0);
            int[] above=y>=near?rows[(y-near)%rows.length]:null;
            int[] below=y+near<box.height()?rows[(y+near)%rows.length]:null;
            if(below!=null)image.getPixels(below,0,row.length,box.left,box.top+y+near,row.length,1);
            // roundOut covers the guide, but the outermost pixel centres
            // can still lie beyond the detected face.
            boolean inside=box.top+y+.5f>=bounds.top&&box.top+y+.5f<bounds.bottom;
            System.arraycopy(row,0,output,0,row.length);
            float gy=Math.max(0,Math.min(h-1,(y+.5f)*h/box.height()-.5f));
            int y0=(int)gy,y1=Math.min(h-1,y0+1);float ty=gy-y0;
            for(int x=0;inside&&x<row.length;x++){
                if(box.left+x+.5f<bounds.left||box.left+x+.5f>=bounds.right)continue;
                float dx=x+.5f-localX,dy=y+.5f-localY;
                float u=(dx*downY-dy*downX)/(.49f*fw),v=(dy*downY+dx*downX)/(.52f*fh);
                float mask=1-smooth(.46f,1,u*u+v*v);
                if(overlap!=null){
                    // On small faces the neighboring box can cut through the
                    // brightest skin in just a few pixels. Limit the added light
                    // by distance before building the envelope, not after rounding.
                    float distance=overlap.distance(box.left+x+.5f,box.top+y+.5f);
                    float rim=Math.min(.49f*fw,.52f*fh)*Math.max(0,1-(float)Math.sqrt(u*u+v*v));
                    mask=Math.min(mask*smooth(0,overlap.feather,distance),Math.min(distance,rim)/fill);
                }
                if(envelope!=null)envelope[x]=(byte)Math.round(mask*fill*OrderGuard.UNIT);
                if(mask==0)continue;
                int p=row[x],lum=Portrait.luminance(p);
                if(x>=near&&x+near<row.length && Math.min(Portrait.luminance(row[x-near]),
                        Portrait.luminance(row[x+near]))-lum>32)continue;
                if(above!=null&&below!=null&&Math.min(Portrait.luminance(above[x]),
                        Portrait.luminance(below[x]))-lum>32)continue;
                float leftMatch=match(p,left,lum),rightMatch=match(p,right,lum);
                float weight=amount*mask*Math.max(leftMatch,rightMatch);
                if(weight<=.002f)continue;
                float gx=Math.max(0,Math.min(w-1,(x+.5f)*w/row.length-.5f));
                int x0=(int)gx,x1=Math.min(w-1,x0+1);float tx=gx-x0;
                int a=base[y0*w+x0],b=base[y0*w+x1],c=base[y1*w+x0],d=base[y1*w+x1];
                float mean=interpolate(Portrait.luminance(a),Portrait.luminance(b),Portrait.luminance(c),Portrait.luminance(d),tx,ty);
                float difference=Math.abs(mean-lum);
                // Correct chroma separately from luminance. Use the local base for fill
                // so adjacent pores receive the same illumination and keep their contrast.
                float blend=.26f*(1-smooth(9,27,difference));
                float lift=fill*smooth(24,76,mean)*(1-smooth(183,242,mean))*(1-smooth(28,58,difference));
                float contour=interpolate(guide[y0*w+x0],guide[y0*w+x1],
                        guide[y1*w+x0],guide[y1*w+x1],tx,ty)/256f;
                lift=Math.max(0,lift+contour);
                int adjusted=p&0xff000000;
                boolean fullLift=true;
                for(int shift=0;shift<=16;shift+=8){
                    int value=p>>shift&255;
                    float nearby=interpolate(a>>shift&255,b>>shift&255,c>>shift&255,d>>shift&255,tx,ty);
                    float chromaCorrection = (nearby - mean) - (value - lum);
                    float headroom=Math.min(1,(255-value)/35f);
                    int channel=Math.round(value+weight*(blend*chromaCorrection+lift*headroom));
                    if(headroom<1||channel<=0||channel>=255)fullLift=false;
                    adjusted|=Math.max(0,Math.min(255,channel))<<shift;
                }
                // Chroma rounding must not create a one-level speckle in a
                // constant light field. Keep channel roll-off near clipping.
                if(fullLift){
                    int correction=lum+Math.round(weight*lift)-Portrait.luminance(adjusted);
                    if(Math.abs(correction)==1)adjusted+=correction*0x010101;
                }
                if(useSkinColor){
                    FaceDetailExtras.Swatch nearest=leftMatch>=rightMatch?leftSample:rightSample;
                    adjusted=FaceDetailExtras.skinColor(adjusted,nearest,tone,warmth,weight);
                }
                output[x]=adjusted;
            }
            if(useSkinColor)changed|=writeRow(image,box,y,row,output);
            else {
                guard.add(y,row);
                if(y>=guard.depth-1)changed|=guard.write(image,box,y-guard.depth+1);
            }
        }
        if(!useSkinColor){
            for(int y=box.height()-guard.depth+1;y<box.height();y++)
                changed|=guard.write(image,box,y);
        }
        return changed;
    }

    private static boolean writeRow(Bitmap image,Rect box,int y,int[] source,int[] out){
        if(Arrays.equals(source,out))return false;
        image.setPixels(out,0,out.length,box.left,box.top+y,out.length,1);
        return true;
    }

    // Limit only the added light. A one-level source gradient may span
    // several pixels, so apply limits in quarter levels before rounding.
    // Each step costs at least one quarter level. With fill <= 24, contour
    // <= 3 and one level for rounding, rows beyond MAX cannot affect us.
    private static final class OrderGuard {
        static final int UNIT=4, MAX=28*UNIT;
        final int width,depth,flatLimit;
        final int[][] output;
        final int[] before;
        final byte[][] lightness,fill,envelope;

        // Depth-first work list. Each pending path has strictly increasing
        // caps and at most four neighbours per step. Avoid recursion on ART.
        private final int[] positions=new int[4*MAX],caps=new int[4*MAX];
        private int size;

        OrderGuard(int width,int height,boolean limitRim){
            flatLimit=limitRim?UNIT:MAX;
            this.width=width;
            depth=Math.min(height,MAX+1);
            before=new int[width];
            lightness=new byte[depth][width];
            output=new int[depth][width];
            fill=new byte[depth][width];
            envelope=new byte[depth][width];
        }

        boolean write(Bitmap image,Rect box,int y){
            int slot=y%depth;
            // Pending rows are still untouched in the bitmap. Keep only their
            // luminance for edge checks, and read full RGB at the final write.
            image.getPixels(before,0,width,box.left,box.top+y,width,1);
            int[] after=output[slot];
            for(int x=0;x<width;x++){
                int p=before[x],q=after[x];
                if(p==q)continue;
                int lift=Portrait.luminance(q)-(lightness[slot][x]&255);
                int cut=lift-(fill[slot][x]+UNIT/2)/UNIT;
                if(lift<0)after[x]=p;
                if(cut<=0)continue;
                // Subtract the same value from RGB to preserve chroma. Do
                // not borrow from another channel at the edge of the gamut.
                if(cut>=lift||(q&255)<cut||(q>>8&255)<cut||(q>>16&255)<cut)after[x]=p;
                else after[x]=q-cut*0x010101;
            }
            return writeRow(image,box,y,before,after);
        }

        void add(int y,int[] row){
            int slot=y%depth;
            byte[] levels=lightness[slot];
            for(int x=0;x<width;x++){
                int light=Portrait.luminance(row[x]);
                levels[x]=(byte)light;
                int lift=Portrait.luminance(output[slot][x])-light;
                int level=Math.max(0,Math.min(MAX,lift*UNIT));
                fill[slot][x]=(byte)level;
            }
            // Settle incoming caps and both directions of this row first.
            // Edge costs are positive: reversing along a row cannot improve a
            // cap. Only decreases going back to prior rows need the work list.
            byte[] current=fill[slot];
            int prev=(y+depth-1)%depth;
            for(int x=0;x<width;x++){
                int value=current[x];
                if(y>0&&value>fill[prev][x]+1)
                    value=Math.min(value,fill[prev][x]+cost(prev,x,slot,x));
                if(x>0&&value>current[x-1]+1)
                    value=Math.min(value,current[x-1]+cost(slot,x-1,slot,x));
                current[x]=(byte)value;
            }
            for(int x=width-2;x>=0;x--){
                if(current[x]>current[x+1]+1)
                    current[x]=(byte)Math.min(current[x],current[x+1]+cost(slot,x+1,slot,x));
            }
            if(y==0)return;
            for(int x=0;x<width;x++){
                if(fill[prev][x]<=current[x]+1)continue;
                limit(x,y,x,y-1,current[x]);
                while(size>0){
                    int pos=positions[--size],cap=caps[size],i=pos%width,j=pos/width;
                    if(fill[j%depth][i]<=cap)continue;
                    fill[j%depth][i]=(byte)cap;
                    if(i>0)limit(i,j,i-1,j,cap);
                    if(i+1<width)limit(i,j,i+1,j,cap);
                    if(j>0&&j>y-depth+1)limit(i,j,i,j-1,cap);
                    if(j<y)limit(i,j,i,j+1,cap);
                }
            }
        }

        // The darker side may approach the brighter side but must not
        // overtake it. Also bound contrast gain on the brighter side.
        // For equal light, allow the original face mask to fade naturally.
        private int cost(int a,int x,int b,int u){
            int gap=(lightness[a][x]&255)-(lightness[b][u]&255);
            int delta=gap==0?Math.min(flatLimit,envelope[b][u]-envelope[a][x]):
                    (gap<0?-gap:gap-1)*UNIT;
            return Math.max(1,delta);
        }

        private void limit(int x,int y,int u,int v,int level){
            int a=y%depth,b=v%depth;
            int next=fill[b][u];
            if(next<=level+1)return;
            int cap=level+cost(a,x,b,u);
            if(next>cap){
                positions[size]=v*width+u;
                caps[size++]=cap;
            }
        }
    }

    // Broad shadows shape the face. Pixel residuals also contain pores and
    // compression noise, so do not add them back as sharpening. The bounded
    // correction is stored in 1/256 levels on the at-most-128px guide.
    private static void contourMap(int[] base,int[] map,int w,int h,float cheekLight,int left,int right){
        for(int k=0;k<base.length;k++){
            int light=Portrait.luminance(base[k]);
            float offset=light-cheekLight;
            float skin=Math.max(match(base[k],left,light),match(base[k],right,light));
            float contour=Math.max(-5f,Math.min(3f,offset*.14f))*smooth(5f,15f,Math.abs(offset));
            map[k]=Math.round(contour*skin*256);
        }
        int[] prefix=new int[Math.max(w,h)+1];
        for(int y=0;y<h;y++)averageLine(map,y*w,1,w,prefix);
        for(int x=0;x<w;x++)averageLine(map,x,w,h,prefix);
    }

    private static void averageLine(int[] map,int start,int stride,int size,int[] prefix){
        // Nine cells span both sides of a four-cell block on the guide.
        for(int i=0;i<size;i++)prefix[i+1]=prefix[i]+map[start+i*stride];
        for(int i=0;i<size;i++){
            int first=Math.max(0,i-4),end=Math.min(size,i+5);
            map[start+i*stride]=(prefix[end]-prefix[first])/(end-first);
        }
    }

    private static float interpolate(int a,int b,int c,int d,float tx,float ty){
        float top=a+(b-a)*tx;
        return top+(c+(d-c)*tx-top)*ty;
    }
}
