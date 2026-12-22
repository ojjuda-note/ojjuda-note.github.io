package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;

final class Skin {
    static final int DARK=0xff101117, PANEL=0xff23212e, LIGHT=0xfffaf8ff, MUTED=0xffc9c5d6;
    static final int ACCENT=0xffd5b6ff, AMBER=ACCENT, LINE=0xff4a4559;
    static final int STUDIO_ACCENT=0xffd9c0ff, STUDIO_ON_ACCENT=0xff30164d;
    static final int GLASS=0xe0221e30, GLASS_EDGE=0x42ffffff;
    static final int PAPER=0xfff7f5fa, CARD=0xffffffff, BORDER=0xffe2dcec;
    static final int BLACK=0xff241f30, SECONDARY=0xff635a70, DEEP=0xff67379c;

    static int dp(Context c,float n){return Math.round(c.getResources().getDisplayMetrics().density*n);}
    static GradientDrawable box(Context c,int fill,int border,float radius){
        GradientDrawable d=new GradientDrawable();d.setColor(fill);d.setCornerRadius(dp(c,radius));
        if(border!=0)d.setStroke(dp(c,1),border);return d;
    }
    static Drawable button(Context c,int fill,int border,float radius){
        return new RippleDrawable(ColorStateList.valueOf(0x409e83c3),box(c,fill,border,radius),box(c,Color.WHITE,0,radius));
    }
    static Drawable icon(Context c,int res,int color,int size){
        Drawable d=c.getDrawable(res).mutate();d.setTint(color);int px=dp(c,size);d.setBounds(0,0,px,px);return d;
    }
    static void iconText(TextView v,int res,int tint,int size){
        v.setCompoundDrawablesRelative(icon(v.getContext(),res,tint,size),null,null,null);
        v.setCompoundDrawablePadding(dp(v.getContext(),7));
    }
    static TextView text(Context c,String value,float size,int color,boolean bold){
        TextView t=new TextView(c);t.setText(value);t.setTextSize(size);t.setTextColor(color);t.setIncludeFontPadding(false);
        t.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));
        t.setLetterSpacing(bold?-.018f:0f);t.setGravity(Gravity.CENTER_VERTICAL);return t;
    }
    static ImageButton tool(Context c,int res,String desc){
        ImageButton b=new ImageButton(c);b.setImageDrawable(icon(c,res,LIGHT,22));b.setScaleType(ImageView.ScaleType.CENTER);
        b.setContentDescription(desc);b.setTooltipText(desc);b.setBackground(button(c,Color.TRANSPARENT,0,24));return b;
    }
    static Drawable shutter(Context c){
        GradientDrawable surface=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xffffffff,0xfffaf8ff,0xffe5d7fb});
        surface.setCornerRadius(dp(c,44));surface.setStroke(dp(c,1),0xffffffff);
        return new RippleDrawable(ColorStateList.valueOf(0x663e494c),surface,null);
    }
    static Drawable recordButton(Context c,boolean filming){
        GradientDrawable ring=box(c,0x72000000,LIGHT,40);
        GradientDrawable core=box(c,0xffed5957,0,filming?5:40);
        LayerDrawable layers=new LayerDrawable(new Drawable[]{ring,core});
        int side=dp(c,filming?25:54);
        layers.setLayerSize(1,side,side);
        layers.setLayerGravity(1,Gravity.CENTER);
        return new RippleDrawable(ColorStateList.valueOf(0x50ffffff),layers,box(c,Color.WHITE,0,40));
    }
    static void bottomDialog(Activity activity,AlertDialog dialog){
        dialog.show();Window win=dialog.getWindow();if(win==null)return;
        boolean paper=FocusMenu.onPaper(activity);
        int fill=paper?CARD:PANEL;
        int accent=paper?DEEP:ACCENT;
        win.setBackgroundDrawable(box(activity,fill,0,18));win.setGravity(Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
        WindowManager.LayoutParams p=win.getAttributes();p.width=Math.min(activity.getResources().getDisplayMetrics().widthPixels-dp(activity,16),dp(activity,544));p.y=dp(activity,8);p.dimAmount=.63f;win.setAttributes(p);
        TextView message=dialog.findViewById(android.R.id.message);
        if(message!=null){message.setTextSize(15);message.setLineSpacing(dp(activity,3),1);}
        FocusMenu.styleList(activity,dialog.getListView());
        for(int which:new int[]{AlertDialog.BUTTON_POSITIVE,AlertDialog.BUTTON_NEGATIVE,AlertDialog.BUTTON_NEUTRAL}){
            Button button=dialog.getButton(which);
            if(button==null||button.getVisibility()!=View.VISIBLE)continue;
            boolean primary=which==AlertDialog.BUTTON_POSITIVE;
            button.setAllCaps(false);
            button.setTextSize(14);
            button.setTextColor(primary?(paper?LIGHT:BLACK):(paper?SECONDARY:MUTED));
            button.setMinHeight(dp(activity,48));
            button.setBackground(new InsetDrawable(button(activity,primary?accent:Color.TRANSPARENT,0,12),
                    dp(activity,2),dp(activity,4),dp(activity,2),dp(activity,4)));
            button.setPadding(dp(activity,12),0,dp(activity,12),0);
        }
    }
}

