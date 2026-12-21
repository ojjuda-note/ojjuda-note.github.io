package kr.ojjuda.lifetime.recording;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Only the separately consented health service can resume; never start GPS here. */
public final class WalkBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c,Intent intent){
        if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())){WalkAccess.ensure(c,false);SleepReceiver.ensure(c);}
    }
}
