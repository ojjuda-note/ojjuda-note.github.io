package kr.framenote.camera;

import android.graphics.RectF;
import java.io.*;

/** Nearest reference using only composition, percentiles and broad colour areas; no identity descriptors. */
final class StyleFrames {
    static final int OUTDOOR=1,TREE=2,APPAREL=3,TREE_ONLY=4,DUO=5;
    static final String[] NAMES={"단풍길 전신","트리 옆 인물","트리를 향한 구도","전신 착장","레드·골드 인물","레드·골드 트리","둘이 함께","밝은 실내 착장"};
    private static final int[] GROUP={OUTDOOR,TREE,TREE,APPAREL,TREE,TREE_ONLY,DUO,APPAREL};
    final float[][] rows=new float[NAMES.length][13];

    static float[] measure(int[] pixels,float x,float y,boolean person){
        int[] histogram=new int[256];int n=0,warm=0,chroma=0,red=0,gold=0,green=0,blue=0,hot=0;
        for(int j=2;j<62;j++)for(int i=2;i<62;i++){
            float px=(i+.5f)/64,py=(j+.5f)/64;
            if(person&&Math.abs(px-x)<.17f&&py>y-.09f&&py<y+.48f)continue;
            int c=pixels[j*64+i],r=c>>16&255,g=c>>8&255,b=c&255;
            histogram[(54*r+183*g+19*b+128)>>8]++;n++;
            int span=Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b));chroma+=span;warm+=r-b;
            if(r>246&&g>236&&b>224)hot++;
            if(span<=28)continue;
            if(r>g*1.5f&&r>b*1.28f)red++;
            else if(r>=g&&g>b*1.18f)gold++;
            if(g>r&&g>b*1.10f)green++;
            if(b>r*1.08f&&b>g)blue++;
        }
        float[] m=new float[10];int count=0,k=0;
        int[] ranks={(int)(.1f*(n-1)),(int)(.5f*(n-1)),(int)(.9f*(n-1))};
        for(int i=0;i<256&&k<3;i++){count+=histogram[i];while(k<3&&count>ranks[k])m[k++]=i/255f;}
        m[3]=warm/(255f*n);m[4]=chroma/(255f*n);m[5]=red/(float)n;m[6]=gold/(float)n;
        m[7]=green/(float)n;m[8]=blue/(float)n;m[9]=hot/(float)n;
        return m;
    }

    int nearest(int group,float x,float y,float torso,float[] m){
        int best=-1;float distance=.37f;
        for(int i=0;i<rows.length;i++){
            if(GROUP[i]!=group)continue;
            if(i==7&&(m[4]>.22f||m[3]>.15f||m[2]<.49f))continue;
            float[] ref=rows[i];
            float d=.48f*Math.abs(m[3]-ref[6])+.36f*Math.abs(m[4]-ref[7]);
            for(int k=5;k<=8;k++)d+=.25f*Math.abs(m[k]-ref[k+3]);
            d+=.15f*Math.abs((m[2]-m[0])-(ref[5]-ref[3]));
            if(group!=TREE_ONLY){
                d+=.24f*Math.abs(x-ref[0])+.26f*Math.abs(y-ref[1]);
                if(torso>0&&ref[2]>0)d+=.28f*Math.abs(torso-ref[2]);
            }
            if(d<distance){distance=d;best=i;}
        }
        return best;
    }

    static float exposure(float[] ref,float[] m){
        float excess=m[9]-ref[12];
        if(excess>.05f||excess>.018f&&m[2]>ref[5]+.04f)return -.67f;
        if(excess>.012f||m[2]>ref[5]+.14f&&m[1]>ref[4]+.07f)return -.33f;
        if(m[9]<.004f&&m[2]<ref[5]-.10f&&m[1]<ref[4]-.09f)return .33f;
        return Float.NaN;
    }
    static final class Grade{
        final int shadow,mid,highlight,warm,saturation;
        final RectF protect;
        Grade(int shadow,int mid,int highlight,int warm,int saturation,RectF protect){
            this.shadow=shadow;this.mid=mid;this.highlight=highlight;this.warm=warm;this.saturation=saturation;
            this.protect=protect==null?null:new RectF(protect);
        }
        private static int adjust(float target,float value,float scale,int cap){
            float d=target-value;
            return Math.round(Guide.clamp(Math.copySign(Math.max(0,Math.abs(d)-.015f),d)*scale,-cap,cap));
        }
        static Grade fit(float[] ref,float[] m,RectF subject){
            return new Grade(adjust(ref[3],m[0],90,9),adjust(ref[4],m[1],108,13),adjust(ref[5],m[2],72,8),
                    adjust(ref[6],m[3],42,5),adjust(ref[7],m[4],55,7),subject);
        }
        float background(float x,float y){
            if(protect==null)return 1;
            float dx=Math.max(protect.left-x,x-protect.right),dy=Math.max(protect.top-y,y-protect.bottom);
            float t=Guide.clamp(Math.max(dx,dy)/.075f,0,1);return t*t*(3-2*t);
        }
        int[] tone(){
            int[] d=new int[256];int[] pos={0,32,128,222,255},v={0,shadow,mid,highlight,0};
            for(int k=0;k<4;k++)for(int y=pos[k];y<=pos[k+1];y++)
                d[y]=Math.round(v[k]+(v[k+1]-v[k])*(y-pos[k])/(float)(pos[k+1]-pos[k]));
            return d;
        }
        void write(DataOutput out)throws IOException{
            out.writeByte(shadow);out.writeByte(mid);out.writeByte(highlight);out.writeByte(warm);out.writeByte(saturation);
            out.writeBoolean(protect!=null);if(protect!=null){out.writeFloat(protect.left);out.writeFloat(protect.top);out.writeFloat(protect.right);out.writeFloat(protect.bottom);}
        }
        static Grade read(DataInput in)throws IOException{
            int s=in.readByte(),m=in.readByte(),h=in.readByte(),w=in.readByte(),c=in.readByte();
            RectF b=in.readBoolean()?new RectF(in.readFloat(),in.readFloat(),in.readFloat(),in.readFloat()):null;
            if(Math.abs(s)>9||Math.abs(m)>13||Math.abs(h)>8||Math.abs(w)>5||Math.abs(c)>7||
                    b!=null&&(!(b.width()>0&&b.height()>0)||!EditSession.FRAME.contains(b)))throw new IOException("Invalid reference grade");
            return new Grade(s,m,h,w,c,b);
        }
    }
    static RectF safeCrop(PhotoEdit.Subject s,float[] ref,int group){
        if(group!=APPAREL||s.body==null||!s.full||s.waist<=s.y||s.body.bottom>.91f||s.body.top<.06f)return null;
        float h=(s.waist-s.y)/ref[2];
        if(h<.72f||h>=.98f)return null;
        float top=Guide.clamp(s.y-ref[1]*h,0,1-h),left=Guide.clamp(s.x-ref[0]*h,0,1-h);
        RectF b=new RectF(left,top,left+h,top+h);
        RectF protectedBody=new RectF(s.body);protectedBody.inset(-.025f,-.035f);
        return b.contains(protectedBody)?b:null;
    }
}
