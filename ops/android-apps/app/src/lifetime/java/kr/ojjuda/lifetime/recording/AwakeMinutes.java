package kr.ojjuda.lifetime.recording;

import java.util.TreeSet;

/** Local evidence only. No unlock history, app names or step counts cross the bridge. */
final class AwakeMinutes {
    private static final long MIN=60000L;
    private final TreeSet<Long> minutes=new TreeSet<>();
    private long bucket=-1,lastUnlock;
    private int count;
    void reset(){minutes.clear();lastUnlock=0;bucket=-1;count=0;}
    void restore(String text,long now){
        for(String s:text.split(",")){
            if(s.isEmpty())continue;
            try{long m=Long.parseLong(s);if(m>now/MIN-2880&&m<=now/MIN)minutes.add(m);}
            catch(NumberFormatException ignored){}
        }
    }
    String encode(long now){
        minutes.headSet(now/MIN-2879).clear();
        StringBuilder out=new StringBuilder();
        for(long m:minutes)out.append(m).append(',');
        return out.toString();
    }
    boolean steps(long time,int diff){
        long m=time/MIN;
        if(diff<=0||m<bucket)return false;
        if(bucket!=m){bucket=m;count=0;}
        count+=diff;
        return count>=5&&minutes.add(m);
    }
    // Count only a repeated unlock event, never the duration of a lit display.
    boolean unlock(long now,boolean media){
        if(media){lastUnlock=0;return false;}
        long gap=now-lastUnlock;
        if(lastUnlock>0&&gap>=0&&gap<15000)return false;
        boolean repeated=lastUnlock>0&&gap>=15000&&gap<=5*MIN;
        lastUnlock=now;
        return repeated&&minutes.add(now/MIN);
    }
    void forgetUnlock(){lastUnlock=0;}
    int overlap(long start,long end){
        if(end<=start)return 0;
        long ms=0;
        for(long m:minutes.subSet(start/MIN,true,(end-1)/MIN,true))
            ms+=Math.min(end,(m+1)*MIN)-Math.max(start,m*MIN);
        return (int)((ms+30000)/MIN);
    }
}
