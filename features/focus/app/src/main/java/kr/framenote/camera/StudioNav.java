package kr.framenote.camera;

import android.app.Activity;
import android.content.Intent;
import android.view.Gravity;
import android.widget.*;

final class StudioNav {
    static LinearLayout bar(Activity host,String current){
        LinearLayout bar=new LinearLayout(host);bar.setBackgroundColor(0xff171a17);
        bar.setPadding(Skin.dp(host,6),Skin.dp(host,3),Skin.dp(host,6),Skin.dp(host,3));
        int[] icons={R.drawable.ic_iris,R.drawable.ic_gallery};
        int index=0;
        String[] labels={"촬영","갤러리"};
        for(String label:labels){
            boolean active=label.equals(current);
            int ink=active?Skin.STUDIO_ACCENT:0xffb9c0b8;
            TextView tab=Skin.text(host,label,12,ink,active);
            tab.setContentDescription(label);tab.setFocusable(true);
            tab.setBackground(Skin.button(host,active?0xff2b3528:0x00000000,0,10));
            tab.setCompoundDrawables(null,Skin.icon(host,icons[index++],ink,17),null,null);
            tab.setCompoundDrawablePadding(Skin.dp(host,2));
            tab.setPadding(0,Skin.dp(host,3),0,Skin.dp(host,2));
            tab.setGravity(Gravity.CENTER);tab.setSelected(active);
            bar.addView(tab,new LinearLayout.LayoutParams(0,-1,1));
            tab.setOnClickListener(v->{
                boolean inEditor=host instanceof FocusAiEditorActivity;
                if(active&&!inEditor)return;
                if(inEditor&&!((FocusAiEditorActivity)host).mayLeave())return;
                if(label.equals("촬영")){
                    Intent i=new Intent(host,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    host.startActivity(i);
                }else{
                    Intent i=new Intent(host,FocusGalleryActivity.class).putExtra("section",label)
                            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    host.startActivity(i);
                }
                if(inEditor)host.finish();
            });
        }
        return bar;
    }
}
