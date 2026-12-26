package kr.ojjuda.icons;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Resource IDs are compiled into the application; remote data cannot add one. */
public final class Theme {
    // Preserve old component names. Only the local build can add a launcher alias.
    public static final String DEFAULT = "m01";
    public static final String[] ALL = {
        "m01", "m02", "m03", "m04", "m05", "m06", "m07", "m08", "m09", "m10", "m11", "m12",
        "newyear", "seollal", "samil", "children", "buddha", "memorial",
        "liberation", "chuseok", "foundation", "hangeul", "dongji", "christmas",
        // Keep these installed aliases addressable while switching to canonical IDs.
        "winter", "spring", "summer", "autumn"
    };
    static final Set<String> CALENDAR = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList(Arrays.copyOf(ALL, 24))));
    public static final Set<String> ALLOWED = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(ALL)));
    private Theme() {}
    public static boolean isAllowed(String id) { return ALLOWED.contains(id); }
}
