package kr.framenote.camera;

enum VenueScene {
    CAFE("카페 실내", EditorialTone.CAFE), ROOM("숙소 객실", EditorialTone.ROOM),
    LODGE("별장형 숙소 외관", EditorialTone.LODGE);

    final String label;
    final EditorialTone tone;
    VenueScene(String label, EditorialTone tone) {
        this.label=label;
        this.tone=tone;
    }

    /** Linear weights trained on normalized TinyCLIP embeddings, with a fourth background class. */
    static final class Detector {
        final float[][] weights=new float[4][513];
        private static final VenueScene[] SCENES=VenueScene.values();
        private VenueScene candidate;
        private int votes;

        private VenueScene classify(float[] vector,float norm) {
            if(!(norm>0))return null;
            float best=Float.NEGATIVE_INFINITY,second=Float.NEGATIVE_INFINITY;
            int index=-1;
            for(int i=0;i<weights.length;i++){
                float dot=0;
                for(int j=0;j<vector.length;j++)dot+=vector[j]*weights[i][j];
                float score=dot/norm+weights[i][vector.length];
                if(score>best){second=best;best=score;index=i;}
                else if(score>second)second=score;
            }
            return index>=0&&index<SCENES.length&&best>=.49f&&best-second>=.13f?SCENES[index]:null;
        }

        void observe(float[] vector,float norm) {
            VenueScene next=classify(vector,norm);
            votes=next==null?0:next==candidate?Math.min(2,votes+1):1;
            candidate=next;
        }
        void reset(){candidate=null;votes=0;}
        boolean pending(){return votes==1;}
        VenueScene confirmed(){return votes==2?candidate:null;}
    }
}
