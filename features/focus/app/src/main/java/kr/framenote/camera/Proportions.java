package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import java.util.List;

/** Small, silhouette-limited displacements in the upright saved image. */
final class Proportions {
    private static final int GRID = 128;
    static final int BALANCED=1, CURVE=2, SHOULDERS=3;
    static final String STYLE_KEY="portraitBodyStyle";
    static final String[] STYLE_NAMES={"자연스러운 균형","상체 볼륨·허리선","어깨선"};
    private int profile; // Zero preserves older saved edits exactly.
    private float confidence=1;
    private boolean partial,shouldersOnly;
    private Proportions partner;
    private static final int PAIR=4;

    boolean isPair(){return partner!=null;}

    Proportions withPartner(Proportions other){
        if(!partial||!other.partial||partner!=null||other.partner!=null||this==other)
            throw new IllegalArgumentException("Only two independent torso plans");
        partner=other;
        return this;
    }

    Proportions style(int selected,float certainty){
        profile=selected>=BALANCED&&selected<=SHOULDERS?selected:BALANCED;
        confidence=Math.max(0,Math.min(1,Float.isFinite(certainty)?certainty:0));
        return this;
    }

    Proportions protectForearms(Guide.Pose measured,float frameAspect) {
        for(int side=0;side<2;side++){
            int wrist=9+side,elbow=7+side;
            if(!measured.has(wrist)&&!measured.has(elbow))continue;
            float[] hand=measured.p[measured.has(wrist)?wrist:elbow];
            float[] arm=measured.has(elbow)?measured.p[elbow]:hand;
            float radius=Math.max(.015f,.32f*face.height());
            for(int i=0;i<matte.length;i++){
                if(matte[i]==0)continue;
                float x=i%GRID*frameAspect/(GRID-1),y=i/GRID/(float)(GRID-1);
                float distance=segmentDistance(x,y,arm[1]*frameAspect,arm[0],hand[1]*frameAspect,hand[0]);
                matte[i]=Math.round(matte[i]*smooth((distance-radius)/radius));
            }
        }
        return this;
    }

    Proportions protectInferred(PoseCompletion completed,float frameAspect){
        if(completed==null)return this;
        confidence=Math.min(confidence,completed.confidence);
        // Pin the occluded region. Inferred landmarks can guide the visible torso or leg,
        // but an elbow, bag or other object at the predicted joint must not get warped.
        for(int j=0;j<17;j++)if((completed.inferred&(1<<j))!=0){
            float[] joint=completed.pose.p[j];
            float protect=Math.max(.034f,Math.min(.11f,face.height()*.72f));
            for(int i=0;i<matte.length;i++){
                if(matte[i]==0)continue;
                float dx=(i%GRID/(float)(GRID-1)-joint[1])*frameAspect;
                float dy=i/GRID/(float)(GRID-1)-joint[0];
                matte[i]=Math.round(matte[i]*smooth(((float)Math.hypot(dx,dy)-protect)/(protect*.6f)));
            }
        }
        return this;
    }
    private final RectF face;
    private final float shoulderY, hipY, ankleY, waistX, shoulderWidth;
    private final int[] matte;
    private final boolean upperOnly,torsoInterior;
    private final float aspect,torsoDx;

    private Proportions(Guide.Pose p, RectF face, int[] matte,float aspect,boolean upperOnly,boolean torsoInterior) {
        this.face = face;
        this.upperOnly=upperOnly;this.torsoInterior=torsoInterior;this.aspect=aspect;
        torsoDx=(p.mean(1,11,12)-p.mean(1,5,6))*aspect;
        this.matte = matte;
        shoulderY = p.mean(0, 5, 6);
        hipY = p.mean(0, 11, 12);
        ankleY = p.mean(0, 15, 16);
        waistX = (p.mean(1, 5, 6) + p.mean(1, 11, 12)) * .5f;
        shoulderWidth = upperOnly?length(p,5,6,aspect):Math.abs(p.p[5][1] - p.p[6][1]);
    }

    Proportions(java.io.DataInput in,boolean poseAware)throws java.io.IOException{
        this(in,poseAware,true);
    }

    private Proportions(java.io.DataInput in,boolean poseAware,boolean allowPair)throws java.io.IOException{
        boolean paired=false;
        face=new RectF(in.readFloat(),in.readFloat(),in.readFloat(),in.readFloat());
        shoulderY=in.readFloat();hipY=in.readFloat();ankleY=in.readFloat();
        waistX=in.readFloat();float encodedWidth=in.readFloat();
        if(encodedWidth==Float.NEGATIVE_INFINITY){
            profile=in.readUnsignedByte();confidence=in.readFloat();int flags=in.readUnsignedByte();
            if(profile<BALANCED||profile>SHOULDERS||!Float.isFinite(confidence)||confidence<0||confidence>1||
                    (flags>3 && !(allowPair && poseAware && flags==(PAIR|1))))
                throw new java.io.IOException("Unsupported portrait geometry");
            paired=(flags&PAIR)!=0;
            partial=(flags&1)!=0;shouldersOnly=(flags&2)!=0;encodedWidth=in.readFloat();
        }
        torsoInterior=encodedWidth<0;shoulderWidth=Math.abs(encodedWidth);
        upperOnly=poseAware && in.readBoolean();
        aspect=upperOnly?in.readFloat():1;
        torsoDx=upperOnly?in.readFloat():0;
        matte=new int[GRID*GRID];
        byte[] data=new byte[matte.length];in.readFully(data);
        for(int i=0;i<matte.length;i++)matte[i]=data[i]&255;
        if(paired){
            partner=new Proportions(in,true,false);
            if(!upperOnly||!torsoInterior||!partner.partial||!partner.upperOnly||!partner.torsoInterior
                    ||partner.shouldersOnly||face.right>=partner.face.left)
                throw new java.io.IOException("Invalid portrait pair");
        }
    }
    void write(java.io.DataOutput out)throws java.io.IOException{
        out.writeFloat(face.left);out.writeFloat(face.top);out.writeFloat(face.right);out.writeFloat(face.bottom);
        out.writeFloat(shoulderY);out.writeFloat(hipY);out.writeFloat(ankleY);
        out.writeFloat(waistX);
        if(profile!=0){
            out.writeFloat(Float.NEGATIVE_INFINITY);out.writeByte(profile);out.writeFloat(confidence);
            out.writeByte((partial?1:0)|(shouldersOnly?2:0)|(partner!=null?PAIR:0));
        }
        out.writeFloat(torsoInterior?-shoulderWidth:shoulderWidth);
        out.writeBoolean(upperOnly);
        if(upperOnly){out.writeFloat(aspect);out.writeFloat(torsoDx);}
        byte[] data=new byte[matte.length];
        for(int i=0;i<data.length;i++)data[i]=(byte)matte[i];
        out.write(data);
        if(partner!=null)partner.write(out);
    }

    static boolean standing(Guide.Pose p) {
        if (p == null || !p.full || p.seated()) return false;
        for (int joint : new int[]{0, 5, 6, 11, 12, 13, 14, 15, 16})
            if (!p.has(joint)) return false;
        if (p.extent < .43f || p.bottom > .99f) return false;
        for (int side = 0; side < 2; side++) {
            float hip = p.p[11 + side][0], knee = p.p[13 + side][0], ankle = p.p[15 + side][0];
            if (knee - hip < .06f || ankle - knee < .06f) return false;
        }
        return p.mean(0, 11, 12) - p.mean(0, 5, 6) > .09f;
    }

    private static int[] grid(Bitmap image) {
        Bitmap small = Bitmap.createScaledBitmap(image, GRID, GRID, true);
        int[] pixels = new int[GRID * GRID];
        small.getPixels(pixels, 0, GRID, 0, 0, GRID, GRID);
        if (small != image) small.recycle();
        return pixels;
    }

    private static int index(float x, float y) {
        int col = Math.round(Guide.clamp(x, 0, 1) * (GRID - 1));
        int row = Math.round(Guide.clamp(y, 0, 1) * (GRID - 1));
        return row * GRID + col;
    }

    // Use only the face-connected silhouette and reject a second substantial component.
    private static boolean isolate(int[] alpha, int seed) {
        if (alpha[seed] < 135) return false;
        boolean[] keep = new boolean[alpha.length];
        int[] queue = new int[alpha.length];
        int front = 0, tail = 1;
        queue[0] = seed;
        keep[seed] = true;
        while (front < tail) {
            int at = queue[front++];
            for (int step : NEIGHBORS) {
                int next = at + step;
                if (next < 0 || next >= alpha.length || Math.abs(at % GRID - next % GRID) > 1
                        || keep[next] || alpha[next] < 100) continue;
                keep[next] = true;
                queue[tail++] = next;
            }
        }
        int outside = 0;
        for (int i = 0; i < alpha.length; i++) {
            if (!keep[i]) {
                if (alpha[i] > 165) outside++;
                alpha[i] = 0;
            }
        }
        return outside < Math.max(24, tail * .065f);
    }
    private static final int[] BODY_JOINTS={0,5,6,11,12,13,14,15,16};
    private static final int[] NEIGHBORS = {-1, 1, -GRID, GRID};

    private static float length(Guide.Pose p,int a,int b,float aspect){
        return (float)Math.hypot((p.p[a][1]-p.p[b][1])*aspect,p.p[a][0]-p.p[b][0]);
    }
    static boolean fullFigure(Guide.Pose p,float aspect){
        if(p==null||!p.person||!p.full)return false;
        for(int joint:BODY_JOINTS){
            if(!p.has(joint)||p.p[joint][2]<.43f)return false;
            if(joint>=15 && (p.p[joint][0]<.02f||p.p[joint][0]>.98f||p.p[joint][1]<.02f||p.p[joint][1]>.98f))return false;
        }
        float torso=(float)Math.hypot((p.mean(1,11,12)-p.mean(1,5,6))*aspect,p.mean(0,11,12)-p.mean(0,5,6));
        if(torso<.14f*Math.min(1,aspect))return false;
        for(int side=0;side<2;side++){
            float thigh=length(p,11+side,13+side,aspect),shin=length(p,13+side,15+side,aspect);
            if(Math.min(thigh,shin)<torso*.18f||Math.max(thigh,shin)>torso*2)return false;
        }
        return true;
    }
    // A sideways torso can hide a face from an upright detector. Pick one quarter turn from
    // the measured shoulder-to-hip direction, without searching through arbitrary rotations.
    static int detectorTurn(Guide.Pose p,float aspect){
        if(p==null||!p.person||!p.has(5)||!p.has(6)||!p.has(11)||!p.has(12))return 0;
        float dx=(p.mean(1,11,12)-p.mean(1,5,6))*aspect;
        float dy=p.mean(0,11,12)-p.mean(0,5,6);
        return Math.abs(dx)>Math.max(.13f*Math.min(1,aspect),1.4f*Math.abs(dy))?(dx>0?90:-90):0;
    }
    private static boolean uprightLegs(Guide.Pose p,float aspect){
        if(!standing(p) || Math.abs(p.mean(1,11,12)-p.mean(1,5,6))*aspect>
                .65f*(p.mean(0,11,12)-p.mean(0,5,6)))return false;
        for(int side=0;side<2;side++){
            int h=11+side,k=13+side,a=15+side;
            float dx1=(p.p[k][1]-p.p[h][1])*aspect,dy1=p.p[k][0]-p.p[h][0];
            float dx2=(p.p[a][1]-p.p[k][1])*aspect,dy2=p.p[a][0]-p.p[k][0];
            if(dx1*dx2+dy1*dy2<.90f*length(p,h,k,aspect)*length(p,k,a,aspect))return false;
        }
        return true;
    }

    // Feather inward. No source pixels outside the person's silhouette are pulled into a contour.
    private static void featherOutline(int[] alpha,float feather){
        int[] depth=new int[alpha.length];
        for(int y=1;y<GRID-1;y++)for(int x=1;x<GRID-1;x++){
            int at=y*GRID+x;
            if(alpha[at]>=140)depth[at]=1+Math.min(10,Math.min(depth[at-1],depth[at-GRID]));
        }
        for(int y=GRID-2;y>0;y--)for(int x=GRID-2;x>0;x--){
            int at=y*GRID+x;
            depth[at]=Math.min(depth[at],1+Math.min(depth[at+1],depth[at+GRID]));
            alpha[at]=Math.round(alpha[at]*Guide.clamp((depth[at]-1)/feather,0,1));
        }
        for(int i=0;i<GRID;i++)alpha[i]=alpha[alpha.length-1-i]=alpha[i*GRID]=alpha[i*GRID+GRID-1]=0;
    }

    /** A capsule around each shin anchors both ends. A wider ankle disk covers toes in any
     * direction because the pose model has no toe landmarks. Distances are in image-height units. */
    private static void protectLegs(int[] alpha,Guide.Pose p,float aspect,boolean upperOnly){
        float torso=(float)Math.hypot((p.mean(1,11,12)-p.mean(1,5,6))*aspect,p.mean(0,11,12)-p.mean(0,5,6));
        float pad=3*(float)Math.hypot(aspect,1)/(GRID-1);
        for(int side=0;side<2;side++){
            int hip=11+side,knee=13+side,ankle=15+side;
            float kx=p.p[knee][1]*aspect,ky=p.p[knee][0],ax=p.p[ankle][1]*aspect,ay=p.p[ankle][0];
            float hx=p.p[hip][1]*aspect,hy=p.p[hip][0];
            float footRadius=Math.max(.85f*length(p,knee,ankle,aspect),.65f*torso)+pad;
            float legRadius=.17f*torso+pad,fade=Math.max(pad,.36f*torso);
            for(int i=0;i<alpha.length;i++){
                if(alpha[i]==0)continue;
                float x=(i%GRID)*aspect/(GRID-1),y=(i/GRID)/(float)(GRID-1);
                float gap=segmentDistance(x,y,kx,ky,ax,ay)-legRadius;
                gap=Math.min(gap,(float)Math.hypot(x-ax,y-ay)-footRadius);
                if(upperOnly)gap=Math.min(gap,segmentDistance(x,y,hx,hy,kx,ky)-legRadius);
                if(gap<fade)alpha[i]=Math.round(alpha[i]*Guide.clamp(gap/fade,0,1));
            }
        }
    }
    private static float segmentDistance(float x,float y,float ax,float ay,float bx,float by){
        float dx=bx-ax,dy=by-ay;
        float squared=dx*dx+dy*dy;
        float t=squared>1e-10f?Guide.clamp(((x-ax)*dx+(y-ay)*dy)/squared,0,1):0;
        return (float)Math.hypot(x-ax-t*dx,y-ay-t*dy);
    }

    private static boolean jointOnPerson(int[] alpha,float x,float y){
        int center=index(x,y);
        if(alpha[center]>=155)return true;
        // At a sleeve or a narrow knee the closest mask cell can straddle the outline.
        // Require actual coverage at the joint plus a connected interior on both axes.
        if(alpha[center]<105||center%GRID==0||center%GRID==GRID-1||center<GRID||center>=alpha.length-GRID)return false;
        return Math.max(alpha[center-1],alpha[center+1])>=185 && Math.max(alpha[center-GRID],alpha[center+GRID])>=185;
    }
    static Proportions plan(Bitmap sample, Guide.Pose p, List<GroupSelfie.Face> faces, Bitmap mask) {
        float aspect=sample.getWidth()/(float)sample.getHeight();
        if (!fullFigure(p,aspect) || mask == null || faces == null || faces.size() != 1) return null;
        RectF b = faces.get(0).bounds;
        if (!b.contains(p.p[0][1], p.p[0][0]) || b.top < .025f || b.left < .025f || b.right > .975f || b.bottom > .975f)
            return null;
        int[] alpha = grid(mask), rgb = grid(sample);
        for (int i = 0; i < alpha.length; i++) alpha[i] >>>= 24;
        if (!isolate(alpha, index(b.centerX(), b.centerY()))
                || alpha[index(p.mean(1,11,12), p.mean(0,11,12))] < 135) return null;
        // A confidently identified face must connect to both legs, including through dark clothing.
        for(int joint:BODY_JOINTS){
            if(p.p[joint][2]<.43f || !jointOnPerson(alpha,p.p[joint][1],p.p[joint][0]))return null;
        }
        // Check the immediate background where displaced contours would meet hard edges.
        int edges = 0, count = 0;float hip=p.mean(0,11,12);
        for (int y = 2; y < GRID - 2; y++) for (int x = 2; x < GRID - 2; x++) {
            int at = y * GRID + x;
            if (alpha[at] > 35 || Math.max(Math.max(alpha[at-2], alpha[at+2]),
                    Math.max(alpha[at-2*GRID], alpha[at+2*GRID])) < 110) continue;
            int dx = 0, dy = 0;
            if (alpha[at-1] < 35 && alpha[at+1] < 35)
                dx = Math.abs(Portrait.luminance(rgb[at-1]) - Portrait.luminance(rgb[at+1]));
            if (alpha[at-GRID] < 35 && alpha[at+GRID] < 35)
                dy = Math.abs(Portrait.luminance(rgb[at-GRID]) - Portrait.luminance(rgb[at+GRID]));
            if (Math.max(dx,dy) > 50) {
                edges++;
                // A lone rail or door frame can matter even when the rest of the wall is quiet.
                if (Math.abs(y/(float)GRID-b.centerY())<b.height() ||
                        Math.abs(y/(float)GRID-hip)<p.extent*.21f) {
                    if (dy>50 && (lineOutside(rgb,alpha,at,1,GRID)||lineOutside(rgb,alpha,at,-1,GRID))
                            || dx>50 && (lineOutside(rgb,alpha,at,GRID,1)||lineOutside(rgb,alpha,at,-GRID,1)))return null;
                }
            }
            count++;
        }
        if (count < 15 || edges > count * .22f) return null;
        boolean upperOnly=!uprightLegs(p,aspect);
        featherOutline(alpha,9f);
        protectLegs(alpha,p,aspect,upperOnly);
        return new Proportions(p,new RectF(b),alpha,aspect,upperOnly,false);
    }

    // Anchor an edge only where it continues from the background onto the person.
    // A shelf behind the arm should not cancel an unrelated edit on the opposite shoulder.
    private static void protectCrossingLines(int[] rgb,int[] alpha,RectF zone,Guide.Pose shoulders,float aspect){
        protectCrossingLines(rgb,alpha,zone,shoulders,aspect,null);
    }

    /** Protect linear material boundaries during measured edits, including texture visible across a joint. */
    static byte[] detailProtection(Bitmap photo,Bitmap mask,Guide.Pose pose){
        int[] rgb=grid(photo);
        int[] alpha=mask!=null?grid(mask):new int[GRID*GRID];
        for(int i=0;i<alpha.length;i++)alpha[i]>>>=24;
        byte[] allowed=new byte[alpha.length];
        java.util.Arrays.fill(allowed,(byte)255);
        protectCrossingLines(rgb,alpha,new RectF(0,0,1,1),pose,
                photo.getWidth()/(float)photo.getHeight(),allowed);
        protectLongEdges(rgb,allowed,pose);
        return allowed;
    }

    private static void protectLongEdges(int[] rgb,byte[] allowed,Guide.Pose pose){
        for(int direction=0;direction<2;direction++){
            int across=direction==0?GRID:1;
            for(int row=2;row<GRID-2;row++){
                int start=2,sign=0;
                for(int col=2;col<=GRID-2;col++){
                    int x=direction==0?col:row,y=direction==0?row:col,at=y*GRID+x;
                    int difference=Portrait.luminance(rgb[at+across])-Portrait.luminance(rgb[at-across]);
                    int current=col==GRID-2||Math.abs(difference)<36?0:Integer.signum(difference);
                    if(current==sign)continue;
                    if(sign!=0&&col-start>=12){
                        // Lock the straight edge and feather outward instead of pulling it with a nearby jaw.
                        for(int along=Math.max(0,start-2);along<Math.min(GRID,col+2);along++){
                            for(int normal=Math.max(0,row-4);normal<=Math.min(GRID-1,row+4);normal++){
                                int pixel=direction==0?normal*GRID+along:along*GRID+normal;
                                int keep=Math.min(255,Math.max(0,(Math.abs(normal-row)-2)*100));
                                allowed[pixel]=(byte)Math.min(allowed[pixel]&255,keep);
                            }
                        }
                        if(direction==1&&pose!=null)protectInterruptedShoulder(allowed,pose,row,start,col);
                    }
                    sign=current;start=col;
                }
            }
        }
    }

    // A low-confidence shoulder on the far side of a straight vertical boundary can belong to
    // an occluder. Protect the far side along the observed edge, even if segmentation calls it clothing.
    private static void protectInterruptedShoulder(byte[] allowed,Guide.Pose pose,int edge,int top,int bottom){
        float middle=pose.mean(1,5,6)*(GRID-1);
        for(int side=5;side<=6;side++){
            if(pose.p[side][2]>.72f)continue;
            float shoulder=pose.p[side][1]*(GRID-1),y=pose.p[side][0]*(GRID-1);
            if(y<top+2||y>bottom-2||Math.abs(shoulder-middle)<5)continue;
            float along=(edge-middle)/(shoulder-middle);
            if(along<.08f||along>1.13f)continue;
            boolean right=shoulder>middle;
            for(int row=Math.max(0,top-5);row<=Math.min(GRID-1,bottom+5);row++){
                int rowGap=Math.max(0,Math.max(top-row,row-bottom)-2);
                for(int col=right?Math.max(0,edge-4):0;col<=(right?GRID-1:Math.min(GRID-1,edge+4));col++){
                    int inner=right?edge-col:col-edge;
                    int keep=Math.max(0,Math.max(inner-2,rowGap))*85,at=row*GRID+col;
                    allowed[at]=(byte)Math.min(allowed[at]&255,keep);
                }
            }
        }
    }

    private static void protectCrossingLines(int[] rgb,int[] alpha,RectF zone,Guide.Pose shoulders,float aspect,byte[] allowed){
        byte[] lock=new byte[alpha.length];
        boolean[] occluded=new boolean[2];
        for(int direction=0;direction<2;direction++){
            int across=direction==0?GRID:1;
            for(int row=2;row<GRID-2;row++){
                int sign=0,start=2,inside=0,outside=0,firstBright=0,firstDark=0;boolean touches=false;
                for(int col=2;col<=GRID-2;col++){
                    int x=direction==0?col:row,y=direction==0?row:col,at=y*GRID+x;
                    int bright=Portrait.luminance(rgb[at+across]),dark=Portrait.luminance(rgb[at-across]);
                    int difference=bright-dark;
                    int current=col==GRID-2||Math.abs(difference)<40?0:Integer.signum(difference);
                    if(current!=sign||Math.abs(bright-firstBright)>32||Math.abs(dark-firstDark)>32||current==0){
                        // An object can mask a shoulder while the segmenter still labels
                        // both sides as clothing. A long, straight, high-contrast edge
                        // running through that joint makes its outward silhouette uncertain.
                        if(shoulders!=null&&sign!=0&&inside>=4&&touches&&col-start>=9){
                            for(int side=0;side<2;side++){
                                float[] joint=shoulders.p[5+side];
                                float jointRow=(direction==0?joint[0]:joint[1])*(GRID-1);
                                float jointCol=(direction==0?joint[1]:joint[0])*(GRID-1);
                                if(Math.abs(row-jointRow)<=3&&jointCol>=start-2&&jointCol<=col+1)
                                    occluded[side]=true;
                            }
                        }
                        if(touches && inside>=4 && outside>=4){
                            for(int i=Math.max(0,start-3);i<Math.min(GRID,col+3);i++)
                                for(int offset=-6;offset<=6;offset++){
                                    int j=row+offset;if(j<0||j>=GRID)continue;
                                    int k=direction==0?j*GRID+i:i*GRID+j;
                                    int pin=Math.min(255,Math.max(0,(7-Math.abs(offset))*64));
                                    lock[k]=(byte)Math.max(lock[k]&255,pin);
                                }
                        }
                        sign=current;start=col;firstBright=bright;firstDark=dark;inside=outside=0;touches=false;
                    }
                    if(current==0)continue;
                    if(alpha[at]>170){inside++;touches|=zone.contains(x/(float)GRID,y/(float)GRID);}
                    if(alpha[at]<60)outside++;
                }
            }
        }
        for(int i=0;i<alpha.length;i++){
            int keep=255-(lock[i]&255);
            alpha[i]=alpha[i]*keep/255;
            if(allowed!=null)allowed[i]=(byte)keep;
        }
        if(!occluded[0]&&!occluded[1])return;
        float centerX=shoulders.mean(1,5,6),centerY=shoulders.mean(0,5,6);
        float dx=(shoulders.p[5][1]-shoulders.p[6][1])*aspect,dy=shoulders.p[5][0]-shoulders.p[6][0];
        float squared=dx*dx+dy*dy;
        if(squared<=0)return;
        for(int i=0;i<alpha.length;i++){
            if(alpha[i]==0&&allowed==null)continue;
            float x=(i%GRID/(float)(GRID-1)-centerX)*aspect,y=i/GRID/(float)(GRID-1)-centerY;
            // Across is +0.5 at the first shoulder and -0.5 at the second.
            float across=(x*dx+y*dy)/squared;
            if(occluded[across>=0?0:1]){
                float weight=smooth((.34f-Math.abs(across))/.15f);
                alpha[i]=Math.round(alpha[i]*weight);
                // An uncertain shoulder only protects the adjacent torso, leaving the legs independently editable.
                if(allowed!=null){
                    float distance=(float)Math.abs((x*dy-y*dx)/squared);
                    float keep=weight+(1-weight)*smooth((distance-.66f)/.25f);
                    allowed[i]=(byte)Math.round((allowed[i]&255)*keep);
                }
            }
        }
    }
    // If the outer contour is uncertain, change only the verified interior of the upper figure.
    // Keep the outer silhouette, background, arms and every lower limb fixed.
    static Proportions torsoInteriorPlan(Bitmap sample,Guide.Pose p,List<GroupSelfie.Face> faces,Bitmap mask){
        float aspect=sample.getWidth()/(float)sample.getHeight();
        if(mask==null||faces.size()!=1||!fullFigure(p,aspect))return null;
        RectF face=faces.get(0).bounds;
        if(!face.contains(p.p[0][1],p.p[0][0])||face.left<.025f||face.top<.025f||face.right>.975f||face.bottom>.975f)return null;
        int[] alpha=grid(mask);for(int i=0;i<alpha.length;i++)alpha[i]>>>=24;
        if(!isolate(alpha,index(face.centerX(),face.centerY())))return null;
        for(int j:new int[]{0,5,6,11,12})if(!jointOnPerson(alpha,p.p[j][1],p.p[j][0]))return null;
        RectF zone=new RectF(face);
        for(int j:new int[]{5,6,11,12})zone.union(p.p[j][1],p.p[j][0]);
        zone.inset(-.025f,-.025f);
        protectCrossingLines(grid(sample),alpha,zone,null,aspect);
        float sx=p.mean(1,5,6)*aspect,sy=p.mean(0,5,6),hx=p.mean(1,11,12)*aspect,hy=p.mean(0,11,12);
        float axis=(float)Math.hypot(hx-sx,hy-sy),width=length(p,5,6,aspect);
        if(width<.07f*Math.min(1,aspect)||width<axis*.29f||width>axis*1.5f)return null;
        float ax=(hx-sx)/axis,ay=(hy-sy)/axis;
        for(int joint:new int[]{7,8,9,10})if(!p.has(joint))return null;
        featherOutline(alpha,Math.max(2.5f,Math.min(6f,width*GRID*.15f)));
        protectLegs(alpha,p,aspect,true);
        for(int i=0;i<alpha.length;i++){
            if(alpha[i]==0)continue;
            float x=(i%GRID)/(float)(GRID-1),y=(i/GRID)/(float)(GRID-1);
            float dx=x*aspect-sx,dy=y-sy,along=(dx*ax+dy*ay)/axis;
            float across=Math.abs(dx*ay-dy*ax)/width;
            float chest=smooth((along+.15f)/.28f)*smooth((.90f-along)/.22f)*smooth((.53f-across)/.20f);
            float fx=(x-face.centerX())/(.51f*face.width()),fy=(y-face.centerY())/(.56f*face.height());
            float head=smooth((1.10f-(float)Math.hypot(fx,fy))/.45f);
            float keep=Math.max(head,chest);
            for(int k=0;k<2&&keep>0;k++){
                int elbow=7+k,wrist=9+k;
                float gap=segmentDistance(x*aspect,y,p.p[elbow][1]*aspect,p.p[elbow][0],p.p[wrist][1]*aspect,p.p[wrist][0]);
                float hand=(float)Math.hypot((x-p.p[wrist][1])*aspect,y-p.p[wrist][0]);
                keep*=smooth((Math.min(gap-width*.13f,hand-width*.27f))/Math.max(.015f,width*.12f));
            }
            alpha[i]=Math.round(alpha[i]*keep);
        }
        return new Proportions(p,new RectF(face),alpha,aspect,true,true);
    }

    /** Upper-body photos can support shoulders and chest even when the legs or waist are outside the frame. */
    static Proportions partialTorsoPlan(Bitmap sample,Guide.Pose original,List<GroupSelfie.Face> faces,Bitmap mask,int profile){
        if(original==null||mask==null||faces==null||faces.size()!=1)return null;
        return torso(sample,original,faces.get(0).bounds,mask,profile,null,0,1,null);
    }

    // Brightness alone misses contrasting fabrics of similar luminance.
    private static byte fabricEdge(int a,int b){
        int delta=Portrait.luminance(a)-Portrait.luminance(b);
        if(Math.abs(delta)>=36)return (byte)Integer.signum(delta);
        int r=((a>>16)&255)-((b>>16)&255);
        int g=((a>>8)&255)-((b>>8)&255);
        int blue=(a&255)-(b&255);
        int strongest=Math.abs(r)>=Math.abs(g)?r:g;
        if(Math.abs(blue)>Math.abs(strongest))strongest=blue;
        return (byte)(Math.abs(strongest)>=72?Integer.signum(strongest):0);
    }

    // Follow both polarities of a lapel or sleeve. Transpose for shallow lines.
    // Work on the shared 128-cell grid, never on full-resolution output pixels.
    private static void protectPairEdges(int[] rgb,byte[] allowed){
        final int minimum=12;
        byte[] signs=new byte[GRID*GRID];
        for(int direction=0;direction<2;direction++){
            int major=direction==0?GRID:1,minor=direction==0?1:GRID;
            for(int y=0;y<GRID;y++)for(int x=1;x<GRID-1;x++){
                int at=y*major+x*minor;
                signs[y*GRID+x]=fabricEdge(rgb[at+minor],rgb[at-minor]);
            }
            // Every qualifying run crosses at least one anchor. Walk back only to
            // the preceding anchor so that each long line is processed once.
            for(int y=minimum-1;y<GRID;y+=minimum)for(int x=1;x<GRID-1;x++){
                byte sign=signs[y*GRID+x];
                if(sign==0)continue;
                for(int slope=-4;slope<=4;slope++){
                    int offset=x-((slope*y+2)>>2);
                    int start=y;
                    while(start>0&&start>y-minimum&&lineSign(signs,start-1,offset,slope)==sign)start--;
                    if(start==y-minimum)continue;
                    int end=y+1;
                    while(end<GRID&&lineSign(signs,end,offset,slope)==sign)end++;
                    if(end-start<minimum)continue;
                    int pad=slope==0?2:1;
                    for(int j=Math.max(0,start-pad);j<Math.min(GRID,end+pad);j++){
                        int center=offset+((slope*j+2)>>2);
                        for(int n=Math.max(0,center-4);n<=Math.min(GRID-1,center+4);n++){
                            int at=j*major+n*minor;
                            int keep=Math.max(0,Math.abs(n-center)-2)*100;
                            allowed[at]=(byte)Math.min(allowed[at]&255,keep);
                        }
                    }
                }
            }
        }
    }

    private static byte lineSign(byte[] signs,int y,int offset,int slope){
        int x=offset+((slope*y+2)>>2);
        return x<1||x>=GRID-1?0:signs[y*GRID+x];
    }

    // A seam or stripe wholly inside the clothing never crosses the matte.
    // Scan once per pair. Only the resulting weights go into the saved plans.
    static final class PairTexture {
        private final int[] rgb;
        private final byte[] allowed=new byte[GRID*GRID];

        private final boolean confirmedWindow;

        PairTexture(Bitmap sample){this(sample,false);}

        PairTexture(Bitmap sample,boolean confirmedWindow){
            this.confirmedWindow=confirmedWindow;
            rgb=grid(sample);
            java.util.Arrays.fill(allowed,(byte)255);
            protectPairEdges(rgb,allowed);
        }
    }

    // The rounded mesh sample can straddle the edge of a finger gap
    // even though the measured wrist is fully inside the clasp. Keep the
    // face-connected mesh requirement and verify the original neighborhood
    // only for an overhead wrist, never for joints in the editable band.
    private static boolean supportedRaisedWrist(int[] alpha,Bitmap mask,float x,float y){
        int cell=index(x,y);
        if(alpha[cell]<105||mask.getWidth()!=2*GRID||mask.getHeight()!=2*GRID)return false;
        int col=(int)(x*mask.getWidth()),row=(int)(y*mask.getHeight());
        if(col<1||col+1>=mask.getWidth()||row<1||row+1>=mask.getHeight())return false;
        // The 2x2 downsample can reach outside the native 3x3 on the
        // bottom or either side. Require a solid cell towards the wrist
        // on the same axis as the rounding error.
        int gx=cell%GRID,gy=cell/GRID;
        boolean supported=row+1==2*gy&&gy>0&&alpha[cell-GRID]>=185;
        if(col+1==2*gx&&gx>0)supported|=alpha[cell-1]>=185;
        if(col==2*gx+2&&gx+1<GRID)supported|=alpha[cell+1]>=185;
        if(!supported)return false;
        for(int j=row-1;j<=row+1;j++)for(int i=col-1;i<=col+1;i++)
            if((mask.getPixel(i,j)>>>24)<185)return false;
        return true;
    }

    static Proportions pairTorso(Bitmap sample,Guide.Pose original,RectF b,Bitmap mask,int profile,
                                  float top,float bottom,float[] armDrift,PairTexture texture){
        return torso(sample,original,b,mask,profile,armDrift,top,bottom,texture);
    }

    private static Proportions torso(Bitmap sample,Guide.Pose original,RectF b,Bitmap mask,int profile,float[] armDrift,
                                     float top,float bottom,PairTexture texture){
        boolean pair=armDrift!=null;
        if(!original.has(5)||!original.has(6))return null;
        // A partial torso can lack a nose landmark, but a measured nose must agree with the face.
        if(original.has(0)&&!b.contains(original.p[0][1],original.p[0][0]))return null;
        float aspect=sample.getWidth()/(float)sample.getHeight();
        float span=length(original,5,6,aspect);
        float sx=original.mean(1,5,6),sy=original.mean(0,5,6);
        if(span<.045f||span>.84f||b.width()<.025f||sy<b.centerY()+b.height()*.22f
                ||Math.abs(sx-b.centerX())*aspect>span*.8f)return null;
        int[] alpha=grid(mask);for(int i=0;i<alpha.length;i++)alpha[i]>>>=24;
        if(!isolate(alpha,index(b.centerX(),b.centerY()))
                ||!jointOnPerson(alpha,original.p[5][1],original.p[5][0])
                ||!jointOnPerson(alpha,original.p[6][1],original.p[6][0]))return null;
        if(pair){
            // Every arm and hip must be in the same connected component as this face.
            for(int j=7;j<=12;j++){
                if(!original.has(j))return null;
                float x=original.p[j][1],y=original.p[j][0];
                if(jointOnPerson(alpha,x,y))continue;
                if((j!=9&&j!=10)||y>=b.centerY()||y>=original.p[j-2][0]
                        ||!supportedRaisedWrist(alpha,mask,x,y))return null;
            }
            if(!jointOnPerson(alpha,original.p[0][1],original.p[0][0]))return null;
        }
        boolean hips=original.has(11)&&original.has(12);
        float[][] pts=new float[17][3];for(int i=0;i<pts.length;i++)pts[i]=original.p[i].clone();
        if(!hips){
            // An axis for measured shoulder pixels only. No waist or leg movement is enabled.
            float hy=Math.min(.985f,sy+span*1.15f);
            if(hy-sy<.065f)return null;
            pts[11]=new float[]{hy,sx,.5f};pts[12]=new float[]{hy,sx,.5f};
        }
        Guide.Pose pose=new Guide.Pose(pts);
        float hy=pose.mean(0,11,12),hx=pose.mean(1,11,12);
        if(hy-sy<.06f||Math.abs((hx-sx)*aspect)>1.15f*(hy-sy))return null;
        protectCrossingLines(pair?texture.rgb:grid(sample),alpha,new RectF(Math.min(sx,hx)-span/aspect,Math.min(sy,hy)-.03f,
                Math.max(sx,hx)+span/aspect,Math.max(sy,hy)+.04f),original,aspect);
        featherOutline(alpha,5);
        // A turn shortens the projected shoulder span without shrinking
        // the hand. Keep the usual arm and wrist radii for a frontal pair
        // when the measured shoulders are narrower than 1.5 face heights.
        // A short, twice measured crop has less space between fixed rows.
        // Keep the three-cell guard intact at both ends, then taper over
        // a quarter of the free band, never less than 1.5 mesh cells.
        boolean confirmed=pair&&texture.confirmedWindow;
        float fade=confirmed?Math.max(1.5f/GRID,Math.min(.025f,(bottom-top-6f/GRID)*.25f)):.025f;
        float guardSpan=pair?Math.max(span,1.5f*b.height()):span;
        for(int i=0;i<alpha.length;i++){
            float x=i%GRID/(float)(GRID-1),y=i/GRID/(float)(GRID-1);
            float along=(y-sy)/(hy-sy);
            float center=sx+(hx-sx)*Guide.clamp(along,0,1);
            float keep=smooth((along+.19f)/.18f)*smooth(((hips?1.02f:.59f)-along)/.18f);
            keep*=smooth((.77f-Math.abs((x-center)*aspect)/span)/.25f);
            // Leave room for both matte interpolation and the final mesh cell below the chin.
            if(pair){
                keep*=(texture.allowed[i]&255)/255f;
                keep*=smooth((y-Math.max(b.bottom,top)-3f/GRID)/fade);
                if(bottom<1)keep*=smooth((bottom-y-3f/GRID)/fade);
            }
            else if(b.contains(x,y))keep=0;
            for(int arm=0;arm<2&&keep>0;arm++){
                if(original.has(9+arm)||original.has(7+arm)){
                    float[] wrist=pts[original.has(9+arm)?9+arm:7+arm];
                    float dist=(float)Math.hypot((x-wrist[1])*aspect,y-wrist[0]);
                    if(original.has(7+arm)){
                        float[] elbow=pts[7+arm];
                        dist=Math.min(dist,segmentDistance(x*aspect,y,elbow[1]*aspect,elbow[0],wrist[1]*aspect,wrist[0]));
                    }
                    if(pair){
                        float[] shoulder=pts[5+arm],elbow=pts[7+arm];
                        dist=Math.min(dist,segmentDistance(x*aspect,y,shoulder[1]*aspect,shoulder[0],elbow[1]*aspect,elbow[0]));
                        float hand=(float)Math.hypot((x-wrist[1])*aspect,y-wrist[0]);
                        // Cover both measured paths and the space between them in the saved matte.
                        dist-=armDrift[arm];
                        keep*=smooth((hand-armDrift[arm]-guardSpan*.30f)/Math.max(.015f,guardSpan*.12f));
                    }
                    keep*=smooth((dist-guardSpan*.15f)/Math.max(.012f,guardSpan*.12f));
                }
            }
            // A confirmed narrow band has several overlapping smooth fades.
            // weight() applies smoothstep again after interpolation, squaring
            // small weights. Compensate only within the twice-verified window.
            // Hard pins stay at zero and the silhouette remains an upper bound.
            if(confirmed)keep=(float)Math.sqrt(keep);
            alpha[i]=Math.round(alpha[i]*keep);
        }
        Proportions result=new Proportions(pose,new RectF(b),alpha,aspect,true,true);
        result.partial=true;result.shouldersOnly=!hips;
        float certainty=Math.min(pts[5][2],pts[6][2]);
        // Only the double read can reach the normal profile strength.
        // Both shoulder scores include the weaker confirmation.
        float quality=smooth((certainty-.3f)/.48f);
        result.style(profile,confirmed?.55f+.45f*quality:.35f+.4f*quality);
        return result;
    }

    private static float band(float value,float center,float radius){
        return 1-smooth(Math.abs(value-center)/radius);
    }

    private void shape(float along,float across,float width,float w,float[] delta,float ux,float uy){
        float side=Math.abs(across)/Math.max(.025f,width);
        float envelope=smooth((.82f-side)/.28f);
        float shoulders=profile==SHOULDERS?.045f:profile==CURVE?.010f:.019f;
        float chest=profile==CURVE?.035f:profile==SHOULDERS?.007f:.014f;
        float waist=profile==CURVE?.027f:profile==SHOULDERS?.006f:.012f;
        float change=shoulders*band(along,.015f,.21f)+chest*band(along,.31f,.24f);
        if(!shouldersOnly)change-=waist*band(along,.71f,.29f);
        float shift=w*envelope*across*change;
        delta[0]+=shift*ux;delta[1]+=shift*uy;
    }

    private static boolean lineOutside(int[] rgb,int[] alpha,int at,int along,int across){
        int sign=Integer.signum(Portrait.luminance(rgb[at+across])-Portrait.luminance(rgb[at-across]));
        for(int i=1;i<=5;i++){
            int n=at+i*along;
            if(n<GRID+1||n>=rgb.length-GRID-1||n%GRID==0||n%GRID==GRID-1||alpha[n]>35)return false;
            int contrast=Portrait.luminance(rgb[n+across])-Portrait.luminance(rgb[n-across]);
            if(sign*contrast<32)return false;
        }
        return true;
    }

    private static float smooth(float value) {
        float t = Guide.clamp(value, 0, 1);
        return t * t * (3 - 2 * t);
    }

    // Interpolate silhouette confidence between mask cells instead of snapping the warp to a cell.
    private float weight(float x,float y){
        float gx=Guide.clamp(x,0,1)*(GRID-1),gy=Guide.clamp(y,0,1)*(GRID-1);
        int col=Math.min((int)gx,GRID-2),row=Math.min((int)gy,GRID-2),at=row*GRID+col;
        float fx=gx-col,fy=gy-row;
        float top=matte[at]+fx*(matte[at+1]-matte[at]);
        float bottom=matte[at+GRID]+fx*(matte[at+GRID+1]-matte[at+GRID]);
        return smooth((top+fy*(bottom-top))/255f);
    }

    void displacement(float x, float y, float[] delta) {
        float w = weight(x, y);
        if(partner!=null && w==0){
            partner.displacement(x,y,delta);
            return;
        }
        float cx = face.centerX(), cy = face.centerY();
        float hx = (x-cx) / (face.width() * .61f), hy = (y-cy) / (face.height() * .68f);
        float head = 1 - smooth(((float)Math.sqrt(hx*hx + hy*hy) - .93f) / .55f);
        if(upperOnly){
            // Only narrow across the shoulder-to-hip axis. A horizontal torso needs no vertical stretch.
            float dy=hipY-shoulderY,length2=torsoDx*torsoDx+dy*dy;
            float dx=(x-waistX)*aspect,cyOffset=y-(shoulderY+hipY)*.5f;
            float along=.5f+(dx*torsoDx+cyOffset*dy)/length2;
            float across=(dy*dx-torsoDx*cyOffset)/(float)Math.sqrt(length2);
            float t=smooth(along),waist=4*t*(1-t)*(1-smooth(Math.abs(across)/Math.max(.035f,shoulderWidth)));
            float narrow=torsoInterior?.028f:.009f,faceScale=torsoInterior?.020f:.010f;
            float lateral=-w*narrow*waist*across/(float)Math.sqrt(length2);
            delta[0]=-w*faceScale*(x-cx)*head+lateral*dy/aspect;
            delta[1]=-w*faceScale*(y-cy)*head-lateral*torsoDx;
            if(profile!=0){
                if(partial){delta[0]=0;delta[1]=0;}
                float len=(float)Math.sqrt(length2);
                shape(along, across,shoulderWidth,w*(1-head),delta,dy/(len*aspect),-torsoDx/len);
                delta[0]*=confidence;delta[1]*=confidence;
            }
            return;
        }
        float torso = smooth((y-shoulderY)/(hipY-shoulderY));
        float waist = 4 * torso * (1-torso) * (1-smooth(Math.abs(x-waistX)/Math.max(.04f,shoulderWidth)));
        // Lift the hip line slightly, returning smoothly to zero at the shoulders and ankles.
        float rise = torso * (1-smooth((y-hipY)/(ankleY-hipY)));
        delta[0] = -w * (.010f * (x-cx) * head + .009f * (x-waistX) * waist);
        delta[1] = -w * (.010f * (y-cy) * head + .009f * (ankleY-hipY) * rise);
        if(profile!=0){
            shape((y-shoulderY)/(hipY-shoulderY),x-waistX,shoulderWidth,w*(1-head),delta,1,0);
            float extension=profile==CURVE?.0045f:profile==BALANCED?.0025f:0;
            delta[1]-=w*extension*(ankleY-hipY)*rise;
            delta[0]*=confidence;delta[1]*=confidence;
        }
    }

    boolean apply(Bitmap out) {return apply(out,1f);}
    boolean apply(Bitmap out,float strength) {
        return applyReview(out,strength,0,0);
    }

    boolean applyReview(Bitmap out,float strength,int width,int height){
        return applyReview(out,strength,width,height,null);
    }

    boolean applyReview(Bitmap out,float strength,int width,int height,Rect[] protectedRegions){
        return applyReview(out,strength,width,height,protectedRegions,null);
    }

    interface NativeReview { boolean draw(DetailMeshSampler.PairBands bands); }

    boolean applyReview(Bitmap out,float strength,int width,int height,Rect[] protectedRegions,NativeReview nativeReview){
        if (!(strength>0)) return false;
        strength=Math.min(1,strength);
        boolean preview=partner!=null&&width>=out.getWidth()&&height>=out.getHeight()
                &&(width>out.getWidth()||height>out.getHeight())
                &&Math.abs((double)width*out.getHeight()-(double)height*out.getWidth())<=Math.max(width,height);
        if(protectedRegions!=null&&!preview)return false;
        if(!preview){width=out.getWidth();height=out.getHeight();}
        int left = GRID, right = 0, top = GRID, bottom = 0;
        for (int i = 0; i < matte.length; i++) if (matte[i] > 0 || partner!=null && partner.matte[i]>0) {
            int x = i % GRID, y = i / GRID;
            left = Math.min(left,x); right = Math.max(right,x);
            top = Math.min(top,y); bottom = Math.max(bottom,y);
        }
        Rect area = new Rect(Math.max(0,(left-4)*width/GRID), Math.max(0,(top-4)*height/GRID),
                Math.min(width,(right+5)*width/GRID), Math.min(height,(bottom+5)*height/GRID));
        if (area.isEmpty()) return false;
        int cols = Math.max(18, right-left+4), rows = Math.max(24, bottom-top+4);
        float[] vertices = new float[(cols+1)*(rows+1)*2], delta = new float[2];
        float stepX=area.width()/(float)cols,stepY=area.height()/(float)rows;
        int at=0;
        for (int j=0; j<=rows; j++) for (int i=0; i<=cols; i++) {
            float x=i*stepX, y=j*stepY;
            displacement((area.left+x)/width,(area.top+y)/height,delta);
            if (i==0 || j==0 || i==cols || j==rows) delta[0]=delta[1]=0;
            vertices[at++]=x+delta[0]*width;
            vertices[at++]=y+delta[1]*height;
        }
        DetailMeshSampler.limitCameraMesh(vertices,cols,rows,area.width(),area.height());
        // Keep the full-mesh visibility threshold. A protected sleeve can pin
        // one torso completely, but a smaller partner may still move <0.4px.
        // A subpixel step may round back to the input colour on one
        // jacket. Record vertex ownership for a read-only pixel check at
        // actual output resolution, including the projected fallback.
        byte[] owners=partner!=null?new byte[vertices.length/2]:null;
        float maximum=0;
        boolean primaryMoves=partner==null,partnerMoves=partner==null;
        at=0;
        for (int j=0; j<=rows; j++) for (int i=0; i<=cols; i++) {
            float x=i*stepX, y=j*stepY;
            float dx=vertices[at]-x, dy=vertices[at+1]-y;
            float movement=Math.max(Math.abs(dx),Math.abs(dy));
            maximum=Math.max(maximum,movement);
            // Each torso needs at least one step of the 256-phase sampler
            // after strength scaling. Never increase a weak edit to match.
            if((owners!=null||!primaryMoves||!partnerMoves)&&movement*strength>=1f/256){
                // Same ownership rule as displacement(), including saved pairs.
                boolean primary=partner==null||weight((area.left+x)/width,(area.top+y)/height)>0;
                if(primary)primaryMoves=true;
                else partnerMoves=true;
                if(owners!=null)owners[at/2]=(byte)(primary?1:2);
            }
            vertices[at++]=(partner==null?area.left:0)+x+dx*strength;
            vertices[at++]=(partner==null?area.top:0)+y+dy*strength;
        }
        if(maximum<.4f||!primaryMoves||!partnerMoves)return false;
        if(partner!=null){
            if(preview){
                // A local face replay skips the warp. Only allow this if the
                // complete source and destination footprint stays clear of
                // both patches, including rounding on the projected grid.
                if(protectedRegions!=null){
                    Rect active=DetailMeshSampler.activeSource(area.width(),area.height(),cols,rows,vertices);
                    active.offset(area.left,area.top);
                    int pad=(int)Math.ceil(maximum*strength+4*Math.max(width/(float)out.getWidth(),height/(float)out.getHeight()));
                    active.inset(-pad,-pad);
                    for(Rect region:protectedRegions)if(!region.isEmpty()&&Rect.intersects(active,region))return false;
                    if(nativeReview!=null&&active.intersect(0,0,width,height)){
                        DetailMeshSampler.PairBands bands=new DetailMeshSampler.PairBands(area,cols,rows,vertices,active,
                                (int)Math.ceil(maximum*strength)+4,owners);
                        // Oversized meshes still use the existing projected fallback.
                        // A failed decode must discard the entire partial result.
                        if(bands.fits())return nativeReview.draw(bands);
                    }
                }
                // Test visibility and both owners at save resolution. Project only
                // displacement so that pinned vertices remain exactly on the grid.
                float scaleX=out.getWidth()/(float)width,scaleY=out.getHeight()/(float)height;
                area.set(Math.round(area.left*scaleX),Math.round(area.top*scaleY),
                        Math.round(area.right*scaleX),Math.round(area.bottom*scaleY));
                if(area.isEmpty())return false;
                float sx=area.width()/(float)cols,sy=area.height()/(float)rows;
                at=0;
                for(int j=0;j<=rows;j++)for(int i=0;i<=cols;i++){
                    vertices[at]=i*sx+(vertices[at]-i*stepX)*scaleX;
                    vertices[at+1]=j*sy+(vertices[at+1]-j*stepY)*scaleY;
                    at+=2;
                }
            }
            return DetailMeshSampler.drawPair(out,cols,rows,vertices,area,owners);
        }
        Bitmap patch = Bitmap.createBitmap(out,area.left,area.top,area.width(),area.height());
        if (patch == out) patch = out.copy(Bitmap.Config.ARGB_8888,false);
        try {
            new Canvas(out).drawBitmapMesh(patch,cols,rows,vertices,0,null,0,new Paint(Paint.FILTER_BITMAP_FLAG));
            return true;
        } finally { patch.recycle(); }
    }
}
