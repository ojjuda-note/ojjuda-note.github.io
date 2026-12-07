package kr.framenote.camera;

/** Hold a direction through noisy measurements and clear it as soon as framing fits. */
final class CompositionHint {
    private String pending="", shown="";
    private int scene=Integer.MIN_VALUE;
    private long since;
    MotionCoach.Move move;

    void reset(){scene=Integer.MIN_VALUE;shown=pending="";move=null;}

    String select(int nextScene,String instruction,MotionCoach.Move nextMove,long now){
        String next=instruction==null?"":instruction;
        if(scene!=nextScene||next.isEmpty()){
            scene=nextScene;shown=pending=next;since=now;move=next.isEmpty()?null:nextMove;
        }else if(!next.equals(pending)){
            pending=next;since=now;
        }else if(now-since>=350){
            shown=next;move=nextMove;
        }
        return shown;
    }
}
