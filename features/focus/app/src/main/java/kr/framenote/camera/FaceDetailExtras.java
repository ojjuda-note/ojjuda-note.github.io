package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.PointF;
import android.graphics.RectF;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Local face shapes use the face axes, including when the stored JPEG is mirrored or rotated. */
final class FaceDetailExtras {
    static final int EYE_TILT=DetailControl.EYE_TILT.ordinal(), NOSE_LENGTH=DetailControl.NOSE_LENGTH.ordinal(),
            MOUTH_WIDTH=DetailControl.MOUTH_WIDTH.ordinal(), MOUTH_CORNERS=DetailControl.MOUTH_CORNERS.ordinal(),
            CHIN_LENGTH=DetailControl.CHIN_LENGTH.ordinal(), WARMTH=DetailControl.SKIN_WARMTH.ordinal(),
            LIP_VIBRANCE=DetailControl.LIP_VIBRANCE.ordinal(), UNDER_EYE=DetailControl.UNDER_EYE_LIGHT.ordinal();
    private static final int TONE=DetailControl.SKIN_TONE.ordinal();
    private FaceDetailExtras(){}

    static boolean isColor(int control){return control>=WARMTH && control<=UNDER_EYE;}
    static boolean isPaired(int control){return control==EYE_TILT || control==MOUTH_CORNERS || control==UNDER_EYE;}

    static void displace(DetailedRetouch.Brush brush,float across,float power,float[] delta) {
        float dx=0, dy=0;
        switch(DetailControl.ALL[brush.control]) {
            case EYE_TILT: dy=-.19f*brush.ry; break;
            case NOSE_LENGTH: dy=.20f*brush.ry; break;
            case MOUTH_WIDTH: dx=.23f*across; break;
            case MOUTH_CORNERS: dy=-.25f*brush.ry; break;
            case CHIN_LENGTH: dy=.17f*brush.ry; break;
            default: return;
        }
        delta[0]+=power*(dx*brush.ux+dy*brush.vx);
        delta[1]+=power*(dx*brush.uy+dy*brush.vy);
    }

    private static DetailedRetouch.Zone zone(float x,float y,float rx,float ry,float angle,int w,int h) {
        return new DetailedRetouch.Zone(x/w,y/h,rx/w,ry/w,angle,0);
    }

    private static void single(DetailedRetouch.Zone[][] zones,int control,DetailedRetouch.Zone zone){
        zones[control]=new DetailedRetouch.Zone[]{zone};
    }

    /** A single observed eye allows an individual adjustment; a missing side receives no estimated edit. */
    static void place(DetailedRetouch.Zone[][] zones,NaturalFaceFinish.Features f,int w,int h) {
        RectF b=f.bounds;
        float width=b.width(),height=b.height();
        if(width<=0 || height<=0)return;
        float angle=(float)Math.atan2(-f.downX,f.downY);
        float ux=f.downY,uy=-f.downX,vx=f.downX,vy=f.downY;
        List<DetailedRetouch.Zone> corners=new ArrayList<>(2), shadows=new ArrayList<>(2), cheeks=new ArrayList<>(3);
        for(PointF[] eye:new PointF[][]{f.leftEye,f.rightEye}){
            PointF center=centroid(eye);
            if(center==null)continue;
            float side=((center.x-b.centerX())*ux+(center.y-b.centerY())*uy)<0?-1:1;
            PointF outer=extreme(eye,ux*side,uy*side);
            float span=extent(eye,ux,uy);
            if(span<width*.06f || span>width*.45f){
                span=width*.20f;
                outer=new PointF(center.x+side*ux*span*.46f,center.y+side*uy*span*.46f);
            }
            corners.add(zone(outer.x,outer.y,span*.70f,height*.083f,angle,w,h));
            PointF lower=extreme(eye,vx,vy);
            // Leave the lid and eyelashes outside the strongest part of the ellipse.
            float drop=height*(eye.length>2?.087f:.12f);
            shadows.add(zone(center.x+vx*drop+(lower.x-center.x)*.16f,
                    center.y+vy*drop+(lower.y-center.y)*.16f,span*.78f,height*.086f,angle,w,h));
        }
        zones[EYE_TILT]=corners.toArray(new DetailedRetouch.Zone[0]);
        zones[UNDER_EYE]=shadows.toArray(new DetailedRetouch.Zone[0]);

        PointF nose=extreme(f.nose,vx,vy);
        if(nose!=null)single(zones,NOSE_LENGTH,zone(nose.x,nose.y,width*.25f,height*.17f,angle,w,h));
        PointF lips=centroid(f.lips);
        if(lips!=null){
            float half=clamp(extent(f.lips,ux,uy)*.5f,width*.11f,width*.30f);
            single(zones,MOUTH_WIDTH,zone(lips.x,lips.y,half*1.75f,height*.16f,angle,w,h));
            // Use outer lip contour limits for color. Coarse mouth landmarks have no top lip.
            float lipH=f.lips.length>4?clamp(extent(f.lips,vx,vy)*.52f,height*.028f,height*.09f):height*.045f;
            float offset=f.lips.length>4?0:-height*.014f;
            single(zones,LIP_VIBRANCE,zone(lips.x+vx*offset,lips.y+vy*offset,half,lipH,angle,w,h));
            if(extent(f.lips,ux,uy)>width*.12f){
                PointF left=extreme(f.lips,-ux,-uy),right=extreme(f.lips,ux,uy);
                zones[MOUTH_CORNERS]=new DetailedRetouch.Zone[]{
                        zone(left.x,left.y,half*.73f,height*.086f,angle,w,h),
                        zone(right.x,right.y,half*.73f,height*.086f,angle,w,h)};
            }
        }
        PointF chin=extreme(f.outline,vx,vy);
        if(chin==null && lips!=null && Math.abs(f.yaw)<35){
            chin=new PointF(b.centerX()+vx*height*.43f,b.centerY()+vy*height*.43f);
        }
        if(chin!=null)single(zones,CHIN_LENGTH,zone(chin.x,chin.y,width*.47f,height*.23f,angle,w,h));

        for(PointF point:new PointF[]{f.leftCheek,f.rightCheek}){
            if(point!=null && b.contains(point.x,point.y))
                cheeks.add(zone(point.x,point.y,width*.29f,height*.24f,angle,w,h));
        }
        PointF le=centroid(f.leftEye),re=centroid(f.rightEye);
        if(le!=null && re!=null && Math.abs(f.yaw)<45){
            float headX=(le.x+re.x)*.5f-vx*height*.18f,headY=(le.y+re.y)*.5f-vy*height*.18f;
            if(b.contains(headX,headY))cheeks.add(zone(headX,headY,width*.33f,height*.15f,angle,w,h));
        }
        zones[WARMTH]=cheeks.toArray(new DetailedRetouch.Zone[0]);
    }

    private static float clamp(float v,float lo,float hi){return Math.max(lo,Math.min(hi,v));}

    private static PointF centroid(PointF[] points){
        if(points.length==0)return null;
        float x=0,y=0;
        for(PointF p:points){x+=p.x;y+=p.y;}
        return new PointF(x/points.length,y/points.length);
    }
    private static PointF extreme(PointF[] points,float ux,float uy){
        PointF best=null;float level=Float.NEGATIVE_INFINITY;
        for(PointF p:points){
            float position=p.x*ux+p.y*uy;
            if(position>level){level=position;best=p;}
        }
        return best;
    }
    private static float extent(PointF[] points,float ux,float uy){
        if(points.length<2)return 0;
        float lo=Float.POSITIVE_INFINITY,hi=Float.NEGATIVE_INFINITY;
        for(PointF p:points){float d=p.x*ux+p.y*uy;lo=Math.min(lo,d);hi=Math.max(hi,d);}
        return hi-lo;
    }

    /** Reference color sampled from this face under its current lighting. */
    static final class Swatch {
        final int redGreen,greenBlue,luma;
        Swatch(int cheek){
            int r=cheek>>>16&255,g=cheek>>>8&255,b=cheek&255;
            redGreen=r-g;greenBlue=g-b;luma=(54*r+183*g+19*b)>>8;
        }
        Swatch(Bitmap image,DetailedRetouch.Brush b){
            int[] rg=new int[9],gb=new int[9],light=new int[9];
            boolean cheek=b.control==TONE;
            int i=0;
            for(int row=-1;row<=1;row++)for(int col=-1;col<=1;col++){
                float a=b.rx*col*(cheek?.38f:.36f),d=b.ry*(cheek?(row+2)*.10f:row*.32f);
                float px=clamp(b.x+b.ux*a+b.vx*d,0,image.getWidth()-1);
                float py=clamp(b.y+b.uy*a+b.vy*d,0,image.getHeight()-1);
                int x=cheek?(int)px:Math.round(px), y=cheek?(int)py:Math.round(py);
                int c=image.getPixel(x,y),r=c>>>16&255,g=c>>>8&255,blue=c&255;
                rg[i]=r-g;gb[i]=g-blue;light[i]=(54*r+183*g+19*blue)>>8;i++;
            }
            Arrays.sort(rg);Arrays.sort(gb);Arrays.sort(light);
            redGreen=rg[4];greenBlue=gb[4];luma=light[4];
        }
    }

    /** Read the unedited neighbours before writing each strip; carry its bottom border into the next read. */
    static void color(Bitmap image,DetailedRetouch.Brush b) {
        Swatch swatch=new Swatch(image,b);
        int reach=Math.max(1,Math.min(12,Math.round(Math.min(b.rx,b.ry)*.13f)));
        int left=Math.max(0,b.area.left-reach),right=Math.min(image.getWidth(),b.area.right+reach);
        int width=right-left, outputWidth=b.area.width(), strip=Math.min(24,b.area.height());
        int[] source=new int[width*(strip+2*reach)],previous=new int[width*reach],output=new int[outputWidth*strip];
        int previousRows=0;
        for(int y=b.area.top;y<b.area.bottom;y+=strip){
            int rows=Math.min(strip,b.area.bottom-y),top=Math.max(0,y-reach);
            int sourceRows=Math.min(image.getHeight(),y+rows+reach)-top;
            image.getPixels(source,0,width,left,top,width,sourceRows);
            if(previousRows!=0)System.arraycopy(previous,0,source,0,width*previousRows);
            previousRows=Math.min(reach,y+rows);
            System.arraycopy(source,(y+rows-previousRows-top)*width,previous,0,width*previousRows);
            for(int j=0;j<rows;j++)for(int i=0;i<outputWidth;i++){
                int x=b.area.left+i-left, line=y+j-top;
                int pixel=source[line*width+x], offset=j*outputWidth+i;
                output[offset]=pixel;
                float dx=b.area.left+i+.5f-b.x,dy=y+j+.5f-b.y;
                float u=(dx*b.ux+dy*b.uy)/b.rx,v=(dx*b.vx+dy*b.vy)/b.ry;
                float radial=1-u*u-v*v;
                if(radial<=0)continue;
                // A narrow warm-coloured frame, hair or catchlight can have the same hue as skin.
                // An isolated local extremum across either axis distinguishes it from a smooth shadow.
                int ridge=thinDetail(source,width,sourceRows,x,line,reach,pixel);
                if(ridge<46 && reach>=5)
                    ridge=Math.max(ridge,thinDetail(source,width,sourceRows,x,line,reach/2,pixel));
                float keep=clamp((46-ridge)/14f,0,1);
                if(keep>0)output[offset]=adjust(pixel,b.control,b.amount*radial*radial*keep,swatch);
            }
            image.setPixels(output,0,outputWidth,b.area.left,y,outputWidth,rows);
        }
    }

    private static int thinDetail(int[] source,int width,int height,int x,int y,int distance,int center) {
        int horizontal=ridge(center,source[y*width+Math.max(0,x-distance)],source[y*width+Math.min(width-1,x+distance)]);
        int vertical=ridge(center,source[Math.max(0,y-distance)*width+x],source[Math.min(height-1,y+distance)*width+x]);
        return Math.max(horizontal,vertical);
    }

    private static int ridge(int center,int first,int last) {
        int red=outside(center>>>16&255,first>>>16&255,last>>>16&255);
        int green=outside(center>>>8&255,first>>>8&255,last>>>8&255);
        int blue=outside(center&255,first&255,last&255);
        return Math.max(red,Math.max(green,blue));
    }

    /** Distance outside the interval formed by opposing neighbours. Linear lighting ramps give zero. */
    private static int outside(int center,int first,int last) {
        // A line stands out on two similar neighbours. Irregular texture is allowed to keep its tonal edit.
        return Math.max(Math.min(first,last)-center,center-Math.max(first,last))-Math.abs(first-last);
    }

    static int skinColor(int pixel,Swatch cheek,float tone,float warmth,float weight){
        if(tone!=0)pixel=adjust(pixel,TONE,tone*weight,cheek);
        if(warmth!=0)pixel=adjust(pixel,WARMTH,warmth*weight,cheek);
        return pixel;
    }

    private static int adjust(int c,int control,float strength,Swatch s){
        int r=c>>>16&255,g=c>>>8&255,b=c&255;
        int light=(54*r+183*g+19*b)>>8;
        float colorGap=Math.max(Math.abs(r-g-s.redGreen),Math.abs(g-b-s.greenBlue));
        if(control==TONE){
            float l=(54*r+183*g+19*b)/(255f*256);
            float headroom=strength>0?255-Math.max(r,Math.max(g,b)):Math.min(r,Math.min(g,b));
            int gain=Math.round(strength*clamp((64-colorGap)/48f,0,1)*4*l*(1-l)*Math.min(24,headroom));
            return (c&0xff000000)|((r+gain)<<16)|((g+gain)<<8)|(b+gain);
        }
        // Reject glossy highlights, dark spectacle frames and colors outside this person's sample.
        float match=clamp((56-colorGap)/40f,0,1)*clamp((86-Math.abs(light-s.luma))/50f,0,1);
        float detail=clamp((light-18)/26f,0,1)*clamp((247-light)/37f,0,1);
        float k=strength*match*detail;
        float dr,dg,db;
        switch(DetailControl.ALL[control]){
            case SKIN_WARMTH:
                dr=12*k;dg=-2*k;db=-15*k;
                break;
            case LIP_VIBRANCE:
                // Increase or reduce the color already present; neutral teeth and specular spots are pinned.
                // Amber illumination adds yellow (G-B) even to enamel. Lip pigment adds red above that cast.
                float redness=clamp((r-g-.85f*(g-b)-4)/20f,0,1);
                k*=redness*.34f;
                dr=(r-light)*k;dg=(g-light)*k;db=(b-light)*k;
                break;
            case UNDER_EYE_LIGHT:
                float shadow=clamp((s.luma-light+22)/48f,.14f,1);
                dr=dg=db=20*k*shadow;
                break;
            default:return c;
        }
        float headroom=Math.min(channelHeadroom(r,dr),Math.min(channelHeadroom(g,dg),channelHeadroom(b,db)));
        return (c&0xff000000)|(Math.round(r+dr*headroom)<<16)|(Math.round(g+dg*headroom)<<8)|Math.round(b+db*headroom);
    }

    private static float channelHeadroom(int value,float delta){
        return delta>0?Math.min(1,(255-value)/delta):delta<0?Math.min(1,-value/delta):1;
    }
}
