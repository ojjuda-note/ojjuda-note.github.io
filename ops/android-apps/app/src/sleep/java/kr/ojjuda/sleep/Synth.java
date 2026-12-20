package kr.ojjuda.sleep;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import java.util.Random;

/** Continuous stereo PCM fallback. No loop boundary, network or audio settings. */
final class Synth {
    private static final int RATE = 48000;
    private static final int[] NOTES = {0,7,12,9,7,4,2,0,4,7,9,12,7,2,4,0};
    private final AudioTrack output;
    private final Theme theme;
    private final Random random;
    private final double[] slow = new double[2], mid = new double[2], fast = new double[2];
    private final double[] low = new double[2];
    private final double[] tail = new double[2], phase = new double[2], step = new double[2];
    private final double falloff;
    private volatile boolean closed;

    Synth(Theme theme, float volume) {
        this.theme = theme;
        random = new Random(theme.seed);
        double duration;
        switch (theme.texture) {
            case "drops": duration=.024; break;
            case "crackle": duration=.012; break;
            case "surf": duration=.8; break;
            case "gust": duration=1.4; break;
            default: duration=.05;
        }
        falloff = Math.exp(-1/(RATE*duration));
        int minimum = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_STEREO,
                AudioFormat.ENCODING_PCM_FLOAT);
        output = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                        .setEncoding(AudioFormat.ENCODING_PCM_FLOAT).build())
                .setBufferSizeInBytes(Math.max(minimum, 32768)).build();
        output.setVolume(volume);
        output.play();
        new Thread(this::render, "sleep-pcm").start();
    }

    synchronized void volume(float value) { if (!closed) output.setVolume(value); }
    synchronized void close() {
        if (closed) return;
        closed = true;
        output.pause();
        output.flush();
    }

    private double noise(int ch, boolean brown) {
        double w = random.nextDouble()*2-1;
        slow[ch] = .99886*slow[ch]+.0555*w;
        mid[ch] = .963*mid[ch]+.296*w;
        fast[ch] = .57*fast[ch]+1.05*w;
        double bed = brown ? slow[ch]*.24 : (slow[ch]+mid[ch]+fast[ch]+w*.18)*.11;
        if (random.nextDouble()<theme.eventsPerSec/RATE) {
            phase[ch]=0;
            int pitch = theme.texture.equals("drops") ? 5 : 2;
            step[ch]=2*Math.PI*pitch*theme.root*(.7+random.nextDouble()*.6)/RATE;
            tail[ch]=.12*random.nextDouble();
        }
        phase[ch]+=step[ch];
        tail[ch]*=falloff;
        if (theme.texture.equals("surf") || theme.texture.equals("gust"))
            return bed*(.65+tail[ch]*4);
        return bed+tail[ch]*(theme.texture.equals("crackle") ? w : Math.sin(phase[ch]));
    }

    private void render() {
        boolean brown = theme.voice.equals("brown");
        boolean ambient = brown || theme.voice.equals("pink");
        double partial = theme.voice.equals("box") ? 3 : theme.voice.equals("bell") ? 2.7 : 2;
        double decay = theme.voice.equals("cello") ? .9 : theme.voice.equals("guitar") ? 2.4 : 1.6;
        double alpha = 1-Math.exp(-2*Math.PI*theme.cutoff/RATE);
        float[] samples = new float[2048];
        long frame = 0;
        double radians = 0;
        try {
            while (!closed) {
                for (int i=0; i<samples.length; i+=2, frame++) {
                    double t = (frame%RATE)/(double)RATE;
                    int beat = (int)(frame/RATE % NOTES.length);
                    if (frame%RATE==0) radians = 2*Math.PI*theme.root*Math.pow(2,NOTES[beat]/12.0);
                    double envelope = Math.min(1, Math.min(t*22,(1-t)*10))*Math.exp(-decay*t);
                    double value = ambient ? .72+.22*Math.sin(2*Math.PI*frame/RATE/theme.pulse)
                            : envelope*(Math.sin(radians*t)+.15*Math.sin(partial*radians*t));
                    for (int ch=0; ch<2; ch++) {
                        double raw = value*(ambient ? noise(ch,brown) : .36+.06*Math.sin(beat+ch));
                        low[ch] += alpha*(raw-low[ch]);
                        samples[i+ch] = (float)low[ch];
                    }
                }
                if (output.write(samples,0,samples.length,AudioTrack.WRITE_BLOCKING)<0) break;
            }
        } finally {
            synchronized (this) { closed = true; output.release(); }
        }
    }
}
