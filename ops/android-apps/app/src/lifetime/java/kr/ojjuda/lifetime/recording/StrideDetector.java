package kr.ojjuda.lifetime.recording;

/** Used on devices without a hardware step sensor. Reject isolated shocks and long gaps. */
final class StrideDetector {
    private long sample=-1, peak=-1;
    private double base,pace;
    private int count;
    private boolean high;
    int add(float x,float y,float z,long ms){
        double v=Math.sqrt(x*x+y*y+z*z);
        if(!Double.isFinite(v))return 0;
        long dt=ms-sample;
        if(sample<0||dt<=0||dt>1100){
            sample=ms;base=v;peak=-1;pace=0;high=false;count=0;
            return 0;
        }
        sample=ms;
        base+=(v-base)*(1-Math.exp(-dt/460d));
        double change=v-base;
        if(change<.45)high=false;
        if(high||change<1.28||change>8.5)return 0;
        high=true;
        long gap=ms-peak;
        if(peak>=0&&gap<280)return 0;
        peak=ms;
        if(count==0||gap>1050||(pace>0&&Math.abs(gap-pace)>.42*pace)){
            count=1;pace=0;return 0;
        }
        pace=pace>0?pace*.65+gap*.35:gap;
        count++;
        return count==3?3:count>3?1:0;
    }
}
