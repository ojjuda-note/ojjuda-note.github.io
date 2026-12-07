package kr.framenote.camera;

/** Evidence of softness across the viewfinder, rather than a diagnosis of a dirty lens. */
final class LensClarity {
    static final String MESSAGE = "화면이 흐려요. 부드러운 천으로 렌즈를 닦아 보세요";
    static final long MAX_GAP_MS = 1500;
    private long first = -1, previous = -1;

    boolean update(boolean blurry, long time) {
        if (!blurry || time < 0) {
            reset();
            return false;
        }
        if (first < 0 || time <= previous || time - previous > MAX_GAP_MS) first = time;
        previous = time;
        return time - first >= 2400;
    }

    void reset() { first = previous = -1; }

    static boolean globallySoft(int[] pixels, int width, int height) {
        if (width < 72 || height < 72) return false;
        int left = Math.max(4, width / 32), top = Math.max(4, height / 32);
        int usableWidth = width - 2 * left, usableHeight = height - 2 * top;
        int softTiles = 0;
        for (int row = 0; row < 4; row++) {
            int y0 = top + row * usableHeight / 4, y1 = top + (row + 1) * usableHeight / 4;
            for (int col = 0; col < 4; col++) {
                int x0 = left + col * usableWidth / 4, x1 = left + (col + 1) * usableWidth / 4;
                int min = 255, max = 0, bend = 0, span = 0, sharp = 0, count = 0;
                for (int y = y0; y < y1; y += 3) {
                    for (int x = x0; x < x1; x += 3) {
                        int p = y * width + x, c = Portrait.luminance(pixels[p]);
                        int l = Portrait.luminance(pixels[p - 1]), r = Portrait.luminance(pixels[p + 1]);
                        int u = Portrait.luminance(pixels[p - width]), d = Portrait.luminance(pixels[p + width]);
                        int curve = Math.abs(l + r - 2*c) + Math.abs(u + d - 2*c);
                        if (curve >= 15 && Math.abs(l - r) + Math.abs(u - d) >= 16) sharp++;
                        bend += curve;
                        span += Math.abs(Portrait.luminance(pixels[p-4]) - Portrait.luminance(pixels[p+4]))
                              + Math.abs(Portrait.luminance(pixels[p-4*width]) - Portrait.luminance(pixels[p+4*width]));
                        min = Math.min(min, c); max = Math.max(max, c); count++;
                    }
                }
                // A single detailed subject should survive a deliberately blurred background.
                if (sharp >= Math.max(3, count * .012f)) return false;
                if (max - min < 30 || span < count * 6) continue;
                if (bend > span * .18f) return false;
                softTiles++;
            }
        }
        return softTiles >= 5;
    }
}
