package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;

/** Fits spatial reference matches to the existing camera scene embedding; uncertain scenes abstain. */
final class LandscapeMatcher {
    static final int CLASSES = 72, EXAMPLES = 4, EMBEDDING = 512, MAGIC = 0x434d5032;
    private static final float MAX_SPATIAL_DISTANCE = .132f;
    private final float[][][] examples, mirroredExamples;
    private final float[][] semantics;
    private boolean flip;

    private LandscapeMatcher(float[][][] examples, float[][] semantics) {
        this.examples = examples;
        this.semantics = semantics;
        mirroredExamples = examples == null ? null : new float[CLASSES][EXAMPLES][];
        if (examples != null) for (int i = 0; i < CLASSES; i++) for (int j = 0; j < EXAMPLES; j++)
            mirroredExamples[i][j] = LandscapeFeatures.mirrored(examples[i][j]);
    }

    static LandscapeMatcher load(AssetManager assets) {
        try (InputStream in = assets.open("landscape_compositions.bin")) {
            return read(in);
        } catch (IOException error) {
            android.util.Log.w("OjjudaFocus", "Composition references unavailable", error);
            return new LandscapeMatcher(null, null);
        }
    }

    static LandscapeMatcher read(InputStream source) throws IOException {
        DataInputStream in = new DataInputStream(new BufferedInputStream(source));
        if (in.readInt() != MAGIC || in.readInt() != CLASSES || in.readInt() != EXAMPLES
                || in.readInt() != LandscapeFeatures.SIZE || in.readInt() != EMBEDDING)
            throw new IOException("Unsupported composition model");
        float[][][] data = new float[CLASSES][EXAMPLES][LandscapeFeatures.SIZE];
        for (float[][] group : data) for (float[] row : group) readRow(in, row, 2.001f);
        float[][] semantic = new float[CLASSES][EMBEDDING];
        for (float[] row : semantic) readRow(in, row, 1.001f);
        if (in.read() != -1) throw new IOException("Invalid composition model size");
        return new LandscapeMatcher(data, semantic);
    }

    private static void readRow(DataInputStream in, float[] row, float limit) throws IOException {
        for (int i = 0; i < row.length; i++) {
            row[i] = in.readFloat();
            if (!Float.isFinite(row[i]) || Math.abs(row[i]) > limit) throw new IOException("Invalid composition feature");
        }
    }

    boolean mirrored() { return flip; }

    int choose(Bitmap frame) {
        if (frame == null) { flip = false; return -1; }
        return choose(PreviewPyramid.meter(frame), 64, 64);
    }

    int choose(int[] rgb, int width, int height) {
        return choose(rgb, width, height, null, false, false);
    }

    int choose(int[] rgb, int width, int height, float[] embedding) {
        return choose(rgb, width, height, embedding, false, false);
    }

    int choose(int[] rgb, int width, int height, float[] embedding, boolean person) {
        return choose(rgb, width, height, embedding, person, false);
    }

    int choose(int[] rgb, int width, int height, float[] embedding, boolean person, boolean food) {
        return prepare(rgb, width, height, embedding).choose(person, food);
    }

    int strongMatch(int[] rgb, int width, int height, float[] embedding) {
        return prepare(rgb, width, height, embedding).strongMatch();
    }

    Frame prepare(int[] rgb, int width, int height, float[] embedding) {
        return new Frame(rgb, width, height, embedding);
    }

    /** A single preview frame can need both the subject-aware search and a recovery search. */
    final class Frame {
        private final float[] descriptor;
        private final float[] embedding;
        private final float norm;
        private final float[] similarities = new float[CLASSES], distances = new float[CLASSES], scores = new float[CLASSES];
        private final boolean[] reversed = new boolean[CLASSES];

        private Frame(int[] rgb, int width, int height, float[] embedding) {
            descriptor = examples == null ? null : LandscapeFeatures.describe(rgb, width, height);
            this.embedding = embedding;
            norm = vectorNorm(embedding);
            Arrays.fill(similarities, Float.NaN);
            Arrays.fill(distances, Float.NaN);
        }

        private float similarity(int i) {
            if (Float.isNaN(similarities[i])) {
                float dot = 0;
                for (int k = 0; k < EMBEDDING; k++) dot += embedding[k] * semantics[i][k];
                similarities[i] = Math.min(1, dot / norm);
            }
            return similarities[i];
        }

        private float distance(int i) {
            if (Float.isNaN(distances[i])) {
                float closest = Float.POSITIVE_INFINITY;
                for (int j = 0; j < EXAMPLES; j++) {
                    float direct = LandscapeFeatures.distanceBelow(descriptor, examples[i][j], closest);
                    if (direct < closest) { closest = direct; reversed[i] = false; }
                    float mirror = LandscapeFeatures.distanceBelow(descriptor, mirroredExamples[i][j], closest);
                    if (mirror < closest) { closest = mirror; reversed[i] = true; }
                }
                distances[i] = closest;
            }
            return distances[i];
        }

        int choose(boolean person, boolean food) { return match(person, food, false); }

        /** A recovery winner needs strong semantic agreement. Lower-scoring neighbours still compete. */
        int strongMatch() {
            flip = false;
            if (descriptor != null && norm > 0) {
                for (int i = 0; i < CLASSES; i++)
                    if (similarity(i) >= .88f) return match(false, false, true);
            }
            return -1;
        }

        private int match(boolean person, boolean food, boolean recovery) {
            flip = false;
            if (descriptor == null) return -1;
            Arrays.fill(scores, Float.POSITIVE_INFINITY);
            int best = -1;
            for (int i = 0; i < CLASSES; i++) {
                if (!recovery && !eligible(i, person, food)) continue;
                float similarity = norm > 0 ? similarity(i) : 0;
                // The normal search already disqualifies this class regardless of spatial distance.
                if (!recovery && norm > 0 && similarity < .47f) continue;
                float distance = distance(i), score = distance;
                if (norm > 0) {
                    float allowance = MAX_SPATIAL_DISTANCE + Math.max(0, Math.min(.17f, (similarity - .55f) * .45f));
                    if (!recovery && distance > allowance) continue;
                    score = .80f * distance + .32f * (1 - similarity);
                } else if (distance > MAX_SPATIAL_DISTANCE) {
                    continue;
                }
                scores[i] = score;
                if (best < 0 || score < scores[best]) best = i;
            }
            if (best < 0 || recovery && (distances[best] > .075f || similarities[best] < .88f)) return -1;
            float margin = recovery ? .030f : .012f;
            // Two sheets can illustrate the same composition. Compete against genuinely different guidance.
            for (int i = 0; i < CLASSES; i++) {
                if (i != best && family(i) != family(best) && scores[i] - scores[best] < margin) return -1;
            }
            flip = reversed[best];
            return best;
        }
    }

    private static float vectorNorm(float[] vector) {
        if (vector == null || vector.length != EMBEDDING) return 0;
        float sum = 0;
        for (float v : vector) sum += v * v;
        return Float.isFinite(sum) && sum > .000001f ? (float)Math.sqrt(sum) : 0;
    }

    private static boolean eligible(int i, boolean person, boolean food) {
        if (food) return i == 69; // table arrangement
        if (i >= 36 && i < 56) return person;
        if (i < 16) return !person;
        if (!person) return i != 58 && i != 62 && i != 67; // walking space, foreground portrait, silhouette
        // Architectural guides can contain people. Travel scenes with small people can be read either way.
        return i < 36 || i == 56 || i == 57 || i == 58 || i == 59 || i == 62 || i == 64
                || i == 65 || i == 67 || i == 68 || i == 70 || i == 71;
    }

    private static int family(int i) {
        switch (i) {
            case 60: return 0;                         // low/thirds horizon
            case 30: case 66: return 1;               // reflection symmetry
            case 25: return 2;                        // S curves
            case 29: case 33: case 56: return 3;      // leading lines to a vanishing point
            case 24: return 7;                        // triangular peak
            case 22: case 27: case 64: return 8;      // diagonal
            case 16: case 61: return 9;               // curved coast
            case 34: return 11;                       // negative space with small subject
            case 63: return 13;                       // overlapping ridges
            case 49: return 3;                       // portrait vanishing point (subject-context gated)
            case 45: return 44;                       // ascending/descending portrait diagonal
            case 57: case 68: return 20;              // frame around the landscape
            case 67: return 43;                       // portrait silhouette
            case 58: return 40;                       // space before moving/looking subject
            case 62: return 51;                       // foreground in front of a portrait
            default: return i;
        }
    }
}
