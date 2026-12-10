package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;

/** Softens identifiable background while protecting hair and uncertain silhouette edges. */
final class PortraitBackground {
    static boolean draw(Canvas output, Bitmap source, int rotation, int width, int height,
                     Bitmap matte, Paint tone) {
        float scale = Math.min(1f, 384f / Math.max(width, height));
        int w = Math.max(1, Math.round(width * scale));
        int h = Math.max(1, Math.round(height * scale));
        Bitmap layer = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        try {
            Canvas downsample = new Canvas(layer);
            Paint sampling = new Paint(Paint.FILTER_BITMAP_FLAG);
            int saved = downsample.save();
            downsample.scale(w / (float) width, h / (float) height);
            Photo.drawUpright(downsample, source, rotation, width, height, sampling);
            downsample.restoreToCount(saved);

            int[] pixels = new int[w * h];
            int[] mask = new int[w * h];
            layer.getPixels(pixels, 0, w, 0, 0, w, h);
            layer.eraseColor(Color.TRANSPARENT);
            downsample.drawBitmap(matte, null, new Rect(0, 0, w, h), sampling);
            layer.getPixels(mask, 0, w, 0, 0, w, h);

            byte[] opacity = new byte[w * h];
            byte[] originalLuma = new byte[w * h];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    int i = y * w + x;
                    int center = Color.alpha(mask[i]);
                    int near = Math.max(center, Math.max(Color.alpha(mask[y * w + Math.max(0, x - 2)]),
                            Color.alpha(mask[y * w + Math.min(w - 1, x + 2)])));
                    near = Math.max(near, Math.max(Color.alpha(mask[Math.max(0, y - 2) * w + x]),
                            Color.alpha(mask[Math.min(h - 1, y + 2) * w + x])));
                    int rgb = pixels[i];
                    int luma = Portrait.luminance(rgb);
                    originalLuma[i] = (byte) luma;
                    float clear = Guide.clamp((132 - near) / 120f, 0, 1);
                    int peak = Math.max(luma,Math.max(Color.red(rgb),Math.max(Color.green(rgb),Color.blue(rgb)))-15);
                    float highlight = Guide.clamp((peak-202)/48f,0,1);
                    opacity[i] = (byte) Math.round(90 * clear * clear * (3-2*clear)
                            * (1-highlight*highlight*(3-2*highlight)));

                    int weight = 255 - center;
                    weight = weight * weight / 255;
                    pixels[i] = Color.argb(weight, Color.red(rgb) * weight / 255,
                            Color.green(rgb) * weight / 255, Color.blue(rgb) * weight / 255);
                }
            }
            // Reuse the mask array as scratch after all silhouette edges have been read.
            smooth(pixels, mask, w, h, true);
            smooth(mask, pixels, w, h, false);
            int visible=0;
            for (int i = 0; i < pixels.length; i++) {
                int c = pixels[i];
                int weight = Color.alpha(c);
                if (weight < 32 || opacity[i] == 0) {
                    pixels[i] = Color.TRANSPARENT;
                } else {
                    pixels[i] = Color.argb(opacity[i], normalized(Color.red(c), weight),
                            normalized(Color.green(c), weight), normalized(Color.blue(c), weight));
                    int difference=Math.abs(Portrait.luminance(pixels[i])-(originalLuma[i]&255));
                    if(difference*(opacity[i]&255)>=3*255)visible++;
                }
            }
            if(visible<Math.max(4,pixels.length/200))return false;
            layer.setPixels(pixels, 0, w, 0, 0, w, h);
            output.drawBitmap(layer, null, new Rect(0, 0, width, height), tone);
            return true;
        } finally {
            layer.recycle();
        }
    }

    private static int normalized(int value, int weight) {
        return Math.min(255, (value * 255 + weight / 2) / weight);
    }

    // A separable [1 4 6 4 1] filter. Two byte lanes are accumulated at a time.
    private static void smooth(int[] src, int[] dst, int w, int h, boolean horizontal) {
        int stride = horizontal ? 1 : w;
        int limit = horizontal ? w : h;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int i = y * w + x;
                int p = horizontal ? x : y;
                int a = src[i - stride * Math.min(2, p)];
                int b = src[i - stride * Math.min(1, p)];
                int c = src[i];
                int d = src[i + stride * Math.min(1, limit - 1 - p)];
                int e = src[i + stride * Math.min(2, limit - 1 - p)];
                int rb = smoothLanes(a, b, c, d, e);
                int ag = smoothLanes(a >>> 8, b >>> 8, c >>> 8, d >>> 8, e >>> 8);
                dst[i] = rb | (ag << 8);
            }
        }
    }

    private static int smoothLanes(int a, int b, int c, int d, int e) {
        final int lanes = 0xff00ff;
        int sum = (a & lanes) + (e & lanes) + 4 * ((b & lanes) + (d & lanes)) + 6 * (c & lanes);
        return ((sum + 0x080008) >>> 4) & lanes;
    }
}
