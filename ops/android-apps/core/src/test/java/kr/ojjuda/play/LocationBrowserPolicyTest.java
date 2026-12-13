package kr.ojjuda.play;

import org.junit.Test;
import static org.junit.Assert.*;
import static kr.ojjuda.play.LocationBrowserPolicy.*;

public class LocationBrowserPolicyTest {
    @Test public void affectedAppsOnly() {
        for (String id : new String[]{"kr.ojjuda.agit", "kr.ojjuda.star"}) {
            assertTrue(preferChrome(id, SAMSUNG, true));
            assertFalse(preferChrome(id, SAMSUNG, false));
            assertFalse(preferChrome(id, CHROME, true));
            assertFalse(preferChrome(id, "org.mozilla.firefox", true));
            assertFalse(preferChrome(id, null, true));
        }
    }
    @Test public void preserveOtherProviders() {
        for (String id : new String[]{"kr.ojjuda.park","kr.ojjuda.pajang","kr.ojjuda.lifetime",
                "kr.ojjuda.admin","kr.framenote.camera.studio","kr.ojjuda.agit.extra",null})
            assertFalse(preferChrome(id, SAMSUNG, true));
    }
}
