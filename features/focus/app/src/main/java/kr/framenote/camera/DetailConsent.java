package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;

/** Restore the pending save prompt with the editor after a configuration change. */
final class DetailConsent {
    static final String SCOPE="직접 보정해 저장한 사진만 검수 대상으로 보내요.";
    private static final String PENDING="detailEdit.pendingChoice";
    private final Activity host;
    private boolean waiting;
    private AlertDialog dialog;

    DetailConsent(Activity host,Bundle state){
        this.host=host;
        waiting=state!=null&&state.containsKey(PENDING);
    }

    void saveState(Bundle out){if(waiting)out.putBoolean(PENDING,true);}

    void beforeSave(Runnable save){
        if(DetailReviewClient.hasChoice(host)&&!PhotoLearning.changing(host)){save.run();return;}
        waiting=true;
        restorePrompt(save);
    }

    void restorePrompt(Runnable save){
        if(!waiting||dialog!=null||host.isFinishing())return;
        dialog=PhotoLearning.prompt(host,()->{waiting=false;save.run();},()->waiting=false);
        dialog.setOnDismissListener(d->dialog=null);
    }

    void close(){if(dialog!=null)dialog.dismiss();}
}
