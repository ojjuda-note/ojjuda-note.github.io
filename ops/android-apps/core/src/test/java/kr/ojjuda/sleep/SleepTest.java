package kr.ojjuda.sleep;

import org.junit.Test;
import static org.junit.Assert.*;
import java.nio.file.*;
import java.util.*;

public class SleepTest {
    @Test public void fadeAndDeadline() {
        Session session = new Session();
        assertEquals(Session.State.IDLE, session.state());
        session.start(99);
        for (int t=0; t<5400; t++) {
            assertFalse(session.tick(99+t*1000L));
            assertEquals(t<=3600 ? Session.State.PLAYING : Session.State.FADING, session.state());
            assertEquals(t<=3600 ? 1 : Math.pow(10, (3600-t)/600.0), session.level(), 1e-7);
            if (t>3600) assertTrue(Fade.fade(t)<Fade.fade(t-1));
        }
        assertFalse(session.tick(5400098));
        assertTrue(session.tick(5400099));
        assertEquals(Session.State.ENDED, session.state());
        assertEquals(0, session.level(), 0);
        assertFalse(session.tick(6000000));
    }

    @Test public void naturalColorWarmTimeline() {
        assertEquals(0, Fade.warmth(0), 0);
        assertEquals(0, Fade.warmth(1800), 0);
        assertEquals(0.5, Fade.warmth(2700), 1e-9);
        assertEquals(1, Fade.warmth(3600), 0);
        assertEquals(1, Fade.warmth(5400), 0);
        for (int t=1801; t<3600; t++) assertTrue(Fade.warmth(t)>Fade.warmth(t-1));
        assertEquals(0.95f, Fade.START_BRIGHTNESS, 1e-6);
        assertEquals(0.16f, Fade.MAX_WARM_ALPHA, 1e-6);
        assertEquals(1, Fade.fade(3600), 0);
        assertEquals(0, Fade.fade(5400), 0);
        Session session = new Session();
        session.start(1000);
        assertEquals(0, session.elapsed(1000), 0);
        assertEquals(2700, session.elapsed(1000+2700000), 0);
    }

    @Test public void bundledCatalog() throws Exception {
        byte[] bytes=Files.readAllBytes(Paths.get("../app/src/sleep/assets/catalog.json"));
        List<Theme> themes=Theme.parse(new String(bytes,"UTF-8"));
        assertTrue(themes.size()>=100);
        Set<String> categories=new HashSet<>();
        for (Theme theme:themes) {
            categories.add(theme.category);
            if (theme.pending) assertTrue(theme.canProbe());
            assertEquals(theme.category.endsWith("낭독"),theme.narration);
        }
        assertEquals(9,categories.size());
    }

    @Test public void requiresBothVerifiedFilesAtExactHttpsPaths() throws Exception {
        String base="https://ojjuda.kr/sleep/media/rain/";
        org.json.JSONObject item = new org.json.JSONObject()
                .put("id","rain").put("category","비").put("title","창문 빗소리")
                .put("kind","loop").put("status","pending");
        assertFalse(Theme.parse("["+item+"]").get(0).playable(true,true));
        org.json.JSONObject media=new org.json.JSONObject().put("audio",base+"audio.m4a");
        item.put("media",media);
        assertFalse(Theme.parse("["+item+"]").get(0).canProbe());
        media.put("video",base+"video.mp4");
        Theme rain=Theme.parse("["+item+"]").get(0);
        assertTrue(rain.playable(true,true));
        assertFalse(rain.playable(true,false));
        assertFalse(rain.playable(false,true));
        for (String url : new String[]{base+"other.mp4",base.replace("https","http")+"video.mp4",
                base.replace("/rain/","/sea/")+"video.mp4"}) {
            media.put("video",url);
            assertFalse(Theme.parse("["+item+"]").get(0).playable(true,true));
        }
        media.put("video",base+"video.mp4?v=4k");
        Theme fourK=Theme.parse("["+item+"]").get(0);
        assertTrue(fourK.playable(true,true));
        media.put("video",base+"video.mp4?v=4k2");
        Theme fourK2=Theme.parse("["+item+"]").get(0);
        assertTrue(fourK2.playable(true,true));
        media.put("video",base+"video.mp4?v=2k");
        assertFalse(Theme.parse("["+item+"]").get(0).playable(true,true));
        media.put("video",base+"video.mp4");
        item.put("status","planned");
        assertFalse(Theme.parse("["+item+"]").get(0).canProbe());
    }
}
