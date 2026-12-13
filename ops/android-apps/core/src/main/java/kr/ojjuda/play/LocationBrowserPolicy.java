package kr.ojjuda.play;

/** No device-wide preference or cross-app state. */
public final class LocationBrowserPolicy {
    public static final String SAMSUNG = "com.sec.android.app.sbrowser";
    public static final String CHROME = "com.android.chrome";
    private LocationBrowserPolicy() {}

    public static boolean usesGpsWrapper(String app) {
        return "kr.ojjuda.agit".equals(app) || "kr.ojjuda.star".equals(app);
    }

    public static boolean preferChrome(String app, String current, boolean available) {
        return usesGpsWrapper(app) && SAMSUNG.equals(current) && available;
    }
}
