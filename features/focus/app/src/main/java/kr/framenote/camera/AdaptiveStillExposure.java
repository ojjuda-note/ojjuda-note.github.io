package kr.framenote.camera;

/** The still uses the last settled AE exposure, trading integration time for sensor gain. */
final class AdaptiveStillExposure {
    enum Mode { STANDARD, HANDHELD, SUPPORTED, NATIVE }
    private static final long SECOND = 1_000_000_000L;
    private long seenAt = -1, steadySince = -1;
    private float frameZoom;
    private boolean highlightRisk;

    void clear() {
        seenAt = steadySince = -1;
        highlightRisk = false;
    }

    void observe(Vision.Result frame, float shake) {
        Guide.Light light = frame.light;
        if (light == null || !light.samplesAvailable || frame.frameTime < 0 || frame.frameTime < seenAt) {
            clear();
            return;
        }
        // A moving subject, a cut, or missing sensor data restarts the supported-camera timer.
        boolean stationary = frame.still && !frame.sceneCut && frame.p != null && !frame.p.person
                && !frame.tracking && frame.group == null && frame.target == null && frame.referencePeople == 0
                && (frame.measuredFaces == null || frame.measuredFaces.isEmpty()) && shake >= 0 && shake <= .085f;
        if (!stationary) steadySince = -1;
        else if (steadySince < 0 || frame.frameTime - seenAt > 1250 || Math.abs(frame.frameZoom - frameZoom) > .035f)
            steadySince = frame.frameTime;
        seenAt = frame.frameTime;
        frameZoom = frame.frameZoom;
        highlightRisk = light.clipped >= .035f || light.meter != null && light.meter.clippedColor >= .06f;
    }

    Mode mode(int people, float movement, float shake, float zoom, long now) {
        if (seenAt < 0 || now < seenAt || now - seenAt > 800 || Math.abs(zoom - frameZoom) > .05f)
            return Mode.STANDARD;
        if (highlightRisk) return Mode.NATIVE;
        if (!(shake >= 0) || !Float.isFinite(shake) || !(movement >= 0) || !Float.isFinite(movement))
            return Mode.STANDARD;
        if (people == 0 && movement < .02f && shake <= .085f && steadySince >= 0
                && seenAt - steadySince >= 2400 && zoom <= 2f) return Mode.SUPPORTED;
        return Mode.HANDHELD;
    }

    static final class Plan {
        final long exposureNs;
        final int iso;
        Plan(long time, int gain) { exposureNs = time; iso = gain; }
    }

    static Plan choose(Mode mode, int rate, long time, int iso, long minTime, long maxTime,
                                        int minIso, int maxIso, int analogIso, int flickerHz) {
        if ((mode != Mode.SUPPORTED && mode != Mode.HANDHELD) || rate <= 0 || minTime <= 0
                || time < minTime || time > maxTime || minIso <= 0 || iso < minIso || iso > maxIso) return null;
        double exposure = time * (double)iso;
        double cycle = flickerHz == 50 || flickerHz == 60 ? SECOND / (2d * flickerHz) : 0;
        long target;
        if (mode == Mode.SUPPORTED) {
            // Even a very steady hand can look like a tripod. Cap the automatic single exposure.
            double ceiling = Math.min(Math.min(maxTime, 200_000_000L), exposure / minIso);
            target = cycle > 0 ? Math.round(Math.floor(ceiling / cycle + 1e-8) * cycle) : (long)ceiling;
            if (target < time * 1.4) return null;
        } else {
            // The dusk example goes from 1/20 at ISO 100 to 1/80 at 400. In darkness,
            // permit extra gain for subject motion only while the lens can still deliver it.
            long deviceBudget = analogIso > 0 ? (long)analogIso * (rate >= 160 ? 4 : 2) : maxIso;
            long budget = Math.min(maxIso, Math.min(rate >= 160 ? 8000 : 3200, deviceBudget));
            budget = Math.min(budget, 4L * iso);
            if (budget <= iso) return null;
            double wanted = Math.max(exposure / budget, Math.max(minTime, SECOND / (double)Math.max(80, rate)));
            target = cycle > 0 ? Math.round(Math.ceil(wanted / cycle - 1e-8) * cycle) : (long)Math.ceil(wanted);
            if (target > time * .80) return null;
        }
        if (target < minTime || target > maxTime) return null;
        long gain = Math.round(exposure / target);
        if (gain < minIso || gain > maxIso) return null;
        return new Plan(target, (int)gain);
    }
}
