package kr.framenote.camera;

/** Android color matrices adapted from Fabric.js and Instagram.css. See assets/licenses/FILTERS.txt. */
final class OpenFilterPresets {
    private OpenFilterPresets(){}

    // Fabric.js Brownie, mixed at 52% with the original.
    static final float[] COCOA={
            0.791844f, 0.179676f, -0.140826f, 0f, 24.6636f,
            -0.019604f, 0.927694f, 0.078307f, 0f, -19.21374f,
            0.125388f, -0.038693f, 0.713854f, 0f, -3.93159f,
            0, 0, 0, 1, 0};

    // Fabric.js Vintage, mixed at 52% with the original.
    static final float[] PAPER={
            0.806524f, 0.166509f, -0.020618f, 0f, 5.017584f,
            0.013406f, 0.814937f, 0.016947f, 0f, 3.879876f,
            0.024232f, -0.044262f, 0.752563f, 0f, 2.682498f,
            0, 0, 0, 1, 0};

    // Fabric.js Kodachrome, mixed at 43% with the original.
    static final float[] SLIDE={
            1.055276f, -0.170594f, -0.017166f, 0f, 27.402631f,
            -0.070537f, 1.035914f, -0.023641f, 0f, 10.633857f,
            -0.07218f, -0.240946f, 1.258636f, 0f, 15.320298f,
            0, 0, 0, 1, 0};

    // Fabric.js Technicolor, mixed at 38% with the original.
    static final float[] COLOR_CINEMA={
            1.346758f, -0.324721f, -0.034789f, 0f, 4.480656f,
            -0.117336f, 1.291038f, -0.040284f, 0f, -26.733741f,
            -0.087818f, -0.285068f, 1.322084f, 0f, 11.760753f,
            0, 0, 0, 1, 0};

    // Fabric.js Polaroid, mixed at 54% with the original.
    static final float[] INSTANT={
            1.23652f, -0.03348f, -0.03348f, 0f, 0f,
            -0.06588f, 1.20412f, -0.06588f, 0f, 0f,
            -0.00864f, -0.00864f, 1.26082f, 0f, 0f,
            0, 0, 0, 1, 0};

    // Fabric.js Sepia, mixed at 85% with the original.
    static final float[] SEPIA={
            0.48405f, 0.65365f, 0.16065f, 0f, 0f,
            0.29665f, 0.7331f, 0.1428f, 0f, 0f,
            0.2312f, 0.4539f, 0.26135f, 0f, 0f,
            0, 0, 0, 1, 0};

    // Instagram.css 1977 — sepia(.5) hue-rotate(-30deg) saturate(1.4), mixed at 60% with the original.
    static final float[] RETRO77={
            0.932331f, 0.373431f, -0.133366f, 0f, 0f,
            0.054965f, 0.882562f, 0.102326f, 0f, 0f,
            0.236591f, -0.029664f, 0.784908f, 0f, 0f,
            0, 0, 0, 1, 0};

    // Instagram.css brannan — sepia(.4) contrast(1.25) brightness(1.1) saturate(.9) hue-rotate(-2deg), mixed at 65% with the original.
    static final float[] BRANNAN={
            0.987364f, 0.324554f, 0.055565f, 0f, -22.790625f,
            0.133666f, 1.113396f, 0.068623f, 0f, -22.790625f,
            0.125337f, 0.223976f, 0.883443f, 0f, -22.790625f,
            0, 0, 0, 1, 0};

    // Instagram.css dogpatch — sepia(.35) saturate(1.1) contrast(1.5), mixed at 57% with the original.
    static final float[] URBAN={
            1.148295f, 0.192669f, 0.053131f, 0f, -36.3375f,
            0.092486f, 1.206673f, 0.046218f, 0f, -36.3375f,
            0.06714f, 0.115313f, 1.075364f, 0f, -36.3375f,
            0, 0, 0, 1, 0};

    // Instagram.css inkwell — brightness(1.25) contrast(.85) grayscale(1), mixed at 100% with the original.
    static final float[] INK={
            0.226312f, 0.759687f, 0.0765f, 0f, 19.125f,
            0.226312f, 0.759687f, 0.0765f, 0f, 19.125f,
            0.226312f, 0.759687f, 0.0765f, 0f, 19.125f,
            0, 0, 0, 1, 0};

    // Instagram.css lark — sepia(.25) contrast(1.2) brightness(1.3) saturate(1.25), mixed at 58% with the original.
    static final float[] LARK={
            1.323283f, 0.056961f, 0.031622f, 0f, -19.227f,
            0.042592f, 1.301743f, 0.025685f, 0f, -19.227f,
            0.02082f, -0.009485f, 1.283473f, 0f, -19.227f,
            0, 0, 0, 1, 0};

    // Instagram.css lofi — saturate(1.1) contrast(1.5), mixed at 58% with the original.
    static final float[] LOFI={
            1.358469f, -0.062205f, -0.006264f, 0f, -36.975f,
            -0.018531f, 1.314795f, -0.006264f, 0f, -36.975f,
            -0.018531f, -0.062205f, 1.370736f, 0f, -36.975f,
            0, 0, 0, 1, 0};

    // Instagram.css moon — brightness(1.4) contrast(.95) saturate(0) sepia(.35), mixed at 84% with the original.
    static final float[] MOON={
            0.427197f, 0.89693f, 0.09032f, 0f, 6.012862f,
            0.254871f, 1.015553f, 0.086154f, 0f, 5.735473f,
            0.232717f, 0.781185f, 0.238665f, 0f, 5.236922f,
            0, 0, 0, 1, 0};

    // Instagram.css reyes — sepia(.75) contrast(.75) brightness(1.25) saturate(1.4), mixed at 60% with the original.
    static final float[] REYES={
            0.75747f, 0.297073f, 0.078923f, 0f, 23.90625f,
            0.134607f, 0.844926f, 0.06652f, 0f, 23.90625f,
            0.089129f, 0.158276f, 0.641542f, 0f, 23.90625f,
            0, 0, 0, 1, 0};

    // Instagram.css skyline — sepia(.15) contrast(1.25) brightness(1.25) saturate(1.2), mixed at 53% with the original.
    static final float[] SKYLINE={
            1.334517f, -0.00324f, 0.013818f, 0f, -21.117188f,
            0.013271f, 1.299076f, 0.010688f, 0f, -21.117188f,
            0.001793f, -0.038269f, 1.31986f, 0f, -21.117188f,
            0, 0, 0, 1, 0};

    // Instagram.css willow — brightness(1.2) contrast(.85) saturate(.05) sepia(.2), mixed at 94% with the original.
    static final float[] WILLOW={
            0.309753f, 0.704357f, 0.071998f, 0f, 19.239521f,
            0.205236f, 0.782636f, 0.069855f, 0f, 18.707387f,
            0.194177f, 0.648179f, 0.164364f, 0f, 17.750984f,
            0, 0, 0, 1, 0};
}
