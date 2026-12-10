package kr.ojjuda.shell;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import kr.framenote.camera.R;
import kr.ojjuda.icons.CalendarConfig;

/** Focus uses the packaged Korean calendar. There is no remote icon data or network cache. */
final class CalendarStore {
    private static CalendarConfig bundled;

    private CalendarStore() {}

    static synchronized CalendarConfig load(Context context) {
        if (bundled != null) return bundled;
        try (InputStream in = context.getResources().openRawResource(R.raw.seasonal_icon_calendar)) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] block = new byte[4096];
            int n;
            while ((n = in.read(block)) != -1) {
                if (bytes.size() + n > CalendarConfig.MAX_BYTES) {
                    throw new IllegalStateException("Icon calendar too large");
                }
                bytes.write(block, 0, n);
            }
            bundled = CalendarConfig.parse(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            return bundled;
        } catch (Exception error) {
            throw new IllegalStateException("Invalid packaged icon calendar", error);
        }
    }

    // Shared jobs call this hook even when the local date already selected the right icon.
    static boolean refreshIfDue(Context context) { return false; }
}
