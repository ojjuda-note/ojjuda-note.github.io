package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.view.*;
import android.widget.*;
import java.util.*;

final class PoseChoices extends BaseAdapter {
    private final Context context;
    private final int selected;
    private final List<Selfie.Preset> rows=new ArrayList<>();
    PoseChoices(Context context,int selected,boolean group){
        this.context=context;this.selected=selected;rows.add(Selfie.Preset.AUTO);
        for(boolean wantGroup:new boolean[]{group,!group})
            for(Selfie.Preset preset:Selfie.PRESETS)
                if(preset.id>=0&&Selfie.groupPose(preset.id)==wantGroup)rows.add(preset);
    }
    public int getCount(){return rows.size();}
    public Selfie.Preset getItem(int i){return rows.get(i);}
    public long getItemId(int i){return getItem(i).id;}
    private int d(int v){return Skin.dp(context,v);}
    private final class Row extends LinearLayout {
        final Sketch sketch;final TextView title,body;
        Row(){
            super(context);setGravity(Gravity.CENTER_VERTICAL);setPadding(d(16),d(8),d(16),d(8));
            sketch=new Sketch(context);addView(sketch,d(49),d(49));
            LinearLayout copy=new LinearLayout(context);copy.setOrientation(VERTICAL);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.leftMargin=d(12);addView(copy,lp);
            title=Skin.text(context,"",16,Skin.LIGHT,true);body=Skin.text(context,"",13,Skin.MUTED,false);
            body.setPadding(0,d(3),0,0);copy.addView(title);copy.addView(body);
        }
    }
    public View getView(int i,View reuse,ViewGroup parent){
        Row row=reuse instanceof Row?(Row)reuse:new Row();Selfie.Preset p=getItem(i);boolean active=p.id==selected;
        row.title.setText(p.title);row.title.setTextColor(active?Skin.AMBER:Skin.LIGHT);row.body.setText(p.instruction);
        row.sketch.pose=p;row.sketch.setBackground(Skin.box(context,active?0xff283c35:Skin.PANEL,active?Skin.AMBER:0,14));
        row.sketch.invalidate();row.setSelected(active);return row;
    }
    private static final class Sketch extends View {
        final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);Selfie.Preset pose=Selfie.Preset.AUTO;
        Sketch(Context c){super(c);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);}
        void head(Canvas c,float x,float y,float radius,int turn,float tilt){
            c.save();c.rotate(tilt,x,y);pen.setStyle(Paint.Style.STROKE);
            c.drawOval(x-radius,y-radius*1.13f,x+radius,y+radius*1.13f,pen);
            pen.setStyle(Paint.Style.FILL);c.drawCircle(x+radius*(turn==0?-.33f:.08f),y-radius*.10f,.95f,pen);
            c.drawCircle(x+radius*(turn==0?.33f:.64f),y-radius*.10f,.95f,pen);c.restore();
        }
        protected void onDraw(Canvas c){
            super.onDraw(c);c.save();c.scale(getWidth()/48f,getHeight()/48f);pen.setColor(Skin.ACCENT);
            pen.setStrokeWidth(1.8f);pen.setStrokeCap(Paint.Cap.ROUND);pen.setStyle(Paint.Style.STROKE);
            int id=pose.id;
            if(id==-1){c.drawRoundRect(10,10,38,38,8,8,pen);c.drawCircle(24,24,6,pen);}
            else if(Selfie.groupPose(id)){
                float high=id==Selfie.SIDE_BY_SIDE?23:17;head(c,15,high,6,0,0);head(c,32,25,6,0,0);
                pen.setStyle(Paint.Style.STROKE);c.drawArc(5,high+8,25,high+22,198,144,false,pen);c.drawArc(22,33,42,46,198,144,false,pen);
            }else{
                head(c,24,21,8,id==1?1:0,id==Selfie.HEAD_TILT?17:0);pen.setStyle(Paint.Style.STROKE);
                c.drawArc(9,32,39,49,195,150,false,pen);
                if(id==5){c.drawLine(10,7,16,13,pen);c.drawLine(16,13,12,13,pen);c.drawLine(16,13,16,9,pen);}
                if(id==13||id==Selfie.FLOWER){
                    c.drawLine(35,34,32,27,pen);c.drawLine(32,27,30,25,pen);
                    if(id==Selfie.FLOWER){c.drawLine(13,34,16,27,pen);c.drawLine(16,27,18,25,pen);}
                }
            }
            c.restore();
        }
    }
}
