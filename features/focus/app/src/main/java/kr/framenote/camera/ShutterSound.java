package kr.framenote.camera;

import android.app.NotificationManager;
import android.content.Context;
import android.hardware.Camera;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaActionSound;
import android.media.SoundPool;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import java.io.File;

/** One acknowledged click for each still request. Used on the camera's main looper. */
final class ShutterSound {
    private static final float SOFT_GAIN = 1f / 18f;
    static final AudioAttributes ATTRIBUTES = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setFlags(AudioAttributes.FLAG_AUDIBILITY_ENFORCED).build();

    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private long soundEndsAfter;
    private SoundPool pool;
    private int builtIn, packaged, readyBuiltIn, readyPackaged;
    private boolean legacyForced;
    private boolean loadFailed;

    ShutterSound(Context context) { this.context = context; }

    private static final String PLAYBACK="shutterPlayback", FORCED="lastForced";
    static String lastPlayback(Context c) {
        android.content.SharedPreferences p=c.getSharedPreferences(PLAYBACK,Context.MODE_PRIVATE);
        if(!p.contains(FORCED))return "이 버전에서 사진을 찍으면 사용한 촬영음이 표시돼요.";
        return p.getBoolean(FORCED,false) ? "기기 지정 음량으로 재생했어요."
                : "앱에서 낮춘 음량으로 재생했어요.";
    }

    void open(String cameraId) {
        close();
        try {
            if (Build.VERSION.SDK_INT < 33) legacyForced = cameraForcesSound(cameraId);
            pool = new SoundPool.Builder().setMaxStreams(2).setAudioAttributes(ATTRIBUTES).build();
            pool.setOnLoadCompleteListener((source, id, status) -> {
                if (source != pool) return;
                if (id == packaged) {
                    if (status == 0) readyPackaged = id;
                    else loadFailed = true;
                }
                if (id == builtIn && status == 0) readyBuiltIn = id;
            });
            packaged = pool.load(context, R.raw.shutter_click, 1);
            loadFailed = packaged == 0;
            // Prefer the manufacturer's standard camera sound when the device exposes it.
            for (String dir : new String[]{"/product/media/audio/ui/", "/system/media/audio/ui/"}) {
                File file = new File(dir, "camera_click.ogg");
                if (file.canRead()) {
                    builtIn = pool.load(file.getPath(), 1);
                    if (builtIn != 0) break;
                }
            }
        } catch (RuntimeException e) {
            loadFailed = true;
            Log.w("OjjudaFocus", "Preparing shutter sound", e);
        }
    }

    @SuppressWarnings("deprecation")
    private static boolean cameraForcesSound(String cameraId) {
        try {
            Camera.CameraInfo info = new Camera.CameraInfo();
            Camera.getCameraInfo(Integer.parseInt(cameraId), info);
            return !info.canDisableShutterSound;
        } catch (RuntimeException e) {
            return true; // Unknown camera policy: preserve the original click level.
        }
    }

    // Recheck audio policy even for an immediate retry of a shot that already sounded.
    String beforeExposure(boolean needsClick) {
        int sample = readyBuiltIn != 0 ? readyBuiltIn : readyPackaged;
        if (sample == 0 || pool == null)
            return loadFailed ? "셔터음을 불러오지 못했어요. 카메라를 다시 열어주세요" : "셔터음을 준비하고 있어요";
        try {
            AudioManager audio = context.getSystemService(AudioManager.class);
            boolean forced = Build.VERSION.SDK_INT >= 33 ? MediaActionSound.mustPlayShutterSound() : legacyForced;
            if (audio == null || !speakerAvailable(audio))
                return "휴대폰 스피커로 셔터음을 낼 수 있어야 촬영돼요";
            if (!forced) {
                NotificationManager notifications = context.getSystemService(NotificationManager.class);
                if (notifications == null || notifications.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL
                        || audio.getRingerMode() != AudioManager.RINGER_MODE_NORMAL)
                    return "무음·진동·방해 금지를 해제해야 이 기기에서 촬영돼요";
                if (audio.isStreamMute(AudioManager.STREAM_SYSTEM) || audio.getStreamVolume(AudioManager.STREAM_SYSTEM) == 0)
                    return "촬영하려면 휴대폰 시스템 음량을 한 칸 이상 올려주세요";
            }
            if (!needsClick) return null;
            float gain = forced ? 1f : SOFT_GAIN;
            if (pool.play(sample, gain, gain, 1, 0, 1f) != 0) {
                soundEndsAfter = SystemClock.elapsedRealtime() + 500;
                android.content.SharedPreferences p=context.getSharedPreferences(PLAYBACK,Context.MODE_PRIVATE);
                if(!p.contains(FORCED)||p.getBoolean(FORCED,false)!=forced)
                    p.edit().putBoolean(FORCED,forced).apply();
                return null;
            }
        } catch (RuntimeException e) {
            Log.w("OjjudaFocus", "Shutter playback unavailable", e);
        }
        return "셔터음을 재생할 수 없어 촬영을 멈췄어요";
    }

    private static boolean isSpeaker(int type) {
        return type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER || android.os.Build.VERSION.SDK_INT >= 30 && type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER_SAFE;
    }

    private static boolean speakerAvailable(AudioManager audio) {
        if (Build.VERSION.SDK_INT >= 33) {
            for (AudioDeviceInfo device : audio.getAudioDevicesForAttributes(ATTRIBUTES))
                if (isSpeaker(device.getType())) return true;
            return false;
        }
        // Older releases enumerate connected outputs, not the chosen route. With an external
        // output attached the app cannot confirm that the subject will hear the speaker.
        boolean speaker = false;
        for (AudioDeviceInfo device : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int type = device.getType();
            if (isSpeaker(type)) speaker = true;
            else if (type != AudioDeviceInfo.TYPE_BUILTIN_EARPIECE && type != AudioDeviceInfo.TYPE_TELEPHONY)
                return false;
        }
        return speaker;
    }

    void close() {
        SoundPool retired = pool;
        pool = null;
        builtIn = packaged = readyBuiltIn = readyPackaged = 0;
        legacyForced = loadFailed = false;
        long tail = soundEndsAfter - SystemClock.elapsedRealtime();
        soundEndsAfter = 0;
        if (retired != null) {
            // Switching lenses or leaving the app right after pressing the shutter
            // must allow the already accepted click to finish.
            if (tail > 0) main.postDelayed(retired::release, tail);
            else retired.release();
        }
    }
}
