package kr.framenote.camera;

import android.content.Context;
import android.os.SystemClock;
import android.util.Log;
import java.nio.Buffer;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Arrays;
import org.tensorflow.lite.DataType;
import org.tensorflow.lite.DelegatedGraph;
import org.tensorflow.lite.Interpreter;
import org.tensorflow.lite.nnapi.NnApiDelegate;

/** Samples the published LiteIE curves to choose a small shadow lift at native photo resolution. */
final class LowLightTone implements AutoCloseable {
    static final int SIDE = 32, COUNT = SIDE * SIDE * 3;
    private HardwareModel model;
    private FloatBuffer input;
    private long nextSample;
    private float lastMean;
    private int lastLift;
    private boolean unavailable;

    void estimate(Context context, Vision.Result result, int[] pixels, int width, int height, boolean economy) {
        Guide.Light light = result.light;
        if (unavailable || economy || result.preserveDarkExposure() || light.holiday || result.food != null
                || !light.samplesAvailable || light.mean < .045f || light.mean > .30f
                || light.clipped > .015f || light.hot > .02f || light.peaks > .04f) {
            lastLift = 0;
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (now >= nextSample) {
            nextSample = now + 1500;
            try {
                if (model == null) {
                    model = HardwareModel.acquire(context, InferenceCheck.Task.LOW_LIGHT);
                    input = ByteBuffer.allocateDirect(COUNT * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
                }
                input.clear();
                for (int y = 0; y < SIDE; y++) {
                    int row = ((2 * y + 1) * height / (2 * SIDE)) * width;
                    for (int x = 0; x < SIDE; x++) {
                        int rgb = pixels[row + (2 * x + 1) * width / (2 * SIDE)];
                        input.put(((rgb >> 16) & 255) / 255f);
                        input.put(((rgb >> 8) & 255) / 255f);
                        input.put((rgb & 255) / 255f);
                    }
                }
                input.flip();
                lastLift = shadowLift(input, model.run(input));
                lastMean = light.mean;
            } catch (Exception | LinkageError | OutOfMemoryError failure) {
                unavailable = true;
                close();
                Log.i("FocusAI", "Low-light tone unavailable", failure);
                return;
            }
        }
        if (Math.abs(lastMean - light.mean) <= .05f) light.aiShadowLift = lastLift;
    }

    static int shadowLift(FloatBuffer rgb, float[] curves) {
        double sum = 0;
        for (int i = 0; i < COUNT; i++) sum += rgb.get(i);
        double m = sum / COUNT;
        int rounds = m < .1 ? 8 : Math.max(1, Math.min(15, (int) Math.rint(
                10.6301 + m * (-49.3563 + m * (193.9553 + m * (-507.2211 + m * 582.7439))))));
        double gain = 0;
        int samples = 0;
        for (int i = 0; i < COUNT; i++) {
            float x = rgb.get(i), c = curves[i];
            if (!Float.isFinite(c) || Math.abs(c) > 1.001f) return 0;
            if (x <= .025f || x > .40f) continue;
            float y = x;
            for (int j = 0; j < rounds; j++) y += c * (y * y - y);
            gain += y - x;
            samples++;
        }
        // Keep the camera's rendering. Mix only a small portion of the predicted shadow change.
        return samples < COUNT / 8 ? 0 : (int) Math.round(Math.min(7, Math.max(0, 255 * .15 * gain / samples)));
    }

    void reset() { lastLift = 0; nextSample = 0; }
    void forgetEstimate() { lastLift = 0; }
    public void close() {
        if (model != null) model.close();
        model = null;
        input = null;
        reset();
    }

    static final class Engine implements HardwareModel.Engine {
        private NnApiDelegate delegate;
        private Interpreter engine;
        private final FloatBuffer out = ByteBuffer.allocateDirect(COUNT * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();

        Engine(ByteBuffer weights, String device) {
            Interpreter.Options options = new Interpreter.Options().setNumThreads(1).setUseXNNPACK(false);
            try {
                int original = 0;
                if (device != null) {
                    try (Interpreter plain = new Interpreter(weights.duplicate().order(ByteOrder.nativeOrder()), options)) {
                        original = DelegatedGraph.operationCount(plain);
                    }
                    delegate = new NnApiDelegate(new NnApiDelegate.Options().setAcceleratorName(device).setUseNnapiCpu(false));
                    options.addDelegate(delegate);
                }
                engine = new Interpreter(weights.duplicate().order(ByteOrder.nativeOrder()), options);
                engine.allocateTensors();
                int[] expected = {1, SIDE, SIDE, 3};
                if (!Arrays.equals(expected,engine.getInputTensor(0).shape()) || !Arrays.equals(expected,engine.getOutputTensor(0).shape())
                        || engine.getInputTensor(0).dataType() != DataType.FLOAT32 || engine.getOutputTensor(0).dataType() != DataType.FLOAT32
                        || device != null && DelegatedGraph.operationCount(engine) >= original)
                    throw new IllegalStateException("Unsupported low-light model execution");
            } catch (RuntimeException | LinkageError | OutOfMemoryError failure) {
                close();
                throw failure;
            }
        }

        public float[] run(Buffer frame) {
            out.clear();
            engine.run(((FloatBuffer) frame).duplicate(), out);
            if (delegate != null && delegate.getNnapiErrno() != 0) throw new IllegalStateException("Accelerator rejected frame");
            out.rewind();
            float[] curves = new float[COUNT];
            out.get(curves);
            return curves;
        }
        public void close() {
            try { if (engine != null) engine.close(); }
            finally { if (delegate != null) delegate.close(); }
        }
    }
}
