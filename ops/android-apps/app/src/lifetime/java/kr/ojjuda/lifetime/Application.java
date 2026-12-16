package kr.ojjuda.lifetime;

import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.UserManager;
import java.util.Collections;
import kr.ojjuda.lifetime.recording.TrackingActivity;

/** Phone tracking remains available from the launcher when the browser is offline. */
public class Application extends kr.ojjuda.shell.SeasonalApplication {
    @Override public void onCreate(){
        super.onCreate();
        if(Build.VERSION.SDK_INT<25 || !getSystemService(UserManager.class).isUserUnlocked())return;
        try{
            ShortcutManager m=getSystemService(ShortcutManager.class);
            if(m==null || !m.getDynamicShortcuts().isEmpty())return;
            ShortcutInfo info=new ShortcutInfo.Builder(this,"lifetime-recording")
                .setShortLabel("걸음과 경로").setLongLabel("걸음과 경로 기록")
                .setIcon(Icon.createWithResource(this,android.R.drawable.ic_menu_mylocation))
                .setIntent(new Intent(this,TrackingActivity.class).setAction(Intent.ACTION_VIEW)).build();
            m.addDynamicShortcuts(Collections.singletonList(info));
        }catch(RuntimeException ignored){/* Some launchers disable shortcuts. */}
    }
}
