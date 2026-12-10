package kr.framenote.camera;

/** Restrained, scene-dependent luminance and chroma adjustments based on the captured JPEG. */
final class AutoToneCurve {
    final int[] delta = new int[256];
    private final int[] chromaMix = new int[256];
    final boolean changes;
    private final boolean hasChromaMix;

    AutoToneCurve(java.io.DataInput input) throws java.io.IOException {
        boolean changed=false, hasMix=false;
        for(int i=0;i<256;i++){
            delta[i]=input.readByte();
            // Earlier recipes only wrote desaturation (0..23). Negative values add vibrance.
            chromaMix[i]=input.readByte();
            changed|=delta[i]!=0||chromaMix[i]!=0;
            hasMix|=chromaMix[i]!=0;
        }
        changes=changed;
        hasChromaMix=hasMix;
    }

    void writeHalf(java.io.DataOutput output)throws java.io.IOException{
        write(output,.5f);
    }
    void write(java.io.DataOutput output,float strength)throws java.io.IOException{
        for(int i=0;i<256;i++){
            output.writeByte(Math.round(delta[i]*strength));
            output.writeByte(Math.round(chromaMix[i]*strength));
        }
    }

    AutoToneCurve(int[] pixels) {
        this(pixels, true);
    }

    AutoToneCurve(int[] pixels, boolean correctExposure) {
        this(pixels, correctExposure, null);
    }

    AutoToneCurve(int[] pixels, boolean correctExposure, PortraitTone portrait) {
        this(pixels, correctExposure, portrait, false);
    }

    AutoToneCurve(int[] pixels, boolean correctExposure, PortraitTone portrait, boolean recoverScenery) {
        int[] histogram = new int[256], chroma = new int[256];
        int outdoorColors = 0;
        for (int pixel : pixels) {
            int light = luma(pixel);
            histogram[light]++;
            int r = (pixel >> 16) & 255, g = (pixel >> 8) & 255, b = pixel & 255;
            if (recoverScenery && ((light > 60 && light < 220 && b-r >= 18 && b-g >= 6 && g >= r-3)
                    || (light > 25 && light < 190 && g-r >= 6 && g-b >= 10))) outdoorColors++;
            chroma[Math.max(r, Math.max(g, b)) - Math.min(r, Math.min(g, b))]++;
        }
        int low = percentile(histogram, pixels.length, .10f);
        int mid = percentile(histogram, pixels.length, .50f);
        int high = percentile(histogram, pixels.length, .90f);
        // Backlighting needs both dark midtones and a genuinely bright area.
        float shadows = correctExposure && high >= 157 && mid >= 38 ? clamp((113 - mid) / 48f) * clamp((high - low - 94) / 55f) : 0;
        // Add a gentle black point only to washed-out, mid-key scenes.
        float haze = correctExposure && mid >= 92 && mid <= 173 && high >= 150 && high - low >= 36
                ? clamp((low - 39) / 38f) * clamp((151 - (high - low)) / 45f) : 0;
        int upperLight = percentile(histogram, pixels.length, .95f);
        int color90 = percentile(chroma, pixels.length, .90f);
        int color95 = percentile(chroma, pixels.length, .95f);
        // A bright, coloured daylight scene can take a softer shoulder. Keep white points
        // and low-key photographs intact. Neutral monochrome images keep their own rendering.
        float day = smooth(53, 100, mid);
        // A dark jacket or backdrop can dominate a well-lit portrait. Look for a
        // substantial brighter subject before separating the colours in such a frame.
        float colorLight = Math.max(day, .95f * smooth(33, 58, mid) * smooth(117, 160, high));
        // In a dim interior, a lit face can occupy less than a tenth of the frame.
        // Require actual lit midtones and colour as well as highlights to exclude point lights.
        float indoor = smooth(34, 56, mid) * (1 - smooth(75, 106, mid))
                * smooth(92, 118, high) * smooth(141, 166, upperLight) * smooth(24, 48, color90);
        colorLight = Math.max(colorLight, indoor);
        // Deep clothing against bright ice or a stage needs shadow detail.
        // Broad bright midtones and saturated scenery distinguish it from a night exposure.
        float brightStage = (1 - smooth(20, 45, percentile(histogram, pixels.length, .05f)))
                * smooth(157, 194, mid) * smooth(214, 240, high) * smooth(86, 124, color90);
        float subjectLift = correctExposure ? Math.max(28f * indoor, 17f * brightStage) : 0;
        // Give shaded and middle values a broad lift in photographs with actual colour and
        // tonal range. Let it fall away towards bright whites, deep blacks and night scenes.
        float daylightFill = correctExposure ? 27f * smooth(28, 58, mid) * smooth(82, 120, high)
                * smooth(24, 63, high-low) * smooth(12, 39, color90) * (1 - smooth(161, 226, mid)) : 0;
        float shoulder = 7 * day * smooth(181, 219, high) * smooth(18, 45, color90)
                * smooth(42, 78, high - mid);
        float mix = 23 * day * smooth(93, 147, color95);
        // Muted daylight needs separation between existing colours. A flat wall, a night
        // scene, or a photograph with an already vivid palette has little to gain.
        float vibrance = 114 * colorLight * smooth(15, 36, color90) * (1 - smooth(81, 132, percentile(chroma, pixels.length, .75f)))
                * smooth(26, 68, high - low) * (1 - smooth(175, 212, mid));
        float interiorFill = 0, outdoorRecovery = 0;
        if (recoverScenery && portrait == null && pixels.length > 0) {
            int outdoorPercent = Math.round(100f * outdoorColors / pixels.length);
            outdoorRecovery = smooth(5, 15, outdoorPercent) * smooth(27, 48, mid)
                    * smooth(37, 75, high-low) * (1 - smooth(75, 124, mid));
            // An overcast street can have a broad bright sky above very dark buildings.
            // Small night lights and uniformly dark walls should not trigger daylight recovery.
            int upperMid = percentile(histogram, pixels.length, .75f);
            float window = smooth(10, 32, mid) * smooth(34, 66, upperMid) * smooth(138, 193, high);
            // Muted bedding and interior surfaces can be underexposed even with no white pixels.
            float softLight = smooth(65, 95, mid) * smooth(25, 62, high-low)
                    * smooth(98, 129, high) * (1 - smooth(28, 53, color90));
            float interior = Math.max(window, softLight) * smooth(3, 11, color90)
                    * (1 - smooth(112, 156, mid)) * (1 - smooth(42, 75, color90));
            daylightFill *= 1 - .90f * smooth(123, 161, mid) * smooth(178, 221, high);
            interiorFill = 52 * interior;
        }
        if(portrait!=null){
            // Keep shaded fabric distinct from lit skin and avoid making incidental colours dominant.
            daylightFill*=portrait.daylightFill;
            vibrance*=.48f;
        }
        float portraitFill = correctExposure && portrait != null ? smooth(80,108,mid)
                * (1-smooth(154,190,mid)) * smooth(31,55,high-low) : 0;
        boolean hasMix = false;
        for (int y = 0; y < delta.length; y++) {
            float darkWindow = smooth(5, 54, y) * (1 - smooth(86, 193, y));
            float contrast = -5 * smooth(9, 43, y) * (1 - smooth(65, 139, y))
                    + 3 * smooth(120, 175, y) * (1 - smooth(191, 235, y));
            float white = smooth(158, 213, y) * (1 - smooth(232, 255, y));
            // Keep the shadow toe anchored and carry midtone separation further into lit skin.
            float midtone = smooth(16, 95, y) * (1 - smooth(165, 250, y));
            float exposure = Math.max(11 * shadows * darkWindow, Math.max(subjectLift, daylightFill) * midtone);
            float shade = smooth(2, 63, y) * (1 - smooth(145, 252, y));
            float outdoorShade = smooth(2, 52, y) * (1 - smooth(90, 219, y));
            exposure = Math.max(exposure, Math.max(interiorFill * shade, 64 * outdoorRecovery * outdoorShade));
            delta[y] = Math.round(exposure + portraitFill * PortraitTone.referenceFill(y) + haze * contrast - shoulder * white);
            float mutedBand = smooth(10, 34, y) * (1 - smooth(74, 122, y));
            // In shaded daylight the sky and foliage can have more colour than muted
            // indoor surfaces. Ease out before vivid flowers or signs reach the gamut edge.
            float outdoorBand = smooth(6, 27, y) * (1 - smooth(102, 161, y));
            float boost = Math.max(vibrance * mutedBand, 126 * outdoorRecovery * outdoorBand);
            chromaMix[y] = Math.round(mix * smooth(98, 185, y) - boost);
            hasMix |= chromaMix[y] != 0;
        }
        hasChromaMix = hasMix;
        // A few colourful specks alone should not force a new JPEG encoding.
        int changed = 0, minimum = Math.max(1, pixels.length / 250);
        for (int pixel : pixels) {
            if (pixel != apply(pixel) && ++changed >= minimum) break;
        }
        changes = changed >= minimum;
    }

    int apply(int rgb) {
        int y = luma(rgb);
        int adjustment = delta[y];
        if (!hasChromaMix) return luminanceOnly(rgb, adjustment);
        int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
        int hi = Math.max(r, Math.max(g, b)), lo = Math.min(r, Math.min(g, b));
        int mix = chromaMix[hi - lo];
        if (mix < 0) {
            // Fade the boost on skin and other warm subjects, and at the gamut limits.
            int warm = Math.min(32, Math.max(0, Math.min((r-g)*2, (g-b)*4)));
            int room = Math.min(32, Math.min(lo, 255-hi));
            mix = mix * (32-warm) * room / 1024;
            mix = Math.max(mix, -256 * Math.min(lo, 255-hi) / Math.max(1, hi-lo));
        }
        if (mix == 0 && adjustment == 0) return rgb;
        if (mix != 0) {
            // Scaling the distance from luminance preserves hue.
            r += ((y - r) * mix + 128) >> 8;
            g += ((y - g) * mix + 128) >> 8;
            b += ((y - b) * mix + 128) >> 8;
            hi = Math.max(r, Math.max(g, b)); lo = Math.min(r, Math.min(g, b));
        }
        return adjusted(rgb, r, g, b, adjustment, adjustment >= 0 ? 255 - hi : lo);
    }

    /** Curves with no colour mixing can leave most pixels untouched. */
    private static int luminanceOnly(int rgb, int adjustment) {
        if (adjustment == 0) return rgb;
        int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
        int room = adjustment > 0 ? 255 - Math.max(r, Math.max(g, b)) : Math.min(r, Math.min(g, b));
        return adjusted(rgb, r, g, b, adjustment, room);
    }

    private static int adjusted(int rgb, int r, int g, int b, int adjustment, int room) {
        // Ease into the channel limit so neighbouring shades stay distinct at either end.
        int shoulder = Math.max(32, 2 * Math.abs(adjustment));
        if (room < shoulder) {
            int amount = (Math.abs(adjustment) * room + shoulder / 2) / shoulder;
            adjustment = adjustment < 0 ? -amount : amount;
        }
        return (rgb & 0xff000000) | ((r + adjustment) << 16) | ((g + adjustment) << 8) | (b + adjustment);
    }

    boolean applyStrip(int[] pixels, int length) {
        int difference = 0;
        if (!hasChromaMix) {
            for (int i=0; i<length; i++) {
                int before=pixels[i], adjustment=delta[luma(before)];
                if (adjustment == 0) continue;
                int after=luminanceOnly(before, adjustment);
                pixels[i]=after;
                difference |= before ^ after;
            }
        } else {
            for (int i=0; i<length; i++) {
                int before=pixels[i],after=apply(before);
                pixels[i]=after;
                difference |= before ^ after;
            }
        }
        return difference != 0;
    }

    private static int luma(int c) {
        return (54 * ((c >> 16) & 255) + 183 * ((c >> 8) & 255) + 19 * (c & 255) + 128) >> 8;
    }
    private static float clamp(float value) { return Math.max(0, Math.min(1, value)); }
    private static float smooth(int lo, int hi, int value) {
        float t = clamp((value - lo) / (float)(hi - lo));
        return t * t * (3 - 2 * t);
    }
    private static int percentile(int[] histogram, int total, float ratio) {
        int count = 0, threshold = Math.max(1, Math.round(total * ratio));
        for (int i = 0; i < histogram.length; i++) {
            count += histogram[i];
            if (count >= threshold) return i;
        }
        return 255;
    }
}
