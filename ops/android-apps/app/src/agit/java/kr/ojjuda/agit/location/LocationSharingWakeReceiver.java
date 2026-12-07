package kr.ojjuda.agit.location;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Private alarm target. A dead process never resumes sharing from an old alarm. */
public final class LocationSharingWakeReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent != null && LocationSharingService.ACTION_WAKE.equals(intent.getAction()))
            LocationSharingService.wakeFromAlarm(context);
    }
}
