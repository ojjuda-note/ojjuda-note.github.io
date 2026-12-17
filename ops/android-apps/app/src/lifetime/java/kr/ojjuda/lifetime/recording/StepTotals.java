package kr.ojjuda.lifetime.recording;

/** A single day's live total. Imported snapshots establish a floor, never a second sum. */
final class StepTotals {
    static int offset(int prior,int local,int imported){
        return Math.max(prior,Math.max(0,imported-local));
    }
    static int selected(int local,int imported,int offset){
        return Math.min(200000,Math.max(imported,Math.max(0,local)+offset));
    }
}
