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
    private final java.util.concurrent.ExecutorService checks =
            java.util.concurrent.Executors.newFixedThreadPool(3);
    private long bufferingSince;
    private boolean started;
    private long playbackStart;
    final java.util.Set<String> available = new java.util.HashSet<>();

    @Override public void onCreate() {
        super.onCreate();
        cache = new SimpleCache(new File(getCacheDir(),"sleep"),
                new LeastRecentlyUsedCacheEvictor(512L*1024*1024),new StandaloneDatabaseProvider(this));
    }

    void check(Theme item, LauncherActivity owner) {
        if (!item.canProbe()) return;
        checks.execute(() -> {
            boolean found = Availability.check(cache,item);
            handler.post(() -> {
                if (owner!=screen || theme!=null) return;
                if (found) available.add(item.id);
                else available.remove(item.id);
                owner.refresh();
            });
        });
    }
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
        if (theme != null || !selected.canProbe() || !available.contains(selected.id)) return;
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
        started=false;
        bufferingSince=SystemClock.elapsedRealtime();
        audio = stream(theme.audio,false);
        video = stream(theme.video,true);
        tick();
    }

    private void fail() {
        if (theme==null) return;
        available.remove(theme.id);
        stopPlayback();
        if (screen!=null) screen.mediaError();
        else stopSelf();
    }

    private ExoPlayer stream(String url, boolean silent) {
        CacheDataSource.Factory source = new CacheDataSource.Factory().setCache(cache)
                .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                .setUpstreamDataSourceFactory(new DefaultDataSource.Factory(this));
        ExoPlayer player = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(source)).build();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).build(),false);
        player.setVolume(0f);
        player.setRepeatMode(silent || !theme.narration ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
        player.addListener(new Player.Listener() {
            @Override public void onPlayerError(PlaybackException error) {
                handler.post(() -> { if (player==audio || player==video) fail(); });
            }
            @Override public void onPlaybackStateChanged(int state) {
                if (state==Player.STATE_ENDED && (player==audio || player==video)) {
                    // A completed narration is never looped or replaced.
                    if (!silent && theme.narration) return;
                    handler.post(() -> { if (player==audio || player==video) fail(); });
                }
            }
        });
        player.setMediaItem(new MediaItem.Builder().setUri(url)
                .setCustomCacheKey(Availability.cacheKey(url)).build());
        player.prepare();
        return player;
    }

    private float entrance(long now) {
        return started ? (float)Fade.fadeIn((now-playbackStart)/1000.0) : 0f;
    }
    float level() { return session.level(); }
    float intro() { return entrance(SystemClock.elapsedRealtime()); }
    double elapsed() { return session==null ? 0 : session.elapsed(SystemClock.elapsedRealtime()); }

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
        boolean audioReady = audio.getPlaybackState()==Player.STATE_READY ||
                (theme.narration && audio.getPlaybackState()==Player.STATE_ENDED);
        if (audioReady && video.getPlaybackState()==Player.STATE_READY) {
            bufferingSince=0;
            if (!started) {
                if (!video.getCurrentTracks().isTypeSelected(C.TRACK_TYPE_VIDEO) ||
                        !audio.getCurrentTracks().isTypeSelected(C.TRACK_TYPE_AUDIO)) {
                    fail();
                    return;
                }
                playbackStart=now;
                started=true;
                video.play();
                audio.play();
            }
        } else if (bufferingSince==0) bufferingSince=now;
        else if (now-bufferingSince>=15000) {
            fail();
            return;
        }
        float intro = entrance(now);
        float level = session.level();
        if (audio!=null) audio.setVolume(GAIN*level*intro);
        if (screen!=null) screen.dim(level,session.elapsed(now));
        handler.postDelayed(this::tick,Math.min(started && intro<1 ? 16 : 200,
                Math.max(1,session.remaining(SystemClock.elapsedRealtime()))));
    }

    void stopPlayback() {
        if (theme==null) return;
        theme=null;
        handler.removeCallbacksAndMessages(null);
        if (audio!=null) audio.release();
        if (video!=null) video.release();
        audio=video=null;
        if (wake.isHeld()) wake.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() {
        stopPlayback();
        checks.shutdownNow();
        if (cache!=null) cache.release();
        super.onDestroy();
    }
}
