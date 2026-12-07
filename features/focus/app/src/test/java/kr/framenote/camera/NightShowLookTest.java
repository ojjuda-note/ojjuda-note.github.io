package kr.framenote.camera;

import static org.junit.Assert.*;
import java.io.IOException;
import java.io.DataInputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.util.Arrays;
import org.junit.Test;

public class NightShowLookTest {
    private static final int WIDTH = 32, HEIGHT = 18;
    private static final long STEP = 250_000_000L;

    // Synthetic fixture from tools/fit_night_show.py generated("facade", default_rng(1921)).
    static int[] facade() throws IOException {
        InputStream input = NightShowLookTest.class.getResourceAsStream("/night-show-facade.rgb");
        assertNotNull(input);
        try (DataInputStream data = new DataInputStream(input)) {
            int[] pixels = new int[WIDTH * HEIGHT];
            for (int i = 0; i < pixels.length; i++) {
                int red = data.readUnsignedByte();
                int green = data.readUnsignedByte();
                int blue = data.readUnsignedByte();
                pixels[i] = 0xff000000 | (red << 16) | (green << 8) | blue;
            }
            assertEquals(-1, data.read());
            return pixels;
        }
    }

    private static ByteBuffer rgba(int[] pixels) {
        ByteBuffer rgba = ByteBuffer.allocateDirect(4 * pixels.length);
        for (int p : pixels) {
            rgba.put((byte) (p >> 16)).put((byte) (p >> 8)).put((byte) p).put((byte) 255);
        }
        rgba.flip();
        return rgba;
    }

    private static void select(NightShowLook look, int[] scene, long start) {
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, start));
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, start + STEP));
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, start + 2 * STEP));
        assertTrue(look.updateArgb(scene, WIDTH, HEIGHT, start + 3 * STEP));
    }

    @Test public void bothMeterFormatsUseStableEvidenceAndAgreeOnMirroring() throws IOException {
        int[] scene = facade();
        for (int transform = 0; transform < 4; transform++) {
            int[] flipped = new int[scene.length];
            for (int y = 0; y < HEIGHT; y++) {
                for (int x = 0; x < WIDTH; x++) {
                    int xx = (transform & 1) == 0 ? x : WIDTH - 1 - x;
                    int yy = (transform & 2) == 0 ? y : HEIGHT - 1 - y;
                    flipped[y * WIDTH + x] = scene[yy * WIDTH + xx];
                }
            }
            NightShowLook direct = new NightShowLook(), texture = new NightShowLook();
            ByteBuffer buffer = rgba(flipped);
            for (int i = 0; i < 6; i++) {
                boolean expected = i >= 3;
                assertEquals(expected, direct.updateArgb(flipped, WIDTH, HEIGHT, i * STEP));
                assertEquals(expected, texture.update(buffer, WIDTH, HEIGHT, i * STEP));
                assertEquals(0, buffer.position());
            }
        }
    }

    @Test public void cutResetInvalidBuffersAndTimestampGapsReleaseSelection() throws IOException {
        int[] scene = facade(), daylight = new int[WIDTH * HEIGHT];
        Arrays.fill(daylight, 0xffd5e5f9);
        NightShowLook look = new NightShowLook();
        select(look, scene, 0);
        assertFalse(look.updateArgb(daylight, WIDTH, HEIGHT, 4 * STEP));
        for (int i = 5; i < 20; i++) assertFalse(look.updateArgb(daylight, WIDTH, HEIGHT, i * STEP));
        look.reset();
        select(look, scene, 21 * STEP);
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, 31 * STEP));
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, 31 * STEP));
        assertFalse(look.updateArgb(scene, WIDTH, HEIGHT, 12 * STEP));
        assertFalse(look.update(ByteBuffer.allocate(8), WIDTH, HEIGHT, 13 * STEP));
        assertFalse(look.updateArgb(null, WIDTH, HEIGHT, 14 * STEP));
    }

    @Test public void targetPreservesHighlightControlAndBoundsLiftTintAndSaturation() {
        float[] grade = {0, 0, .1f, -.08f, .15f};
        NightShowLook.apply(grade);
        assertTrue(grade[0] < 0 && grade[0] >= -.045f);
        assertTrue(grade[1] < 0 && grade[1] >= -.045f);
        assertTrue(grade[2] > 0 && grade[2] < .1f);
        assertEquals(-.08f, grade[3], 0);
        assertEquals(.16f, grade[4], .000001f);
    }
}
