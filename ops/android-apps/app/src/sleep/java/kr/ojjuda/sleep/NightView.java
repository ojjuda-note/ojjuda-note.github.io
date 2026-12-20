package kr.ojjuda.sleep;

import android.content.Context;
import android.graphics.*;
import android.os.SystemClock;
import android.view.View;

final class NightView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Theme theme;
    private final int amber;
    private final long start = SystemClock.elapsedRealtime();
    private float x,y,r;
    private Shader glow;
    private final Path hills = new Path();

    NightView(Context context, Theme item) {
        super(context);
        theme=item;
        amber=Color.parseColor(item.color);
    }

    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH) {
        x=w*(.35f+.05f*(theme.seed%7));
        y=h*.29f;
        r=Math.max(1,Math.min(w,h)*(.065f+.009f*(theme.seed%5)));
        glow=new RadialGradient(x,y,6*r,amber,Color.BLACK,Shader.TileMode.CLAMP);
        hills.reset();
        hills.moveTo(0,h);
        for (int i=0;i<=w+4;i+=4) {
            double a=9.0*i/w+theme.seed;
            hills.lineTo(i,h*(float)(.5+.05*Math.sin(a)+.022*Math.cos(a*2.8)+.004*Math.sin(a*17)));
        }
        hills.lineTo(w,h);
        hills.close();
    }

    @Override protected void onDraw(Canvas canvas) {
        int w=getWidth(), h=getHeight();
        float t=(SystemClock.elapsedRealtime()-start)/1000f;
        paint.setShader(glow);
        paint.setAlpha(85);
        canvas.drawRect(0,0,w,h,paint);
        paint.setShader(null);
        paint.setColor(amber);
        canvas.drawCircle(x,y,r,paint);
        paint.setColor(0xff0e0502);
        canvas.drawPath(hills,paint);
        paint.setColor(amber);
        paint.setStrokeWidth(Math.max(1,r*.01f));
        for (int i=1;i<=130;i++) {
            double a=i*73.17+theme.seed;
            float u=(float)(a*.717%1),v=(float)(a*.317%1);
            float phase=(float)(t*(.22+v)+a);
            paint.setAlpha((int)(30+24*Math.cos(phase)));
            switch (theme.motion) {
                case "rain":
                    float b=h*((v+t*(.18f+.18f*u))%1);
                    canvas.drawLine(u*w,b,u*w-r*.04f,b+r*.28f,paint);
                    break;
                case "tide":
                    float px=x+(u-.5f)*r*(1+4*v)+(float)Math.sin(phase)*r*.3f;
                    float py=h*(.65f+v*.35f);
                    canvas.drawLine(px,py,px+r*.24f,py,paint);
                    break;
                case "halo":
                    if (i<=5) {
                        paint.setStyle(Paint.Style.STROKE);
                        canvas.drawCircle(x,y,r*(1+(i+t*.09f)%5),paint);
                        paint.setStyle(Paint.Style.FILL);
                        break;
                    }
                    // Remaining specks share the still sky.
                default:
                    float rise="ember".equals(theme.motion)?.08f:"glow".equals(theme.motion)?.016f:0;
                    float drift="drift".equals(theme.motion)?.024f:0;
                    canvas.drawCircle(w*((u+t*drift)%1),h*(1-(v+rise*t)%1)+r*.12f*(float)Math.sin(phase),
                            Math.max(1,r*u*("glow".equals(theme.motion)?.08f:.023f)),paint);
            }
        }
        postInvalidateOnAnimation();
    }
}
