package kr.ojjuda.agit;

import android.app.Activity;
import android.content.ComponentName;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsService;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import com.google.androidbrowserhelper.trusted.QualityEnforcer;
import com.google.androidbrowserhelper.trusted.SessionStore;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;
import com.google.androidbrowserhelper.trusted.splashscreens.SplashScreenStrategy;
import java.lang.ref.WeakReference;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** Only the verified Play app's current tab can receive an outing fix. */
final class OutingLauncher extends TwaLauncher {
    private static final String TAG = "AgitOuting";
    private static final Uri ORIGIN = Uri.parse("https://ojjuda.kr");
    private static WeakReference<Channel> active = new WeakReference<>(null);
    private final Channel channel = new Channel();
    private final Runnable launched;
    private final Activity host;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private CustomTabsServiceConnection warmup;

    OutingLauncher(Activity activity, String provider, Runnable launched) {
        super(activity, provider, SessionStore.makeSessionId(activity.getTaskId()),
                new SharedPreferencesTokenStore(activity));
        this.host = activity;
        this.launched = launched;
    }

    // ABH can launch modern providers without warmup. Relationship validation
    // still needs it. Use the same provider and validate the existing session.
    private void prepare(CustomTabsSession session) {
        channel.session = session;
        warmup = new CustomTabsServiceConnection() {
            @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                if (this != warmup || channel.session != session) return;
                try {
                    if (client.warmup(0L)) channel.validate();
                    else Log.w(TAG, "Provider warmup unavailable");
                } catch (RuntimeException unavailable) {
                    Log.w(TAG, "Provider unavailable");
                } finally { releaseWarmup(); }
            }
            @Override public void onServiceDisconnected(ComponentName name) {
                if (this == warmup) releaseWarmup();
            }
        };
        try {
            if (CustomTabsClient.bindCustomTabsService(host, getProviderPackage(), warmup)) {
                handler.postDelayed(this::releaseWarmup, 8000);
                return;
            }
        } catch (RuntimeException unavailable) {
            Log.w(TAG, "Cannot bind warmup connection");
        }
        warmup = null;
        channel.validate();
    }

    private void releaseWarmup() {
        handler.removeCallbacksAndMessages(null);
        CustomTabsServiceConnection connection = warmup;
        warmup = null;
        if (connection != null) {
            try { host.unbindService(connection); }
            catch (IllegalArgumentException alreadyReleased) { /* Host already closed. */ }
        }
    }

    @Override public void launch(TrustedWebActivityIntentBuilder builder, CustomTabsCallback callback,
                                 SplashScreenStrategy splash, Runnable finished, FallbackStrategy fallback) {
        // ABH normally finishes the Activity immediately, unbinding its session.
        // Keep it underneath the tab until the user returns to the launcher.
        super.launch(builder, channel, new SplashScreenStrategy() {
            @Override public void onTwaLaunchInitiated(String provider, TrustedWebActivityIntentBuilder intent) {
                if (splash != null) splash.onTwaLaunchInitiated(provider, intent);
            }
            @Override public void configureTwaBuilder(TrustedWebActivityIntentBuilder intent,
                                                      CustomTabsSession session, Runnable ready) {
                prepare(session);
                if (splash != null) splash.configureTwaBuilder(intent, session, ready);
                else ready.run();
            }
        }, launched, fallback);
    }

    @Override public void destroy() {
        releaseWarmup();
        channel.close();
        super.destroy();
    }

    // Callbacks and foreground Activities run on the main thread. A browser
    // navigation immediately invalidates outstanding requests, including late fixes.
    static Channel claim(String nonce) {
        Channel channel = active.get();
        if (channel == null || nonce == null || !nonce.equals(channel.ticket)) return null;
        channel.ticket = null;
        channel.pending = nonce;
        return channel;
    }

    static final class Channel extends QualityEnforcer {
        private CustomTabsSession session;
        private boolean verified, loaded, requested;
        private String ticket, pending;

        private void clear() {
            if (active.get() == this) active.clear();
            ticket = pending = null;
            loaded = requested = false;
        }
        void close() { clear(); session = null; verified = false; }

        void validate() {
            if (session == null) return;
            try {
                if (!session.validateRelationship(CustomTabsService.RELATION_USE_AS_ORIGIN, ORIGIN, null))
                    Log.w(TAG, "Origin verification could not start");
            } catch (RuntimeException unavailable) { close(); }
        }

        @Override public void onRelationshipValidationResult(int relation, Uri origin, boolean ok, Bundle extras) {
            if (relation != CustomTabsService.RELATION_USE_AS_ORIGIN || origin == null ||
                    !"https".equals(origin.getScheme()) || !"ojjuda.kr".equals(origin.getEncodedAuthority())) return;
            verified = ok;
            Log.i(TAG, "Origin verified: " + ok);
            if (!ok) clear();
            else connect();
        }
        @Override public void onNavigationEvent(int event, Bundle extras) {
            // An intent to our translucent Activity can abort navigation
            // without changing documents. Only a committed page gets a new port.
            if (event == NAVIGATION_FINISHED) { clear(); loaded = true; connect(); }
        }
        private void connect() {
            if (session == null || !verified || !loaded || requested) return;
            try {
                requested = session.requestPostMessageChannel(ORIGIN, ORIGIN, new Bundle());
                if (!requested) Log.w(TAG, "Channel request unavailable");
            }
            catch (RuntimeException unavailable) { clear(); }
        }
        @Override public void onMessageChannelReady(Bundle extras) {
            if (!verified || !loaded || !requested || session == null) return;
            Log.i(TAG, "Channel ready");
            active = new WeakReference<>(this);
            send(new JSONObject());
        }
        boolean current(String nonce) {
            return active.get() == this && pending != null && pending.equals(nonce);
        }
        void complete(String nonce, String feature, JSONObject result) {
            if (!current(nonce)) return;
            pending = null;
            try {
                result.put("id", nonce).put("feature", feature);
                send(result);
            } catch (JSONException invalid) { clear(); }
        }
        private void send(JSONObject result) {
            ticket = UUID.randomUUID().toString();
            try {
                result.put("type", "agit.gps.1").put("next", ticket);
                if (session.postMessage(result.toString(), null) != CustomTabsService.RESULT_SUCCESS) {
                    Log.w(TAG, "Channel delivery failed");
                    clear();
                }
            } catch (JSONException | RuntimeException unavailable) { clear(); }
        }
    }
}
