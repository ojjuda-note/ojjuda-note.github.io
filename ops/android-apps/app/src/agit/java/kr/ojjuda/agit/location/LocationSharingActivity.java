package kr.ojjuda.agit.location;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;

/** A visible consent screen is the only entry point that can start location sharing. */
public final class LocationSharingActivity extends Activity {
    static final String ACTION_STATUS = "kr.ojjuda.agit.location.STATUS";
    private static final int LOCATION_PERMISSION = 701;
    private static final int NOTIFICATION_PERMISSION = 702;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean closed;
    private boolean resumed;
    private boolean wantsStart;
    private boolean requestingPermission;
    private LocationSharingApi.Grant grant;
    private LinearLayout content;
    private TextView status;
    private final Runnable refreshStatus = new Runnable() {
        @Override public void run() {
            if (closed || !resumed || grant != null) return;
            if (status != null) status.setText(LocationSharingService.status());
            main.postDelayed(this, 1000);
        }
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        Intent incoming = getIntent();
        String action = incoming != null ? incoming.getAction() : null;
        String code = Intent.ACTION_VIEW.equals(action) && incoming.getData() != null
                ? LocationSharePolicy.handoffCode(incoming.getData().toString()) : null;
        // The one-time code must not remain in the Activity/task state after entry.
        setIntent(new Intent());
        if (incoming != null) { incoming.setData(null); incoming.replaceExtras((Bundle) null); }
        if (ACTION_STATUS.equals(action)) { showStatus(); return; }
        if (code == null) {
            showError("공유 연결이 없거나 만료됐어요.", "오쭈다 같이에서 ‘앱에서 백그라운드 공유’를 다시 선택해 주세요.");
            return;
        }
        page("공유 계정 확인", "안전한 연결을 확인하고 있어요.");
        button("취소", this::finish, false);
        LocationSharingApi.IO.execute(() -> {
            try {
                LocationSharingApi.Grant claimed = LocationSharingApi.claim(code);
                main.post(() -> {
                    if (closed || isFinishing()) { LocationSharingApi.stopLater(claimed.token); return; }
                    grant = claimed;
                    showConsent();
                });
            } catch (IOException ignored) {
                main.post(() -> {
                    if (!closed) showError("공유 연결을 확인하지 못했어요.", "연결 코드는 한 번만 사용할 수 있어요. 오쭈다 같이로 돌아가 다시 시작해 주세요.");
                });
            }
        });
    }

    private void showConsent() {
        page("앱에서 위치 공유", "공유할 계정과 상대를 확인해 주세요.");
        text("공유 계정  " + grant.ownerName + "\n연결한 상대  " + grant.partnerName, 18, true);
        text("시작하면 화면을 꺼도 10분마다 새 위치를 확인해 상대에게 공유하고, 오늘 동선에 기록해요.", 16, false);
        text("오늘 밤 12시(한국 시간)에 끝나요. 알림의 ‘공유 중지’로 언제든 끝낼 수 있어요. 절전이나 통신 상태에 따라 확인이 늦거나 중단될 수 있어요.", 15, false);
        text("정확한 위치 권한과 공유 중 알림이 필요해요. 시작 전에는 휴대폰 위치를 수집하지 않아요.", 15, false);
        button("위치 공유 시작", () -> { if (!wantsStart) { wantsStart = true; advanceStart(); } }, true);
        button("취소", this::finish, false);
    }

    private void advanceStart() {
        if (!wantsStart || requestingPermission || !resumed || closed || isFinishing() || grant == null) return;
        if (!LocationSharePolicy.validExpiry(grant.expiresAt, System.currentTimeMillis())) {
            deny("공유 시간이 지났어요. 오쭈다 같이에서 다시 시작해 주세요."); return;
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestingPermission = true;
            requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, LOCATION_PERMISSION);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestingPermission = true;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
            return;
        }
        if (!LocationSharingService.permissionsReady(this)) {
            deny("위치 공유 알림을 허용한 뒤 오쭈다 같이에서 다시 시작해 주세요."); return;
        }
        LocationSharingApi.Grant ready = grant;
        if (!LocationSharingService.begin(this, ready)) {
            deny("공유를 시작하지 못했어요. 오쭈다 같이에서 다시 시작해 주세요."); return;
        }
        grant = null; // Ownership moves to the in-process service handoff, never an Intent credential.
        wantsStart = false;
        showStatus();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != LOCATION_PERMISSION && requestCode != NOTIFICATION_PERMISSION) return;
        requestingPermission = false;
        String required = requestCode == LOCATION_PERMISSION ? Manifest.permission.ACCESS_FINE_LOCATION : Manifest.permission.POST_NOTIFICATIONS;
        if (checkSelfPermission(required) != PackageManager.PERMISSION_GRANTED) {
            deny(requestCode == LOCATION_PERMISSION ? "정확한 위치를 허용하지 않아 공유를 시작하지 않았어요."
                    : "공유 중 알림을 허용하지 않아 공유를 시작하지 않았어요.");
            return;
        }
        advanceStart();
    }

    private void deny(String message) {
        wantsStart = false;
        discardGrant();
        showError("위치 공유가 꺼져 있어요", message);
    }

    private void discardGrant() {
        LocationSharingApi.Grant previous = grant;
        grant = null;
        if (previous != null) LocationSharingApi.stopLater(previous.token);
    }

    private void showStatus() {
        page("오쭈다 같이 위치 공유", "공유 상태는 알림에서도 확인할 수 있어요.");
        status = text(LocationSharingService.status(), 18, true);
        text("10분 간격으로 새 위치를 확인해요. 절전이나 통신 상태에 따라 늦어질 수 있으며, 자정이나 공유 연결 만료 때 종료돼요.", 15, false);
        button("위치 공유 중지", () -> {
            LocationSharingService.stopByUser(this);
            status.setText(LocationSharingService.status());
        }, true);
        button("오쭈다 같이로 돌아가기", this::openDoory, false);
        main.removeCallbacks(refreshStatus);
        if (resumed) main.postDelayed(refreshStatus, 200);
    }

    private void showError(String title, String detail) {
        page(title, detail);
        button("오쭈다 같이로 돌아가기", this::openDoory, true);
        button("닫기", this::finish, false);
    }

    private void openDoory() {
        discardGrant();
        Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse("https://ojjuda.kr/doori/"));
        try { startActivity(web); } catch (RuntimeException ignored) {}
        finish();
    }

    private void page(String title, String subtitle) {
        status = null;
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.rgb(255, 249, 246));
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(24), dp(36), dp(24), dp(24));
        content.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(dp(24) + insets.getSystemWindowInsetLeft(), dp(36) + insets.getSystemWindowInsetTop(),
                    dp(24) + insets.getSystemWindowInsetRight(), dp(24) + insets.getSystemWindowInsetBottom());
            return insets;
        });
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        setContentView(scroll);
        text("오쭈다 같이", 14, true).setTextColor(Color.rgb(146, 68, 89));
        text(title, 27, true);
        text(subtitle, 16, false);
    }

    private TextView text(String value, int size, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(Color.rgb(57, 46, 48));
        view.setLineSpacing(dp(4), 1);
        view.setSaveEnabled(false);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.bottomMargin = dp(20);
        content.addView(view, params);
        return view;
    }

    private void button(String title, Runnable action, boolean primary) {
        Button button = new Button(this);
        button.setText(title);
        button.setTextSize(16);
        button.setAllCaps(false);
        button.setMinHeight(dp(52));
        button.setGravity(Gravity.CENTER);
        button.setTextColor(primary ? Color.WHITE : Color.rgb(129, 62, 81));
        GradientDrawable background = new GradientDrawable();
        background.setColor(primary ? Color.rgb(154, 72, 95) : Color.rgb(249, 233, 232));
        background.setCornerRadius(dp(14));
        button.setBackground(background);
        button.setOnClickListener((View view) -> action.run());
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(54));
        params.topMargin = dp(10);
        content.addView(button, params);
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    @Override protected void onResume() {
        super.onResume(); resumed = true;
        if (wantsStart) main.post(this::advanceStart);
        if (status != null && grant == null) main.post(refreshStatus);
    }
    @Override protected void onPause() {
        resumed = false; main.removeCallbacks(refreshStatus); super.onPause();
    }
    @Override protected void onDestroy() {
        closed = true;
        main.removeCallbacksAndMessages(null);
        discardGrant();
        super.onDestroy();
    }
}
