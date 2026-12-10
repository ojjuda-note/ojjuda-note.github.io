package kr.framenote.camera;

import android.content.res.AssetManager;
import android.util.Log;
import java.io.DataInputStream;
import java.io.IOException;

/** Uses the existing scene embedding plus changes in bright points against a dark background. */
final class FireworkScene {
    private static final int FEATURES = 512;
    private static final int COLS = 64;
    private static final int ROWS = 48;
    private static final int COUNT = COLS * ROWS;
    private final int[] previous = new int[COUNT];
    private float[] weights;
    private long lastFrame = -1, lastEmbedding = -1, lastChange = -1;
    private int previousWidth, previousHeight, changes;
    private boolean matched;

    void load(AssetManager assets) {
        try (DataInputStream in = new DataInputStream(assets.open("firework_scene.bin"))) {
            float[] model = new float[FEATURES + 1];
            for (int i = 0; i < model.length; i++) {
                model[i] = Float.intBitsToFloat(Integer.reverseBytes(in.readInt()));
                if (!Float.isFinite(model[i])) throw new IOException("Invalid scene coefficient");
            }
            if (in.read() != -1) throw new IOException("Invalid scene model length");
            weights = model;
        } catch (IOException unavailable) {
            weights = null;
            Log.w("OjjudaFocus", "Firework scene model unavailable", unavailable);
        }
    }

    private boolean matches(float[] embedding) {
        if (weights == null || embedding == null || embedding.length != FEATURES) return false;
        float dot = 0, norm = 0;
        for (int i = 0; i < FEATURES; i++) {
            float value = embedding[i];
            dot += weights[i] * value;
            norm += value * value;
        }
        return norm > 0 && dot / Math.sqrt(norm) + weights[FEATURES] >= .55;
    }

    boolean update(int[] pixels, int width, int height, long now, float[] embedding, long embeddingAt) {
        if (weights == null || embedding == null || embeddingAt < 0 || embeddingAt > now
                || now - embeddingAt > 4300 || width < 16 || height < 16 || pixels == null
                || pixels.length < (long) width * height) {
            reset();
            return false;
        }
        if (now < lastFrame || now - lastFrame > 1700 || width != previousWidth || height != previousHeight)
            reset();
        if (embeddingAt != lastEmbedding) {
            matched = matches(embedding);
            lastEmbedding = embeddingAt;
        }
        if (!matched) {
            changes = 0;
            lastFrame = lastChange = -1;
            return false;
        }
        if (now == lastFrame) return changes >= 2 && now - lastChange <= 1150;

        int dark = 0, bright = 0, active = 0, stable = 0;
        for (int y = 0, i = 0; y < ROWS; y++) {
            int row = ((2 * y + 1) * height / (2 * ROWS)) * width;
            for (int x = 0; x < COLS; x++, i++) {
                int rgb = pixels[row + (2 * x + 1) * width / (2 * COLS)];
                int red = (rgb >>> 16) & 255, green = (rgb >>> 8) & 255, blue = rgb & 255;
                int light = (Math.max(red, Math.max(green, blue)) + (red + 2 * green + blue) / 4) / 2;
                int prior = previous[i];
                int delta = Math.abs(light - prior);
                if (light < 95) dark++;
                if (light > 103) bright++;
                if (delta < 20) stable++;
                if (Math.max(light, prior) > 100 && delta >= 23) active++;
                previous[i] = light;
            }
        }
        boolean night = dark >= COUNT * .36 && bright >= 4 && bright <= COUNT * .54;
        // A blank screen, a camera pan or a global exposure jump cannot vote as a burst.
        if (!night || lastFrame >= 0 && stable < COUNT * .77) {
            changes = 0;
            lastChange = -1;
        } else if (lastFrame >= 0 && active >= 4) {
            changes = lastChange >= 0 && now - lastChange <= 1150 ? Math.min(2, changes + 1) : 1;
            lastChange = now;
        } else if (lastChange >= 0 && now - lastChange > 1150) {
            changes = 0;
        }
        previousWidth = width;
        previousHeight = height;
        lastFrame = now;
        return changes >= 2;
    }

    void reset() {
        changes = 0;
        matched = false;
        lastFrame = lastEmbedding = lastChange = -1;
    }
}
