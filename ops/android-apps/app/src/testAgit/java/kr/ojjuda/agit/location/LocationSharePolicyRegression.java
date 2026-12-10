package kr.ojjuda.agit.location;

import java.time.Instant;

/** Runs without Android or a network; the production policy is exercised directly. */
public final class LocationSharePolicyRegression {
    private static int assertions;
    private static final String CODE = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    private static void check(boolean condition, String description) {
        assertions++;
        if (!condition) throw new AssertionError(description);
    }

    public static void main(String[] args) {
        check(CODE.equals(LocationSharePolicy.handoffCode("ojjuda://doori-location/share?code=" + CODE)), "Valid native entry");
        for (String uri : new String[]{null, "https://doori-location/share?code=" + CODE,
                "ojjuda://other/share?code=" + CODE, "ojjuda://doori-location:443/share?code=" + CODE,
                "ojjuda://user@doori-location/share?code=" + CODE, "ojjuda://doori-location/other?code=" + CODE,
                "ojjuda://doori-location/share?code=" + CODE + "&code=" + CODE,
                "ojjuda://doori-location/share?code=" + CODE + "&endpoint=https://evil.invalid",
                "ojjuda://doori-location/share?code=" + CODE + "#fragment",
                "ojjuda://doori-location/share?code=" + CODE.toUpperCase(),
                "ojjuda://doori-location/share?code=%30" + CODE.substring(1),
                "ojjuda://doori-location/share?token=" + CODE,
                "ojjuda://doori-location/share?code=eyJhbGciOiJIUzI1NiJ9"})
            check(LocationSharePolicy.handoffCode(uri) == null, "Reject an untrusted/ambiguous native entry");

        long now = Instant.parse("2026-12-03T14:30:00Z").toEpochMilli(); // 23:30 KST
        long midnight = Instant.parse("2026-12-03T15:00:00Z").getEpochSecond();
        check(LocationSharePolicy.validExpiry(midnight, now), "KST midnight accepted");
        check(!LocationSharePolicy.validExpiry(midnight + 1, now), "Cannot outlive KST day");
        check(!LocationSharePolicy.validExpiry(now / 1000, now), "Expired claim rejected");
        check(!LocationSharePolicy.validExpiry(Long.MAX_VALUE, now), "Overflow expiry rejected");
        LocationSharePolicy.Lease lease = new LocationSharePolicy.Lease(midnight, 1000, now, 1000);
        check(lease.active(now + 600_000, 601_000), "First ten-minute sample is permitted");
        check(lease.deadlineElapsed() == 901_000, "Activated lease lasts at most fifteen minutes");
        check(!lease.active(now + 900_000, 901_000), "Fifteen-minute boundary is closed");
        check(!lease.active(now - 3_600_000, 901_000), "Clock rollback cannot prolong lease");
        lease.accepted(601_000, now + 610_000, 611_000);
        check(lease.deadlineElapsed() == 1_501_000, "Accepted upload renews from request start");
        check(lease.active(now + 1_200_000, 1_201_000), "Second sample after accepted renewal");
        lease.accepted(1_201_000, now + 1_210_000, 1_211_000);
        check(lease.deadlineElapsed() == 1_801_000, "Renewal is bounded by midnight");
        check(!lease.active(midnight * 1000, 1_301_000), "Wall-clock midnight closes sharing");
        check(!lease.active(now - 3_600_000, 1_801_000), "Monotonic midnight closes after clock rollback");
        lease.stop();
        lease.accepted(1_000, now, 1_000);
        check(!lease.active(now, 1_000), "Late accepted result cannot revive stopped sharing");
        LocationSharePolicy.Lease expired = new LocationSharePolicy.Lease(midnight, 1000, now, 1000);
        expired.accepted(901_000, now + 900_000, 901_000);
        check(!expired.active(now + 900_000, 901_000), "Expired sharing cannot be renewed by a late callback");

        long elapsed = 2_000_000;
        check(LocationSharePolicy.usableSample(37.5, 127, 20, now, elapsed, now, elapsed), "Actual fresh measured fix");
        check(LocationSharePolicy.usableSample(37.5, 127, 150, now - 90_000, elapsed - 90_000, now, elapsed), "Allowed accuracy/age boundary");
        check(!LocationSharePolicy.usableSample(37.5, 127, 151, now, elapsed, now, elapsed), "Low-accuracy fix omitted");
        check(!LocationSharePolicy.usableSample(37.5, 127, -1, now, elapsed, now, elapsed), "Negative accuracy rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, Float.NaN, now, elapsed, now, elapsed), "NaN accuracy rejected");
        check(!LocationSharePolicy.usableSample(Double.NaN, 127, 20, now, elapsed, now, elapsed), "NaN coordinate rejected");
        check(!LocationSharePolicy.usableSample(91, 127, 20, now, elapsed, now, elapsed), "Out-of-range latitude rejected");
        check(!LocationSharePolicy.usableSample(37.5, -181, 20, now, elapsed, now, elapsed), "Out-of-range longitude rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, 20, now - 90_001, elapsed, now, elapsed), "Old wall-clock sample rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, 20, now, elapsed - 90_001, now, elapsed), "Old monotonic sample rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, 20, now + 10_001, elapsed, now, elapsed), "Future wall-clock sample rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, 20, now, elapsed + 1, now, elapsed), "Future monotonic sample rejected");
        check(!LocationSharePolicy.usableSample(37.5, 127, 20, 0, elapsed, now, elapsed), "Missing timestamp is never replaced by now");
        check(LocationSharePolicy.INTERVAL_MS == 600_000L, "Collection target is ten minutes");
        System.out.println(assertions + " native sharing policy assertions passed");
    }
}
