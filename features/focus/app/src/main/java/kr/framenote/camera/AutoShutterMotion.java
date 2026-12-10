package kr.framenote.camera;

/** Keeps an automatic exposure disarmed until the camera is steady on a subject again. */
final class AutoShutterMotion {
    private boolean paused, down, inPulse, seenFrame;
    private long lastPulse=-1, lastCut=-1, quietAfter, impactUntil, firstAim=-1, lastAim=-1;

    void reset(){
        paused=down=inPulse=seenFrame=false;
        lastPulse=lastCut=firstAim=lastAim=-1;
        quietAfter=impactUntil=0;
    }

    boolean paused(){return paused;}
    boolean blocksRelease(long now){return paused||now<impactUntil;}

    private void interrupt(long now,long quietMs){
        paused=true;
        quietAfter=Math.max(quietAfter,now+quietMs);
        firstAim=lastAim=-1;
    }

    void acceleration(float magnitude,long now){
        float impulse=Math.abs(magnitude-9.81f);
        if(impulse<.75f)inPulse=false;
        if(inPulse||impulse<1.65f)return;
        inPulse=true;
        if(lastPulse>=0&&now-lastPulse<240)return;
        // Stop a queued exposure on the first jolt, before a second step confirms walking.
        impactUntil=now+550;
        if(lastPulse>=0&&now-lastPulse<=1000)interrupt(now,850);
        lastPulse=now;
    }

    void pitch(float degreesDown,long now){
        if(!down&&degreesDown>=63){down=true;interrupt(now,300);}
        else if(down&&degreesDown<52){down=false;firstAim=lastAim=-1;}
    }

    void frame(Vision.Result r,boolean steady,long now){
        if(r.sceneCut&&seenFrame){
            if(lastCut>=0&&r.frameTime-lastCut<=1500)interrupt(r.frameTime,600);
            lastCut=r.frameTime;
        }
        seenFrame=true;
        boolean person=r.p.person||r.group!=null&&!r.group.faces.isEmpty();
        boolean recognizedObject=r.recognizedFood||r.light.subjectFrame!=null&&r.light.subjectFrame.style.product();
        boolean specific=person||r.tracking&&r.target!=null||recognizedObject&&r.sceneEvidenceAt>=quietAfter;
        if(down&&!specific){interrupt(r.frameTime,0);return;}
        if(!paused)return;
        boolean scenery=r.scenic&&(r.landscapeVerified||r.sceneEvidenceAt>=quietAfter
                &&(r.subject>0||r.light.venue!=null||r.light.holiday));
        boolean aimed=specific||!down&&scenery;
        if(!steady||!aimed||r.frameTime<quietAfter||now-r.frameTime>AutoCapture.MAX_FRAME_AGE_MS
                ||person&&r.subjectAt<quietAfter){
            firstAim=lastAim=-1;return;
        }
        if(lastAim>=0&&r.frameTime<=lastAim)return;
        if(firstAim<0||r.frameTime-lastAim>AutoCapture.MAX_FRAME_AGE_MS)firstAim=r.frameTime;
        lastAim=r.frameTime;
        if(lastAim-firstAim>=400)paused=false;
    }
}
