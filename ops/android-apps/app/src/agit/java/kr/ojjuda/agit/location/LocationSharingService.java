package kr.ojjuda.agit.location;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import java.io.IOException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kr.ojjuda.shell.R;

/** User-started, bounded sharing. No boot restoration, stored credentials or stored coordinates. */
public final class LocationSharingService extends Service {
    static final String ACTION_STOP = "kr.ojjuda.agit.location.STOP";
    static final String ACTION_WAKE = "kr.ojjuda.agit.location.WAKE";
    private static final String ACTION_START = "kr.ojjuda.agit.location.START";
    private static final String CHANNEL = "doori_location_sharing";
    private static final int NOTIFICATION_ID = 27041;
    private static final long FIX_TIMEOUT_MS = 45_000L;
    private static volatile LocationSharingService activeService;
    private static PendingStart pendingStart;
    private static volatile String statusText = "위치 공유가 꺼져 있어요.";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<CancellationSignal> cancellations = new ArrayList<>();
    private final List<LocationListener> listeners = new ArrayList<>();
    private volatile LocationSharingApi.Grant grant;
    private volatile int generation;
    private volatile boolean running;
    private LocationSharePolicy.Lease lease;
    private LocationManager locations;
    private PowerManager.WakeLock wakeLock;
    private boolean cycleBusy;
    private boolean pointChosen;
    private boolean needsActivation;
    private long activationBegan;
    private int providersLeft;
    private long nextDue;
    private final Runnable wake = this::wakeNow;
    private final Runnable fixTimeout = () -> finishCycle("위치를 확인하지 못했어요. 다음 확인을 기다려요.");
    private final Runnable cycleTimeout = () -> {
        if (needsActivation) end("공유 연결이 지연됐어요. 오쭈다 같이에서 다시 시작해 주세요.", true);
        else finishCycle("확인이 늦어져 다음 위치를 기다려요.");
    };

    private static final class PendingStart {
        final String id;
        final LocationSharingApi.Grant grant;
        PendingStart(LocationSharingApi.Grant grant) { id = UUID.randomUUID().toString(); this.grant = grant; }
    }

    static synchronized boolean begin(Activity activity, LocationSharingApi.Grant grant) {
        if (pendingStart != null) LocationSharingApi.stopLater(pendingStart.grant.token);
        PendingStart start = new PendingStart(grant);
        pendingStart = start;
        statusText = "위치 공유를 준비하고 있어요.";
        Intent intent = new Intent(activity, LocationSharingService.class).setAction(ACTION_START)
                .putExtra("request", start.id); // Only an in-process lookup ID; never a credential.
        try {
            if (Build.VERSION.SDK_INT >= 26) activity.startForegroundService(intent);
            else activity.startService(intent);
            return true;
        } catch (RuntimeException ignored) {
            if (pendingStart == start) pendingStart = null;
            return false;
        }
    }

    private static synchronized LocationSharingApi.Grant takeStart(String id) {
        if (pendingStart == null || !pendingStart.id.equals(id)) return null;
        LocationSharingApi.Grant result = pendingStart.grant;
        pendingStart = null;
        return result;
    }

    static boolean isSharing() { return activeService != null && activeService.running; }
    static String status() { return statusText; }
    private static synchronized void cancelPendingStart() {
        if (pendingStart != null) {
            LocationSharingApi.stopLater(pendingStart.grant.token);
            pendingStart = null;
        }
    }

    static void stopByUser(Context context) {
        cancelPendingStart();
        LocationSharingService current = activeService;
        if (current != null) current.end("위치 공유를 중지했어요.", false);
        else statusText = "위치 공유를 중지했어요.";
    }

    static void wakeFromAlarm(Context context) {
        LocationSharingService current = activeService;
        if (current != null && current.running) current.wakeNow();
        else cancelAlarm(context); // An alarm never recreates an ended or killed sharing session.
    }

    @Override public void onCreate() {
        super.onCreate();
        locations = (LocationManager) getSystemService(LOCATION_SERVICE);
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ojjuda:doori-location");
        wakeLock.setReferenceCounted(false);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "오쭈다 같이 위치 공유", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("위치 공유 중 표시와 중지 버튼");
            channel.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            cancelPendingStart();
            end("위치 공유를 중지했어요.", false);
            return START_NOT_STICKY;
        }
        LocationSharingApi.Grant incoming = intent != null && ACTION_START.equals(intent.getAction())
                ? takeStart(intent.getStringExtra("request")) : null;
        if (incoming == null) {
            if (!running) stopSelf(startId);
            return START_NOT_STICKY;
        }
        clearCurrent();
        grant = incoming;
        try {
            activationBegan = SystemClock.elapsedRealtime();
            needsActivation = true;
            lease = new LocationSharePolicy.Lease(incoming.expiresAt, activationBegan,
                    System.currentTimeMillis(), SystemClock.elapsedRealtime());
            if (!permissionsReady(this) || !lease.active(System.currentTimeMillis(), SystemClock.elapsedRealtime()))
                throw new IllegalStateException("Sharing unavailable");
            running = true;
            activeService = this;
            statusText = "첫 위치를 확인하고 있어요.";
            Notification notification = notification(statusText, true);
            if (Build.VERSION.SDK_INT >= 29)
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIFICATION_ID, notification);
            nextDue = SystemClock.elapsedRealtime();
            wakeNow();
        } catch (RuntimeException ignored) {
            end("공유를 시작하지 못했어요. 오쭈다 같이에서 다시 시작해 주세요.", false);
        }
        return START_NOT_STICKY;
    }

    static boolean permissionsReady(Context context) {
        if (context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
            return false;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean alive() {
        return running && grant != null && lease != null
                && lease.active(System.currentTimeMillis(), SystemClock.elapsedRealtime());
    }

    private boolean current(LocationSharingApi.Grant expected, int ticket) {
        return running && grant == expected && generation == ticket;
    }

    private void wakeNow() {
        if (!alive()) { end("공유 시간이 끝났어요. 오쭈다 같이에서 다시 시작해 주세요.", true); return; }
        if (!permissionsReady(this)) { end("위치 또는 알림 권한이 꺼져 공유를 중지했어요.", true); return; }
        if (cycleBusy || SystemClock.elapsedRealtime() < nextDue) { schedule(); return; }
        cycleBusy = true;
        pointChosen = false;
        final LocationSharingApi.Grant expected = grant;
        final int ticket = ++generation;
        final boolean activating = needsActivation;
        final long activationStarted = activationBegan;
        nextDue = SystemClock.elapsedRealtime() + LocationSharePolicy.INTERVAL_MS;
        wakeLock.acquire(90_000L);
        main.postDelayed(cycleTimeout, 85_000L);
        schedule();
        // Claim is pending only. Activation follows native consent/permissions; status always precedes GPS.
        LocationSharingApi.IO.execute(() -> {
            if (!current(expected, ticket)) return;
            try {
                if (activating) LocationSharingApi.start(expected);
                if (!current(expected, ticket)) {
                    if (activating) LocationSharingApi.stopLater(expected.token);
                    return;
                }
                LocationSharingApi.status(expected);
                main.post(() -> {
                    if (!current(expected, ticket)) return;
                    if (activating) {
                        try {
                            lease = new LocationSharePolicy.Lease(expected.expiresAt, activationStarted,
                                    System.currentTimeMillis(), SystemClock.elapsedRealtime());
                        } catch (IllegalArgumentException ignored) {
                            end("공유 시간이 끝났어요.", true); return;
                        }
                        needsActivation = false;
                    }
                    if (!alive()) { end("공유 시간이 끝났어요.", true); return; }
                    requestFix(expected, ticket);
                });
            } catch (IOException failure) {
                main.post(() -> {
                    if (!current(expected, ticket)) return;
                    if (activating) end("공유를 시작하지 못했어요. 오쭈다 같이에서 다시 시작해 주세요.", true);
                    else handleFailure(expected, ticket, failure);
                });
            }
        });
    }

    @SuppressLint("MissingPermission") // Checked at every cycle; runtime revocation is caught below.
    @SuppressWarnings("deprecation")
    private void requestFix(LocationSharingApi.Grant expected, int ticket) {
        if (!permissionsReady(this)) { end("위치 권한이 꺼져 공유를 중지했어요.", true); return; }
        List<String> providers = new ArrayList<>();
        try {
            if (locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) providers.add(LocationManager.GPS_PROVIDER);
            if (locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) providers.add(LocationManager.NETWORK_PROVIDER);
            if (providers.isEmpty()) { end("휴대폰 위치 설정이 꺼져 공유를 중지했어요.", true); return; }
            providersLeft = providers.size();
            main.postDelayed(fixTimeout, FIX_TIMEOUT_MS);
            for (String provider : providers) {
                if (Build.VERSION.SDK_INT >= 30) {
                    CancellationSignal cancel = new CancellationSignal();
                    cancellations.add(cancel);
                    if (Build.VERSION.SDK_INT >= 31) {
                        LocationRequest request = new LocationRequest.Builder(0).setDurationMillis(FIX_TIMEOUT_MS)
                                .setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build();
                        locations.getCurrentLocation(provider, request, cancel, main::post,
                                location -> receiveFix(expected, ticket, location));
                    } else {
                        locations.getCurrentLocation(provider, cancel, main::post,
                                location -> receiveFix(expected, ticket, location));
                    }
                } else {
                    LocationListener listener = new LocationListener() {
                        private boolean delivered;
                        @Override public void onLocationChanged(Location location) {
                            if (!delivered) { delivered = true; receiveFix(expected, ticket, location); }
                        }
                        @Override public void onProviderDisabled(String name) {
                            if (!delivered) { delivered = true; receiveFix(expected, ticket, null); }
                        }
                        @Override public void onProviderEnabled(String name) {}
                        @Override public void onStatusChanged(String name, int status, Bundle extras) {}
                    };
                    listeners.add(listener);
                    locations.requestSingleUpdate(provider, listener, Looper.getMainLooper());
                }
            }
        } catch (SecurityException ignored) {
            end("위치 권한이 꺼져 공유를 중지했어요.", true);
        } catch (RuntimeException ignored) {
            finishCycle("위치를 확인하지 못했어요. 다음 확인을 기다려요.");
        }
    }

    @SuppressWarnings("deprecation")
    private void receiveFix(LocationSharingApi.Grant expected, int ticket, Location location) {
        if (!current(expected, ticket) || pointChosen) return;
        if (!permissionsReady(this)) { end("위치 또는 알림 권한이 꺼져 공유를 중지했어요.", true); return; }
        if (!alive()) { end("공유 시간이 끝났어요.", true); return; }
        providersLeft--;
        boolean mocked = location != null && (Build.VERSION.SDK_INT >= 31 ? location.isMock() : location.isFromMockProvider());
        if (location == null || mocked || !location.hasAccuracy()
                || !LocationSharePolicy.usableSample(location.getLatitude(), location.getLongitude(), location.getAccuracy(),
                location.getTime(), location.getElapsedRealtimeNanos() / 1_000_000L,
                System.currentTimeMillis(), SystemClock.elapsedRealtime())) {
            if (providersLeft <= 0) finishCycle("정확한 위치를 받지 못했어요. 다음 확인을 기다려요.");
            return;
        }
        pointChosen = true;
        cancelFix();
        final double lat = location.getLatitude(), lng = location.getLongitude();
        final float accuracy = location.getAccuracy();
        final long sampledAt = location.getTime(), sampleElapsed = location.getElapsedRealtimeNanos() / 1_000_000L;
        LocationSharingApi.IO.execute(() -> {
            if (!current(expected, ticket)) return;
            long began = SystemClock.elapsedRealtime();
            if (!LocationSharePolicy.usableSample(lat, lng, accuracy, sampledAt, sampleElapsed,
                    System.currentTimeMillis(), began)) {
                main.post(() -> { if (current(expected, ticket)) finishCycle("오래된 위치는 기록하지 않았어요."); });
                return;
            }
            try {
                boolean accepted = LocationSharingApi.point(expected, lat, lng, accuracy, sampledAt);
                main.post(() -> {
                    if (!current(expected, ticket)) return;
                    if (!alive()) { end("공유 시간이 끝났어요.", true); return; }
                    if (accepted) lease.accepted(began, System.currentTimeMillis(), SystemClock.elapsedRealtime());
                    String time = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Asia/Seoul"))
                            .format(Instant.ofEpochMilli(sampledAt));
                    finishCycle(accepted ? "최근 위치 " + time + " · 10분마다 확인" : "확인한 위치를 기록하지 못했어요. 다음 확인을 기다려요.");
                });
            } catch (IOException failure) {
                main.post(() -> handleFailure(expected, ticket, failure));
            }
        });
    }

    private void handleFailure(LocationSharingApi.Grant expected, int ticket, IOException failure) {
        if (!current(expected, ticket)) return;
        if (failure instanceof LocationSharingApi.Failure && ((LocationSharingApi.Failure) failure).terminal)
            end("공유가 해제되었거나 시간이 끝났어요. 오쭈다 같이에서 다시 시작해 주세요.", true);
        else finishCycle("연결이 원활하지 않아요. 다음 확인을 기다려요.");
    }

    private void finishCycle(String message) {
        if (!running) return;
        generation++; // Discard every late status/fix/upload callback from this completed cycle.
        cancelFix();
        main.removeCallbacks(cycleTimeout);
        cycleBusy = false;
        needsActivation = false;
        activationBegan = 0;
        releaseWakeLock();
        if (!alive()) { end("공유 시간이 끝났어요.", true); return; }
        statusText = message;
        getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification(message, true));
        schedule();
    }

    private void schedule() {
        main.removeCallbacks(wake);
        if (!running || lease == null) return;
        long at = cycleBusy ? lease.deadlineElapsed() : Math.min(nextDue, lease.deadlineElapsed());
        main.postDelayed(wake, Math.max(1, at - SystemClock.elapsedRealtime()));
        // Inexact and idle-compatible: no exact-alarm permission or promise of exact ten-minute delivery.
        ((AlarmManager) getSystemService(ALARM_SERVICE)).setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP, at, alarmIntent(this));
    }

    private static PendingIntent alarmIntent(Context context) {
        return PendingIntent.getBroadcast(context, NOTIFICATION_ID,
                new Intent(context, LocationSharingWakeReceiver.class).setAction(ACTION_WAKE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelAlarm(Context context) {
        ((AlarmManager) context.getSystemService(ALARM_SERVICE)).cancel(alarmIntent(context));
    }

    private Notification notification(String message, boolean ongoing) {
        Intent open = new Intent(this, LocationSharingActivity.class).setAction(LocationSharingActivity.ACTION_STATUS);
        PendingIntent content = PendingIntent.getActivity(this, NOTIFICATION_ID, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        builder.setSmallIcon(R.drawable.ic_doori_location).setContentTitle(ongoing ? "오쭈다 같이 위치 공유 중" : "오쭈다 같이 위치 공유 종료")
                .setContentText(message).setStyle(new Notification.BigTextStyle().bigText(message))
                .setContentIntent(content).setOngoing(ongoing).setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_SERVICE);
        if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if (ongoing) {
            PendingIntent stop = PendingIntent.getService(this, NOTIFICATION_ID,
                    new Intent(this, LocationSharingService.class).setAction(ACTION_STOP),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "공유 중지", stop).build());
        } else builder.setAutoCancel(true);
        return builder.build();
    }

    private void cancelFix() {
        main.removeCallbacks(fixTimeout);
        for (CancellationSignal cancel : cancellations) cancel.cancel();
        cancellations.clear();
        for (LocationListener listener : listeners) {
            try { locations.removeUpdates(listener); } catch (RuntimeException ignored) {}
        }
        listeners.clear();
    }

    private void releaseWakeLock() { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); }

    private void clearCurrent() {
        LocationSharingApi.Grant previous = grant;
        running = false;
        grant = null;
        generation++;
        if (lease != null) lease.stop();
        lease = null;
        cycleBusy = false;
        needsActivation = false;
        activationBegan = 0;
        cancelFix();
        main.removeCallbacksAndMessages(null);
        cancelAlarm(this);
        releaseWakeLock();
        if (previous != null) LocationSharingApi.stopLater(previous.token);
    }

    private void end(String message, boolean announce) {
        boolean wasRunning = running;
        clearCurrent();
        if (activeService == this) activeService = null;
        statusText = message;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
        if (wasRunning && announce && getSystemService(NotificationManager.class).areNotificationsEnabled())
            getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification(message, false));
    }

    @Override public void onDestroy() {
        clearCurrent();
        if (activeService == this) { activeService = null; statusText = "위치 공유가 종료됐어요. 오쭈다 같이에서 다시 시작해 주세요."; }
        super.onDestroy();
    }
    @Override public void onTimeout(int startId, int type) { end("휴대폰에서 위치 공유를 종료했어요.", true); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
