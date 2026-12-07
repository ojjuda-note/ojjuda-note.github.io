package kr.framenote.camera;

import android.content.Context;
import android.graphics.drawable.InsetDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;

/** Fits chrome around the live surface, keeping viewfinder, guides and touch targets in one coordinate space. */
final class CaptureLayout extends FrameLayout {
    boolean landscape;
    int filterOverlap, overlayTop, overlayBottom, overlayRight;
    private Toolbar header;
    private View viewport, filters, hint;
    private ShutterBar shutterBar;

    Runnable visibilityChanged;
    @Override public void onVisibilityAggregated(boolean isVisible){
        super.onVisibilityAggregated(isVisible);
        if(visibilityChanged!=null)visibilityChanged.run();
    }
    @Override protected void onWindowVisibilityChanged(int visibility){
        super.onWindowVisibilityChanged(visibility);
        if(visibilityChanged!=null)visibilityChanged.run();
    }

    CaptureLayout(Context context) { super(context); }

    void attach(Toolbar header, View viewport, View filters, View hint, ShutterBar shutterBar) {
        this.header=header; this.viewport=viewport;
        this.filters=filters; this.hint=hint; this.shutterBar=shutterBar;
        int inset=dp(2);
        for(int i=0;i<header.getChildCount();i++){
            header.getChildAt(i).setBackground(new InsetDrawable(
                    Skin.button(getContext(),Skin.GLASS,0,24),inset,inset,inset,inset));
        }
        addView(viewport); addView(header); addView(filters); addView(hint); addView(shutterBar);
    }

    private int dp(int value) { return Skin.dp(getContext(),value); }

    private static void position(View child,int x,int y,int width,int height) {
        LayoutParams p=(LayoutParams)child.getLayoutParams();
        p.gravity=Gravity.LEFT|Gravity.TOP;
        p.setMargins(x,y,0,0);
        p.width=width; p.height=height;
    }

    private static int contentWidth(View child,int available,int height,int minimum) {
        child.measure(MeasureSpec.makeMeasureSpec(available,MeasureSpec.AT_MOST),
                MeasureSpec.makeMeasureSpec(height,MeasureSpec.EXACTLY));
        return Math.min(available,Math.max(minimum,child.getMeasuredWidth()));
    }

    static final class Toolbar extends FrameLayout {
        boolean stacked;
        Toolbar(Context context) { super(context); }

        private int columns(int width) {
            return Math.min(getChildCount()-1,Math.max(1,width/Skin.dp(getContext(),48)));
        }

        int desiredHeight(int width) {
            return Skin.dp(getContext(),stacked?96:56);
        }

        @Override protected void onMeasure(int ws,int hs) {
            int w=MeasureSpec.getSize(ws),h=MeasureSpec.getSize(hs);
            int target=Skin.dp(getContext(),48);
            int pad=Skin.dp(getContext(),6);
            int cols=stacked?columns(w):getChildCount()-1;
            int iconStart=stacked?(w-cols*target)/2:w-pad-cols*target;
            int space=Math.max(0,stacked?w-2*pad:iconStart-2*pad);
            int identityWidth=contentWidth(getChildAt(0),space,target,target);
            position(getChildAt(0),stacked?(w-identityWidth)/2:2*pad,stacked?0:(h-target)/2,identityWidth,target);
            for(int i=1;i<getChildCount();i++){
                int index=i-1;
                int top=stacked?target*(1+index/cols):(h-target)/2;
                position(getChildAt(i),iconStart+(index%cols)*target,top,target,target);
            }
            super.onMeasure(ws,hs);
        }
    }

    static final class ShutterBar extends FrameLayout {
        ShutterBar(Context context) { super(context); }
        int desiredHeight(int width) {
            return Skin.dp(getContext(),width<Skin.dp(getContext(),238)?132:80);
        }

        @Override protected void onMeasure(int ws,int hs) {
            int w=MeasureSpec.getSize(ws),h=MeasureSpec.getSize(hs);
            int shutter=Skin.dp(getContext(),73),button=Skin.dp(getContext(),48);
            int mode=Math.min(Skin.dp(getContext(),66),Math.max(button,w-2*button));
            boolean stack=w<Skin.dp(getContext(),238);
            int buttonY=stack?h-button:(h-button)/2;
            int pad=stack?Math.min(Skin.dp(getContext(),8),Math.max(0,(w-mode-2*button)/4)):
                    Math.min(Skin.dp(getContext(),24),Math.max(0,(w-shutter-mode-2*button)/8));
            int flip=w-pad-button;
            int shutterX=stack?(w-shutter)/2:Math.min((w-shutter)/2,flip-mode-shutter-2*pad);
            int modeX=stack?(w-mode)/2:(shutterX+shutter+flip-mode)/2;
            position(getChildAt(0),shutterX,stack?0:(h-shutter)/2,shutter,shutter);
            position(getChildAt(1),pad,buttonY,button,button);
            position(getChildAt(2),flip,buttonY,button,button);
            position(getChildAt(3),modeX,buttonY,mode,button);
            super.onMeasure(ws,hs);
        }
    }

    @Override protected void onMeasure(int ws,int hs) {
        int w=Math.max(0,MeasureSpec.getSize(ws)-getPaddingLeft()-getPaddingRight());
        int h=Math.max(0,MeasureSpec.getSize(hs)-getPaddingTop()-getPaddingBottom());
        boolean wide=w>h && w>=dp(440);
        landscape=wide;
        // Use a two-row shutter group when there is enough height, even on a narrow phone.
        int panelW=wide?Math.min(w,dp(h<dp(270)?248:h<dp(328)?200:152)):w;
        int x=w-panelW;
        overlayRight=wide?panelW:0;
        header.stacked=wide && h>=dp(270);
        int headerH=Math.min(h,header.desiredHeight(wide?panelW:w));
        int bodyH=h-headerH;
        int barH=Math.min(bodyH,shutterBar.desiredHeight(panelW));
        int hintH=Math.min(bodyH-barH,dp(wide?44:48));
        int filtersH=Math.min(bodyH-barH-(wide?hintH:0),dp(wide?62:70));
        overlayTop=wide?0:headerH;
        overlayBottom=wide?0:barH+hintH;
        // All anchors depend on window size, never on whether the filter palette is open.
        int shutterY=wide?headerH+(bodyH-filtersH-hintH-barH)/2+filtersH+hintH:h-barH;
        int hintY=shutterY-hintH;
        int filtersY=(wide?hintY:shutterY)-filtersH;
        filterOverlap=wide?0:Math.max(0,filtersH-hintH);

        position(header,x,0,wide?panelW:w,headerH);
        position(viewport,0,0,w,h);
        hint.setVisibility(!wide && filters.getVisibility()==VISIBLE ? INVISIBLE : VISIBLE);
        int hintPad=dp(wide?4:14);
        if(hint.getPaddingLeft()!=hintPad)hint.setPadding(hintPad,0,hintPad,0);
        position(filters,x,filtersY,panelW,filtersH);
        int hintWidth=contentWidth(hint,panelW,hintH,dp(48));
        position(hint,x+(panelW-hintWidth)/2,hintY,hintWidth,hintH);
        position(shutterBar,x,shutterY,panelW,barH);
        super.onMeasure(ws,hs);
    }
}
