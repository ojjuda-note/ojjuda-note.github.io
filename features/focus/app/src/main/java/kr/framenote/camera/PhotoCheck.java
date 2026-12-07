package kr.framenote.camera;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.Gravity;
import android.widget.CheckBox;

/** A 48 dp checkbox target with a smaller, contrast-backed circle over the photo. */
@android.annotation.SuppressLint("AppCompatCustomView") // This control uses the app’s platform Material theme.
final class PhotoCheck extends CheckBox {
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path tick=new Path();
    PhotoCheck(Context context){
        super(context);
        setButtonDrawable(null);setBackground(null);setText("");setMinWidth(0);setMinHeight(0);
        setGravity(Gravity.CENTER);setFocusable(true);
        ink.setStrokeCap(Paint.Cap.ROUND);ink.setStrokeJoin(Paint.Join.ROUND);
    }
    @Override public void setChecked(boolean checked){
        boolean changed=isChecked()!=checked;
        super.setChecked(checked);
        // The check mark is custom drawn, with no stateful button drawable to invalidate it.
        if(changed)invalidate();
    }
    @Override protected void onDraw(Canvas canvas){
        canvas.save();canvas.translate(getWidth()*.5f,getHeight()*.5f);
        float density=getResources().getDisplayMetrics().density;canvas.scale(density,density);
        ink.setStyle(Paint.Style.FILL);ink.setColor(isChecked()?Skin.ACCENT:0xde18191c);
        canvas.drawCircle(0,0,13,ink);
        ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(1.8f);
        ink.setColor(isChecked()?Skin.DEEP:Skin.LIGHT);canvas.drawCircle(0,0,12,ink);
        if(isChecked()){
            ink.setColor(Skin.BLACK);ink.setStrokeWidth(2.2f);
            tick.rewind();tick.moveTo(-5,0);tick.lineTo(-1.5f,3.5f);tick.lineTo(5.5f,-4);
            canvas.drawPath(tick,ink);
        }
        if(isFocused()||isPressed()){ink.setColor(Skin.LIGHT);canvas.drawCircle(0,0,16,ink);}
        canvas.restore();
    }
}
