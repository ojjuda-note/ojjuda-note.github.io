package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Rect;

/** Inverse-sample only the cells whose vertices moved. Cubic luminance preserves fine texture;
 * chroma is linearly interpolated and luminance is limited by the actual neighboring pixels. */
final class DetailMeshSampler {
    private static final int[] KERNEL=kernel();

    private static int[] kernel(){
        int[] table=new int[257*4];
        for(int i=0;i<=256;i++){
            double t=i/256d,s=1-t,a=-.75;
            int j=4*i;
            table[j]=(int)Math.round(256*a*t*s*s);
            table[j+1]=(int)Math.round(256*((a+2)*t*t*t-(a+3)*t*t+1));
            table[j+3]=(int)Math.round(256*a*t*t*s);
            table[j+2]=256-table[j]-table[j+1]-table[j+3];
        }
        return table;
    }

    /** Limit only local strain and abrupt reversals across a contour. Coordinates outside an
     * edit stay pinned, and a stretched eye or limb cannot weaken a separate distant edit. */
    static void limitStretch(float[] vertices, int columns, int rows, int width, int height) {
        limitStretch(vertices,columns,rows,width,height,.57f);
    }

    /** The automatic pose-based pass has a stricter limit than a deliberately moved manual slider. */
    static void limitCameraMesh(float[] vertices, int columns, int rows, int width, int height) {
        limitStretch(vertices,columns,rows,width,height,.12f);
    }

    private static void limitStretch(float[] vertices, int columns, int rows, int width, int height,
                                     float maxStrain) {
        int stride = columns+1, count = stride*(rows+1);
        float sx = width/(float)columns, sy = height/(float)rows;
        if (!needsLimit(vertices,columns,rows,sx,sy,maxStrain)) return;
        float[] dx = new float[count], dy = new float[count];
        for (int i=0; i<count; i++) {
            dx[i] = vertices[2*i] - (i%stride)*sx;
            dy[i] = vertices[2*i+1] - (i/stride)*sy;
        }
        // At each grid point store the x/y displacement budgets for its right and bottom edges.
        float[] budgets = new float[4*count];
        java.util.Arrays.fill(budgets, Float.POSITIVE_INFINITY);
        for (int y=0; y<rows; y++) for (int x=0; x<columns; x++) {
            int a=y*stride+x, b=a+1, d=a+stride;
            triangleLimits(budgets,dx,dy,a,b,stride,sx,sy,maxStrain);
            triangleLimits(budgets,dx,dy,d,a,stride,sx,sy,maxStrain);
        }
        for (int y=1; y<rows; y++) for (int x=1; x<columns; x++) {
            int i=y*stride+x;
            limitKink(budgets,i,stride,2,dx,sy);
            limitKink(budgets,i,1,1,dy,sx);
        }
        limitComponent(dx,budgets,stride,0);
        limitComponent(dy,budgets,stride,1);
        for (int i=0; i<count; i++) {
            vertices[2*i] = (i%stride)*sx + dx[i];
            vertices[2*i+1] = (i/stride)*sy + dy[i];
        }
    }

    private static boolean needsLimit(float[] v, int columns, int rows, float sx, float sy, float maxStrain) {
        int stride=2*(columns+1);
        for (int y=0; y<rows; y++) for (int x=0; x<columns; x++) {
            int a=y*stride+2*x, b=a+2, d=a+stride, c=d+2;
            float top=slopeSquared(v,a,b,sx,true), bottom=slopeSquared(v,d,c,sx,true);
            float left=slopeSquared(v,a,d,sy,false), right=slopeSquared(v,b,c,sy,false);
            if (Math.max(top+right,bottom+left)>maxStrain*maxStrain) return true;
            if (x>0 && y>0 && (kinkScale(v[a]-v[a-stride],v[d]-v[a],sy)<1
                    || kinkScale(v[a+1]-v[a-1],v[b+1]-v[a+1],sx)<1)) return true;
        }
        return false;
    }

    private static float slopeSquared(float[] v, int from, int to, float step, boolean horizontal) {
        float dx = (v[to]-v[from])/step - (horizontal ? 1 : 0);
        float dy = (v[to+1]-v[from+1])/step - (horizontal ? 0 : 1);
        return dx*dx + dy*dy;
    }

    private static void triangleLimits(float[] limits,float[] dx,float[] dy,int h,int v,
                                       int stride,float sx,float sy,float maxStrain) {
        float hx=dx[h+1]-dx[h], hy=dy[h+1]-dy[h];
        float vx=dx[v+stride]-dx[v], vy=dy[v+stride]-dy[v];
        float strain=(hx*hx+hy*hy)/(sx*sx)+(vx*vx+vy*vy)/(sy*sy);
        float maximum=maxStrain*maxStrain;
        float keep=strain>maximum ? maxStrain/(float)Math.sqrt(strain) : 1;
        // Split unused squared strain equally over all four components. Each triangle's
        // Frobenius norm stays below maxStrain, so neither singular value can reach zero.
        float slack=.5f*(float)Math.sqrt(Math.max(0,maximum-strain));
        setBudget(limits,4*h,Math.max(Math.abs(hx)*keep,slack*sx));
        setBudget(limits,4*h+1,Math.max(Math.abs(hy)*keep,slack*sx));
        setBudget(limits,4*v+2,Math.max(Math.abs(vx)*keep,slack*sy));
        setBudget(limits,4*v+3,Math.max(Math.abs(vy)*keep,slack*sy));
    }

    private static void setBudget(float[] limits,int index,float value) {
        limits[index]=Math.min(limits[index],value);
    }

    private static float kinkScale(float enter,float leave,float step) {
        if (enter*leave>=0 || Math.min(Math.abs(enter),Math.abs(leave))<step*.10f) return 1;
        float bend=Math.abs(enter-leave);
        // A sudden reverse turn across one cell can bend an originally straight edge.
        return Math.min(1,Math.max(.7f,step*.32f)/bend);
    }

    private static void limitKink(float[] budgets,int i,int next,int component,float[] d,float step) {
        float enter=d[i]-d[i-next], leave=d[i+next]-d[i];
        float scale=kinkScale(enter,leave,step);
        if (scale<1) {
            setBudget(budgets,4*(i-next)+component,Math.abs(enter)*scale);
            setBudget(budgets,4*i+component,Math.abs(leave)*scale);
        }
    }

    private static final class Change implements Comparable<Change> {
        final int vertex;
        final float amount;
        Change(int vertex,float amount) { this.vertex=vertex; this.amount=amount; }
        public int compareTo(Change other) { return Float.compare(amount,other.amount); }
    }

    /** The lower envelope of displacement magnitudes on the weighted grid only attenuates
     * motion. Reducing a vertex also constrains its neighbors, so there is no seam at the repair. */
    private static void limitComponent(float[] d,float[] budgets,int stride,int component) {
        java.util.PriorityQueue<Change> changed = new java.util.PriorityQueue<>();
        for (int i=0; i<d.length; i++) {
            if (i%stride<stride-1) constrainPair(d,changed,i,i+1,budgets[4*i+component]);
            if (i+stride<d.length) constrainPair(d,changed,i,i+stride,budgets[4*i+2+component]);
        }
        while (!changed.isEmpty()) {
            Change current=changed.remove();
            int i=current.vertex;
            if (Math.abs(d[i])!=current.amount) continue;
            if (i%stride>0) reduce(d,changed,i-1,current.amount+budgets[4*(i-1)+component]);
            if (i%stride<stride-1) reduce(d,changed,i+1,current.amount+budgets[4*i+component]);
            if (i>=stride) reduce(d,changed,i-stride,current.amount+budgets[4*(i-stride)+2+component]);
            if (i+stride<d.length) reduce(d,changed,i+stride,current.amount+budgets[4*i+2+component]);
        }
    }

    private static void constrainPair(float[] d,java.util.PriorityQueue<Change> changed,int a,int b,float limit) {
        float ma=Math.abs(d[a]), mb=Math.abs(d[b]);
        if (d[a]*d[b]<0 && ma+mb>limit) {
            float scale=limit/(ma+mb);
            reduce(d,changed,a,ma*scale);
            reduce(d,changed,b,mb*scale);
        } else {
            reduce(d,changed,a,mb+limit);
            reduce(d,changed,b,ma+limit);
        }
    }

    private static void reduce(float[] d,java.util.PriorityQueue<Change> changed,int i,float value) {
        if (value>=Math.abs(d[i])) return;
        d[i]=Math.copySign(value,d[i]);
        changed.add(new Change(i,value));
    }

    static void draw(Bitmap src,Bitmap dst,int columns,int rows,float[] vertices,Rect clip){
        drawPatch(src,dst,columns,rows,vertices,clip,0,0);
    }

    // A pair matte can span almost the whole photo even when only a short
    // band of both torsos moves. Copy the incident cells of every displaced
    // vertex, plus the two-pixel halo used by the cubic sampler.
    static Rect activeSource(int w,int h,int columns,int rows,float[] vertices){
        int left=columns,right=0,top=rows,bottom=0,at=0;
        float dx=w/(float)columns,dy=h/(float)rows;
        for(int y=0;y<=rows;y++)for(int x=0;x<=columns;x++,at+=2){
            if(vertices[at]==x*dx&&vertices[at+1]==y*dy)continue;
            left=Math.min(left,x-1);right=Math.max(right,x+1);
            top=Math.min(top,y-1);bottom=Math.max(bottom,y+1);
        }
        if(right<=left||bottom<=top)return new Rect();
        return new Rect(Math.max(0,(int)Math.floor(left*dx)-2),Math.max(0,(int)Math.floor(top*dy)-2),
                Math.min(w,(int)Math.ceil(right*dx)+2),Math.min(h,(int)Math.ceil(bottom*dy)+2));
    }

    static void drawPair(Bitmap out,int columns,int rows,float[] vertices,Rect area){
        drawPair(out,columns,rows,vertices,area,null);
    }

    static boolean drawPair(Bitmap out,int columns,int rows,float[] vertices,Rect area,byte[] owners){
        Rect local=new Rect(0,0,area.width(),area.height());
        Rect src=activeSource(local.width(),local.height(),columns,rows,vertices);
        if(src.isEmpty())return false;
        Bitmap patch=Bitmap.createBitmap(out,area.left+src.left,area.top+src.top,src.width(),src.height());
        if(patch==out)patch=out.copy(Bitmap.Config.ARGB_8888,false);
        try{
            // Keep the full mesh coordinates, including fractional cell steps.
            // Probe only until a changed pixel is found for each owner.
            // Never write one person's edit while the other is uncertain.
            if(owners!=null&&drawPatch(patch,out,columns,rows,vertices,local,area.left,area.top,src,null,owners)!=3)
                return false;
            drawPatch(patch,out,columns,rows,vertices,local,area.left,area.top,src,null,null);
            return true;
        }finally{patch.recycle();}
    }

    // Replay narrow vertical bands with the save mesh. Each output belongs
    // to the band containing its first tap. Include its second tap and enough
    // source for an entire incident cell, cubic interpolation and denoising.
    static final class PairBands {
        private final Rect area;
        private final int cols,rows;
        private static final int MAX_PIXELS=512*512;
        private final Rect[] bands=new Rect[12],crops=new Rect[bands.length];
        private final boolean complete;
        private final float[] vertices;

        private final byte[] owners;
        private int changedOwners;

        PairBands(Rect area,int cols,int rows,float[] vertices,Rect active,int margin){
            this(area,cols,rows,vertices,active,margin,null);
        }

        PairBands(Rect area,int cols,int rows,float[] vertices,Rect active,int margin,byte[] owners){
            this.owners=owners;
            this.area=area;this.cols=cols;this.rows=rows;this.vertices=vertices;
            complete=plan(active,margin);
        }

        // Bound each column by the rows incident to moved vertices. The margin
        // covers displacement, both sampling taps, cubic input and denoising.
        private boolean plan(Rect active,int margin){
            float dx=area.width()/(float)cols,dy=area.height()/(float)rows;
            Rect[] columns=new Rect[cols];
            for(int i=0;i<=cols;i++){
                int top=rows,bottom=0;
                for(int j=0;j<=rows;j++){
                    int at=2*(j*(cols+1)+i);
                    if(vertices[at]==i*dx&&vertices[at+1]==j*dy)continue;
                    top=Math.min(top,j-1);
                    bottom=Math.max(bottom,j+1);
                }
                if(top>=bottom)continue;
                for(int c=Math.max(0,i-1);c<=Math.min(cols-1,i);c++){
                    if(columns[c]==null)columns[c]=new Rect();
                    columns[c].union(area.left+(int)Math.floor(c*dx)-margin,
                            area.top+(int)Math.floor(top*dy)-margin,
                            area.left+(int)Math.ceil((c+1)*dx)+margin,
                            area.top+(int)Math.ceil(bottom*dy)+margin);
                }
            }
            if(pack(columns,active,8,active.height()/3))return true;
            // A narrow movement beside each torso can waste much of a decode
            // on a fixed gap. Retry before reading any pixels. Allow more small
            // crops, but no more than nine tiles worth of input in total.
            java.util.Arrays.fill(bands,null);
            java.util.Arrays.fill(crops,null);
            return pack(columns,active,bands.length,active.height()/12);
        }

        private boolean pack(Rect[] columns,Rect active,int limit,int gap){
            int count=0,start=active.left;
            long remaining=9L*MAX_PIXELS;
            while(true){
                Rect crop=new Rect(),candidate=new Rect();
                int end=active.right;
                for(Rect column:columns){
                    if(column==null||column.right<=start)continue;
                    candidate.set(crop);
                    candidate.union(column);
                    if(!candidate.intersect(active))return false;
                    if((long)candidate.width()*candidate.height()>MAX_PIXELS
                            ||!crop.isEmpty()&&column.left-crop.right>gap){
                        end=column.left;
                        break;
                    }
                    crop.set(candidate);
                }
                if(crop.isEmpty())return end==active.right&&count>0;
                remaining-=(long)crop.width()*crop.height();
                if(count==limit||end<=start||remaining<0)return false;
                // A cell touching the cut must be rendered in both tiles,
                // but transfer each output sample only once, by its first tap.
                bands[count]=new Rect(Math.max(start,crop.left),crop.top,Math.min(end,crop.right),crop.bottom);
                crops[count++]=crop;
                if(end==active.right)return true;
                start=end;
            }
        }

        boolean fits(){return complete;}
        boolean bothChanged(){return owners==null||changedOwners==3;}
        Rect band(int index){return index<bands.length?bands[index]:null;}
        Rect crop(int index){return crops[index];}

        void draw(Bitmap tile,Rect crop,Rect band){
            Rect src=new Rect(crop);
            if(!src.intersect(area))return;
            Bitmap input=Bitmap.createBitmap(tile,src.left-crop.left,src.top-crop.top,src.width(),src.height());
            if(input==tile)input=tile.copy(Bitmap.Config.ARGB_8888,false);
            try{
                src.offset(-area.left,-area.top);
                Rect taps=new Rect(band);
                taps.right++;
                taps.offset(-area.left,-area.top);
                Rect clip=new Rect(0,0,area.width(),area.height());
                // Evidence can be in different tiles. Probe the same cells as
                // the native save before editing this disposable tile.
                if(!bothChanged())changedOwners|=drawPatch(input,tile,cols,rows,vertices,clip,
                        area.left-crop.left,area.top-crop.top,src,taps,owners);
                drawPatch(input,tile,cols,rows,vertices,clip,
                        area.left-crop.left,area.top-crop.top,src,taps,null);
            }finally{input.recycle();}
        }
    }

    // Vertices and clip are local to the source crop. Offset only the destination
    // reads and writes so pinned cells never pass through a texture filter.
    static void drawPatch(Bitmap src,Bitmap dst,int columns,int rows,float[] vertices,Rect clip,
                          int offsetX,int offsetY){
        drawPatch(src,dst,columns,rows,vertices,clip,offsetX,offsetY,null,null,null);
    }

    private static int drawPatch(Bitmap src,Bitmap dst,int columns,int rows,float[] vertices,Rect clip,
                                  int offsetX,int offsetY,Rect source,Rect band,byte[] owners){
        if(clip.isEmpty())return 0;
        int seen=0;
        int w=source==null?src.getWidth():clip.width();
        int h=source==null?src.getHeight():clip.height();
        int stride=2*(columns+1);
        float stepX=w/(float)columns,stepY=h/(float)rows;
        Patch patch=new Patch(source==null?0:source.left,source==null?0:source.top);
        for(int row=0;row<rows;row++){
            float sy=row*stepY,ey=(row+1)*stepY;
            for(int col=0;col<columns;col++){
                int i=row*stride+2*col,k=i+stride;
                float sx=col*stepX,ex=(col+1)*stepX;
                float x0=vertices[i], y0=vertices[i+1], x1=vertices[i+2], y1=vertices[i+3];
                float x2=vertices[k+2],y2=vertices[k+3],x3=vertices[k],y3=vertices[k+1];
                if(x0==sx&&y0==sy&&x1==ex&&y1==sy&&x2==ex&&y2==ey&&x3==sx&&y3==ey)continue;
                int left=Math.max(clip.left,(int)Math.floor(Math.min(Math.min(x0,x1),Math.min(x2,x3))));
                int right=Math.min(clip.right,(int)Math.ceil(Math.max(Math.max(x0,x1),Math.max(x2,x3))));
                int top=Math.max(clip.top,(int)Math.floor(Math.min(Math.min(y0,y1),Math.min(y2,y3))));
                int bottom=Math.min(clip.bottom,(int)Math.ceil(Math.max(Math.max(y0,y1),Math.max(y2,y3))));
                if(left>=right||top>=bottom)continue;
                // Skip whole cells only. Clipping a triangle would change the
                // starting point of its incremental floating-point sampler.
                if(band!=null&&(right<=band.left||left>=band.right))continue;
                int owner=0;
                if(owners!=null){
                    int a=i/2,b=k/2;
                    owner=owners[a]|owners[a+1]|owners[b]|owners[b+1];
                    // A shared cell cannot prove two separate changes.
                    if(owner==0||owner==3||(seen&owner)!=0)continue;
                }
                patch.load(src,dst,sx,sy,ex,ey,left,top,right,bottom,offsetX,offsetY);
                boolean probe=owners!=null;
                boolean changed=patch.triangle(x0,y0,x1,y1,x2,y2,sx,sy,ex,sy,ex,ey,probe)
                        ||patch.triangle(x0,y0,x2,y2,x3,y3,sx,sy,ex,ey,sx,ey,probe);
                if(probe){
                    if(changed)seen|=owner;
                    if(seen==3)return seen;
                    continue;
                }
                dst.setPixels(patch.output,0,patch.dw,left+offsetX,top+offsetY,patch.dw,patch.dh);
            }
        }
        return seen;
    }

    private static final class Patch {
        private int[] color=new int[0],luma=new int[0],output=new int[0];
        private int sw,sh,sl,st,dw,dh,dl,dt;
        private final int originX,originY;
        Patch(int x,int y){originX=x;originY=y;}

        void load(Bitmap src,Bitmap dst,float sx,float sy,float ex,float ey,int left,int top,int right,int bottom,int offsetX,int offsetY){
            sl=Math.max(0,(int)Math.floor(sx)-2);st=Math.max(0,(int)Math.floor(sy)-2);
            sw=Math.min(originX+src.getWidth(),(int)Math.ceil(ex)+2)-sl;
            sh=Math.min(originY+src.getHeight(),(int)Math.ceil(ey)+2)-st;
            int count=sw*sh;
            if(color.length<count){color=new int[count];luma=new int[count];}
            src.getPixels(color,0,sw,sl-originX,st-originY,sw,sh);
            for(int i=0;i<count;i++){
                int c=color[i];
                luma[i]=(54*(c>>>16&255)+183*(c>>>8&255)+19*(c&255)+128)>>8;
            }
            dl=left;dt=top;dw=right-left;dh=bottom-top;
            if(output.length<dw*dh)output=new int[dw*dh];
            // Two deformed cells may have overlapping bounding boxes. Preserve other cells' results.
            dst.getPixels(output,0,dw,dl+offsetX,dt+offsetY,dw,dh);
        }

        boolean triangle(float x0,float y0,float x1,float y1,float x2,float y2,
                      float s0,float t0,float s1,float t1,float s2,float t2,boolean probe){
            float x10=x1-x0,y10=y1-y0,x20=x2-x0,y20=y2-y0;
            float determinant=x10*y20-x20*y10;
            if(Math.abs(determinant)<.00001f)return false;
            float bx=y20/determinant,by=-x20/determinant,cx=-y10/determinant,cy=x10/determinant;
            float s10=s1-s0,s20=s2-s0,t10=t1-t0,t20=t2-t0;
            for(int y=0;y<dh;y++){
                float py=dt+y+.5f-y0,px=dl+.5f-x0;
                float b=px*bx+py*by,c=px*cx+py*cy;
                for(int x=0;x<dw;x++,b+=bx,c+=cx){
                    if(b<-.000001f||c<-.000001f||b+c>1.000001f)continue;
                    float sourceX=s0+b*s10+c*s20-.5f;
                    float sourceY=t0+b*t10+c*t20-.5f;
                    int rgb=sample(sourceX-sl,sourceY-st);
                    if(!probe)output[y*dw+x]=rgb;
                    else if(rgb!=output[y*dw+x])return true;
                }
            }
            return false;
        }

        private int sample(float x,float y){
            x=Math.max(0,Math.min(sw-1,x));y=Math.max(0,Math.min(sh-1,y));
            int ix=(int)x,iy=(int)y;
            int fx=Math.round((x-ix)*256),fy=Math.round((y-iy)*256);
            int x1=Math.min(sw-1,ix+1),y1=Math.min(sh-1,iy+1);
            int index=iy*sw+ix;
            if(fx==0&&fy==0)return color[index];
            int a=color[index],b=color[iy*sw+x1],c=color[y1*sw+ix],d=color[y1*sw+x1];
            int wa=(256-fx)*(256-fy),wb=fx*(256-fy),wc=(256-fx)*fy,wd=fx*fy;
            if((a&b&c&d)>>>24!=255)return translucent(a,b,c,d,wa,wb,wc,wd);
            int r=linear(a>>>16&255,b>>>16&255,c>>>16&255,d>>>16&255,wa,wb,wc,wd);
            int g=linear(a>>>8&255,b>>>8&255,c>>>8&255,d>>>8&255,wa,wb,wc,wd);
            int blue=linear(a&255,b&255,c&255,d&255,wa,wb,wc,wd);
            int lum=(54*r+183*g+19*blue+128)>>8;
            int la=luma[index],lb=luma[iy*sw+x1],lc=luma[y1*sw+ix],ld=luma[y1*sw+x1];
            int lo=Math.min(Math.min(la,lb),Math.min(lc,ld)),hi=Math.max(Math.max(la,lb),Math.max(lc,ld));
            int target=lo;
            if(lo!=hi){
                int xm=Math.max(0,ix-1),xp=Math.min(sw-1,ix+2);
                int xm4=4*fx,ym4=4*fy;
                int row0=dot(Math.max(0,iy-1)*sw,xm,ix,x1,xp,xm4);
                int row1=dot(iy*sw,xm,ix,x1,xp,xm4);
                int row2=dot(y1*sw,xm,ix,x1,xp,xm4);
                int row3=dot(Math.min(sh-1,iy+2)*sw,xm,ix,x1,xp,xm4);
                int cubic=(KERNEL[ym4]*row0+KERNEL[ym4+1]*row1+KERNEL[ym4+2]*row2+KERNEL[ym4+3]*row3+32768)>>16;
                target=Math.max(lo,Math.min(hi,cubic));
            }
            // One common delta retains chroma without channel clipping or separate edge halos.
            int gain=Math.max(-Math.min(r,Math.min(g,blue)),Math.min(255-Math.max(r,Math.max(g,blue)),target-lum));
            return 0xff000000|((r+gain)<<16)|((g+gain)<<8)|(blue+gain);
        }

        private int dot(int row,int x0,int x1,int x2,int x3,int f){
            return luma[row+x0]*KERNEL[f]+luma[row+x1]*KERNEL[f+1]+luma[row+x2]*KERNEL[f+2]+luma[row+x3]*KERNEL[f+3];
        }
    }

    private static int linear(int a,int b,int c,int d,int wa,int wb,int wc,int wd){
        return (a*wa+b*wb+c*wc+d*wd+32768)>>16;
    }
    private static int translucent(int a,int b,int c,int d,int wa,int wb,int wc,int wd){
        wa*=a>>>24;wb*=b>>>24;wc*=c>>>24;wd*=d>>>24;
        int total=wa+wb+wc+wd;
        if(total==0)return 0;
        int result=((total+32768)>>16)<<24;
        for(int shift=0;shift<=16;shift+=8){
            long sum=(long)(a>>>shift&255)*wa+(long)(b>>>shift&255)*wb+
                    (long)(c>>>shift&255)*wc+(long)(d>>>shift&255)*wd;
            result|=(int)((sum+total/2)/total)<<shift;
        }
        return result;
    }

    private DetailMeshSampler(){}
}
