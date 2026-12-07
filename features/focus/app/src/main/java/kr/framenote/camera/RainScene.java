package kr.framenote.camera;

import java.util.Arrays;

/** Detects changing, roughly parallel streaks across a stationary rear-camera view. */
final class RainScene {
    private static final int EDGE = 224;
    private static final int[] SLOPES = {-3, -1, 0, 1, 3}; // horizontal displacement per four rows
    private static final double[] WEIGHTS = {-7.82246, 6.86498, -2.56815, 6.65295, 5.80711, -7.42381, -8.30466};
    private byte[] previous, current, ridge;
    private int width, height, sourceWidth, sourceHeight;
    private long last = -1, firstPositive = -1;
    private final int[] tiles = new int[24], directions = new int[SLOPES.length];
    private final double[] features = new double[6];

    void reset() {
        last = firstPositive = -1;
    }

    boolean update(int[] pixels, int w, int h, long now) {
        if (w < 40 || h < 40 || pixels == null || (long)w*h > pixels.length || now < 0) {
            reset();
            return false;
        }
        if (w != sourceWidth || h != sourceHeight) {
            sourceWidth = w; sourceHeight = h;
            double scale = Math.min(1.0, EDGE / (double)Math.max(w,h));
            width = (int)Math.round(w*scale); height = (int)Math.round(h*scale);
            previous = new byte[width*height]; current = new byte[width*height]; ridge = new byte[width*height];
            reset();
        }
        if (now == last) return false;
        for (int y=0, i=0; y<height; y++) {
            int row=((2*y+1)*h/(2*height))*w;
            for (int x=0; x<width; x++,i++) {
                int rgb=pixels[row+(2*x+1)*w/(2*width)];
                current[i]=(byte)((54*(rgb>>16&255)+183*(rgb>>8&255)+19*(rgb&255))>>8);
            }
        }
        boolean fresh=last>=0 && now>last && now-last<=1700;
        boolean positive=false;
        if (fresh) {
            extract();
            double score=WEIGHTS[0];
            for(int i=0;i<features.length;i++)score+=features[i]*WEIGHTS[i+1];
            positive=features[2]>=.25 && features[0]>.02 && score>=1.0;
        }
        byte[] swap=previous;previous=current;current=swap;last=now;
        if (!positive) firstPositive=-1;
        else if(firstPositive<0) firstPositive=now;
        return positive && now-firstPositive>=160;
    }

    // The offline fit uses the same feature implementation as the camera.
    double[] measurements() {return features.clone();}

    private void extract() {
        Arrays.fill(features,0);Arrays.fill(tiles,0);Arrays.fill(directions,0);Arrays.fill(ridge,(byte)0);
        int changed=0, candidates=0;
        for(int y=1;y<height-1;y++) for(int x=2;x<width-2;x++){
            int i=y*width+x, v=current[i]&255, delta=v-(previous[i]&255);
            if(Math.abs(delta)>15)changed++;
            if(delta<9 || v-Math.max(current[i-2]&255,current[i+2]&255)<5)continue;
            ridge[i]=1;candidates++;
        }
        if(candidates<12)return;
        int lines=0, extended=0;
        for(int y=5;y<height-5;y++) for(int x=6;x<width-6;x++){
            int i=y*width+x;
            if(ridge[i]==0)continue;
            int best=0, bestDirection=0;
            for(int d=0;d<SLOPES.length;d++){
                int slope=SLOPES[d], half=Math.round(slope*.5f), near=width*2+half, far=width*4+slope;
                int support=ridge[i-near]+ridge[i+near]+ridge[i-far]+ridge[i+far];
                if(support>best || support==best && Math.abs(slope)<Math.abs(SLOPES[bestDirection])){
                    best=support;bestDirection=d;
                }
            }
            if(best<3)continue;
            lines++;directions[bestDirection]++;
            tiles[(4*y/height)*6+6*x/width]++;
            if(y>=12&&y<height-12&&x>=12&&x<width-12){
                int far=12*width+3*SLOPES[bestDirection];
                if(ridge[i-far]!=0&&ridge[i+far]!=0)extended++;
            }
        }
        if(lines==0)return;
        int covered=0,bestDirection=0;
        for(int count:tiles)if(count>=3)covered++;
        for(int i=0;i<directions.length;i++) {
            int neighbors=(i==0?0:directions[i-1])+(i+1==directions.length?0:directions[i+1]);
            bestDirection=Math.max(bestDirection,directions[i]+neighbors/2);
        }
        double count=(double)width*height;
        features[0]=Math.min(1,lines/(count*.025));
        features[1]=lines/(double)candidates;
        features[2]=covered/24.0;
        features[3]=bestDirection/(double)lines;
        features[4]=extended/(double)lines;
        features[5]=Math.min(1,changed/(count*.30));
    }
}
