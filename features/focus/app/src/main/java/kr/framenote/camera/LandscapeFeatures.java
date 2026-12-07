package kr.framenote.camera;

/** A coarse spatial descriptor shared by the on-device matcher and the offline reference fitter. */
final class LandscapeFeatures {
    static final int SIDE = 32, COLS = 4, ROWS = 4, CHANNELS = 10;
    static final int SIZE = COLS * ROWS * CHANNELS;

    private static float limit(float n, float cap) {
        return Math.max(-cap, Math.min(cap, n));
    }

    static float[] describe(int[] rgb, int width, int height) {
        if (rgb == null || width < SIDE || height < SIDE || (long) width * height > rgb.length) return null;
        float[] luma = new float[SIDE * SIDE], warm = new float[luma.length], green = new float[luma.length];
        float sum = 0, squared = 0;
        // Average four subpixels in each bin. This suppresses preview aliasing at tree and ridge edges.
        for (int y = 0; y < SIDE; y++) {
            int top = (int)((4L * y + 1) * height / (4 * SIDE)) * width;
            int bottom = (int)((4L * y + 3) * height / (4 * SIDE)) * width;
            for (int x = 0; x < SIDE; x++) {
                int left = (int)((4L * x + 1) * width / (4 * SIDE));
                int right = (int)((4L * x + 3) * width / (4 * SIDE));
                int a = rgb[top + left], b = rgb[top + right], c = rgb[bottom + left], d = rgb[bottom + right];
                // Packed two-channel sums fit in separate 16-bit words.
                int rb = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff);
                float red = (rb >>> 16) * .25f, blue = (rb & 1023) * .25f;
                float g = ((a >>> 8 & 255) + (b >>> 8 & 255) + (c >>> 8 & 255) + (d >>> 8 & 255)) * .25f;
                int p = y * SIDE + x;
                float light = .213f * red + .715f * g + .072f * blue;
                luma[p] = light;
                warm[p] = (red - blue) / (36 + .75f * light);
                green[p] = (g - (red + blue) * .5f) / (30 + .65f * light);
                sum += light;
                squared += light * light;
            }
        }
        float mean = sum / luma.length;
        float spread = (float)Math.sqrt(Math.max(0, squared / luma.length - mean * mean));
        if (spread < 7 || mean < 12 || mean > 246) return null;
        float scale = Math.max(18, spread);
        float[] out = new float[SIZE];
        for (int y = 0; y < SIDE; y++) {
            int up = Math.max(0, y - 1) * SIDE, down = Math.min(SIDE - 1, y + 1) * SIDE;
            for (int x = 0; x < SIDE; x++) {
                int p = y * SIDE + x;
                float dx = (luma[y * SIDE + Math.min(SIDE - 1, x + 1)] - luma[y * SIDE + Math.max(0, x - 1)]) / scale;
                float dy = (luma[down + x] - luma[up + x]) / scale;
                int k = ((y * ROWS / SIDE) * COLS + x * COLS / SIDE) * CHANNELS;
                out[k] += limit((luma[p] - mean) / scale, 2);
                out[k + 1] += limit(warm[p], 1.6f);
                out[k + 2] += limit(green[p], 1);
                out[k + 3] += Math.min(2, Math.abs(dx));
                out[k + 4] += Math.min(2, Math.abs(dy));
                // Signed diagonals preserve converging paths, peaks, river bends and cloud fans.
                out[k + 5] += limit((Math.abs(dx + dy) - Math.abs(dx - dy)) * .5f, 1);
                out[k + 6] += limit(dx, 1.5f);
                out[k + 7] += limit(dy, 1.5f);
                int reflected = (SIDE - 1 - y) * SIDE + x;
                out[k + 8] += Math.min(2, Math.abs(luma[p] - luma[reflected]) / scale);
                out[k + 9] += Math.min(2, Math.abs(warm[p] - warm[reflected]));
            }
        }
        float cellSize = SIDE * SIDE / (float)(COLS * ROWS);
        for (int i = 0; i < SIZE; i++) out[i] /= cellSize;
        return out;
    }

    private static final float[] WEIGHT = {.21f,.15f,.13f,.13f,.12f,.07f,.035f,.035f,.08f,.04f};

    static float[] mirrored(float[] sample) {
        float[] out = new float[SIZE];
        for (int y = 0; y < ROWS; y++) for (int x = 0; x < COLS; x++) {
            int source = (y * COLS + COLS - 1 - x) * CHANNELS;
            int dest = (y * COLS + x) * CHANNELS;
            System.arraycopy(sample, source, out, dest, CHANNELS);
            out[dest + 5] = -out[dest + 5];
            out[dest + 6] = -out[dest + 6];
        }
        return out;
    }

    static float distanceBelow(float[] scene, float[] sample, float best) {
        float sum = 0, limit = best * (COLS * ROWS);
        for (int i = 0; i < SIZE; i += CHANNELS) {
            // Every term is positive; stop once this prototype cannot improve the class winner.
            if (sum >= limit) return Float.POSITIVE_INFINITY;
            sum += WEIGHT[0] * Math.abs(scene[i] - sample[i]);
            sum += WEIGHT[1] * Math.abs(scene[i + 1] - sample[i + 1]);
            sum += WEIGHT[2] * Math.abs(scene[i + 2] - sample[i + 2]);
            sum += WEIGHT[3] * Math.abs(scene[i + 3] - sample[i + 3]);
            sum += WEIGHT[4] * Math.abs(scene[i + 4] - sample[i + 4]);
            sum += WEIGHT[5] * Math.abs(scene[i + 5] - sample[i + 5]);
            sum += WEIGHT[6] * Math.abs(scene[i + 6] - sample[i + 6]);
            sum += WEIGHT[7] * Math.abs(scene[i + 7] - sample[i + 7]);
            sum += WEIGHT[8] * Math.abs(scene[i + 8] - sample[i + 8]);
            sum += WEIGHT[9] * Math.abs(scene[i + 9] - sample[i + 9]);
        }
        return sum / (COLS * ROWS);
    }
}
