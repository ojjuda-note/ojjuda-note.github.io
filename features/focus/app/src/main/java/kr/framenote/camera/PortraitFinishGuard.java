package kr.framenote.camera;

/** Check the proposed finish against the original texture in the AI-detected facial regions.
 * The samples still share coordinates here, before any shape adjustment or JPEG encoding. */
final class PortraitFinishGuard {
    static final int HALO=3;

    private PortraitFinishGuard() {}

    static boolean apply(int[] source, int sourceOffset, byte[] shifts, byte[] limited,
                         int width, int rows, int[] output) {
        // Recheck the axial and diagonal neighbours after each set of reductions. The
        // outgoing row halos keep the decisions identical on both sides of a strip boundary.
        constrainRows(source,sourceOffset,shifts,HALO,limited,HALO-1,width,-2,rows+2);
        constrainRows(source,sourceOffset,limited,HALO-1,shifts,HALO,width,-1,rows+1);
        boolean changed=false;
        for (int y=0; y<rows; y++) {
            int row=y*width;
            for (int x=1; x<width-1; x++) {
                int p=sourceOffset+row+x;
                int shift=bounded(source,p,shifts,row+HALO*width+x,width);
                if (shift==0) continue;
                // The original proposal fits every channel. Reducing its magnitude retains hue and alpha.
                output[row+x]=source[p]+shift*0x010101;
                changed=true;
            }
        }
        return changed;
    }

    private static void constrainRows(int[] source, int sourceOffset, byte[] input, int inHalo,
                                      byte[] output, int outHalo, int width, int first, int end) {
        for(int y=first; y<end; y++) {
            int out=(y+outHalo)*width, in=(y+inHalo)*width;
            output[out]=output[out+width-1]=0;
            for (int x=1; x<width-1; x++)
                output[out+x]=(byte)bounded(source,sourceOffset+y*width+x,input,in+x,width);
        }
    }

    private static int bounded(int[] source, int p, byte[] shifts, int index, int width) {
        int shift=shifts[index];
        if (shift==0) return 0;
        int light=Portrait.luminance(source[p]);
        int left=Portrait.luminance(source[p-1]), right=Portrait.luminance(source[p+1]);
        int up=Portrait.luminance(source[p-width]), down=Portrait.luminance(source[p+width]);
        int low=Math.min(Math.min(left,right),Math.min(up,down));
        int high=Math.max(Math.max(left,right),Math.max(up,down));
        // Keep a tied ridge or valley from turning into a one-pixel spot.
        boolean tiedEdge=low!=high && (light==low || light==high);
        int limit=Math.abs(shift), direction=Integer.signum(shift);
        limit=limitAgainst(light-left,shifts[index-1],direction,limit,tiedEdge);
        limit=limitAgainst(light-right,shifts[index+1],direction,limit,tiedEdge);
        limit=limitAgainst(light-up,shifts[index-width],direction,limit,tiedEdge);
        limit=limitAgainst(light-down,shifts[index+width],direction,limit,tiedEdge);
        // Eyelids, the folds beside a smile, and fine skin texture need not run along the pixel grid.
        if (limit>0) {
            limit=keepDiagonal(light,source[p-width-1],shifts[index-width-1],direction,limit);
            limit=keepDiagonal(light,source[p-width+1],shifts[index-width+1],direction,limit);
            limit=keepDiagonal(light,source[p+width-1],shifts[index+width-1],direction,limit);
            limit=keepDiagonal(light,source[p+width+1],shifts[index+width+1],direction,limit);
        }
        return direction*limit;
    }

    private static int keepDiagonal(int light, int neighbor, int adjacentShift, int direction, int limit) {
        if (limit==0 || direction*adjacentShift>=limit) return limit;
        int gap=direction*(Portrait.luminance(neighbor)-light);
        if (gap<=0) return limit;
        // Retain at least one original level only where this proposal approaches the other pixel.
        return Math.min(limit,Math.max(0,gap-1+direction*adjacentShift));
    }

    private static int limitAgainst(int step, int adjacentShift, int direction, int limit, boolean tiedEdge) {
        if (limit==0 || direction*adjacentShift>=limit) return limit;
        // A smooth lift stays intact. Small, isolated corrections must not carve a contour
        // out of flat skin, reverse a faint crease or remove its last level of contrast.
        int budget=step==0 && tiedEdge ? 0 : Math.max(1,(Math.abs(step)+2)/4);
        if (direction*step<0) budget=Math.min(budget,Math.abs(step)-1);
        return Math.min(limit,Math.max(0,direction*adjacentShift+budget));
    }
}
