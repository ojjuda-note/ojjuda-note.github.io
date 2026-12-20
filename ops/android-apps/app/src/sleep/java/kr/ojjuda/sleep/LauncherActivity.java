package kr.ojjuda.sleep;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;
import androidx.media3.ui.*;
import java.io.*;
import java.time.LocalDate;
import java.util.*;
import java.util.List;

@androidx.media3.common.util.UnstableApi
public final class LauncherActivity extends Activity implements ServiceConnection {
    private SleepService service;
    private List<Theme> items;
    private FrameLayout stage;
    private View shade;
    private TextView hint;
    private PlayerView player;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable unlock = () -> {
        hint.setVisibility(View.VISIBLE);
        handler.postDelayed(() -> hint.setVisibility(View.GONE),6000);
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setBackgroundDrawableResource(android.R.color.black);
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                getAssets().open("catalog.json"),"UTF-8"))) {
            StringBuilder json = new StringBuilder();
            String line;
            while ((line=reader.readLine())!=null) json.append(line);
            items = Theme.parse(json.toString());
        } catch (Exception error) {
            throw new IllegalStateException("Sleep catalogue",error);
        }
        bindService(new Intent(this,SleepService.class),this,BIND_AUTO_CREATE);
    }

    @Override public void onServiceConnected(ComponentName name, IBinder binder) {
        service = ((SleepService.Link)binder).service();
        service.screen=this;
        if (service.theme==null) menu();
        else showStage();
    }
    @Override public void onServiceDisconnected(ComponentName name) {
        service=null;
        end(true);
    }
    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (player!=null) player.setPlayer(null);
        if (service!=null && service.screen==this) service.screen=null;
        unbindService(this);
        super.onDestroy();
    }

    private int dp(int value) { return Math.round(value*getResources().getDisplayMetrics().density); }

    private TextView label(String text, int size) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(0xffe1ae80);
        view.setPadding(dp(14),dp(16),dp(14),dp(16));
        return view;
    }

    private void card(LinearLayout row, Theme item) {
        String kind = !item.audio.isEmpty() ? "미디어" : item.narration ? "합성 반주 · 낭독 준비 중" : "합성음";
        TextView view=label(item.title+"\n"+kind,14);
        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#33"+item.color.substring(1)),0xff100805});
        background.setCornerRadius(dp(16));
        view.setBackground(background);
        view.setOnClickListener(v -> {
            if (service==null || service.theme!=null) return;
            startService(new Intent(this,SleepService.class));
            service.begin(item);
            showStage();
        });
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0,-2,1);
        params.setMargins(dp(4),dp(5),dp(4),dp(5));
        row.addView(view,params);
    }

    private void menu() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.BLACK);
        scroll.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(dp(12)+insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    dp(12)+insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(column);
        column.addView(label("오쭈다 수면제   ·   90분",19));
        column.addView(label("오늘 밤 추천",15));
        LinearLayout picks = new LinearLayout(this);
        column.addView(picks);
        for (int offset:new int[]{0,36,72})
            card(picks,items.get((int)((LocalDate.now().toEpochDay()*7+offset)%items.size())));
        HorizontalScrollView categories = new HorizontalScrollView(this);
        LinearLayout tabs = new LinearLayout(this);
        categories.addView(tabs);
        column.addView(categories);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        column.addView(list);
        Set<String> seen = new LinkedHashSet<>();
        for (Theme item:items) if (seen.add(item.category)) {
            TextView tab=label(item.category,15);
            tabs.addView(tab);
            tab.setOnClickListener(v->{
                for(int i=0;i<tabs.getChildCount();i++)
                    tabs.getChildAt(i).setBackgroundColor(tabs.getChildAt(i)==v?0xff361b0d:Color.BLACK);
                list.removeAllViews();
                LinearLayout row=null;
                for (Theme choice:items) if (choice.category.equals(item.category)) {
                    if (row==null || row.getChildCount()==2) {
                        row=new LinearLayout(this);
                        list.addView(row);
                    }
                    card(row,choice);
                }
            });
        }
        tabs.getChildAt(0).performClick();
        setContentView(scroll);
    }

    private void immersive(boolean hide) {
        Window window=getWindow();
        if (Build.VERSION.SDK_INT>=30) {
            window.setDecorFitsSystemWindows(!hide);
            WindowInsetsController bars=window.getInsetsController();
            if (bars==null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (hide) bars.hide(WindowInsets.Type.systemBars());
            else bars.show(WindowInsets.Type.systemBars());
        } else window.getDecorView().setSystemUiVisibility(hide ?
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_FULLSCREEN|
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_STABLE : 0);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && stage!=null) immersive(true);
        if (!focused) handler.removeCallbacks(unlock);
    }

    private void showStage() {
        stage = new FrameLayout(this);
        stage.setBackgroundColor(Color.BLACK);
        stage.addView(new NightView(this,service.theme));
        if (service.video!=null) {
            player = new PlayerView(this);
            player.setUseController(false);
            player.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
            player.setPlayer(service.video);
            stage.addView(player);
        }
        shade=new View(this);
        shade.setBackgroundColor(Color.BLACK);
        stage.addView(shade);
        hint=label("한 번 더 누르면 종료",14);
        hint.setTextColor(0xff663b20);
        hint.setVisibility(View.GONE);
        stage.addView(hint,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        setContentView(stage);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        immersive(true);
        dim(service.level());
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        if (stage==null) return super.dispatchTouchEvent(event);
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (hint.getVisibility()==View.VISIBLE) {
                    service.stopPlayback();
                    end(false);
                } else handler.postDelayed(unlock,2700);
                break;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_DOWN:
            case MotionEvent.ACTION_CANCEL:
                handler.removeCallbacks(unlock);
                break;
            default: break;
        }
        return true;
    }

    @Override public void onBackPressed() {
        if (stage==null) super.onBackPressed();
    }

    void hideVideo() { if (player!=null) player.setVisibility(View.GONE); }
    void dim(float level) {
        if (stage==null) return;
        WindowManager.LayoutParams params=getWindow().getAttributes();
        float brightness=.16f*level;
        if (brightness!=params.screenBrightness) {
            params.screenBrightness=brightness;
            getWindow().setAttributes(params);
        }
        shade.setAlpha(1-level);
    }

    void end(boolean automatic) {
        handler.removeCallbacksAndMessages(null);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (player!=null) player.setPlayer(null);
        player=null;
        stage=null;
        if (automatic) { finishAndRemoveTask(); return; }
        WindowManager.LayoutParams params=getWindow().getAttributes();
        params.screenBrightness=WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        getWindow().setAttributes(params);
        immersive(false);
        menu();
    }
}
