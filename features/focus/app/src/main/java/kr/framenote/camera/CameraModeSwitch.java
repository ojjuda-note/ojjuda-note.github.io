package kr.framenote.camera;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.InsetDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;

/** Names the mode a tap will open; swiping still switches between photo and video. */
@android.annotation.SuppressLint("AppCompatCustomView") // This control uses the app’s platform Material theme.
final class CameraModeSwitch extends TextView {
    private final boolean video;
    private float down;
    private boolean dragging;

    CameraModeSwitch(Context context, boolean video, Runnable toggle) {
        super(context);
        this.video = video;
        String destination = video ? "사진" : "동영상";
        setText(destination);
        setContentDescription(destination + " 촬영 모드로 전환");
        setTooltipText(getContentDescription());
        setMaxLines(1);
        setGravity(Gravity.CENTER);
        setIncludeFontPadding(false);
        setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        setTextColor(Skin.LIGHT);
        int minimum = Skin.dp(context, 12);
        int preferred = Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 15,
                getResources().getDisplayMetrics()));
        setAutoSizeTextTypeUniformWithConfiguration(minimum, Math.max(minimum + 1, preferred),
                1, TypedValue.COMPLEX_UNIT_PX);
        int inset = Skin.dp(context, 5);
        setBackground(new InsetDrawable(Skin.button(context, Skin.PANEL, Skin.MUTED, 18), 0, inset, 0, inset));
        setPadding(0, 0, 0, 0);
        setFocusable(true);
        setOnClickListener(v -> toggle.run());
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if (!isEnabled()) return false;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                down = event.getX();
                dragging = false;
                return super.onTouchEvent(event);
            case MotionEvent.ACTION_MOVE:
                if (!dragging && Math.abs(event.getX() - down) > ViewConfiguration.get(getContext()).getScaledTouchSlop()) {
                    dragging = true;
                    MotionEvent cancel = MotionEvent.obtain(event);
                    cancel.setAction(MotionEvent.ACTION_CANCEL);
                    super.onTouchEvent(cancel);
                    cancel.recycle();
                }
                return dragging || super.onTouchEvent(event);
            case MotionEvent.ACTION_UP:
                if (dragging) {
                    float distance = event.getX() - down;
                    if ((video ? -distance : distance) >= getWidth() * .24f) performClick();
                    return true;
                }
                break;
        }
        return super.onTouchEvent(event);
    }

    @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
        super.onInitializeAccessibilityNodeInfo(info);
        info.setClassName("android.widget.Switch");
        info.setCheckable(true);
        info.setChecked(video);
    }
}
