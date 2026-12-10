package kr.framenote.camera;

import android.graphics.RectF;

final class Shutter {
    private static final long SECOND = 1_000_000_000L;
    final long exposureNs;
    final int iso;

    private Shutter(long exposureNs, int iso) {
        this.exposureNs = exposureNs;
        this.iso = iso;
    }

    static int targetRate(int people, float movement, float shake, float zoom, boolean stabilized) {
        int rate = people >= 2 ? 160 : people == 1 ? 125 : stabilized ? 40 : 60;
        if (movement >= .26f || shake >= 1.15f) rate = 500;
        else if (movement >= .09f || shake >= .55f) rate = 250;
        return Math.round(rate * (float)Math.sqrt(Math.max(1f, zoom)));
    }

    // Keep the metered exposure value while shortening integration time. Under flickering
    // light use whole light-output cycles, including when this limits the shutter speed.
    static Shutter choose(int rate, long meteredNs, int meteredIso, long minNs, long maxNs,
                          int minIso, int maxIso, int maxAnalogIso, int flickerHz) {
        if (rate <= 0 || minNs <= 0 || meteredNs < minNs || meteredNs > maxNs
                || minIso <= 0 || meteredIso < minIso || meteredIso > maxIso) return null;
        double exposure = (double)meteredNs * meteredIso;
        boolean steadyNight=rate==15&&meteredIso>=2L*minIso;
        boolean steadyDim=rate==30&&meteredIso>=Math.max(400,4L*minIso);
        if(steadyNight||steadyDim){
            long limit=Math.min(maxNs,Math.min(SECOND/rate,(long)(exposure/minIso)));
            long cycle=flickerHz==50||flickerHz==60?SECOND/(2*flickerHz):1;
            long longer=limit/cycle*cycle;
            if(longer>meteredNs*1.25&&longer>=minNs)
                return new Shutter(longer,(int)Math.max(minIso,Math.round(exposure/longer)));
        }
        long analogBudget = maxAnalogIso > 0 ? (long)maxAnalogIso * (rate >= 250 ? 2 : 1) : maxIso;
        long budget = Math.min(maxIso, Math.min(analogBudget, rate >= 250 ? 3200 : 1600));
        // With a steady subject, avoid raising an already noisy exposure by several stops.
        if (rate < 250 && meteredIso >= 400) budget = Math.min(budget, Math.min(900L, 2L * meteredIso));
        budget = Math.max(meteredIso, budget);
        long minimum = Math.max(minNs, (long)Math.ceil(exposure / budget));
        long time = Math.max(minimum, Math.round((double)SECOND / rate));
        if (flickerHz == 50 || flickerHz == 60) {
            double cycle = (double)SECOND / (2 * flickerHz);
            long multiple = Math.max(1, Math.round(time / cycle));
            time = Math.round(multiple * cycle);
            if (time < minimum) time = Math.round((multiple + 1) * cycle);
        }
        // A tiny gain does not justify taking over the camera's normal still processing.
        if (time >= meteredNs * .90 || time > maxNs) return null;
        return new Shutter(time, (int)Math.min(budget, Math.round(exposure / time)));
    }

    enum Trail {
        RAIN(50_000_000L,100_000_000L), FIREWORKS(SECOND,4*SECOND);
        final long shortest, longest;
        Trail(long shortest,long longest){this.shortest=shortest;this.longest=longest;}
    }

    // Trade time for lower gain, never adding exposure beyond the settled meter reading.
    static Shutter trail(Trail trail,long motionLimit,long meteredNs,int meteredIso,long minNs,long maxNs,
                         int minIso,int maxIso,int flickerHz){
        if(meteredNs<minNs||meteredNs>maxNs||minNs<=0||minIso<=0||meteredIso<minIso||meteredIso>maxIso)return null;
        int isoFloor=trail==Trail.FIREWORKS?Math.min(maxIso,Math.max(minIso,50)):minIso;
        int isoCeiling=trail==Trail.FIREWORKS?isoFloor:Math.min(maxIso,meteredIso);
        double metered=(double)meteredNs*meteredIso;
        long shortest=Math.max(minNs,trail.shortest);
        long longest=Math.min(maxNs,Math.min(trail.longest,motionLimit));
        if(longest<shortest)return null;
        // Fireworks have rapidly changing highlights. Slightly shortening the exposure is preferable
        // to increasing the gain above the chosen low ISO or raising the ambient background.
        long time=Math.min(longest,(long)(metered/isoFloor));
        if(flickerHz==50||flickerHz==60){
            int cyclesPerSecond=2*flickerHz;
            long cycles=(long)Math.floor(time*cyclesPerSecond/(double)SECOND+.000001);
            time=Math.round(cycles*(double)SECOND/cyclesPerSecond);
        }
        if(time<shortest||time>longest)return null;
        double desiredIso=metered/time;
        if(trail==Trail.FIREWORKS && desiredIso>isoFloor*1.4143)return null;
        int iso=(int)Math.min(isoCeiling,Math.round(desiredIso));
        if(iso<isoFloor||trail==Trail.RAIN&&desiredIso>isoCeiling+.5)return null;
        return new Shutter(time,iso);
    }

    static final class Movement {
        private float speed;
        private long measuredAt;
        private static final int[] POINTS = {0, 5, 6, 9, 10, 11, 12};
        // Elbows, knees and ankles can move while the face and torso stay almost still.
        private static final int[] JOINTS = {7, 8, 13, 14, 15, 16};
        private static final int[] PARENTS = {5, 6, 11, 12, 13, 14};

        void clear() { speed = 0; measuredAt = 0; }

        void update(Vision.Result previous, Vision.Result next) {
            if (previous == null || next.sceneCut || previous.tracking != next.tracking
                    || Math.abs(previous.frameZoom - next.frameZoom) > .035f
                    || (previous.group == null) != (next.group == null)) { clear(); return; }
            long dt = next.subjectAt - previous.subjectAt;
            if (dt == 0) return; // Both frames used the same detector result.
            if (dt < 70 || dt > 1800) { clear(); return; }
            double distance = 0;
            if(next.tracking){
                if(next.target==null||previous.target==null){clear();return;}
                distance=faceMotion(previous.target,next.target);
            } else if (next.group != null) {
                if (next.group.faces.isEmpty() || previous.group.faces.size()!=next.group.faces.size()) { clear(); return; }
                for (GroupSelfie.Face face : next.group.faces) {
                    GroupSelfie.Face match=null;
                    double nearest = Double.POSITIVE_INFINITY;
                    for (GroupSelfie.Face before : previous.group.faces) {
                        double gap=Math.hypot(face.bounds.centerX()-before.bounds.centerX(),
                                face.bounds.centerY()-before.bounds.centerY());
                        if(gap<nearest){nearest=gap;match=before;}
                    }
                    if(match!=null)distance=Math.max(distance,faceMotion(match.bounds,face.bounds));
                }
            } else if (previous.p.person && next.p.person) {
                for (int i : POINTS) {
                    if (!previous.p.has(i) || !next.p.has(i) || previous.p.p[i][2] < .5f || next.p.p[i][2] < .5f) continue;
                    distance = Math.max(distance, Math.hypot(previous.p.p[i][0]-next.p.p[i][0],
                            previous.p.p[i][1]-next.p.p[i][1]));
                }
                for(int k=0;k<JOINTS.length;k++){
                    int i=JOINTS[k],parent=PARENTS[k];
                    if(!reliableSegment(previous.p,next.p,i,parent))continue;
                    distance=Math.max(distance,Math.hypot(previous.p.p[i][0]-next.p.p[i][0],
                            previous.p.p[i][1]-next.p.p[i][1]));
                }
            } else { clear(); return; }
            speed = (float)(Math.max(0, distance - .012) * 1000 / dt);
            measuredAt = next.subjectAt;
        }

        private static boolean reliableSegment(Guide.Pose before,Guide.Pose after,int joint,int parent){
            if(!before.has(joint)||!after.has(joint)||!before.has(parent)||!after.has(parent)
                    ||Math.min(before.p[joint][2],after.p[joint][2])<.65f
                    ||Math.min(before.p[parent][2],after.p[parent][2])<.50f)return false;
            double oldLength=Math.hypot(before.p[joint][0]-before.p[parent][0],before.p[joint][1]-before.p[parent][1]);
            double newLength=Math.hypot(after.p[joint][0]-after.p[parent][0],after.p[joint][1]-after.p[parent][1]);
            return Math.min(oldLength,newLength)>=.018&&Math.min(oldLength,newLength)>=.55*Math.max(oldLength,newLength);
        }

        private static double faceMotion(RectF before,RectF after){
            double center=Math.hypot(after.centerX()-before.centerX(),after.centerY()-before.centerY());
            float w=before.width(),h=before.height();
            if(w<=0||h<=0||after.width()<=0||after.height()<=0)return center;
            float dw=(after.width()-w)/w,dh=(after.height()-h)/h;
            // Use both axes. A turning head can narrow a face box without moving closer.
            if(dw*dh<=0||Math.min(Math.abs(dw),Math.abs(dh))<.08f)return center;
            double edge=.5*Math.max(w,h)*Math.min(Math.abs(dw),Math.abs(dh));
            return Math.max(center,edge);
        }

        float speed(long now) { return now >= measuredAt && now - measuredAt <= 1500 ? speed : 0; }
    }
}
