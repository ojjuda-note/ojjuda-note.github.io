// Generated from sleep/core.mjs by scripts/sync_sleep.py
package kr.ojjuda.sleep;

public final class Fade {
    private Fade() {}
    public static final float START_BRIGHTNESS = 0.85f;
    public static double fade(double t) {
      if (t <= 3600) return 1.0;
      if (t >= 5400) return 0.0;
      return Math.pow(10, -3 * (t - 3600) / 1800);
    }
}
