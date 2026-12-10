package kr.framenote.camera;

/** Offer the system camera after a sustained combination of poor light and hand movement. */
final class NightCameraSuggestion {
    static final long STALE_MS = 1_600;
    private long previous = -1;
    private long since = -1;
    private boolean visible;

    boolean update(Guide.Light light, float shake, long frameTime, long now) {
        if (frameTime > now || now - frameTime > STALE_MS || light == null
                || !light.samplesAvailable || !Float.isFinite(shake) || shake < 0) {
            clear();
            return false;
        }
        if (frameTime < previous || frameTime - previous > STALE_MS) clear();
        if (frameTime == previous) return visible;
        previous = frameTime;
        boolean darkScene = light.needsRoomLift(visible) && (!light.almostBlack() || light.darkRoomDetail());
        if (!darkScene || shake < (visible ? .45f : .70f)) {
            since = -1;
            visible = false;
        } else {
            if (since < 0) since = frameTime;
            visible = frameTime - since >= 900;
        }
        return visible;
    }

    void clear() {
        since = previous = -1;
        visible = false;
    }
}
