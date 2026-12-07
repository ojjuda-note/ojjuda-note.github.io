package kr.framenote.camera;

import android.app.ActivityManager;
import android.content.Context;
import android.os.PowerManager;

/** Budgets temporary work without changing the output size or the chosen edit. */
final class DeviceBudget {
    final boolean smallHeap;
    private int slowRuns,fastRuns;
    private boolean slow,hot;
    DeviceBudget(boolean lowRam,int heapMb){
        smallHeap=lowRam || heapMb>0 && heapMb<=160;
    }
    static DeviceBudget read(Context context){
        ActivityManager manager=context.getSystemService(ActivityManager.class);
        return new DeviceBudget(manager!=null && manager.isLowRamDevice(),manager==null?0:manager.getMemoryClass());
    }
    void thermal(int status){hot=status>=PowerManager.THERMAL_STATUS_MODERATE;}
    void analyzed(long milliseconds){
        if(milliseconds>=225){
            slowRuns=Math.min(3,slowRuns+1);fastRuns=0;
            if(slowRuns==3)slow=true;
        }else if(milliseconds<150){
            fastRuns=Math.min(10,fastRuns+1);slowRuns=0;
            if(fastRuns==10)slow=false;
        }else{fastRuns=slowRuns=0;}
    }
    boolean economy(){return smallHeap||hot||slow;}
    int liveEdge(){return economy()?288:320;}
    int inspectEdge(){return smallHeap?1280:2048;}
    int thumbEdge(int measured){return Math.max(160,Math.min(smallHeap?320:540,measured));}
    int writes(boolean auto){
        if(smallHeap)return auto?1:2;
        if(hot||slow)return auto?2:3;
        return auto?AutoCapture.AUTO_SAVE_LIMIT:AutoCapture.MANUAL_SAVE_LIMIT;
    }
    long previewPixels(int width,int height){
        long visible=(long)Math.max(0,width)*Math.max(0,height);
        if(smallHeap)return 720_000;
        if(visible<=0)return 1280L*960;
        return Math.max(640L*480,Math.min(1920L*1080,visible));
    }
}
