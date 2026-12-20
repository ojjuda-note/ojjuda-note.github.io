package kr.ojjuda.sleep;

import android.app.*;
import android.content.Intent;
import android.os.*;
import androidx.media3.common.*;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.cache.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import java.io.File;

@androidx.media3.common.util.UnstableApi
public final class SleepService extends Service {
    final class Link extends Binder {
        SleepService service() { return SleepService.this; }
    }
    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wake;
    private Session session;
    private SimpleCache cache;
    private Synth synth;
    private ExoPlayer audio;
    ExoPlayer video;
    Theme theme;
    LauncherActivity screen;
    private static final float GAIN = .18f;

    @Override public IBinder onBind(Intent intent) { return new Link(); }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        return START_NOT_STICKY;
    }

    void begin(Theme selected) {
        if (theme != null) return;
        theme = selected;
        session = new Session();
        session.start(SystemClock.elapsedRealtime());
        String channel = "sleep";
        Notification.Builder notice;
        if (Build.VERSION.SDK_INT>=26) {
            getSystemService(NotificationManager.class).createNotificationChannel(
                    new NotificationChannel(channel,"수면 재생",NotificationManager.IMPORTANCE_LOW));
            notice = new Notification.Builder(this,channel);
        } else notice = new Notification.Builder(this);
        Intent open = new Intent(this,LauncherActivity.class);
        startForeground(1,notice.setContentTitle("오쭈다 수면제").setContentText(theme.title)
                .setSmallIcon(android.R.drawable.ic_media_play).setOngoing(true)
                .setContentIntent(PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE)).build());
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"ojjuda:sleep");
        wake.acquire(5410000L);
        if (theme.audio.isEmpty()) synth = new Synth(theme,GAIN);
        else audio = stream(theme.audio,false);
        if (!theme.video.isEmpty()) video = stream(theme.video,true);
        tick();
    }

    private ExoPlayer stream(String url, boolean silent) {
        if (cache==null) cache = new SimpleCache(new File(getCacheDir(),"sleep"),
                new LeastRecentlyUsedCacheEvictor(256L*1024*1024),new StandaloneDatabaseProvider(this));
        CacheDataSource.Factory source = new CacheDataSource.Factory().setCache(cache)
                .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                .setUpstreamDataSourceFactory(new DefaultDataSource.Factory(this));
        ExoPlayer player = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(source)).build();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).build(),false);
        player.setVolume(silent ? 0 : GAIN);
        player.setRepeatMode(silent || !theme.narration ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
        player.addListener(new Player.Listener() {
            @Override public void onPlayerError(PlaybackException error) { fallback(); }
            @Override public void onPlaybackStateChanged(int state) {
                if (state==Player.STATE_ENDED) fallback();
            }
            private void fallback() {
                if (theme==null) return;
                if (!silent && synth==null) synth = new Synth(theme,GAIN*session.level());
                if (silent && screen!=null) screen.hideVideo();
            }
        });
        player.setMediaItem(MediaItem.fromUri(url));
        player.prepare();
        player.play();
        return player;
    }

    float level() { return session.level(); }

    private void tick() {
        if (theme==null) return;
        long now = SystemClock.elapsedRealtime();
        if (session.tick(now)) {
            stopPlayback();
            if (screen!=null) screen.end(true);
            else for (ActivityManager.AppTask task:getSystemService(ActivityManager.class).getAppTasks())
                task.finishAndRemoveTask();
            return;
        }
        float level = session.level();
        if (audio!=null) audio.setVolume(GAIN*level);
        if (synth!=null) synth.volume(GAIN*level);
        if (screen!=null) screen.dim(level);
        handler.postDelayed(this::tick,Math.min(200, Math.max(1,session.remaining(now))));
    }

    void stopPlayback() {
        if (theme==null) return;
        theme=null;
        handler.removeCallbacksAndMessages(null);
        if (audio!=null) audio.release();
        if (video!=null) video.release();
        if (synth!=null) synth.close();
        audio=video=null;
        synth=null;
        if (wake.isHeld()) wake.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() {
        stopPlayback();
        if (cache!=null) cache.release();
        super.onDestroy();
    }
}
