package kr.ojjuda.play;

import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.util.ArrayList;
import java.util.List;

/** The same Play product entry policy applies to every Agit launch. */
public final class AgitPlayLaunchUrl {
    public static final String DEFAULT_URL = "https://ojjuda.kr/world.html?tab=hub&play_store=1";

    private AgitPlayLaunchUrl() { }

    public static String normalize(String incoming) {
        if (incoming == null) return DEFAULT_URL;
        try {
            URI uri = new URI(incoming);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getRawUserInfo() != null
                    || !("ojjuda.kr".equalsIgnoreCase(host) || "ojjuda.com".equalsIgnoreCase(host))
                    || (uri.getPort() != -1 && uri.getPort() != 443)) return DEFAULT_URL;
            String path = uri.getPath();
            if (path == null || path.indexOf('\\') >= 0) return DEFAULT_URL;
            for (String segment : path.split("/")) {
                if (".".equals(segment) || "..".equals(segment)) return DEFAULT_URL;
            }
            boolean legacyEntry = "/agit".equals(path) || path.startsWith("/agit/");
            boolean groupEntry = "/groups".equals(path) || path.startsWith("/groups/");
            if (!legacyEntry && !groupEntry && !"/world.html".equals(path)) return DEFAULT_URL;

            List<String> query = new ArrayList<>();
            if (legacyEntry) query.add("tab=hub");
            String rawQuery = uri.getRawQuery();
            if (rawQuery != null && !rawQuery.isEmpty()) {
                for (String part : rawQuery.split("&")) {
                    if (part.isEmpty()) continue;
                    int equals = part.indexOf('=');
                    String key = URLDecoder.decode(equals < 0 ? part : part.substring(0, equals), "UTF-8");
                    if ("game".equals(key)) return DEFAULT_URL;
                    if ("play_store".equals(key)
                            || (legacyEntry && ("tab".equals(key) || "place".equals(key)))) continue;
                    query.add(part);
                }
            }
            query.add("play_store=1");
            StringBuilder result = new StringBuilder("https://ojjuda.kr");
            result.append(groupEntry ? uri.getRawPath() : "/world.html");
            for (int i = 0; i < query.size(); i++) result.append(i == 0 ? '?' : '&').append(query.get(i));
            if (groupEntry && uri.getRawFragment() != null) result.append('#').append(uri.getRawFragment());
            return result.toString();
        } catch (URISyntaxException | IllegalArgumentException | UnsupportedEncodingException invalidUrl) {
            return DEFAULT_URL;
        }
    }
}
