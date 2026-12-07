package kr.framenote.camera;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.View;

/** The phone moves towards a stationary subject, rotates on a pivot, or rises as a whole. */
final class MotionCoach extends View {
    enum Move {
        CLOSER("조금 가까이"), BACK("조금 멀리"), TILT_UP("위를 향하게"), TILT_DOWN("아래를 향하게"),
        RAISE("폰을 높게"), LOWER("폰을 낮게"), LEFT("왼쪽으로"), RIGHT("오른쪽으로"), SIDE_STEP("옆으로 조금"), LEVEL("수평 맞추기");
        final String label;
        Move(String label){this.label=label;}
    }
    static final int INK=Skin.LIGHT,ACCENT=Skin.ACCENT,GHOST=0xffa1a5a8;
    private final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
    private Move move;
    private boolean animated;
    private long started;
    MotionCoach(Context context){
        super(context);pen.setStrokeCap(Paint.Cap.ROUND);pen.setStrokeJoin(Paint.Join.ROUND);
        setVisibility(GONE);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
    }
    void show(Move next,boolean economy){
        boolean animate=next!=null&&!economy&&ValueAnimator.areAnimatorsEnabled();
        if(next==move&&animate==animated)return;
        move=next;animated=animate;started=SystemClock.uptimeMillis();
        setContentDescription(next==null?null:"촬영 동작 · "+next.label);
        setVisibility(next==null?GONE:VISIBLE);invalidate();
    }
    @Override protected void onDraw(Canvas c){
        if(move==null)return;
        float elapsed=((SystemClock.uptimeMillis()-started)%1450)/1100f;
        float t=animated?Math.min(1f,elapsed):1f;
        c.save();c.scale(getWidth()/94f,getHeight()/61f);drawCue(c,move,t*t*(3-2*t));c.restore();
        if(animated&&isShown()&&getWindowVisibility()==VISIBLE)postInvalidateDelayed(70);
    }
    private void line(Canvas c,float x,float y,float bx,float by,int color,float width){
        pen.setColor(color);pen.setStrokeWidth(width);c.drawLine(x,y,bx,by,pen);
    }
    private void arrow(Canvas c,float x,float y,float bx,float by){
        float a=(float)Math.atan2(by-y,bx-x);
        line(c,x,y,bx,by,ACCENT,2);
        for(int side=-1;side<=1;side+=2){
            double angle=a+side*.66;
            line(c,bx,by,bx-5*(float)Math.cos(angle),by-5*(float)Math.sin(angle),ACCENT,2);
        }
    }
    private void phone(Canvas c,float x,float y,float turn,int color){
        c.save();c.rotate(turn,x,y);pen.setStyle(Paint.Style.STROKE);pen.setStrokeWidth(2);pen.setColor(color);
        c.drawRoundRect(x-4,y-9,x+4,y+9,2,2,pen);line(c,x-1,y-6,x+1,y-6,color,1);c.restore();
    }
    void drawCue(Canvas c,Move action,float t){
        pen.setStyle(Paint.Style.FILL);pen.setColor(Skin.GLASS);c.drawRoundRect(0,0,94,61,10,10,pen);
        pen.setStyle(Paint.Style.STROKE);
        if(action==Move.CLOSER||action==Move.BACK){
            boolean closer=action==Move.CLOSER;
            pen.setColor(INK);pen.setStrokeWidth(2);c.drawCircle(72,15,3.4f,pen);
            c.drawArc(64,21,80,37,190,160,false,pen);
            float a=closer?18:46,b=closer?46:18;
            phone(c,a,21,0,GHOST);phone(c,a+(b-a)*t,21,0,INK);arrow(c,a,36,b,36);
        }else if(action==Move.TILT_UP||action==Move.TILT_DOWN){
            int sign=action==Move.TILT_UP?-1:1;
            phone(c,37,22,0,GHOST);phone(c,37,22,sign*34*t,INK);
            c.save();c.rotate(sign*34*t,37,22);line(c,42,17,51,17,INK,1.3f);c.restore();
            pen.setStyle(Paint.Style.STROKE);pen.setColor(ACCENT);pen.setStrokeWidth(2);
            c.drawArc(27,8,59,36,sign<0?-53:0,53,false,pen);
            double angle=Math.toRadians(45*sign);
            float x=43+16*(float)Math.cos(angle),y=22+14*(float)Math.sin(angle);
            arrow(c,x+3.4f,y-sign*4,x,y);
        }else if(action==Move.SIDE_STEP){
            phone(c,47,20,0,GHOST);phone(c,47-10*t,20,0,INK);
            arrow(c,35,36,24,36);arrow(c,55,36,66,36);
        }else if(action==Move.LEVEL){
            line(c,26,33,68,33,GHOST,1);phone(c,47,20,-27,GHOST);phone(c,47,20,-27*(1-t),INK);
            arrow(c,53,10,61,15);
        }else if(action==Move.RAISE||action==Move.LOWER){
            boolean up=action==Move.RAISE;float a=up?29:13,b=up?13:29;
            phone(c,39,a,0,GHOST);phone(c,39,a+(b-a)*t,0,INK);
            arrow(c,54,a,54,b);line(c,27,40,65,40,GHOST,1);
        }else{
            boolean left=action==Move.LEFT;float a=left?58:35,b=left?35:58;
            phone(c,a,19,0,GHOST);phone(c,a+(b-a)*t,19,0,INK);arrow(c,a,34,b,34);
        }
        pen.setStyle(Paint.Style.FILL);pen.setColor(INK);pen.setTextSize(11);pen.setTypeface(Typeface.DEFAULT_BOLD);pen.setTextAlign(Paint.Align.CENTER);
        c.drawText(action.label,47,54,pen);
    }
}
