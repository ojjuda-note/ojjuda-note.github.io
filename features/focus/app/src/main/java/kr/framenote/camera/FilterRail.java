package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Arrays;
import java.util.LinkedHashSet;

/** Pinned automatic look and a scrollable contact sheet above the shutter. */
final class FilterRail extends LinearLayout {
    private static final int SAMPLE_EDGE=96;
    private final MainActivity camera;
    final HorizontalScrollView scroll;
    final LinearLayout choices;
    final Swatch automatic;
    private final Bitmap example;
    private final Rect crop=new Rect(),output=new Rect(0,0,SAMPLE_EDGE,SAMPLE_EDGE);
    private final Paint resize=new Paint(Paint.FILTER_BITMAP_FLAG);
    private long nextFrame;
    private int widthPerTile,selected=-1;
    private boolean reveal;

    FilterRail(MainActivity camera){
        super(camera);this.camera=camera;
        setBackground(Skin.box(camera,Skin.GLASS,0,13));setClickable(true);
        setOrientation(HORIZONTAL);setGravity(Gravity.CENTER_VERTICAL);
        setPadding(camera.dp(10),camera.dp(3),camera.dp(6),camera.dp(3));
        setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        example=FilterPicker.example(camera);
        automatic=new Swatch(null);
        addView(automatic,new LayoutParams(camera.dp(76),-1));
        scroll=new HorizontalScrollView(camera);scroll.setHorizontalScrollBarEnabled(false);
        scroll.setHorizontalFadingEdgeEnabled(true);scroll.setFadingEdgeLength(camera.dp(5));
        choices=new LinearLayout(camera);choices.setOrientation(HORIZONTAL);
        scroll.addView(choices);addView(scroll,new LayoutParams(0,-1,1));
        LinkedHashSet<CameraFilter> order=new LinkedHashSet<>(Arrays.asList(
                CameraFilter.ORIGINAL,CameraFilter.REYES,CameraFilter.RETRO77,CameraFilter.LARK,CameraFilter.PEACH));
        order.addAll(Arrays.asList(CameraFilter.values()));
        for(CameraFilter f:order){
            Swatch tile=new Swatch(f);
            LayoutParams lp=new LayoutParams(camera.dp(76),-1);lp.leftMargin=camera.dp(7);
            choices.addView(tile,lp);
        }
        select(camera.style);
    }

    final class Swatch extends FrameLayout {
        final ImageView photo;
        final TextView caption;
        final int key;
        Swatch(CameraFilter filter){
            super(camera);key=filter==null?0:filter.key;setTag(key);
            int inset=camera.dp(3);setPadding(inset,0,inset,0);
            setClipToOutline(true);setFocusable(true);
            String name=filter==null?"자동 색감":filter.title;
            setContentDescription(filter==null?"오쭈다 자동":name+" 필터");
            photo=new ImageView(camera);photo.setImageBitmap(example);
            photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
            if(filter!=null)photo.setColorFilter(filter.color());
            photo.setBackground(Skin.box(camera,Skin.PANEL,0,9));photo.setClipToOutline(true);
            FrameLayout.LayoutParams imageArea=new FrameLayout.LayoutParams(-1,-1);
            imageArea.setMargins(inset,inset,inset,camera.dp(21));addView(photo,imageArea);
            caption=Skin.text(camera,name,12,Skin.LIGHT,true);caption.setGravity(Gravity.CENTER);
            caption.setSingleLine(true);caption.setEllipsize(TextUtils.TruncateAt.END);
            caption.setBackgroundColor(android.graphics.Color.TRANSPARENT);
            addView(caption,new FrameLayout.LayoutParams(-1,camera.dp(21),Gravity.BOTTOM));
            photo.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            caption.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            highlight(false);setOnClickListener(v->camera.chooseLook(key));
        }
        void highlight(boolean on){
            setSelected(on);
            setBackground(Skin.button(camera,android.graphics.Color.TRANSPARENT,0,10));
            photo.setForeground(on?Skin.box(camera,android.graphics.Color.TRANSPARENT,Skin.ACCENT,9):null);
            caption.setTextColor(on?Skin.ACCENT:Skin.LIGHT);
        }
    }

    private Swatch swatch(int key){
        return key==0?automatic:choices.findViewWithTag(key);
    }
    void select(int key){
        if(selected==key)return;
        if(selected>=0)swatch(selected).highlight(false);
        selected=key;swatch(key).highlight(true);reveal=true;requestLayout();
    }
    @Override protected void onMeasure(int width,int height){
        int available=MeasureSpec.getSize(width)-getPaddingLeft()-getPaddingRight()-camera.dp(25);
        int target=Math.max(camera.dp(60),Math.min(camera.dp(88),available/4));
        if(target!=widthPerTile){
            widthPerTile=target;automatic.getLayoutParams().width=target;
            for(int i=0;i<choices.getChildCount();i++)choices.getChildAt(i).getLayoutParams().width=target;
            choices.forceLayout();reveal=true;
        }
        super.onMeasure(width,height);
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        super.onLayout(changed,l,t,r,b);
        if(!reveal)return;
        reveal=false;
        if(selected==0){scroll.scrollTo(0,0);return;}
        View tile=swatch(selected);int left=scroll.getScrollX(),right=left+scroll.getWidth();
        if(tile.getLeft()<left)scroll.scrollTo(tile.getLeft()-camera.dp(4),0);
        else if(tile.getRight()>right)scroll.scrollTo(tile.getRight()-scroll.getWidth()+camera.dp(4),0);
    }
    @Override protected void onVisibilityChanged(View changedView, int visibility) {
        super.onVisibilityChanged(changedView, visibility);
        if (visibility == VISIBLE) reveal = true;
    }
    boolean frameDue(){
        if (getVisibility() != VISIBLE) return false;
        long now=SystemClock.elapsedRealtime();
        if(now<nextFrame)return false;
        nextFrame=now+(camera.batterySaver?2400:1000);return true;
    }
    void showFrame(Bitmap source){
        int w=source.getWidth(),h=source.getHeight(),s=Math.min(w,h);
        int x=(w-s)/2,y=(h-s)/2;crop.set(x,y,x+s,y+s);
        Bitmap frame=Bitmap.createBitmap(SAMPLE_EDGE,SAMPLE_EDGE,Bitmap.Config.ARGB_8888);
        new Canvas(frame).drawBitmap(source,crop,output,resize);
        bind(frame);
    }
    private void bind(Bitmap image){
        automatic.photo.setImageBitmap(image);
        for(int i=0;i<choices.getChildCount();i++)((Swatch)choices.getChildAt(i)).photo.setImageBitmap(image);
    }
    void clearFrame(){nextFrame=0;bind(example);}
}
