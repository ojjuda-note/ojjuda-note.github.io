package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.CalendarContract;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.time.LocalDate;
import org.json.JSONObject;

/** The person decides here whether the app may read phone calendars. Denying keeps every other feature. */
public final class CalendarActivity extends Activity {
    private static final int REQUEST = 1;
    private static final int DARK = 0xff182137, GOLD = 0xffffce2c, BG = 0xfff5f6f8, WHITE = 0xffffffff, INK = 0xff182137, MUTED = 0xff536075;
    private LinearLayout page;
    private TextView status, detail, list;
    private Button allow, settings;

    int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    GradientDrawable shape(int color, int corner) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(corner));
        return d;
    }

    LinearLayout card(int color) {
        LinearLayout v = new LinearLayout(this);
        v.setOrientation(LinearLayout.VERTICAL);
        v.setPadding(dp(17), dp(16), dp(17), dp(16));
        v.setBackground(shape(color, 20));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(12);
        page.addView(v, lp);
        return v;
    }

    TextView label(LinearLayout p, String text, int size, int color, boolean bold, int top) {
        TextView v = new TextView(this);
        v.setTextSize(size);
        v.setText(text);
        v.setTextColor(color);
        v.setLineSpacing(dp(2), 1);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(top);
        p.addView(v, lp);
        return v;
    }

    Button button(LinearLayout p, String text, int bg, Runnable task) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextSize(15);
        b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setMinHeight(dp(48));
        b.setTextColor(bg == DARK ? WHITE : INK);
        b.setBackground(shape(bg, 14));
        b.setOnClickListener(v -> task.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(10);
        p.addView(b, lp);
        return b;
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0)
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(16), dp(20), dp(16), dp(24));
        scroll.addView(page);
        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        page.addView(header);
        TextView title = label(header, "휴대폰 달력", 20, INK, true, 0);
        title.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        button(header, "닫기", WHITE, this::finish).setLayoutParams(new LinearLayout.LayoutParams(dp(68), dp(46)));

        LinearLayout dark = card(DARK);
        status = label(dark, "권한을 확인하는 중이에요.", 17, WHITE, true, 0);
        detail = label(dark, "", 13, 0xffe1e6f5, false, 4);
        LinearLayout body = card(WHITE);
        label(body, "무엇을 읽나요", 17, INK, true, 0);
        label(body, "휴대폰에 동기화된 삼성 캘린더·구글 캘린더·기기 달력의 일정 제목과 날짜·시간만 읽어 수명시계 달력에 함께 표시해요.", 14, MUTED, false, 5);
        label(body, "읽은 일정은 앱에 저장하지 않아요. 설명·장소·참석자는 읽지 않고, 일정을 만들거나 바꾸지 않아요. 권한을 거부해도 걸음·경로·건강 기록 기능은 그대로 쓸 수 있어요.", 14, MUTED, false, 7);
        list = label(body, "", 14, INK, false, 10);
        LinearLayout actions = card(WHITE);
        allow = button(actions, "달력 읽기 허용", GOLD, this::ask);
        settings = button(actions, "앱 권한 설정 열기", BG, this::settings);
        button(actions, "휴대폰 활동 기록 관리", WHITE, () -> open(new Intent(this, TrackingActivity.class)));
        setContentView(scroll);
    }

    void open(Intent i) {
        try { startActivity(i); } catch (RuntimeException e) { toast("휴대폰 설정에서 확인해 주세요."); }
    }

    void settings() { open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }

    void toast(String s) { android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_LONG).show(); }

    boolean granted() { return checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED; }

    void ask() {
        if (granted()) { update(); return; }
        requestPermissions(new String[]{Manifest.permission.READ_CALENDAR}, REQUEST);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] result) {
        super.onRequestPermissionsResult(code, permissions, result);
        if (!granted()) {
            new android.app.AlertDialog.Builder(this).setTitle("권한을 확인해 주세요")
                    .setMessage("휴대폰 달력을 함께 보려면 ‘일정 및 알림’ 접근을 허용해 주세요. 허용하지 않아도 수명시계의 다른 기능은 그대로 쓸 수 있어요.")
                    .setNegativeButton("나중에", null)
                    .setPositiveButton("설정 열기", (d, i) -> settings()).show();
            update();
            return;
        }
        update();
    }

    @Override protected void onResume() {
        super.onResume();
        update();
    }

    void update() {
        if (status == null) return;
        if (!granted()) {
            status.setText("달력 읽기가 꺼져 있어요");
            detail.setText("허용하면 휴대폰 달력 일정을 수명시계 달력에 함께 보여 드려요.");
            allow.setText("달력 읽기 허용");
            settings.setVisibility(View.GONE);
            list.setText("");
            return;
        }
        int calendars = 0;
        try (Cursor r = getContentResolver().query(CalendarContract.Calendars.CONTENT_URI,
                new String[]{CalendarContract.Calendars._ID}, null, null, null)) {
            if (r != null) calendars = r.getCount();
        } catch (RuntimeException ignored) {}
        int upcoming = 0;
        try {
            LocalDate from = LocalDate.now(ClockMath.KOREA);
            JSONObject read = new JSONObject(CalendarReader.read(this, "cal|" + from + "|31"));
            upcoming = read.optJSONArray("events") == null ? 0 : read.optJSONArray("events").length();
        } catch (Exception ignored) {}
        status.setText("달력 읽기가 켜져 있어요");
        detail.setText("수명시계 달력에 함께 표시하고 있어요.");
        allow.setText("다시 확인");
        settings.setVisibility(View.VISIBLE);
        list.setText("휴대폰 달력 " + calendars + "개 · 앞으로 31일 일정 " + upcoming + "개");
    }
}
