package kr.ojjuda.icons;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Resource IDs are compiled into the application; remote data cannot add one. */
public final class Theme {
    // Preserve old component names. Only the local build can add a launcher alias.
    public static final String DEFAULT = "christmas";
    public static final String[] ALL = {
        "winter", "m02", "spring", "m04", "m05", "summer", "m07", "m08",
        "autumn", "m10", "m11", "christmas", "newyear", "seollal", "chuseok"
    };
    static final Set<String> CALENDAR = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "spring", "summer", "autumn", "winter", "newyear", "seollal", "chuseok", "christmas"
    )));
    public static final Set<String> ALLOWED = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(ALL)));
    private Theme() {}
    public static boolean isAllowed(String id) { return ALLOWED.contains(id); }
}
