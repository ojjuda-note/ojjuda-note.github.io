package kr.ojjuda.lifetime.recording;

/** Use a small rolling median of accurate walking segments, never raw positions. */
final class WalkingLength {
    private final int[] samples=new int[15];
    private int count;
    static int sample(double meters,long ms,long steps,float accuracy){
        if(!Double.isFinite(meters)||!Float.isFinite(accuracy)||accuracy>10||ms<10000||ms>55000||
           meters<18||steps<20||steps*1000<ms||steps*1000>ms*2.4||meters*1000>ms*2.1)return 0;
        int cm=(int)Math.round(meters*100/steps);
        return cm>=40&&cm<=105?cm:0;
    }
    int add(int cm){
        if(cm<40||cm>105)return 0;
        samples[count++%samples.length]=cm;
        if(count<6)return 0;
        int[] sorted=java.util.Arrays.copyOf(samples,Math.min(count,samples.length));
        java.util.Arrays.sort(sorted);
        int mid=sorted.length/2;
        if(sorted[3*sorted.length/4]-sorted[sorted.length/4]>16)return 0;
        return (sorted[mid]+sorted[(sorted.length-1)/2]+1)/2;
    }
}
