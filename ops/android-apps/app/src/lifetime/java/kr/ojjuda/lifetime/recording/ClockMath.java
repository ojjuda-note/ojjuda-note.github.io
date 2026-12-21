package kr.ojjuda.lifetime.recording;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** A day is always a day on the Korean calendar, including when travelling. */
final class ClockMath {
    static final ZoneId KOREA = ZoneId.of("Asia/Seoul");
    static String date(long ts) {
        return Instant.ofEpochMilli(ts).atZone(KOREA).toLocalDate().toString();
    }

    // Counter restarts and gaps must not add steps from before the user opted in.
    static int delta(long before, long count, long time, long prevTime) {
        if (before < 0 || count < before || time < prevTime) return 0;
        if (!date(time).equals(date(prevTime)) && time - prevTime > 20000) return 0;
        return (int) Math.min(200000, count - before);
    }

    static boolean plausible(double meters,long elapsedMs){
        return Double.isFinite(meters)&&meters>=0&&elapsedMs>0&&meters<=80+elapsedMs*.075;
    }
    static boolean accept(double accuracy, long time, long now, long prev, double meters) {
        if (!Double.isFinite(accuracy) || accuracy < 0 || accuracy > 65 || time < now - 60000 ||
            time > now + 3000 || time <= prev) return false;
        if (prev <= 0 || !date(time).equals(date(prev))) return true;
        double seconds = (time - prev) / 1000.0;
        return seconds >= 5 && meters >= Math.max(8, accuracy * .8)
            && (seconds >= 60 || meters <= 90 + seconds * 95);
    }
}
