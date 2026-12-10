package kr.framenote.camera;

import java.nio.ByteBuffer;

/** Small closed-loop exposure bias added to the camera's normal automatic exposure. */
final class VideoExposure {
    private final float evPerStep;
    private final int minimum, normalFloor;
    private boolean nightScene;
    void nightScene(boolean active){if(nightScene!=active){nightScene=active;count=0;}}
    private int requested, observed, direction, count;
    private boolean hasResult, disabled, fullFrameClip;
    private long sampledAt=-1, since, changedAt=-10000;
    private long lastSensorAt=-1;
    private double previousExposure;
    private int sensorDirection, lastDirection, previousFactors;
    private int hot, centerHot, shoulder, centerShoulder, dark, darkCenter, skin, centerCount, minLight, maxLight, sensorWhite;

    VideoExposure(int lowerCompensation,float stepEv) {
        evPerStep=stepEv;
        // A lens with only whole-EV jumps cannot make a gentle correction in video.
        boolean usable=stepEv>0 && stepEv<=.5f;
        minimum=usable ? Math.max(lowerCompensation,-(int)Math.floor(1.01/stepEv)) : 0;
        normalFloor=usable ? Math.max(lowerCompensation,-(int)Math.floor(.68/stepEv)) : 0;
    }
    boolean available() { return !disabled && minimum<0; }
    int value() { return requested; }
    void disable() { disabled=true; requested=0; }
    void sensorResult(Integer applied) {
        if(applied!=null) { observed=applied; hasResult=true; }
    }

    void newSession() {
        lastSensorAt=sampledAt=-1;
        lastDirection=sensorDirection=count=0;
        hasResult=false;
    }

    boolean needsExposureReading(long now) {
        return lastSensorAt<0 || now-lastSensorAt>=180;
    }

    void sensorExposure(Long nanos,Integer iso,Float aperture,Integer boost,long now) {
        if(!needsExposureReading(now))return;
        double effective=0;
        int factors=0;
        if(nanos!=null && nanos>0 && iso!=null && iso>0) {
            effective=(double)nanos*iso;
            if(aperture!=null && Float.isFinite(aperture) && aperture>0){
                effective/=((double)aperture*aperture);
                factors|=1;
            }
            if(boost!=null && boost>0){effective*=boost/100.0;factors|=2;}
        }
        long elapsed=now-lastSensorAt;
        int directionNow=0;
        if(lastSensorAt>=0 && elapsed<=600 && factors==previousFactors && previousExposure>0 && effective>0) {
            // Ignore readout jitter and reciprocal shutter/ISO changes at the same exposure.
            double ratio=effective/previousExposure;
            double threshold=Math.pow(2,.5*elapsed/1000.0);
            if(ratio>threshold)directionNow=1;
            else if(ratio<1/threshold)directionNow=-1;
        }
        // Alternating readouts under pulsing light are not a sustained metering ramp.
        sensorDirection=directionNow==lastDirection?directionNow:0;
        lastDirection=directionNow;
        lastSensorAt=now;
        previousExposure=effective;
        previousFactors=factors;
    }

    int sampleRgba(ByteBuffer rgba,int pixels,long nowMs) {
        if(!available() || pixels!=32*18 || rgba==null || rgba.limit()<4*pixels || !begin(nowMs)) return requested;
        int keep=holdThreshold();
        for(int i=0;i<pixels;i++) {
            int p=4*i;
            add(i,rgba.get(p)&255,rgba.get(p+1)&255,rgba.get(p+2)&255,keep);
        }
        return finish(nowMs);
    }
    int sampleArgb(int[] pixels,long nowMs) {
        if(!available() || pixels==null || pixels.length!=32*18 || !begin(nowMs)) return requested;
        int keep=holdThreshold();
        for(int i=0;i<pixels.length;i++) {
            int c=pixels[i];
            add(i,(c>>16)&255,(c>>8)&255,c&255,keep);
        }
        return finish(nowMs);
    }

    private boolean begin(long nowMs) {
        if(sampledAt>=0 && nowMs-sampledAt<180) return false;
        if(sampledAt>=0 && nowMs-sampledAt>750) count=0;
        sampledAt=nowMs;
        hot=centerHot=shoulder=centerShoulder=dark=darkCenter=skin=centerCount=maxLight=sensorWhite=0;
        minLight=255;
        return true;
    }

    private int holdThreshold() {
        // At -EV, a successfully recovered highlight falls below the original trigger. Estimate
        // that highlight's SDR code at the applied bias, rather than immediately undoing the fix.
        int steps=hasResult?observed:requested;
        return (int)Math.round(231*Math.pow(2,Math.max(minimum,Math.min(0,steps))*evPerStep/2.2));
    }
    private void add(int i,int r,int g,int b,int keep) {
        int x=i%32, y=i/32;
        boolean center=x>=8 && x<24 && y>=4 && y<14;
        int light=(54*r+183*g+19*b+128)>>8;
        minLight=Math.min(minLight,light); maxLight=Math.max(maxLight,light);
        if(light>=253 && Math.min(r,Math.min(g,b))>=252) sensorWhite++;
        if(light<57) dark++;
        if(center) {
            centerCount++;
            if(light<57) darkCenter++;
            if(light>=22 && light<165 && r-g>=7 && g-b>=3 && r-b<=100) skin++;
        }
        // Count a near-white surface; a single saturated channel or a small glint is not enough.
        boolean neutralHighlight=Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b))<=52;
        // For a confirmed light show, meter coloured lamps that can clip a single channel.
        int peak=Math.max(r,Math.max(g,b));
        boolean stageLight=nightScene && light>=68;
        if(neutralHighlight && light>=keep || stageLight && peak>=keep) { shoulder++; if(center) centerShoulder++; }
        if(neutralHighlight && light>=238 || stageLight && peak>=243) { hot++; if(center) centerHot++; }
    }

    private int finish(long nowMs) {
        // A modest central light fixture is a legitimate subject, even against a dark ceiling.
        // Bright regions away from the centre must occupy more of the frame.
        boolean concentrated=centerHot>=14 && centerHot*2>=hot;
        boolean centralHold=centerShoulder>=13 && centerShoulder*2>=shoulder;
        boolean darkSubject=skin*5>=centerCount || darkCenter*2>=centerCount && !concentrated && !centralHold;
        // A uniformly near-white frame gives no spatial evidence that a lamp is the subject.
        boolean evenField=maxLight-minLight<16 && shoulder>=530;
        boolean fullyClipped=sensorWhite>=530;
        if(requested==0) fullFrameClip=false;
        if(fullyClipped) fullFrameClip=true;
        boolean strong=(!evenField || fullyClipped) && (concentrated || hot>=41);
        // A uniformly clipped frame can be probed despite its missing scene detail. Once a
        // step recovers its whites, hold the bias while the bright field remains in view.
        boolean hold=(!evenField || fullFrameClip) && (centralHold || shoulder>=29);
        boolean dominant=hot>=68 && centerHot>=32;
        boolean dominantHold=shoulder>=58 && centerShoulder>=25;
        boolean protect=darkSubject || dark>450 && !concentrated && !centralHold;
        int wanted=0;
        if(!protect && strong && requested>(dominant?minimum:normalFloor)) wanted=-1;
        else if(requested<0 && (protect || !hold || requested<normalFloor && !dominantHold)) wanted=1;
        // Let a native exposure ramp finish before adding a step in the same direction.
        // Otherwise a move toward a window can darken twice, then brighten on the way back.
        long sensorAge=nowMs-lastSensorAt;
        boolean deviceAdjusting=wanted==sensorDirection && lastSensorAt>=0 && sensorAge>=-150 && sensorAge<=400;
        if(wanted==0 || deviceAdjusting) { count=0; return requested; }
        if(wanted!=direction || count==0) { direction=wanted; count=0; since=nowMs; }
        count++;
        boolean settling=nowMs-changedAt<1000;
        // Several frames may already be in flight after a request. Never compound unconfirmed bias.
        boolean waiting=wanted<0 && hasResult && observed!=requested;
        if(!settling && !waiting && count>=3 && nowMs-since>=(wanted<0?450:1000)) {
            requested+=wanted;
            changedAt=nowMs;
            count=0;
        }
        return requested;
    }
}
