package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.*;

/** Brush operations are normalized to the image rectangle, including on foldables. */
final class StudioCanvas extends View {
    private Bitmap original,result,baseMask;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private static final class Stroke {final Path path=new Path();final boolean protect; final float size;
        Stroke(boolean protect,float size){this.protect=protect;this.size=size;}}
    private final List<Stroke> strokes=new ArrayList<>(),undone=new ArrayList<>();
    private Stroke drawing;
    boolean editing,protect;
    float brushSize=.05f, split=1;
    Runnable onChange,comparisonChanged;
    private boolean trackingHold,holdingOriginal,comparisonToggled;
    private float downX,downY;
    private final int touchSlop;
    private final Runnable showHeldOriginal=()->{
        if(trackingHold && result!=null){
            holdingOriginal=true;
            comparisonUpdated();
        }
    };
    StudioCanvas(Context c){
        super(c);
        touchSlop=ViewConfiguration.get(c).getScaledTouchSlop();
        setBackgroundColor(0xff222226);
        setContentDescription("사진 편집 미리보기");
    }
    void photos(Bitmap original,Bitmap result){
        if(this.original!=original || this.result!=result){
            stopTracking();
            comparisonToggled=false;
            this.original=original;this.result=result;
            setFocusable(result!=null);setClickable(result!=null);
            setContentDescription(result==null?"사진 편집 미리보기":"편집 사진 미리보기. 길게 눌러 원본 보기");
            comparisonUpdated();
        }else invalidate();
    }
    void setSplit(float fraction){
        float next=Math.max(0,Math.min(1,fraction));
        if(next==split && !comparisonToggled && !trackingHold)return;
        stopTracking();
        comparisonToggled=false;split=next;
        comparisonUpdated();
    }
    private float displayedSplit(){
        if(holdingOriginal)return 0;
        if(comparisonToggled)return split==0?1:0;
        return split;
    }
    boolean showingOriginal(){return result!=null && displayedSplit()==0;}
    private void comparisonUpdated(){
        invalidate();
        if(comparisonChanged!=null)comparisonChanged.run();
    }
    private void stopTracking(){
        if(trackingHold)removeCallbacks(showHeldOriginal);
        trackingHold=false;holdingOriginal=false;
    }
    private void releaseHold(){
        boolean wasHolding=holdingOriginal;
        stopTracking();
        if(wasHolding)comparisonUpdated();
    }
    void seed(Bitmap mask){clear();baseMask=mask;changed();}
    void clear(){baseMask=null;strokes.clear();undone.clear();drawing=null;invalidate();}
    boolean hasApplyRegion(){
        if(baseMask!=null)return true;
        for(Stroke stroke:strokes)if(!stroke.protect)return true;
        return false;
    }
    boolean canUndo(){return !strokes.isEmpty();}
    boolean canRedo(){return !undone.isEmpty();}
    void undo(){if(strokes.isEmpty())return;undone.add(strokes.remove(strokes.size()-1));changed();}
    void redo(){if(undone.isEmpty())return;strokes.add(undone.remove(undone.size()-1));changed();}
    private void changed(){invalidate();if(onChange!=null)onChange.run();}
    private RectF bounds(Bitmap image){
        float k=Math.min(getWidth()/(float)image.getWidth(),getHeight()/(float)image.getHeight());
        float w=image.getWidth()*k,h=image.getHeight()*k,x=(getWidth()-w)/2,y=(getHeight()-h)/2;
        return new RectF(x,y,x+w,y+h);
    }
    @Override protected void onDraw(Canvas canvas){
        if(original==null)return;
        paint.setStyle(Paint.Style.FILL);paint.setColor(Color.WHITE);
        canvas.drawBitmap(original,null,bounds(original),paint);
        if(result!=null){
            float visible=displayedSplit();
            if(visible==0)return;
            float divider=getWidth()*visible;
            int save=canvas.save();canvas.clipRect(0,0,divider,getHeight());canvas.drawColor(0xff222226);
            canvas.drawBitmap(result,null,bounds(result),paint);canvas.restoreToCount(save);
            if(visible<1){paint.setStrokeWidth(3);canvas.drawLine(divider,0,divider,getHeight(),paint);}
        }else if(editing){RectF r=bounds(original);drawStrokes(canvas,r,true,false);}
    }
    private void drawStrokes(Canvas canvas,RectF r,boolean preview,boolean protection){
        Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);pen.setStyle(Paint.Style.STROKE);pen.setStrokeCap(Paint.Cap.ROUND);pen.setStrokeJoin(Paint.Join.ROUND);
        Matrix m=new Matrix();m.setScale(r.width(),r.height());m.postTranslate(r.left,r.top);
        if(baseMask!=null&&!protection){
            Paint fill=new Paint(Paint.FILTER_BITMAP_FLAG);
            if(preview){fill.setColorFilter(new PorterDuffColorFilter(0xffef754f,PorterDuff.Mode.SRC_IN));fill.setAlpha(125);}
            canvas.drawBitmap(baseMask,null,r,fill);
        }
        for(Stroke s:strokes){
            if(preview)pen.setColor(s.protect?0x9955ddbb:0xaaed674d);
            else {pen.setColor(Color.WHITE);pen.setXfermode(s.protect!=protection?new PorterDuffXfermode(PorterDuff.Mode.CLEAR):null);}
            Path path=new Path();s.path.transform(m,path);pen.setStrokeWidth(Math.max(2,s.size*Math.min(r.width(),r.height())));canvas.drawPath(path,pen);
        }
    }
    Bitmap mask(){return mask(false);}
    Bitmap mask(boolean protectOnly){
        if((strokes.isEmpty()&&(baseMask==null||protectOnly))||original==null)return null;
        Bitmap b=Bitmap.createBitmap(original.getWidth(),original.getHeight(),Bitmap.Config.ARGB_8888);
        drawStrokes(new Canvas(b),new RectF(0,0,b.getWidth(),b.getHeight()),false,protectOnly);return b;
    }
    @Override public boolean onTouchEvent(MotionEvent e){
        if(original==null || !isEnabled())return false;
        if(result!=null)return compareGesture(e);
        if(!editing)return false;
        RectF r=bounds(original);float x=Math.max(0,Math.min(1,(e.getX()-r.left)/r.width())),y=Math.max(0,Math.min(1,(e.getY()-r.top)/r.height()));
        switch(e.getActionMasked()){
            case MotionEvent.ACTION_DOWN:
                if(!r.contains(e.getX(),e.getY()))return false;
                drawing=new Stroke(protect,brushSize);drawing.path.moveTo(x,y);drawing.path.lineTo(x+.00001f,y);strokes.add(drawing);undone.clear();break;
            case MotionEvent.ACTION_MOVE: if(drawing!=null)drawing.path.lineTo(x,y);break;
            case MotionEvent.ACTION_UP: if(drawing!=null)drawing.path.lineTo(x,y);drawing=null;changed();performClick();break;
            case MotionEvent.ACTION_CANCEL: if(drawing!=null)strokes.remove(drawing);drawing=null;break;
            default:return false;
        }
        invalidate();return true;
    }
    private boolean compareGesture(MotionEvent event){
        float x=event.getX(),y=event.getY();
        switch(event.getActionMasked()){
            case MotionEvent.ACTION_DOWN:
                releaseHold();
                Bitmap visible=x<getWidth()*displayedSplit()?result:original;
                if(!bounds(visible).contains(x,y))return false;
                downX=x;downY=y;trackingHold=true;
                postDelayed(showHeldOriginal,ViewConfiguration.getLongPressTimeout());
                return true;
            case MotionEvent.ACTION_MOVE:
                if(trackingHold && (Math.abs(x-downX)>touchSlop || Math.abs(y-downY)>touchSlop))
                    releaseHold();
                return true;
            case MotionEvent.ACTION_POINTER_DOWN:
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                releaseHold();
                return true;
            default:return false;
        }
    }
    @Override public void onCancelPendingInputEvents(){
        super.onCancelPendingInputEvents();releaseHold();
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(!focused)releaseHold();
    }
    @Override public void onVisibilityAggregated(boolean visible){
        super.onVisibilityAggregated(visible);
        if(!visible)releaseHold();
    }
    @Override protected void onWindowVisibilityChanged(int visibility){
        super.onWindowVisibilityChanged(visibility);
        if(visibility!=VISIBLE)releaseHold();
    }
    @Override protected void onDetachedFromWindow(){
        releaseHold();super.onDetachedFromWindow();
    }
    @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info){
        super.onInitializeAccessibilityNodeInfo(info);
        if(result==null)return;
        info.setClassName(android.widget.Button.class.getName());
        String state=showingOriginal()?"원본":displayedSplit()<1?"원본과 편집본 비교":"편집본";
        if(android.os.Build.VERSION.SDK_INT>=30)info.setStateDescription(state);
        else info.setContentDescription(getContentDescription()+" · "+state);
        String action=comparisonToggled?"이전 비교 화면 보기":showingOriginal()?"편집본 보기":"원본 보기";
        info.addAction(new AccessibilityNodeInfo.AccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,action));
    }
    @Override public boolean performClick(){
        if(result!=null){
            stopTracking();
            comparisonToggled=!comparisonToggled;
            comparisonUpdated();
        }
        super.performClick();return true;
    }
}
