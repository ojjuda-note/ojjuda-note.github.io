package kr.ojjuda.sleep;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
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
    private View warm;
    private View shade;
    private TextView hint;
    private PlayerView player;
    private LinearLayout picks, tabs, list;
    private TextView heading;
    private String category;
    private boolean failed;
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
            items = new ArrayList<>();
            for (Theme item:Theme.parse(json.toString())) if (item.pending) items.add(item);
        } catch (Exception error) {
            throw new IllegalStateException("Sleep catalogue",error);
        }
        bindService(new Intent(this,SleepService.class),this,BIND_AUTO_CREATE);
    }

    @Override public void onServiceConnected(ComponentName name, IBinder binder) {
        service = ((SleepService.Link)binder).service();
        service.screen=this;
        if (service.theme==null) {
            menu();
            for (Theme item:items) service.check(item,this);
        }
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

    private void card(LinearLayout parent, Theme item) {
        boolean ready=service.available.contains(item.id);
        LinearLayout row=new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackgroundColor(ready ? 0xff1c0f07 : 0xff0e0804);
        TextView title=label(item.title,17);
        row.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        TextView detail=label(ready ? item.category : "준비 중",13);
        detail.setTextColor(0xffb68763);
        row.addView(detail);
        if (ready) {
            row.setFocusable(true);
            row.setOnClickListener(v -> {
                if (service==null || service.theme!=null || !service.available.contains(item.id)) return;
                failed=false;
                startService(new Intent(this,SleepService.class));
                service.begin(item);
                if (service.theme!=null) showStage();
            });
        } else row.setEnabled(false);
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);
        params.bottomMargin=dp(8);
        parent.addView(row,params);
    }

    void refresh() {
        if (stage!=null || service==null) return;
        List<Theme> ready=new ArrayList<>();
        for (Theme item:items) if (service.available.contains(item.id)) ready.add(item);
        picks.removeAllViews();
        heading.setVisibility(ready.isEmpty()?View.GONE:View.VISIBLE);
        for (int i=0;i<Math.min(3,ready.size());i++) {
            int index=(int)((LocalDate.now().toEpochDay()+i)%ready.size());
            card(picks,ready.get(index));
        }
        list.removeAllViews();
        for (Theme item:items) if (category==null || item.category.equals(category)) card(list,item);
        for (int i=0;i<tabs.getChildCount();i++) {
            TextView tab=(TextView)tabs.getChildAt(i);
            tab.setTextColor(Objects.equals(category,tab.getTag())?0xffffbc77:0xffb58360);
        }
    }

    private void tab(String name) {
        TextView view=label(name==null?"전체":name,15);
        view.setTag(name);
        view.setOnClickListener(v->{category=name; refresh();});
        tabs.addView(view);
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
        if (failed) column.addView(label("미디어를 재생할 수 없어요.",14));
        heading=label("오늘 밤 추천",15);
        column.addView(heading);
        picks=new LinearLayout(this);
        picks.setOrientation(LinearLayout.VERTICAL);
        column.addView(picks);
        HorizontalScrollView categories=new HorizontalScrollView(this);
        tabs=new LinearLayout(this);
        categories.addView(tabs);
        column.addView(categories);
        list=new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        column.addView(list);
        tab(null);
        Set<String> seen=new LinkedHashSet<>();
        for (Theme item:items) if (seen.add(item.category)) tab(item.category);
        refresh();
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
        if (service.video!=null) {
            player = new PlayerView(this);
            player.setUseController(false);
            player.setUseArtwork(false);
            player.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
            player.setPlayer(service.video);
            stage.addView(player);
        }
        warm=new View(this);
        warm.setBackgroundColor(0xffffaa5f);
        warm.setAlpha(0f);
        warm.setClickable(false);
        warm.setFocusable(false);
        stage.addView(warm);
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
        dim(service.level(),service.elapsed());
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

    void mediaError() {
        failed=true;
        end(false);
    }
    void dim(float level, double seconds) {
        if (stage==null) return;
        WindowManager.LayoutParams params=getWindow().getAttributes();
        float brightness=Fade.START_BRIGHTNESS*level;
        if (brightness!=params.screenBrightness) {
            params.screenBrightness=brightness;
            getWindow().setAttributes(params);
        }
        if (warm!=null) warm.setAlpha((float)(Fade.MAX_WARM_ALPHA*Fade.warmth(seconds)*level));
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
