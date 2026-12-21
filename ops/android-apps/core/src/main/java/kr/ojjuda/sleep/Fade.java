// Generated from sleep/core.mjs by scripts/sync_sleep.py
package kr.ojjuda.sleep;

public final class Fade {
    private Fade() {}
    public static final float FADE_IN = 1.8f;
    public static double fadeIn(double t) {
      return Math.min(1, Math.max(0, t / FADE_IN));
    }
    public static final float START_BRIGHTNESS = 0.95f;
    public static final float MAX_WARM_ALPHA = 0.16f;
    public static double fade(double t) {
      if (t <= 3600) return 1.0;
      if (t >= 5400) return 0.0;
      return Math.pow(10, -3 * (t - 3600) / 1800);
    }
    public static double warmth(double t) {
      if (t <= 1800) return 0;
      if (t >= 3600) return 1;
      return Math.pow((t - 1800) / 1800, 2) * (3 - 2 * (t - 1800) / 1800);
    }
}
