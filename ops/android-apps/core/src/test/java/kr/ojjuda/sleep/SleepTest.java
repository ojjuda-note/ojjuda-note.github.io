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

    @Test public void bundledCatalog() throws Exception {
        byte[] bytes=Files.readAllBytes(Paths.get("../app/src/sleep/assets/catalog.json"));
        List<Theme> themes=Theme.parse(new String(bytes,"UTF-8"));
        assertTrue(themes.size()>=100);
        Set<String> categories=new HashSet<>();
        for (Theme theme:themes) {
            categories.add(theme.category);
            assertTrue(theme.cutoff<=6000);
            assertEquals(theme.category.endsWith("낭독"),theme.narration);
        }
        assertEquals(9,categories.size());
    }
}
