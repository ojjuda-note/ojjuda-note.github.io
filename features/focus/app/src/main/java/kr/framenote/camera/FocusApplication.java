package kr.framenote.camera;

import kr.ojjuda.shell.SeasonalApplication;
import android.content.Intent;
import android.content.ServiceConnection;
import java.util.concurrent.Executor;

/** Our bundled face detector runs locally. Keep SDK diagnostics from binding an external transport. */
public final class FocusApplication extends SeasonalApplication {
    private static final String PLAY_SERVICES="com.google.android.gms";

    private static boolean externalSdkService(Intent service){
        if("com.google.android.gms.common.telemetry.service.START".equals(service.getAction()))return true;
        // The SDK can replace the named telemetry action by a dynamically resolved GMS broker.
        boolean gms=PLAY_SERVICES.equals(service.getPackage()) ||
                service.getComponent()!=null && PLAY_SERVICES.equals(service.getComponent().getPackageName());
        return gms && !android.speech.tts.TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE.equals(service.getAction());
    }

    @Override public boolean bindService(Intent service,ServiceConnection connection,int flags){
        return !externalSdkService(service)&&super.bindService(service,connection,flags);
    }
    @Override public boolean bindService(Intent service,int flags,Executor executor,ServiceConnection connection){
        return !externalSdkService(service)&&super.bindService(service,flags,executor,connection);
    }
}
