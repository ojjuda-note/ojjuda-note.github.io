package kr.ojjuda.agit.location;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.time.ZoneId;

/** Pure rules shared by the native consent screen, sampler and JVM regression tests. */
final class LocationSharePolicy {
    static final long INTERVAL_MS = 600_000L;
    static final long LEASE_MS = 900_000L;
    static final long MAX_SAMPLE_AGE_MS = 90_000L;
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    private LocationSharePolicy() {}

    static boolean validSecret(String value) {
        return value != null && value.matches("[0-9a-f]{64}");
    }

    static String handoffCode(String value) {
        if (value == null || value.length() > 200) return null;
        try {
            URI uri = new URI(value);
            if (!"ojjuda".equals(uri.getScheme()) || !"doori-location".equals(uri.getHost())
                    || !"/share".equals(uri.getRawPath()) || uri.getPort() != -1
                    || uri.getRawUserInfo() != null || uri.getRawFragment() != null) return null;
            String query = uri.getRawQuery();
            if (query == null || !query.startsWith("code=")) return null;
            String code = query.substring(5);
            return validSecret(code) ? code : null;
        } catch (URISyntaxException ignored) {
            return null;
        }
    }

    static boolean validExpiry(long expiresAtSeconds, long nowMillis) {
        if (expiresAtSeconds <= nowMillis / 1000L || expiresAtSeconds > Long.MAX_VALUE / 1000L) return false;
        long midnight = Instant.ofEpochMilli(nowMillis).atZone(KST).toLocalDate().plusDays(1)
                .atStartOfDay(KST).toInstant().toEpochMilli();
        return expiresAtSeconds * 1000L <= midnight;
    }

    static boolean usableSample(double lat, double lng, float accuracy, long sampledAt,
                                long sampleElapsed, long nowMillis, long nowElapsed) {
        return Double.isFinite(lat) && Double.isFinite(lng) && Float.isFinite(accuracy)
                && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && accuracy >= 0 && accuracy <= 150
                && sampledAt > 0 && sampledAt <= nowMillis + 10_000L
                && nowMillis - sampledAt <= MAX_SAMPLE_AGE_MS
                && sampleElapsed > 0 && sampleElapsed <= nowElapsed
                && nowElapsed - sampleElapsed <= MAX_SAMPLE_AGE_MS;
    }

    static final class Lease {
        private final long expiresAtMillis;
        private final long hardElapsed;
        private long leaseElapsed;
        private boolean stopped;

        Lease(long expiresAtSeconds, long startedAtElapsed, long nowMillis, long nowElapsed) {
            if (!validExpiry(expiresAtSeconds, nowMillis) || startedAtElapsed < 0 || startedAtElapsed > nowElapsed)
                throw new IllegalArgumentException("Invalid sharing window");
            expiresAtMillis = expiresAtSeconds * 1000L;
            hardElapsed = nowElapsed + expiresAtMillis - nowMillis;
            leaseElapsed = Math.min(hardElapsed, startedAtElapsed + LEASE_MS);
        }

        boolean active(long nowMillis, long nowElapsed) {
            return !stopped && nowMillis < expiresAtMillis && nowElapsed < hardElapsed && nowElapsed < leaseElapsed;
        }

        void accepted(long requestStartedElapsed, long nowMillis, long nowElapsed) {
            if (active(nowMillis, nowElapsed) && requestStartedElapsed <= nowElapsed)
                leaseElapsed = Math.min(hardElapsed, requestStartedElapsed + LEASE_MS);
        }

        long deadlineElapsed() { return Math.min(hardElapsed, leaseElapsed); }
        void stop() { stopped = true; }
    }
}
