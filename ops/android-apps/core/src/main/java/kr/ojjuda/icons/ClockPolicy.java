package kr.ojjuda.icons;

/** Detect a changed wall-clock timebase without resetting a healthy relative-delay job. */
public final class ClockPolicy {
    private ClockPolicy() {}
    /** A slow refresh can cross midnight, including when the device clock moves back. */
    public static boolean needsRecheck(boolean updated, long before, long after) {
        return updated || !java.time.Instant.ofEpochMilli(before).atZone(CalendarConfig.SEOUL).toLocalDate()
            .equals(java.time.Instant.ofEpochMilli(after).atZone(CalendarConfig.SEOUL).toLocalDate());
    }

    public static boolean changed(long nowWall, long nowElapsed, long scheduledWall, long scheduledElapsed) {
        if (scheduledWall <= 0 || scheduledElapsed < 0 || nowElapsed < scheduledElapsed) return true;
        long clockAdvance = nowWall - scheduledWall;
        long actualElapsed = nowElapsed - scheduledElapsed;
        return Math.abs(clockAdvance - actualElapsed) > 60_000;
    }
}
