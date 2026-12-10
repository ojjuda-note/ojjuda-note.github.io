package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PointF;
import android.graphics.RectF;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

/** Normalized points always refer to photo pixels, including when the photo is letterboxed. */
final class DetailFrame extends View {
    interface Placement { void at(float x,float y); }
    private final Placement placement;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final RectF bounds=new RectF();
    private Bitmap image;
    private PointF point;
    private float radius;
    private boolean placing;

    DetailFrame(Context context,Placement placement){
        super(context);
        this.placement=placement;
        setBackgroundColor(Color.BLACK);
        setContentDescription("상세보정 미리보기");
    }

    void display(Bitmap image,PointF point,float radius,boolean placing){
        this.image=image;
        this.point=point;
        this.radius=radius;
        this.placing=placing;
        setFocusable(placing);
        setClickable(placing);
        invalidate();
    }

    static RectF area(int width,int height,int photoWidth,int photoHeight){
        if(width<=0||height<=0||photoWidth<=0||photoHeight<=0)return new RectF();
        float scale=Math.min(width/(float)photoWidth,height/(float)photoHeight);
        float w=photoWidth*scale,h=photoHeight*scale;
        return new RectF((width-w)/2,(height-h)/2,(width+w)/2,(height+h)/2);
    }

    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        if(image==null)return;
        bounds.set(area(getWidth(),getHeight(),image.getWidth(),image.getHeight()));
        paint.setStyle(Paint.Style.FILL);paint.setColor(Color.WHITE);
        canvas.drawBitmap(image,null,bounds,paint);
        if(!placing||point==null)return;
        float x=bounds.left+point.x*bounds.width();
        float y=bounds.top+point.y*bounds.height();
        float r=radius*bounds.width();
        int clip=canvas.save();
        canvas.clipRect(bounds);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Skin.dp(getContext(),3));paint.setColor(0x99000000);
        canvas.drawCircle(x,y,r,paint);
        paint.setStrokeWidth(Skin.dp(getContext(),1));paint.setColor(Skin.ACCENT);
        canvas.drawCircle(x,y,r,paint);
        canvas.drawLine(x-7,y,x+7,y,paint);canvas.drawLine(x,y-7,x,y+7,paint);
        canvas.restoreToCount(clip);
    }

    @Override public boolean onTouchEvent(MotionEvent e){
        if(!placing||image==null)return false;
        if(e.getActionMasked()==MotionEvent.ACTION_UP && bounds.contains(e.getX(),e.getY())){
            placement.at((e.getX()-bounds.left)/bounds.width(),(e.getY()-bounds.top)/bounds.height());
            performClick();
        }
        return true;
    }

    @Override public boolean performClick(){
        super.performClick();
        return true;
    }

    @Override public boolean onKeyDown(int key,KeyEvent event){
        if(placing){
            float x=point==null?.5f:point.x,y=point==null?.5f:point.y;
            switch(key){
                case KeyEvent.KEYCODE_DPAD_LEFT: x-=.015f;break;
                case KeyEvent.KEYCODE_DPAD_RIGHT: x+=.015f;break;
                case KeyEvent.KEYCODE_DPAD_UP: y-=.015f;break;
                case KeyEvent.KEYCODE_DPAD_DOWN: y+=.015f;break;
                case KeyEvent.KEYCODE_DPAD_CENTER: break;
                default:return super.onKeyDown(key,event);
            }
            placement.at(Math.max(0,Math.min(1,x)),Math.max(0,Math.min(1,y)));
            return true;
        }
        return super.onKeyDown(key,event);
    }
}
