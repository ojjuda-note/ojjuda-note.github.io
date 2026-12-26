package kr.framenote.camera;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class StudioBackgroundService extends Service {
    interface Edit { String run(Context context); }
    private static final String CHANNEL = "focus_edits";
    private static final int PROGRESS = 4200;
    private static final ConcurrentHashMap<String, Edit> pending = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    static void start(Context context, Edit edit) {
        String id = UUID.randomUUID().toString();
        pending.put(id, edit);
        try {
            context.startForegroundService(new Intent(context, StudioBackgroundService.class).putExtra("edit", id));
        } catch (RuntimeException e) {
            pending.remove(id);
            throw e;
        }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "오쭈다 카메라 편집", NotificationManager.IMPORTANCE_LOW));
        Notification progress = notification("오쭈다 카메라 편집 중", "완료하면 알려드려요").setOngoing(true).build();
        int type = Build.VERSION.SDK_INT >= 35 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
                : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
        startForeground(PROGRESS, progress, type);

        String id = intent == null ? null : intent.getStringExtra("edit");
        Edit edit = id == null ? null : pending.remove(id);
        if (edit == null) {
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        executor.execute(() -> {
            try {
                String result = edit.run(getApplicationContext());
                if (!Thread.currentThread().isInterrupted()) {
                    manager.notify(id, 4201, notification("오쭈다 카메라 편집 결과", result).setAutoCancel(true).build());
                }
            } finally {
                stopSelf(startId);
            }
        });
        return START_NOT_STICKY;
    }

    private Notification.Builder notification(String title, String text) {
        Intent gallery = new Intent(this, FocusGalleryActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open = PendingIntent.getActivity(this, 0, gallery, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setContentTitle(title).setContentText(text)
                .setSmallIcon(R.drawable.ic_gallery).setContentIntent(open);
    }

    @Override public void onTimeout(int startId, int foregroundServiceType) { stopSelf(); }

    @Override public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }
}
