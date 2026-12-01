package kr.ojjuda.play;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class AgitPlayLaunchUrlTest {
    @Test public void defaultAndRepeatedLaunchesKeepPlayMode() {
        assertEquals(AgitPlayLaunchUrl.DEFAULT_URL, AgitPlayLaunchUrl.normalize(null));
        String current = AgitPlayLaunchUrl.DEFAULT_URL;
        for (int i = 0; i < 5; i++) {
            current = AgitPlayLaunchUrl.normalize(current);
            assertEquals(AgitPlayLaunchUrl.DEFAULT_URL, current);
        }
    }

    @Test public void legacyAgitLinksOpenTheCanonicalPlayHome() {
        for (String host : new String[] {"ojjuda.kr", "ojjuda.com"}) {
            for (String path : new String[] {"/agit", "/agit/", "/agit/index.html"}) {
                assertEquals(AgitPlayLaunchUrl.DEFAULT_URL,
                        AgitPlayLaunchUrl.normalize("https://" + host + path));
            }
        }
    }

    @Test public void legacyReferralSurvivesBothAbhUrlHooks() {
        String expected = "https://ojjuda.kr/world.html?tab=hub&ref=invite-123&play_store=1";
        String actual = AgitPlayLaunchUrl.normalize(
                "https://ojjuda.com/agit/?ref=invite-123&tab=games&place=park&play_store=0#game");
        assertEquals(expected, actual);
        assertEquals(expected, AgitPlayLaunchUrl.normalize(actual));
    }

    @Test public void groupLinksKeepTheirDestinationQueryAndAnchor() {
        for (String host : new String[] {"ojjuda.kr", "ojjuda.com"}) {
            String actual = AgitPlayLaunchUrl.normalize(
                    "https://" + host + "/groups/example/?invite=a%2Bb&tag=one&tag=two#post-7");
            assertEquals("https://ojjuda.kr/groups/example/?invite=a%2Bb&tag=one&tag=two&play_store=1#post-7", actual);
            assertEquals(actual, AgitPlayLaunchUrl.normalize(actual));
        }
    }

    @Test public void incomingParametersCannotTurnOffOrDuplicatePlayMode() {
        assertEquals("https://ojjuda.kr/groups/?id=7&play_store=1", AgitPlayLaunchUrl.normalize(
                "https://ojjuda.kr/groups/?play_store=0&id=7&play_store=1&%70lay_store=0"));
        assertEquals("https://ojjuda.kr/world.html?tab=hub&ref=7&play_store=1", AgitPlayLaunchUrl.normalize(
                "https://ojjuda.kr/world.html?tab=hub&play_store=0&ref=7"));
    }

    @Test public void explicitGameAndOtherServiceIntentsReturnToPlayHome() {
        for (String path : new String[] {"/games", "/games/matgo/index.html", "/arcade/",
                "/features/arcade/", "/park/", "/features/pajang/", "/groups/?game=matgo"}) {
            assertEquals(AgitPlayLaunchUrl.DEFAULT_URL,
                    AgitPlayLaunchUrl.normalize("https://ojjuda.kr" + path));
        }
    }

    @Test public void unsupportedOriginsAndMalformedUrlsUsePlayHome() {
        for (String url : new String[] {"", "not a uri", "http://ojjuda.kr/groups/",
                "https://example.com/groups/", "https://ojjuda.kr.evil.example/groups/",
                "https://user@ojjuda.kr/groups/", "https://ojjuda.kr:444/groups/",
                "file:///groups/", "https://ojjuda.kr/groups/?bad=%"}) {
            assertEquals(AgitPlayLaunchUrl.DEFAULT_URL, AgitPlayLaunchUrl.normalize(url));
        }
    }

    @Test public void traversalCannotReachAnExcludedPath() {
        for (String path : new String[] {"/groups/../games/matgo/", "/groups/%2e%2e/games/",
                "/groups/%2e%2e%2fgames/", "/groups/%5c..%5cgames/"}) {
            assertEquals(AgitPlayLaunchUrl.DEFAULT_URL,
                    AgitPlayLaunchUrl.normalize("https://ojjuda.kr" + path));
        }
    }
}
