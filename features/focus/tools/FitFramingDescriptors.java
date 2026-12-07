package kr.framenote.camera;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;

/** Host-side adapter for the exact Android descriptor, with packed RGB samples streamed from Pillow. */
public final class FitFramingDescriptors {
    public static void main(String[] args) throws Exception {
        DataInputStream input = new DataInputStream(new BufferedInputStream(System.in));
        DataOutputStream output = new DataOutputStream(new BufferedOutputStream(System.out));
        int count = input.readInt();
        int[] pixels = new int[64 * 64];
        for (int i = 0; i < count; i++) {
            for (int p = 0; p < pixels.length; p++) {
                pixels[p] = input.readUnsignedByte() << 16 | input.readUnsignedByte() << 8 | input.readUnsignedByte();
            }
            float[] sample = LandscapeFeatures.describe(pixels, 64, 64);
            if (sample == null) throw new IllegalArgumentException("Insufficient detail in photo panel " + i);
            for (float value : sample) output.writeFloat(value);
        }
        if (input.read() != -1) throw new IllegalArgumentException("Extra photo samples");
        output.flush();
    }
}
