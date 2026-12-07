package kr.framenote.camera;

import android.content.res.AssetManager;
import android.util.Base64;
import android.util.Log;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Bundled recipes hold scene vectors, framing coordinates and tone statistics. */
final class DefaultLooks {
    private static List<ReferenceAlbum.Entry> cached;

    static synchronized List<ReferenceAlbum.Entry> load(AssetManager assets) {
        if (cached != null) return cached;
        List<ReferenceAlbum.Entry> entries = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                assets.open("default_looks.tsv"), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                String[] fields = line.split("\t", -1);
                if (fields.length != 5) throw new IOException("Invalid recipe");
                int people = Integer.parseInt(fields[0]);
                ReferenceLook look = ReferenceLook.parse(fields[3]);
                byte[] scene = Base64.decode(fields[4], Base64.NO_WRAP);
                if (people < 0 || people > 2 || look == null || look.outline == null ||
                        scene.length != ReferenceAlbum.DIMENSIONS) throw new IOException("Invalid scene");
                entries.add(new ReferenceAlbum.Entry(-2L - entries.size(), look, scene, people,
                        fields[1].equals("1"), fields[2]));
            }
            cached = Collections.unmodifiableList(entries);
        } catch (IOException | IllegalArgumentException ex) {
            Log.w("OjjudaFocus", "Default looks unavailable", ex);
            cached = Collections.emptyList();
        }
        return cached;
    }
}
