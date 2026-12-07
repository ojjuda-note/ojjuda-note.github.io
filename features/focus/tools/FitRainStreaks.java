package kr.framenote.camera;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * Fit a logistic model for the streak shape in the submitted rain photography guide.
 * The guide contains no rain frames. Generate distinct stationary/rain/motion sequences.
 * javac -d /tmp/rain app/src/main/java/kr/framenote/camera/RainScene.java tools/FitRainStreaks.java
 * java -cp /tmp/rain kr.framenote.camera.FitRainStreaks
 */
public final class FitRainStreaks {
    private static final String[] KINDS={"rain","static","snow","panning","fence","noise","flicker","waves","traffic","text","tree"};
    private static final int W=155,H=113;

    private static void add(int[] image,int x,int y,int v) {
        if(x<0||y<0||x>=W||y>=H)return;
        int i=y*W+x, a=Math.min(255,(image[i]&255)+v);
        image[i]=a*0x10101;
    }
    private static int[] background(Random random){
        int[] image=new int[W*H];int brightness=12+random.nextInt(130);
        double phase=random.nextDouble()*10, amplitude=5+random.nextInt(24);
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            double wave=Math.sin(x/12.0+phase)+Math.sin(y/17.0+phase)+Math.sin((x+y)/27.0);
            int v=Math.max(0,Math.min(235,brightness+(int)(wave*amplitude)+random.nextInt(6)));
            image[y*W+x]=v*0x10101;
        }
        for(int i=0;i<30;i++){
            int x=random.nextInt(W),y=random.nextInt(H),w=3+random.nextInt(30),h=2+random.nextInt(20),v=random.nextInt(65);
            for(int j=0;j<h;j++)for(int k=0;k<w;k++)add(image,x+k,y+j,v);
        }
        return image;
    }
    private static int[] frame(int[] base,Random pattern,Random moving,int kind,int step){
        int[] image=base.clone();
        int count=45+pattern.nextInt(120);double slope=(pattern.nextDouble()-.5)*1.25;
        if(kind==0) {
            for(int k=0;k<count;k++){
                int x=moving.nextInt(W),y=moving.nextInt(H),length=6+moving.nextInt(14);
                double tilt=slope+(moving.nextDouble()-.5)*.16;
                int contrast=15+moving.nextInt(72);
                for(int j=0;j<length;j++){
                    double at=x+tilt*j;int left=(int)Math.floor(at);
                    int opacity=(int)(contrast*(.5+.5*Math.sin(Math.PI*(j+1)/(length+1))));
                    add(image,left,y+j,(int)(opacity*(1-(at-left))));add(image,left+1,y+j,(int)(opacity*(at-left)));
                }
            }
        }else if(kind==2||kind==5){
            int n=kind==2?count*2:W*H/4;
            for(int i=0;i<n;i++){
                int x=moving.nextInt(W),y=moving.nextInt(H),r=kind==2?1+moving.nextInt(3):1,v=12+moving.nextInt(60);
                for(int j=0;j<r;j++)for(int k=0;k<r;k++)add(image,x+k,y+j,v);
            }
        }else if(kind==3||kind==9){
            for(int y=0;y<H;y++)for(int x=0;x<W;x++)image[y*W+x]=base[y*W+(x+3*step)%W];
            if(kind==9)for(int x=3;x<W-5;x+=4)for(int y=69;y<80;y++)if(moving.nextInt(3)>0)add(image,x,y,170);
        }else if(kind==4){
            for(int x=4;x<W-3;x+=7)for(int y=0;y<H;y++)add(image,(x+step*2)%W,y,75);
        }else if(kind==6){
            for(int y=0;y<H;y++)for(int x=0;x<W;x++)add(image,x,y,step%2==0?35:0);
        }else if(kind==7||kind==8){
            for(int i=0;i<count;i++){
                int x=moving.nextInt(W),y=kind==8?H*3/4+moving.nextInt(H/4):moving.nextInt(H);
                for(int j=0;j<16;j++)add(image,x+j,y+(int)(1.5*Math.sin(j*.25)),60);
            }
        }else if(kind==10){
            for(int i=0;i<count;i++){
                int x=pattern.nextInt(W),y=pattern.nextInt(H);double a=pattern.nextDouble()*4-2;
                for(int j=0;j<20;j++)add(image,x+(int)(a*j)+step%3,y+j,75);
            }
        }
        return image;
    }
    private static double[] sample(long seed,int kind,RainScene tracker,boolean[] detected){
        Random random=new Random(seed);int[] base=background(random);
        long pattern=random.nextLong();
        for(int step=0;step<4;step++){
            int[] frame=frame(base,new Random(pattern),random,kind,step);
            boolean recognized=tracker.update(frame,W,H,250L*(step+1));
            detected[0]|=recognized;
        }
        return tracker.measurements();
    }
    public static void main(String[] args){
        List<double[]> rows=new ArrayList<>();
        for(int kind=0;kind<KINDS.length;kind++) for(int k=0;k<(kind==0?200:35);k++){
            double[] f=sample(10000L*kind+k,kind,new RainScene(),new boolean[1]);
            double[] row=new double[8];row[0]=1;System.arraycopy(f,0,row,1,6);row[7]=kind==0?1:0;rows.add(row);
        }
        double[] weights=new double[7];
        for(int epoch=0;epoch<4000;epoch++){
            double[] gradient=new double[7];
            for(double[] row:rows){
                double logit=0;for(int i=0;i<7;i++)logit+=weights[i]*row[i];
                double error=(row[7]-1/(1+Math.exp(-logit)))*(row[7]==1?1:1.8);
                for(int i=0;i<7;i++)gradient[i]+=error*row[i];
            }
            for(int i=0;i<7;i++)weights[i]+=.75*(gradient[i]/rows.size()-(i==0?0:.00025*weights[i]));
        }
        System.out.println("weights = "+Arrays.toString(weights));
        System.out.println("Hold-out sequences evaluated by the model currently compiled into RainScene:");
        for(int kind=0;kind<KINDS.length;kind++){
            int accepted=0;for(int k=0;k<48;k++){
                boolean[] detected={false};sample(680491L+1000L*kind+k,kind,new RainScene(),detected);
                if(detected[0])accepted++;
            }
            System.out.printf(Locale.ROOT,"%-8s %d/%d accepted%n",KINDS[kind],accepted,48);
        }
    }
}
