package kr.ojjuda.sleep;

public final class Session {
    public enum State { IDLE, PLAYING, FADING, ENDED }
    private long origin;
    private State state = State.IDLE;
    private double level;

    public long remaining(long now) { return origin + 5400000L - now; }
    public double elapsed(long now) { return state == State.IDLE ? 0 : (now - origin) / 1000.0; }
    public State state() { return state; }
    public float level() { return (float) level; }
    public void start(long elapsedMs) {
        if (state != State.IDLE) return;
        origin = elapsedMs;
        state = State.PLAYING;
        level = 1;
    }

    /** True only on the first tick at or beyond the deadline. */
    public boolean tick(long elapsedMs) {
        if (state == State.IDLE || state == State.ENDED) return false;
        level = Fade.fade((elapsedMs - origin) / 1000.0);
        state = level == 0 ? State.ENDED : level < 1 ? State.FADING : State.PLAYING;
        return state == State.ENDED;
    }
}
