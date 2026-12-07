package kr.framenote.camera;

import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.List;

/** Meters the ungraded camera image and slowly blends residual corrections after device AWB. */
final class VideoColor {
    static final long SAMPLE_NS = 250_000_000L;
    static final int SATURATION = 4;
    final float[] current = new float[5];
    private final float[] target = new float[current.length];
    private final float[][] readings = new float[3][current.length];
    private int nextReading;
    private boolean metered;
    private long previous = Long.MIN_VALUE;

    private List<ReferenceLook> community=Collections.emptyList();
    void setCommunityRecipes(List<ReferenceLook> recipes){community=recipes;}

    void measure(ByteBuffer rgba, int pixels) {
        measure(rgba,pixels,false);
    }

    void measure(ByteBuffer rgba, int pixels, boolean nightShow) {
        if (pixels == 0) return;
        double redError = 0, blueError = 0, neutralWeight = 0, middle = 0;
        float shadows = 0, highlights = 0, colorWeight = 0, colorful = 0, vivid = 0;
        float redGreen = 0, blueGreen = 0, totalChroma = 0, warmArea = 0;
        int usable = 0;
        float lightSum=0,warmSum=0,tintSum=0,satSum=0;
        int colors=0;
        boolean sampleCommunity=!community.isEmpty();
        for (int i = 0; i < pixels; i++) {
            int p = i * 4;
            float r = (rgba.get(p) & 255) / 255f;
            float g = (rgba.get(p + 1) & 255) / 255f;
            float b = (rgba.get(p + 2) & 255) / 255f;
            float y = .213f*r + .715f*g + .072f*b;
            highlights += unit((y - .72f) / .16f);
            shadows += unit((y - .035f) / .08f) * unit((.39f - y) / .12f);
            if(sampleCommunity)lightSum+=y;
            if (y < .045f || y > .95f) continue;
            middle += y;
            usable++;
            float spread = Math.max(r, Math.max(g,b)) - Math.min(r, Math.min(g,b));
            if(sampleCommunity && y>=24/255f && y<=232/255f){
                warmSum+=r-b;tintSum+=g-.5f*(r+b);
                satSum+=spread/Math.max(.001f,Math.max(r,Math.max(g,b)));colors++;
            }
            // Leave strongly coloured surfaces, skin and lighting out of the white estimate.
            float weight = unit(1 - spread / (.14f * y + .018f));
            weight *= weight;
            redError += weight * (g-r);
            blueError += weight * (g-b);
            neutralWeight += weight;

            float lit = unit((y - .15f) / .16f) * unit((.90f - y) / .20f);
            colorWeight += lit;
            colorful += lit * unit((spread - .055f) / .13f);
            vivid += lit * unit((spread - .28f) / .20f);
            redGreen += lit * (r-g);
            blueGreen += lit * (b-g);
            totalChroma += lit * (Math.abs(r-g) + Math.abs(b-g));
            warmArea += lit * unit((r-g-.012f)/.08f) * unit((g-b-.005f)/.055f);
        }
        float[] reading = readings[nextReading];
        float confidence = unit((float)neutralWeight / (.18f*pixels));
        double divisor = Math.max(neutralWeight, 1);
        reading[0] = limit((float)(redError/divisor)*.40f, .023f)*confidence;
        reading[1] = limit((float)(blueError/divisor)*.40f, .023f)*confidence;
        float mean = usable == 0 ? .45f : (float)(middle / usable);
        float coverage = unit(usable / (.35f*pixels));
        float lowLightLift = .024f * unit((.50f-mean)/.30f) * coverage;
        // Bright windows behind a dark subject can give an ordinary *mean* exposure.
        float backlight = unit(shadows / (.30f*pixels)) * unit(highlights / (.24f*pixels));
        reading[2] = Math.max(lowLightLift, .032f * backlight);
        reading[3] = .016f * unit(highlights / (.22f*pixels));

        float colorSamples = Math.max(1, colorWeight);
        float strongColor = unit(vivid / (.42f * colorSamples));
        float mutedColor = colorful / colorSamples;
        // Preserve predominantly warm scenes and a single deliberate lighting colour.
        // A mix of vivid colours can take slightly more desaturation than a sunset or stage wash.
        float oneHue = (Math.abs(redGreen) + Math.abs(blueGreen)) / Math.max(.001f, totalChroma);
        float diverse = unit((.95f - oneHue) / .45f);
        float warmScene = (1 - diverse) * unit(warmArea / (.5f * colorSamples));
        float chromaShift = .055f * mutedColor * (1 - strongColor)
                - (.01f + .06f * diverse) * strongColor;
        reading[SATURATION] = unit(colorWeight / (.45f*pixels)) * (1 - .8f*warmScene) * chromaShift;

        if(colors>0){
            float amount=unit(colors/(.65f*pixels))*unit(colorWeight/(.5f*pixels))
                    *(1-strongColor)*(1-.8f*warmScene);
            addCommunityColor(reading,lightSum/pixels,warmSum/colors,tintSum/colors,satSum/colors,amount);
        }

        if(nightShow)NightShowLook.apply(reading);

        if (!metered) {
            // Seed the history from the first scene. The visible grade still starts at neutral.
            for (float[] older : readings) System.arraycopy(reading, 0, older, 0, reading.length);
            metered = true;
        }
        for (int i = 0; i < target.length; i++) {
            float a = readings[0][i], b = readings[1][i], c = readings[2][i];
            // A single flash or passing object must not change the look of the following frames.
            target[i] = Math.max(Math.min(a,b), Math.min(Math.max(a,b),c));
        }
        nextReading = (nextReading + 1) % readings.length;
    }

    private void addCommunityColor(float[] reading,float light,float warm,float tint,float sat,float amount){
        ReferenceLook.Stats nearest=null;float closest=.23f;
        for(ReferenceLook recipe:community){
            if(recipe.kind!=ReferenceLook.COLOR)continue;
            ReferenceLook.Stats tone=recipe.stats;
            float delta=Math.abs(tone.light-light);
            float distance=delta+.16f*Math.abs(tone.warm-warm)+.12f*Math.abs(tone.tint-tint)
                    +.16f*Math.abs(tone.saturation-sat);
            if(delta<.19f&&distance<closest){closest=distance;nearest=tone;}
        }
        if(nearest==null)return;
        amount*=unit((.23f-closest)/.10f);
        float warmth=limit((nearest.warm-warm)*.065f,.010f);
        float green=limit((nearest.tint-tint)*.05f,.006f);
        reading[0]+=amount*(warmth-green);
        reading[1]+=amount*(-warmth-green);
        reading[SATURATION]+=amount*limit((nearest.saturation-sat)*.14f,.035f);
    }

    // The same rear camera can switch from preview to a higher-resolution stream.
    // Keep the displayed grade on its first frame even if the new texture restarts its clock.
    void inherit(VideoColor preview){
        System.arraycopy(preview.current,0,current,0,current.length);
        System.arraycopy(preview.target,0,target,0,target.length);
        for(int i=0;i<readings.length;i++)
            System.arraycopy(preview.readings[i],0,readings[i],0,current.length);
        nextReading=preview.nextReading;metered=preview.metered;
        previous=Long.MIN_VALUE;
    }

    void advance(long now) {
        if (previous != Long.MIN_VALUE) {
            if (now <= previous) return;
            // Blend by elapsed time at every displayed/encoded frame. Limit jumps after a stall.
            double dt = Math.min(now - previous, 80_000_000L) / 1e9;
            float fraction = (float)-Math.expm1(-dt / 1.1);
            for (int i = 0; i < current.length; i++) current[i] += (target[i]-current[i])*fraction;
        }
        previous = now;
    }

    private static float unit(float v) { return Math.max(0, Math.min(1, v)); }
    private static float limit(float v, float n) { return Math.max(-n, Math.min(n, v)); }
}
