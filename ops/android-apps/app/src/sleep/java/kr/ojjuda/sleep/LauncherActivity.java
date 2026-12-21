package kr.ojjuda.sleep;

import android.app.Activity;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.graphics.*;
import android.os.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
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
    private LinearLayout tabs, list;
    private final Map<String,Integer> counts=new LinkedHashMap<>();
    private final Posters posters=new Posters();
    private TextView heading;
    private String category;
    private boolean failed;
    private int videoWidth=3840, videoHeight=2160;
    private View fadeTop, fadeBottom;
    private boolean portraitFit;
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
            for (Theme item:Theme.parse(json.toString())) {
                counts.merge(item.category,1,Integer::sum);
                if (item.pending) items.add(item);
            }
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
        posters.close();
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

    private GradientDrawable pill(int color) {
        GradientDrawable shape=new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(20));
        return shape;
    }

    private TextView text(String value,int size,int color) {
        TextView view=label(value,size);
        view.setPadding(0,0,0,0);
        view.setTextColor(color);
        return view;
    }

    private void card(Theme item) {
        boolean ready=service.available.contains(item.id);
        FrameLayout row=new FrameLayout(this);
        row.setBackground(pill(0xff191611));
        row.setClipToOutline(true);
        row.setMinimumHeight(dp(286));
        ImageView image=new ImageView(this);
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        row.addView(image,new FrameLayout.LayoutParams(-1,-1));
        posters.show(item,image);
        View scrim=new View(this);
        scrim.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0x00000000,0x87080604,0xfc050403}));
        row.addView(scrim);
        TextView badge=text(ready?"90분":"준비 중",12,0xffffedcf);
        badge.setBackground(pill(0x99000000));
        badge.setPadding(dp(12),dp(5),dp(12),dp(5));
        FrameLayout.LayoutParams corner=new FrameLayout.LayoutParams(-2,-2,Gravity.END|Gravity.TOP);
        corner.setMargins(dp(16),dp(16),dp(16),0);
        row.addView(badge,corner);
        LinearLayout copy=new LinearLayout(this);
        copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(20),dp(96),dp(20),dp(20));
        copy.addView(text(item.category,13,0xffedbf88));
        TextView title=text(item.title,26,0xfffff4df);
        title.setTypeface(Typeface.SERIF);
        copy.addView(title);
        TextView mood=text(item.mood.split("[.] ",2)[0],14,0xffede2d2);
        mood.setSingleLine();
        mood.setEllipsize(android.text.TextUtils.TruncateAt.END);
        mood.setPadding(0,dp(4),0,dp(14));
        copy.addView(mood);
        if (!item.layers.isEmpty()) {
            TextView layers=text(item.layers.size()+"겹 사운드 · "+
                    android.text.TextUtils.join(" · ",item.layers),12,0xffe8c89e);
            layers.setBackground(pill(0x88000000));
            layers.setPadding(dp(10),dp(5),dp(10),dp(5));
            copy.addView(layers,-2,-2);
        }
        row.addView(copy,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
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
        params.bottomMargin=dp(16);
        list.addView(row,params);
    }

    void refresh() {
        if (stage!=null || service==null) return;
        List<Theme> ready=new ArrayList<>();
        for (Theme item:items) if (service.available.contains(item.id)) ready.add(item);
        list.removeAllViews();
        heading.setText(category!=null ? category : ready.isEmpty()?"수면 테마":"오늘 밤 추천");
        Set<Theme> shown=new LinkedHashSet<>();
        if (category==null) {
            for (int i=0;i<Math.min(3,ready.size());i++) {
                int index=(int)((LocalDate.now().toEpochDay()+i)%ready.size());
                shown.add(ready.get(index));
            }
        }
        for (Theme item:items) if (category==null || item.category.equals(category)) shown.add(item);
        for (Theme item:shown) card(item);
        if (shown.isEmpty()) list.addView(label("준비 중",14));
        for (int i=0;i<tabs.getChildCount();i++) {
            TextView tab=(TextView)tabs.getChildAt(i);
            boolean selected=Objects.equals(category,tab.getTag());
            tab.setSelected(selected);
            tab.setTextColor(selected?0xff231708:0xffe8dac5);
            tab.setBackground(pill(selected?0xffefd2a9:0xff191611));
        }
    }

    private void tab(String name) {
        boolean pending=false;
        for (Theme item:items) if (item.category.equals(name)) pending=true;
        TextView view=label(name==null?"전체":name+"  "+counts.get(name)+(pending?"":" · 준비 중"),14);
        view.setPadding(dp(16),dp(11),dp(16),dp(11));
        view.setTag(name);
        view.setOnClickListener(v->{category=name; refresh();});
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-2,-2);
        params.setMarginEnd(dp(8));
        tabs.addView(view,params);
    }

    private void course(LinearLayout column) {
        TextView title=text("오쭈다 수면제",30,0xfffff4df);
        title.setTypeface(Typeface.SERIF);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0,dp(30),0,dp(6));
        column.addView(title);
        TextView subtitle=text("하루를 내려놓는 고요한 밤",14,0xffc5b59e);
        subtitle.setGravity(Gravity.CENTER);
        column.addView(subtitle);
        TextView duration=text("90분 수면 코스  ·  자동 종료",15,0xffefd2a9);
        duration.setPadding(0,dp(28),0,dp(12));
        column.addView(duration);
        View line=new View(this);
        line.setBackgroundColor(0xff594633);
        column.addView(line,-1,dp(1));
        LinearLayout phases=new LinearLayout(this);
        String[] steps={"0~30분\n자연 색감","30~60분\n따뜻한 온기","60~90분\n서서히 소등"};
        for (int i=0;i<steps.length;i++) {
            TextView step=text(steps[i],14,0xffe8dac5);
            step.setGravity(i==0?Gravity.START:i==1?Gravity.CENTER:Gravity.END);
            step.setPadding(0,dp(10),0,dp(24));
            phases.addView(step,new LinearLayout.LayoutParams(0,-2,1));
        }
        column.addView(phases);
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
        course(column);
        if (failed) column.addView(label("미디어를 재생할 수 없어요.",14));
        HorizontalScrollView categories=new HorizontalScrollView(this);
        tabs=new LinearLayout(this);
        categories.addView(tabs);
        column.addView(categories);
        heading=label("",18);
        heading.setTextColor(0xfff8eddb);
        heading.setPadding(0,dp(22),0,dp(14));
        column.addView(heading);
        list=new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        column.addView(list);
        tab(null);
        for (String name:counts.keySet()) tab(name);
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
            service.video.addListener(new Player.Listener() {
                @Override public void onVideoSizeChanged(VideoSize size) {
                    if (size.width>0 && size.height>0) {
                        videoWidth=size.width;
                        videoHeight=size.height;
                        layoutPortrait();
                    }
                }
            });
        }
        // Portrait screens show the whole 16:9 frame instead of a ~3.5x zoom crop; these
        // two gradients melt the picture's top and bottom edges into the black stage.
        fadeTop=new View(this);
        fadeTop.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xff000000,0x00000000}));
        fadeTop.setClickable(false);
        fadeTop.setFocusable(false);
        stage.addView(fadeTop,new FrameLayout.LayoutParams(-1,0,Gravity.TOP));
        fadeBottom=new View(this);
        fadeBottom.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0x00000000,0xff000000}));
        fadeBottom.setClickable(false);
        fadeBottom.setFocusable(false);
        stage.addView(fadeBottom,new FrameLayout.LayoutParams(-1,0,Gravity.TOP));
        stage.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->layoutPortrait());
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
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        immersive(true);
        dim(service.level(),service.elapsed());
    }

    void layoutPortrait() {
        if (stage==null) return;
        boolean portrait=stage.getHeight()>0 && stage.getWidth()*5<=stage.getHeight()*4;
        if (player!=null && portrait!=portraitFit) {
            portraitFit=portrait;
            player.setResizeMode(portrait ? AspectRatioFrameLayout.RESIZE_MODE_FIT
                    : AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
        }
        if (fadeTop==null || fadeBottom==null) return;
        if (!portrait) {
            fadeTop.setVisibility(View.GONE);
            fadeBottom.setVisibility(View.GONE);
            return;
        }
        float aspect=videoHeight>0 ? (float)videoWidth/videoHeight : 16f/9f;
        int band=Math.round(stage.getWidth()/aspect);
        int top=Math.max(0,(stage.getHeight()-band)/2);
        int fade=Math.round(band*.2f);
        FrameLayout.LayoutParams upper=(FrameLayout.LayoutParams)fadeTop.getLayoutParams();
        upper.height=fade;
        upper.topMargin=top;
        FrameLayout.LayoutParams lower=(FrameLayout.LayoutParams)fadeBottom.getLayoutParams();
        lower.height=fade;
        lower.topMargin=top+band-fade;
        fadeTop.setVisibility(View.VISIBLE);
        fadeBottom.setVisibility(View.VISIBLE);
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
        shade.setAlpha(1-level*service.intro());
    }

    void end(boolean automatic) {
        handler.removeCallbacksAndMessages(null);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (player!=null) player.setPlayer(null);
        player=null;
        fadeTop=fadeBottom=null;
        portraitFit=false;
        stage=null;
        if (automatic) { finishAndRemoveTask(); return; }
        WindowManager.LayoutParams params=getWindow().getAttributes();
        params.screenBrightness=WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        getWindow().setAttributes(params);
        immersive(false);
        menu();
    }
}
