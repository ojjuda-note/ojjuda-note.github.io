package kr.framenote.camera;

import android.app.Activity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.TextView;

/** The reference-photo review answer, kept apart from the numeric community-learning consent. */
final class ReferenceConsent {
    interface Choice { void select(boolean yes); }

    static LinearLayout options(Activity host,boolean paper,Choice select){
        return options(host,paper,ReferenceReviewClient.allowed(host),select);
    }

    private static LinearLayout options(Activity host,boolean paper,boolean current,Choice select){
        LinearLayout group=new LinearLayout(host);
        group.setOrientation(LinearLayout.VERTICAL);
        int pad=Skin.dp(host,16);
        group.setPadding(pad,Skin.dp(host,10),pad,0);
        TextView question=Skin.text(host,ReferenceReviewClient.QUESTION,16,paper?Skin.BLACK:Skin.LIGHT,true);
        group.addView(question,-1,-2);
        TextView note=Skin.text(host,ReferenceReviewClient.NOTICE,14,paper?Skin.SECONDARY:Skin.MUTED,false);
        note.setPadding(0,Skin.dp(host,7),0,Skin.dp(host,4));group.addView(note,-1,-2);
        RadioGroup radios=new RadioGroup(host);radios.setOrientation(LinearLayout.HORIZONTAL);group.addView(radios,-1,-2);
        for(int i=0;i<2;i++){
            boolean yes=i==0;
            RadioButton option=new RadioButton(host);option.setId(View.generateViewId());option.setText(yes?"예":"아니요");
            radios.addView(option,new RadioGroup.LayoutParams(0,Skin.dp(host,48),1));
            if(yes==current)radios.check(option.getId());
            option.setOnClickListener(v->select.select(yes));
        }
        android.widget.Button more=new android.widget.Button(host,null,android.R.attr.borderlessButtonStyle);
        more.setText("자세히");more.setAllCaps(false);group.addView(more,-2,Skin.dp(host,44));
        TextView detail=Skin.text(host,ReferenceReviewClient.DETAILS,14,paper?Skin.SECONDARY:Skin.MUTED,false);
        group.addView(detail,-1,-2);detail.setVisibility(View.GONE);
        more.setOnClickListener(v->{
            boolean expand=detail.getVisibility()!=View.VISIBLE;
            detail.setVisibility(expand?View.VISIBLE:View.GONE);more.setText(expand?"접기":"자세히");
        });
        return group;
    }

    static void beforeImport(Activity host,Runnable add){
        if(ReferenceReviewClient.hasChoice(host)){
            add.run();
            return;
        }
        new android.app.AlertDialog.Builder(host)
                .setTitle("참고 사진을 관리자에게 보낼까요?")
                .setMessage("보내기를 선택하면 이번에 등록하는 사진부터 촬영 위치 정보가 없는 축소본과 색감·구도 정보를 보냅니다. 관리자가 승인한 정보만 공동 학습에 사용해요. 설정에서 언제든 바꿀 수 있어요.")
                .setPositiveButton("관리자에게 보내기",(dialog,which)->{
                    if(saveChoice(host,true))add.run();
                })
                .setNegativeButton("내 기기에만 저장",(dialog,which)->{
                    if(saveChoice(host,false))add.run();
                }).show();
    }

    static boolean saveChoice(Activity host,boolean yes){
        if(ReferenceReviewClient.setConsent(host,yes))return true;
        android.widget.Toast.makeText(host,"검토 설정을 저장할 수 없어요. 저장 공간을 확인해 주세요.",android.widget.Toast.LENGTH_LONG).show();
        return false;
    }
}
