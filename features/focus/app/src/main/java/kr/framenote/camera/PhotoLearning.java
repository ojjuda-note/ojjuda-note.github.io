package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.sqlite.SQLiteException;
import android.widget.Toast;

/** One explicit choice covers both types of photo review. Old choices keep their individual scope. */
final class PhotoLearning {
    private static final String PENDING="photoLearning.pending";
    static final String RETENTION="반려되거나 철회하면 서버에서 사진을 즉시 삭제해요. 승인된 사진은 승인일로부터 최대 90일 동안 보관한 뒤 자동으로 삭제해요.";
    static final String MESSAGE="새로 등록하는 참고 사진과 직접 보정해 저장한 전후 사진의 축소본을 관리자에게 보내요. 촬영 위치 정보는 지우고 색감·구도 또는 조절값을 함께 보내요. 관리자가 고른 예시만 AI에 반영해요. "
            + RETENTION + " 설정에서 언제든 중단할 수 있어요.";

    static boolean changing(Context app){return CommunityLearning.preferences(app).contains(PENDING);}

    static String status(Context app){
        if(changing(app))return "변경 중";
        boolean detail=DetailReviewClient.hasChoice(app), ref=ReferenceReviewClient.hasChoice(app);
        boolean sendsEdits=detail&&DetailReviewClient.allowed(app), sendsRefs=ref&&ReferenceReviewClient.allowed(app);
        if(sendsEdits&&sendsRefs)return "참여 중";
        if(sendsEdits)return "수동 보정만";
        if(sendsRefs)return "참고 사진만";
        return detail||ref?"내 기기에만 저장":"미선택";
    }

    static void beforeImport(Activity host,Runnable add){
        if(ReferenceReviewClient.hasChoice(host)&&!changing(host)){add.run();return;}
        prompt(host,add,()->{});
    }

    static AlertDialog prompt(Activity host,Runnable next,Runnable cancel){
        AlertDialog dialog=new FocusMenu(host,"사진 AI 학습 참여").setMessage(MESSAGE)
                .setPositiveButton("관리자에게 보내기",(d,w)->choose(host,true,next))
                .setNegativeButton("내 기기에만 저장",(d,w)->choose(host,false,next))
                .setOnCancelListener(d->cancel.run()).create();
        Skin.bottomDialog(host,dialog);
        return dialog;
    }

    private static void choose(Activity host,boolean yes,Runnable next){
        SharedPreferences prefs=CommunityLearning.preferences(host);
        boolean saved;
        synchronized(PhotoLearning.class){
            boolean canStart=!yes || !prefs.contains(PENDING) || prefs.getBoolean(PENDING,true) || resume(host);
            saved=canStart && prefs.edit().putBoolean(PENDING,yes).commit() && resume(host);
        }
        CommunityLearning.schedule(host,prefs);
        if(saved)next.run();
        else Toast.makeText(host,"선택을 저장하지 못했어요. 저장 공간을 확인해 주세요.",Toast.LENGTH_LONG).show();
    }

    // A restart between the two queues cannot enable a partial opt-in or lose a withdrawal.
    static synchronized boolean resume(Context app){
        SharedPreferences prefs=CommunityLearning.preferences(app);
        if(!prefs.contains(PENDING))return true;
        boolean yes=prefs.getBoolean(PENDING,false);
        boolean ref=ReferenceReviewClient.setConsent(app,yes);
        boolean detail=DetailReviewClient.setConsent(app,yes);
        try{
            // New photo contributions use the administrator-reviewed route.
            CommunityLearning.setParticipation(ReferenceAlbum.get(app).getWritableDatabase(),false);
        }catch(SQLiteException unavailable){return false;}
        return ref&&detail&&prefs.edit().remove(PENDING).commit();
    }
}
