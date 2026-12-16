package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Read-only phone calendar windows (Samsung, Google and local calendars the phone has synced).
 * Only the day, time and title are returned: no descriptions, places, guests or notes. */
public final class CalendarReader {
    private static final int MAX_EVENTS = 300;

    public static String read(Context c, String args) {
        try {
            if (!args.matches("cal\\|\\d{4}-\\d{2}-\\d{2}\\|\\d{1,3}")) return null;
            String[] fields = args.split("\\|");
            LocalDate from = LocalDate.parse(fields[1]);
            int days = Integer.parseInt(fields[2]);
            LocalDate today = LocalDate.now(ClockMath.KOREA);
            if (days < 1 || days > 180 || from.getYear() < 1900 || from.isAfter(today.plusYears(2))) return null;
            JSONObject out = new JSONObject().put("kind", "lifetime.calendar.1").put("at", System.currentTimeMillis())
                    .put("from", fields[1]).put("events", new JSONArray()).put("more", false);
            if (c.checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED)
                return out.put("granted", false).toString();
            long begin = from.atStartOfDay(ClockMath.KOREA).toInstant().toEpochMilli();
            LocalDate last = from.plusDays(days - 1);
            long end = last.plusDays(1).atStartOfDay(ClockMath.KOREA).toInstant().toEpochMilli();
            Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
            ContentUris.appendId(builder, begin);
            ContentUris.appendId(builder, end);
            String[] columns = {
                    CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
                    CalendarContract.Instances.TITLE, CalendarContract.Instances.ALL_DAY,
                    CalendarContract.Instances.CALENDAR_DISPLAY_NAME};
            JSONArray events = new JSONArray();
            try (Cursor r = c.getContentResolver().query(builder.build(), columns, null, null,
                    CalendarContract.Instances.BEGIN + " ASC")) {
                if (r != null) while (r.moveToNext()) {
                    if (events.length() >= MAX_EVENTS) { out.put("more", true); break; }
                    long start = r.getLong(0), finish = r.getLong(1);
                    boolean allDay = r.getInt(3) != 0;
                    LocalDateTime at = LocalDateTime.ofInstant(Instant.ofEpochMilli(start), ClockMath.KOREA);
                    String day = at.toLocalDate().toString();
                    if (day.compareTo(fields[1]) < 0 || day.compareTo(last.toString()) > 0) continue;
                    JSONObject event = new JSONObject().put("d", day).put("t", clip(r.getString(2), 60))
                            .put("cal", clip(r.getString(4), 24)).put("all", allDay);
                    if (allDay) {
                        event.put("tm", "").put("end", "");
                    } else {
                        event.put("tm", clock(at));
                        LocalDateTime to = LocalDateTime.ofInstant(Instant.ofEpochMilli(finish), ClockMath.KOREA);
                        event.put("end", to.toLocalDate().equals(at.toLocalDate()) ? clock(to) : "");
                    }
                    events.put(event);
                }
            }
            return out.put("granted", true).put("events", events).toString();
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String clock(LocalDateTime at) {
        return String.format(Locale.KOREA, "%02d:%02d", at.getHour(), at.getMinute());
    }

    private static String clip(String value, int max) {
        String clean = value == null ? "" : value.replaceAll("\\s+", " ").trim();
        return clean.length() > max ? clean.substring(0, max) : clean;
    }
}
