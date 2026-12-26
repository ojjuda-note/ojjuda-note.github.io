package kr.ojjuda.icons;

import org.json.JSONObject;
import org.junit.Test;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.Instant;
import java.time.LocalDate;
import static org.junit.Assert.*;

public class CalendarConfigTest {
    static String fixture() throws Exception {
        return new String(Files.readAllBytes(Paths.get(System.getProperty("calendar.fixture"))), StandardCharsets.UTF_8);
    }
    @Test public void holidaysBeginSevenDaysBeforeAndRecoverAfterEnd() throws Exception {
        CalendarConfig calendar = CalendarConfig.parse(fixture());
        assertEquals("dongji", calendar.select(LocalDate.parse("2026-12-17")));
        assertEquals("christmas", calendar.select(LocalDate.parse("2026-12-18")));
        assertEquals("christmas", calendar.select(LocalDate.parse("2026-12-25")));
        assertEquals("newyear", calendar.select(LocalDate.parse("2026-12-26")));
        assertEquals("newyear", calendar.select(LocalDate.parse("2027-01-01")));
        assertEquals("m01", calendar.select(LocalDate.parse("2027-01-02")));
        JSONObject root = new JSONObject(fixture());
        for (String key : new String[]{"annualEvents", "datedEvents"}) {
            for (int i = 0; i < root.getJSONArray(key).length(); i++) {
                JSONObject event = root.getJSONArray(key).getJSONObject(i);
                JSONObject alone = new JSONObject(fixture());
                alone.put("annualEvents", new org.json.JSONArray());
                alone.put("datedEvents", new org.json.JSONArray());
                alone.getJSONArray(key).put(event);
                CalendarConfig single = CalendarConfig.parse(alone.toString());
                String theme = event.getString("theme");
                int extra = theme.equals("seollal") || theme.equals("chuseok") ? 1 : 0;
                for (int year : new int[]{2026, 2028}) {
                    String value = event.getString("eventDate");
                    LocalDate day = LocalDate.parse(value.length() == 5 ? year + "-" + value : value);
                    assertNotEquals(theme, single.selectLauncher(day.minusDays(8)));
                    for (int d = -7; d <= extra; d++)
                        assertEquals(theme, single.selectLauncher(day.plusDays(d)));
                    assertNotEquals(theme, single.selectLauncher(day.plusDays(extra + 1)));
                    if (value.length() > 5) {
                        assertEquals(day.minusDays(7).toString(), event.getString("start"));
                        assertEquals(day.plusDays(extra).toString(), event.getString("end"));
                        assertEquals(theme, calendar.selectLauncher(day));
                    }
                }
            }
        }
    }
    @Test public void launcherHasTwelveMonthsAndResolvesOverlap() throws Exception {
        CalendarConfig calendar = CalendarConfig.parse(fixture());
        for (int m = 1; m <= 12; m++)
            assertEquals("m" + (m < 10 ? "0" : "") + m, calendar.selectLauncher(LocalDate.of(2036, m, 17)));
        assertEquals("m11", calendar.selectLauncher(Instant.parse("2026-11-30T14:59:59Z").toEpochMilli()));
        assertEquals("m12", calendar.selectLauncher(Instant.parse("2026-11-30T15:00:00Z").toEpochMilli()));
        assertEquals("m02", calendar.selectLauncher(LocalDate.parse("2028-02-22")));
        assertEquals("samil", calendar.selectLauncher(LocalDate.parse("2028-02-23")));
        assertEquals("children", calendar.selectLauncher(LocalDate.parse("2030-05-02")));
        assertEquals("chuseok", calendar.selectLauncher(LocalDate.parse("2028-10-03")));
        assertEquals("dongji", calendar.selectLauncher(LocalDate.parse("2026-12-22")));
        assertEquals("christmas", calendar.selectLauncher(LocalDate.parse("2026-12-23")));
        assertEquals("newyear", calendar.selectLauncher(LocalDate.parse("2026-12-26")));
        assertEquals("newyear", calendar.selectLauncher(LocalDate.parse("2027-01-01")));
    }
    @Test public void kstMidnightIsNotUtcMidnight() throws Exception {
        CalendarConfig calendar = CalendarConfig.parse(fixture());
        assertEquals("dongji", calendar.select(Instant.parse("2026-12-17T14:59:59Z").toEpochMilli()));
        assertEquals("christmas", calendar.select(Instant.parse("2026-12-17T15:00:00Z").toEpochMilli()));
        assertEquals("samil", calendar.select(Instant.parse("2027-02-28T15:00:00Z").toEpochMilli()));
    }
    @Test public void observedHolidayBeatsHigherPriorityUpcomingEvent() throws Exception {
        JSONObject root = new JSONObject(fixture());
        root.getJSONArray("datedEvents").put(new JSONObject("{\"id\":\"custom-a\",\"theme\":\"m06\",\"priority\":900,\"start\":\"2026-12-20\",\"end\":\"2026-12-30\",\"eventDate\":\"2026-12-30\"}"));
        assertEquals("christmas", CalendarConfig.parse(root.toString()).select(LocalDate.parse("2026-12-25")));
        assertEquals("m06", CalendarConfig.parse(root.toString()).select(LocalDate.parse("2026-12-26")));
    }
    @Test public void malformedEventsCannotIntroduceNewResources() throws Exception {
        JSONObject root = new JSONObject(fixture());
        root.getJSONArray("datedEvents").put(new JSONObject("{\"id\":\"remote\",\"theme\":\"https://bad.example/code\",\"priority\":1000,\"start\":\"2026-07-01\",\"end\":\"2026-07-31\",\"eventDate\":\"2026-07-14\"}"));
        root.getJSONArray("datedEvents").put(new JSONObject("{\"id\":\"invalid-date\",\"theme\":\"m01\",\"priority\":1000,\"start\":\"2026-02-30\",\"end\":\"2026-07-31\",\"eventDate\":\"2026-07-14\"}"));
        assertEquals("m07", CalendarConfig.parse(root.toString()).select(LocalDate.parse("2026-07-14")));
    }
    @Test public void corruptConfigIsRejectedForCallerToUseBundledCalendar() throws Exception {
        JSONObject root = new JSONObject(fixture());
        root.put("timezone", "UTC");
        try { CalendarConfig.parse(root.toString()); fail("UTC config accepted"); }
        catch (org.json.JSONException expected) { }
    }
    @Test public void duplicateEventIdsKeepFirstValidEntry() throws Exception {
        JSONObject root = new JSONObject(fixture());
        String prefix = "{\"id\":\"custom.one\",\"priority\":300,\"start\":\"2026-07-01\",\"end\":\"2026-07-08\",\"eventDate\":\"2026-07-08\",\"theme\":";
        root.getJSONArray("datedEvents").put(new JSONObject(prefix + "\"m01\"}"));
        root.getJSONArray("datedEvents").put(new JSONObject(prefix + "\"m09\"}"));
        assertEquals("m01", CalendarConfig.parse(root.toString()).select(LocalDate.parse("2026-07-08")));
    }
}
