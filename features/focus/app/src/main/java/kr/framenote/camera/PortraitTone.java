package kr.framenote.camera;

/** Gentle grades for portraits with a mix of earth tones and neutral surfaces. */
enum PortraitTone {
    SUNLIGHT("부드러운 햇살", .68f, .98f, 6, 4, 2, 255, 254, 251),
    WINDOW("따뜻한 창가", .88f, .96f, 13, 9, 6, 255, 253, 249),
    STREET("차분한 거리", .86f, .97f, 12, 10, 8, 254, 253, 252),
    EVENING("잔잔한 저녁빛", .62f, .98f, 9, 7, 5, 254, 252, 249);

    final String title;
    final float daylightFill;
    final float[] matrix = new float[20];

    PortraitTone(String title, float daylightFill, float saturation, int r0, int g0, int b0, int r1, int g1, int b1) {
        this.title = title;
        this.daylightFill = daylightFill;
        int[] blacks = {r0, g0, b0}, whites = {r1, g1, b1};
        float[] luma = {.2126f, .7152f, .0722f};
        for (int row = 0; row < 3; row++) {
            float slope = (whites[row] - blacks[row]) / 255f;
            for (int col = 0; col < 3; col++) {
                matrix[row*5+col] = slope * ((1-saturation)*luma[col] + (row == col ? saturation : 0));
            }
            matrix[row*5+4] = blacks[row];
        }
        matrix[18] = 1;
    }

    // One third of the median residual after the existing grade in three paired reference scenes.
    // Interpolate once when building the exposure table. Protect deep blacks and near-white fabric.
    private static final int[] LEVELS = {0, 24, 48, 112, 176, 224, 248, 255};
    private static final int[] FILL = {0, 9, 12, 10, 7, 7, 0, 0};
    static float referenceFill(int level) {
        int i=1;
        while(level>LEVELS[i])i++;
        float t=(level-LEVELS[i-1])/(float)(LEVELS[i]-LEVELS[i-1]);
        return FILL[i-1]+t*(FILL[i]-FILL[i-1]);
    }

    // Read the whole 64x64 still meter. On larger preview frames pair
    // opposite cells explicitly so rounding never favors one side.
    private static int sampleIndex(int i,int size,int count) {
        if(size==count)return i;
        int near=Math.min(i,count-1-i);
        int offset=(2*near+1)*size/(2*count);
        return i==near?offset:size-1-offset;
    }

    static PortraitTone measure(int[] pixels, int width, int height) {
        int count=0, neutral=0, earth=0, vivid=0, clipped=0, shadows=0, sun=0;
        int deep=0, bright=0;
        long sum=0, squares=0;
        int cols=Math.min(width,64), rows=Math.min(height,64);
        for(int j=0;j<rows;j++)for(int i=0;i<cols;i++){
            int x=sampleIndex(i,width,cols), y=sampleIndex(j,height,rows);
            int p=pixels[y*width+x], r=(p>>16)&255, g=(p>>8)&255, b=p&255;
            int luma=(54*r+183*g+19*b+128)>>8;
            int hi=Math.max(r,Math.max(g,b)), spread=hi-Math.min(r,Math.min(g,b));
            count++; sum+=luma; squares+=luma*luma;
            if(luma<72)shadows++;
            if(luma>=179)sun++;
            if(spread>=95)vivid++;
            if(luma>=247 || (hi>=251 && spread>40))clipped++;
            if(luma<42){deep++;continue;}
            if(luma>224){bright++;continue;}
            if(spread<18)neutral++;
            if(r-g>=4 && r-g<=48 && g-b>=2 && g-b<=38 && r-b>=12 && r-b<=76)earth++;
        }
        if(count==0)return null;
        // Dark clothing and a bright backdrop dilute the midtone palette.
        // Phase in the discount as the smaller extreme grows from 5% to 10%:
        // one sample crossing the old 10% cutoff could halve the denominator.
        double palette=count;
        if(sun>.15*count){
            double support=Math.min(1,Math.max(0,(Math.min(deep,bright)-.05*count)/(.05*count)));
            palette-=support*Math.min(.50*count,deep+bright);
        }
        double mean=sum/(double)count;
        if(mean<66 || mean>192 || squares/(double)count-mean*mean<240
                || earth<.07*palette || vivid>.20*count || clipped>.055*count)return null;
        if(neutral<.12*palette){
            // Wood and cream fabric can occupy most of a softly lit interior.
            return neutral>=.10*count && earth>=.65*count && sun<.12*count ? WINDOW : null;
        }
        if(sun>.15*count)return SUNLIGHT;
        if(neutral>.60*count && earth<.25*count)return STREET;
        if(shadows>.30*count)return WINDOW;
        return EVENING;
    }
}
