package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.TextView;

final class DetailConsent {
    static final String QUESTION="수동 보정 전후 사진을 AI 학습에 제공할까요?";
    static final String SCOPE="수동 보정 후 저장한 사진만 AI 학습에 사용합니다.";
    static final String NOTICE=SCOPE+" 검수 작업 후 조절값이 자동보정에 학습됩니다.";
    static final String DETAILS="예를 선택하면 이후 수동 보정 전·후 사진의 축소본과 조절값을 검토 담당자가 비교해요. 승인된 조절값만 공통 자동보정에 반영돼요. 일반 촬영 사진과 자동보정만 한 사진은 보내지 않아요. 함께 찍힌 사람의 동의를 받은 사진만 보태 주세요. 아니요를 선택하면 내 갤러리에만 저장해요.";
    interface Choice { void select(boolean yes); }

    static LinearLayout options(Activity host,boolean paper,Choice select){
        return options(host,paper,DetailReviewClient.allowed(host),select);
    }

    private static LinearLayout options(Activity host,boolean paper,boolean current,Choice select){
        LinearLayout group=new LinearLayout(host);
        group.setOrientation(LinearLayout.VERTICAL);
        int pad=Skin.dp(host,16);
        group.setPadding(pad,Skin.dp(host,10),pad,0);
        TextView question=Skin.text(host,QUESTION,16,paper?Skin.BLACK:Skin.LIGHT,true);
        if(paper)group.addView(question,-1,-2);
        TextView note=Skin.text(host,NOTICE,14,paper?Skin.SECONDARY:Skin.MUTED,false);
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
        TextView detail=Skin.text(host,DETAILS,14,paper?Skin.SECONDARY:Skin.MUTED,false);
        group.addView(detail,-1,-2);detail.setVisibility(View.GONE);
        more.setOnClickListener(v->{
            boolean expand=detail.getVisibility()!=View.VISIBLE;
            detail.setVisibility(expand?View.VISIBLE:View.GONE);more.setText(expand?"접기":"자세히");
        });
        return group;
    }

    static void saveChoice(Activity host,boolean yes){
        if(!DetailReviewClient.setConsent(host,yes))
            android.widget.Toast.makeText(host,"학습 설정을 저장할 수 없어요. 저장 공간을 확인해 주세요.",android.widget.Toast.LENGTH_LONG).show();
    }

    private static final String PENDING_CHOICE="detailEdit.pendingChoice";
    private final Activity host;
    private Boolean selection;
    private AlertDialog dialog;

    DetailConsent(Activity host,Bundle state){
        this.host=host;
        if(state!=null&&state.containsKey(PENDING_CHOICE))selection=state.getBoolean(PENDING_CHOICE);
    }

    void saveState(Bundle out){
        if(selection!=null)out.putBoolean(PENDING_CHOICE,selection);
    }

    void beforeSave(Runnable save){
        if(selection==null){
            if(DetailReviewClient.hasChoice(host)){save.run();return;}
            selection=DetailReviewClient.allowed(host);
        }
        restorePrompt(save);
    }

    void restorePrompt(Runnable save){
        if(selection==null||dialog!=null||host.isFinishing())return;
        LinearLayout body=options(host,false,selection,yes->selection=yes);
        android.widget.ScrollView scroll=new android.widget.ScrollView(host);scroll.addView(body);
        dialog=new FocusMenu(host,QUESTION).setView(scroll)
                .setOnCancelListener(d->selection=null)
                .setNegativeButton("취소",(d,w)->selection=null)
                .setPositiveButton("선택 확인하고 저장",(d,w)->{
                    if(selection==null)return;
                    boolean yes=selection;selection=null;
                    saveChoice(host,yes);save.run();
                }).create();
        dialog.setOnDismissListener(d->dialog=null);
        Skin.bottomDialog(host,dialog);
    }

    void close(){if(dialog!=null)dialog.dismiss();}
}
