package kr.framenote.camera;

/** Cheap image probes between full model runs. Refresh deadlines also cover subtle motion. */
final class SceneCadence {
    private static final int COLS=24, ROWS=32;
    private int[] previous=new int[COLS*ROWS], current=new int[COLS*ROWS];
    private boolean first=true,sceneRefreshPending;
    private long poseTime,sceneTime;
    private int stillFrames;
    boolean changed,backgroundStable,cut,exposureOnly;
    void observe(int[] pixels,int w,int h){
        int changes=0, energy=0, pos=0,topChanges=0,topEnergy=0,texture=0;
        for(int iy=0;iy<ROWS;iy++){
            int row=Math.min(h-1,(2*iy+1)*h/(2*ROWS))*w;
            for(int ix=0;ix<COLS;ix++,pos++){
                int c=pixels[row+Math.min(w-1,(2*ix+1)*w/(2*COLS))],last=previous[pos];current[pos]=c;
                int dr=Math.abs(((c>>16)&255)-((last>>16)&255));
                int dg=Math.abs(((c>>8)&255)-((last>>8)&255));
                int db=Math.abs((c&255)-(last&255));
                int delta=(dr+dg*2+db)/4;
                energy+=delta;if(delta>14)changes++;
                if(iy<ROWS/2){
                    topEnergy+=delta;if(delta>14)topChanges++;
                    if(ix>0&&Math.abs(((current[pos-1]>>8)&255)-((c>>8)&255))>12)texture++;
                }
            }
        }
        backgroundStable=!first&&texture>=14&&topChanges<=6&&topEnergy<previous.length;
        changed=first||changes>=9||energy>previous.length*3;
        exposureOnly=!first&&changes>previous.length/2&&sameStructureUnderExposure();
        cut=first||!exposureOnly&&changes>previous.length*.42f&&energy>previous.length*22;
        if(cut)sceneRefreshPending=true;
        stillFrames=changed?0:Math.min(8,stillFrames+1);first=false;
        int[] swap=previous;previous=current;current=swap;
    }
    private static int luma(int c){
        return (((c>>>16)&255)+2*((c>>>8)&255)+(c&255))/4;
    }
    // Metering can brighten every patch together. Require preserved texture and colour
    // throughout the image before reusing a pose. The shutter still sees raw motion.
    private boolean sameStructureUnderExposure(){
        int update=0;
        for(int i=0;i<current.length;i++)update+=luma(current[i])-luma(previous[i]);
        if(Math.abs(update)<6*current.length)return false;
        // Compare from dark to bright: clipping is predictable in this direction.
        int[] dark=update>0?previous:current,light=update>0?current:previous;
        double sx=0,sy=0,sxx=0,sxy=0;
        int n=0;
        for(int i=0;i<current.length;i++){
            int rgb=light[i];
            if(((rgb>>>16)&255)>=251||((rgb>>>8)&255)>=251||(rgb&255)>=251)continue;
            int x=luma(dark[i]),y=luma(rgb);
            sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;n++;
        }
        if(n<current.length/5)return false;
        double mean=sx/n,variance=sxx/n-mean*mean;
        if(variance<180)return false;
        double gain=(sxy/n-mean*(sy/n))/variance;
        if(gain<.55||gain>1.85||gain*gain*variance<180)return false;
        double offset=sy/n-gain*mean;
        int mismatches=0;
        for(int i=0;i<current.length;i++){
            int old=dark[i],next=light[i];
            for(int shift=0;shift<=16;shift+=8){
                double predicted=Math.max(0,Math.min(255,gain*((old>>>shift)&255)+offset));
                if(Math.abs(((next>>>shift)&255)-predicted)>11){
                    if(++mismatches>=5)return false;
                    break;
                }
            }
        }
        return true;
    }
    boolean needPose(long now,boolean auto,boolean person,boolean saver){
        return poseTime==0||(auto&&person)||changed&&!exposureOnly||now-poseTime>=(person?750:1100)*(saver?1.3:1);
    }
    void didPose(long now){poseTime=now;}
    boolean needScene(long now,boolean personChanged,boolean awaitingVote,boolean saver){
        int interval=sceneRefreshPending?420:awaitingVote?620:changed&&!exposureOnly?950:stillFrames<2?1500:3900;
        return sceneTime==0||personChanged||now-sceneTime>=interval*(saver?1.35:1);
    }
    void didScene(long now){sceneTime=now;sceneRefreshPending=false;}
    int period(boolean auto,boolean person,boolean saver){
        if(auto)return saver?300:220;
        if(stillFrames<2)return saver?340:230;
        return person?(saver?670:420):(saver?930:650);
    }
    void reset(){first=true;sceneRefreshPending=false;poseTime=sceneTime=0;stillFrames=0;}
}
