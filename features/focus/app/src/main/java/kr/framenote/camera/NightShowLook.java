package kr.framenote.camera;

import java.nio.ByteBuffer;
import java.util.Arrays;

/** Detects a stable, colour-lit facade in the ungraded SDR video meter. */
final class NightShowLook {
    private static final int W=32,H=18,COUNT=W*H;
    private static final long MAX_GAP_NS=1_150_000_000L;
    private final byte[] previous=new byte[COUNT];
    private final float[] light=new float[COUNT],features=new float[11];
    private final boolean[] painted=new boolean[COUNT];
    private long last=-1,since=-1,weakSince=-1;
    private int priorWidth,priorHeight;
    private boolean selected;

    boolean update(ByteBuffer rgba,int width,int height,long now){
        if(rgba==null||!valid(width,height,now)||((long)width*height)>rgba.limit()/4){
            reset();return false;
        }
        return measure(rgba,null,width,height,now);
    }

    boolean updateArgb(int[] rgb,int width,int height,long now){
        if(rgb==null||!valid(width,height,now)||(long)width*height>rgb.length){
            reset();return false;
        }
        return measure(null,rgb,width,height,now);
    }

    private static boolean valid(int width,int height,long now){
        return width>=8&&height>=8&&now>=0;
    }

    void reset(){
        last=since=weakSince=-1;
        selected=false;
    }

    private boolean measure(ByteBuffer rgba,int[] rgb,int width,int height,long now){
        if(width!=priorWidth||height!=priorHeight||now<last||last>=0&&now-last>MAX_GAP_NS)reset();
        if(now==last)return selected;
        priorWidth=width;priorHeight=height;
        Arrays.fill(features,0);
        int changed=0;
        float sum=0,squares=0;
        for(int y=0,i=0;y<H;y++){
            int row=(int)(((2L*y+1)*height)/(2*H))*width;
            for(int x=0;x<W;x++,i++){
                int index=row+(int)((2L*x+1)*width/(2*W));
                int value=rgb==null?0:rgb[index];
                int r,g,b;
                if(rgba!=null){
                    int p=index*4;
                    r=rgba.get(p)&255;g=rgba.get(p+1)&255;b=rgba.get(p+2)&255;
                }else{
                    r=(value>>16)&255;g=(value>>8)&255;b=value&255;
                }
                float v=r*.213f+g*.715f+b*.072f;
                boolean lit=v>57;
                boolean color=lit&&b>64&&b-Math.min(r,g)>18;
                light[i]=v;painted[i]=color;
                if(v<50)features[0]++;
                if(lit)features[1]++;
                if(v>182)features[2]++;
                if(color)features[3]++;
                if(lit&&r>b+17&&r>=g*.96f)features[5]++;
                if(r>g+10&&g>b+6&&r-g<78&&v>55)features[6]++;
                if(x>0)edge(i,i-1);
                if(y>0)edge(i,i-W);
                sum+=v;squares+=v*v;
                if(Math.abs(v-(previous[i]&255))>35)changed++;
                previous[i]=(byte)Math.round(v);
            }
        }
        for(int i=0;i<=8;i++)features[i]/=COUNT;
        features[4]*=.5f;features[7]*=.5f;features[8]*=.5f;
        features[9]=Math.min(1,features[8]/Math.max(.012f,features[3]));
        features[10]=(float)Math.sqrt(Math.max(0,squares/COUNT-(sum/COUNT)*(sum/COUNT)))/110;
        boolean cut=last>=0&&changed>COUNT*.32f;
        last=now;
        boolean plausible = features[0] >= .25f && features[0] <= .965f
                && features[3] >= .015f && features[4] >= .0025f && features[8] >= .014f;
        if (cut || !plausible) {
            selected = false;
            since = weakSince = -1;
            return false;
        }
        if (confidence() >= .91f) {
            if(since<0)since=now;
            if(now-since>=750_000_000L)selected=true;
            weakSince=-1;
        }else{
            since=-1;
            if(weakSince<0)weakSince=now;
            if(now-weakSince>=500_000_000L)selected=false;
        }
        return selected;
    }

    private float confidence() {
        float sum = 0;
        for (int root : NightShowCoefficients.ROOT) {
            int node = root;
            while (NightShowCoefficients.FEATURE[node] >= 0) {
                int feature = NightShowCoefficients.FEATURE[node];
                node = features[feature] <= NightShowCoefficients.VALUE[node]
                        ? node + 1 : NightShowCoefficients.RIGHT[node];
            }
            sum += NightShowCoefficients.VALUE[node];
        }
        return sum / NightShowCoefficients.ROOT.length;
    }

    private void edge(int i,int other){
        if(painted[i]&&painted[other])features[4]++;
        if(Math.abs(light[i]-light[other])>18){
            features[7]++;
            if(painted[i]||painted[other])features[8]++;
        }
    }

    /** Apply only to the meter target. VideoColor smooths the visible recording and preview. */
    static void apply(float[] grade){
        grade[0]=bound(grade[0]+NightShowCoefficients.RED,.045f);
        grade[1]=bound(grade[1]+NightShowCoefficients.BLUE,.045f);
        grade[2]*=NightShowCoefficients.SHADOW_RETAIN;
        grade[4]=bound(grade[4]+NightShowCoefficients.SATURATION,.16f);
    }

    private static float bound(float v,float amount){return Math.max(-amount,Math.min(amount,v));}
}
