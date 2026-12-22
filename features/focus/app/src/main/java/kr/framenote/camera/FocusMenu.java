package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.StateListDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.CheckedTextView;
import android.widget.ListView;
import android.widget.TextView;

/** Native selection and accessibility with a shared layout for camera and information menus. */
final class FocusMenu extends AlertDialog.Builder {
    private final Activity host;

    FocusMenu(Activity host,CharSequence title){
        super(host);
        this.host=host;
        setTitle(title);
        TextView heading=Skin.text(host,title.toString(),21,onPaper(host)?Skin.BLACK:Skin.LIGHT,true);
        heading.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        heading.setAccessibilityHeading(true);
        heading.setPadding(Skin.dp(host,22),Skin.dp(host,20),Skin.dp(host,22),Skin.dp(host,12));
        setCustomTitle(heading);
    }

    static boolean onPaper(Activity host){
        return host instanceof FocusSettingsActivity || host instanceof TipsActivity;
    }

    @Override public AlertDialog.Builder setSingleChoiceItems(CharSequence[] items,int checked,
                                                              DialogInterface.OnClickListener action){
        return super.setSingleChoiceItems(rows(items,true),checked,action);
    }

    @Override public AlertDialog.Builder setItems(CharSequence[] items,DialogInterface.OnClickListener action){
        return super.setAdapter(rows(items,false),action);
    }

    private ArrayAdapter<CharSequence> rows(CharSequence[] items,boolean choice){
        int layout=choice?android.R.layout.simple_list_item_single_choice:android.R.layout.simple_list_item_1;
        return new ArrayAdapter<CharSequence>(getContext(),layout,items){
            @Override public View getView(int index,View recycled,ViewGroup parent){
                TextView row=(TextView)super.getView(index,recycled,parent);
                if(recycled==null)styleRow(host,row);
                return row;
            }
        };
    }

    static void styleList(Activity host,ListView list){
        if(list==null)return;
        int inset=Skin.dp(host,10);
        list.setPadding(inset,0,inset,0);
        list.setDivider(null);
        list.setClipToPadding(false);
        if(list.getChoiceMode()!=ListView.CHOICE_MODE_MULTIPLE)return;
        // Multi-choice AlertDialog rows keep their native state and checkbox listener.
        list.setOnHierarchyChangeListener(new ViewGroup.OnHierarchyChangeListener(){
            public void onChildViewAdded(View parent,View child){
                if(child instanceof CheckedTextView)styleRow(host,(CheckedTextView)child);
            }
            public void onChildViewRemoved(View parent,View child){}
        });
        for(int i=0;i<list.getChildCount();i++){
            View row=list.getChildAt(i);
            if(row instanceof CheckedTextView)styleRow(host,(CheckedTextView)row);
        }
    }

    private static void styleRow(Activity host,TextView row){
        if(row.getTag(R.id.focus_menu_row_styled)!=null)return;
        row.setTag(R.id.focus_menu_row_styled,Boolean.TRUE);
        Context c=row.getContext();
        boolean paper=onPaper(host);
        int accent=paper?Skin.DEEP:Skin.ACCENT;
        int ink=paper?Skin.BLACK:Skin.LIGHT;
        int[][] states={{android.R.attr.state_checked},{}};
        // Older Android layouts fix every option to one line of height.
        row.setLayoutParams(new android.widget.AbsListView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        row.setSingleLine(false);
        row.setTextSize(15);
        row.setMinHeight(Skin.dp(c,52));
        row.setPaddingRelative(Skin.dp(c,14),Skin.dp(c,8),Skin.dp(c,14),Skin.dp(c,8));
        row.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        row.setTextColor(new ColorStateList(states,new int[]{accent,ink}));
        if(row instanceof CheckedTextView){
            ((CheckedTextView)row).setCheckMarkTintList(new ColorStateList(states,new int[]{accent,paper?Skin.SECONDARY:Skin.MUTED}));
        }else{
            row.setCompoundDrawablesRelative(null,null,Skin.icon(c,R.drawable.ic_right,paper?Skin.SECONDARY:Skin.MUTED,16),null);
        }
        StateListDrawable background=new StateListDrawable();
        background.addState(states[0],Skin.button(c,paper?0xffefe5fc:0xff3d2d52,0,14));
        background.addState(states[1],Skin.button(c,Color.TRANSPARENT,0,14));
        row.setBackground(background);
    }
}

