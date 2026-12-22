package kr.framenote.camera;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.StateListDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.FrameLayout;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;

final class ZoomBar extends FrameLayout {
    interface OnZoom { void apply(float ratio); }

    private final OnZoom change;
    private final Runnable reset;
    private final String resetLabel;
    private final Button toggle;
    private final ScalePanel panel;
    private final DecimalFormat multiplier = new DecimalFormat("0.##", new DecimalFormatSymbols(Locale.US));
    private ZoomRange range = ZoomRange.FIXED;
    private float ratio = 1;
    private float shownAperture = Float.NaN;
    private String label;

    ZoomBar(Context context, OnZoom change, Runnable reset, String resetLabel) {
        super(context);
        this.change = change;
        this.reset = reset;
        this.resetLabel = resetLabel;

        panel = new ScalePanel(context);
        panel.setVisibility(GONE);
        LayoutParams rail = new LayoutParams(-2, -2, Gravity.RIGHT | Gravity.BOTTOM);
        rail.bottomMargin = dp(52);
        addView(panel, rail);

        toggle = button("", 13);
        toggle.setMaxLines(1);
        toggle.setAutoSizeTextTypeUniformWithConfiguration(10, 13, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        toggle.setBackground(Skin.button(context, Skin.GLASS, Skin.GLASS_EDGE, 24));
        toggle.setOnClickListener(v -> setExpanded(panel.getVisibility() != VISIBLE));
        addView(toggle, new LayoutParams(dp(58), dp(48), Gravity.RIGHT | Gravity.BOTTOM));
        show(1, ZoomRange.FIXED, 0);
    }

    void attach(FrameLayout parent, int topInset, int bottomInset) {
        LayoutParams p = new LayoutParams(-2, -2, Gravity.RIGHT | Gravity.BOTTOM);
        p.setMargins(0, dp(topInset), dp(6), dp(bottomInset));
        parent.addView(this, p);
    }

    private int dp(int n) { return Skin.dp(getContext(), n); }

    private Button button(String text, int sp) {
        Button button = new Button(getContext(), null, android.R.attr.borderlessButtonStyle);
        button.setText(text);
        button.setAllCaps(false);
        button.setGravity(Gravity.CENTER);
        button.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        button.setIncludeFontPadding(false);
        button.setMinWidth(0);
        button.setMinHeight(0);
        button.setMinimumWidth(0);
        button.setMinimumHeight(0);
        button.setPadding(dp(2), 0, dp(2), 0);
        button.setTextSize(sp);
        button.setTextColor(Skin.LIGHT);
        button.setFontFeatureSettings("tnum");
        return button;
    }

    private void setExpanded(boolean open) {
        panel.cancelGesture();
        panel.animate().cancel();
        panel.setVisibility(open ? VISIBLE : GONE);
        if (open) {
            panel.setAlpha(0f);
            panel.setTranslationY(dp(24));
            panel.animate().alpha(1f).translationY(0f).setDuration(160).start();
        }
        describeToggle();
    }

    private void describeToggle() {
        String action = panel.getVisibility() == VISIBLE ? "접기" : "열기";
        String description = label.replace('\n', ' ') + (toggle.isEnabled() ? ", 줌 막대 " + action : ", 고정 배율");
        if (!android.text.TextUtils.equals(description, toggle.getContentDescription())) {
            toggle.setContentDescription(description);
        }
    }

    void show(float zoom, ZoomRange bounds, float aperture) {
        boolean boundsChanged = bounds.min != range.min || bounds.max != range.max;
        float next = bounds.clamp(zoom);
        boolean moved = next != ratio;
        range = bounds;
        ratio = next;
        if (!boundsChanged && !moved && label != null && Float.compare(shownAperture, aperture) == 0) return;
        shownAperture = aperture;
        toggle.setEnabled(range.max > range.min);
        if (boundsChanged) {
            panel.cancelGesture();
            panel.buildButtons();
            if (!toggle.isEnabled()) setExpanded(false);
        }
        if (boundsChanged || moved) panel.updateSelection();
        String magnification = multiplier.format(ratio) + "×";
        String text = "줌 " + magnification;
        if (aperture > 0) text += String.format(Locale.US, "\nƒ/%.1f", aperture);
        if (!text.equals(label)) {
            label = text;
            toggle.setText(magnification);
            toggle.setTooltipText(text.replace('\n', ' '));
        }
        describeToggle();
    }

    private final class ScalePanel extends ViewGroup {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int slop;
        private final int railWidth = dp(18);
        private int columns = 1, rows = 1;
        private float downX, downY, startRatio, pendingRatio;
        private boolean tracking, dragging, onRail, pending;
        private final Runnable deliver = () -> {
            if (pending) {
                pending = false;
                if (Math.abs(pendingRatio - ratio) > .0001f) change.apply(pendingRatio);
            }
        };

        ScalePanel(Context c) {
            super(c);
            slop = ViewConfiguration.get(c).getScaledTouchSlop();
            setBackground(Skin.box(c, Skin.GLASS, Skin.GLASS_EDGE, 19));
            setWillNotDraw(false);
            setFocusable(true);
            setContentDescription("줌 막대, 위로 밀어 확대, 아래로 밀어 축소");
        }

        void buildButtons() {
            removeAllViews();
            for (float value : range.presets()) {
                String text = multiplier.format(value) + "×";
                Button preset = button(text, 13);
                preset.setTag(value);
                preset.setContentDescription(multiplier.format(value) + "배 줌");
                StateListDrawable background = new StateListDrawable();
                background.addState(new int[]{android.R.attr.state_selected},
                        Skin.button(getContext(), Skin.DEEP, Skin.ACCENT, 18));
                background.addState(new int[0], Skin.button(getContext(), 0, 0, 18));
                preset.setBackground(background);
                preset.setOnClickListener(v -> change.apply(value));
                addView(preset);
            }
            Button restore = button(resetLabel, 11);
            restore.setBackground(Skin.button(getContext(), 0, 0, 18));
            restore.setTextColor(Skin.ACCENT);
            restore.setOnClickListener(v -> reset.run());
            addView(restore);
        }

        void updateSelection() {
            for (int i = 0; i < getChildCount() - 1; i++) {
                View button = getChildAt(i);
                button.setSelected(Math.abs((float) button.getTag() - ratio) < .005f);
            }
            invalidate();
        }

        @Override protected void onMeasure(int ws, int hs) {
            int n = Math.max(1, getChildCount());
            int pad = dp(4);
            int available = Math.min(MeasureSpec.getSize(hs), dp(310));
            int rowLimit = Math.max(1, (available - 2 * pad) / dp(42));
            int width = MeasureSpec.getSize(ws);
            int columnLimit = Math.max(1, (width - railWidth - 2 * pad) / dp(50));
            columns = Math.min(columnLimit, (n + rowLimit - 1) / rowLimit);
            rows = (n + columns - 1) / columns;
            int w = Math.min(width, columns * dp(52) + railWidth + 2 * pad);
            int h = Math.min(available, rows * dp(44) + 2 * pad);
            int cellW = Math.max(0, (w - railWidth - 2 * pad) / columns);
            int cellH = Math.max(0, (h - 2 * pad) / rows);
            for (int i = 0; i < getChildCount(); i++) {
                getChildAt(i).measure(MeasureSpec.makeMeasureSpec(cellW, MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(cellH, MeasureSpec.EXACTLY));
            }
            setMeasuredDimension(w, h);
        }

        @Override protected void onLayout(boolean changed, int l, int t, int r, int b) {
            // Highest zoom is at the top. Keep reset beside or below the lowest preset.
            for (int i = 0; i < getChildCount(); i++) {
                View child = getChildAt(i);
                int slot = i == getChildCount() - 1 ? i : getChildCount() - 2 - i;
                int x = dp(4) + slot % columns * child.getMeasuredWidth();
                int y = dp(4) + slot / columns * child.getMeasuredHeight();
                child.layout(x, y, x + child.getMeasuredWidth(), y + child.getMeasuredHeight());
            }
        }

        private float travel() { return Math.max(1, getHeight() - 2f * dp(10)); }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (range.max <= range.min) return;
            float x = getWidth() - dp(11);
            float end = getHeight() - dp(10);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeWidth(dp(2));
            paint.setColor(Skin.LINE);
            canvas.drawLine(x, dp(10), x, end, paint);
            double fraction = Math.log(ratio / range.min) / Math.log(range.max / range.min);
            float y = end - travel() * (float) fraction;
            paint.setColor(Skin.ACCENT);
            canvas.drawLine(x, end, x, y, paint);
            canvas.drawCircle(x, y, dp(4), paint);
        }

        // Let native buttons handle taps. Once a vertical drag starts on any button,
        // intercept it so Android cancels that button's pending click.
        @Override public boolean onInterceptTouchEvent(MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    cancelGesture();
                    downX = event.getX();
                    downY = event.getY();
                    startRatio = ratio;
                    tracking = true;
                    onRail = downX >= getWidth() - railWidth;
                    getParent().requestDisallowInterceptTouchEvent(true);
                    return onRail;
                case MotionEvent.ACTION_MOVE:
                    if (startDrag(event)) {
                        queueValue(event.getY());
                        return true;
                    }
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    cancelGesture();
                    return true;
                case MotionEvent.ACTION_UP:
                    // The last movement can arrive with UP on a fast swipe.
                    if (startDrag(event)) {
                        queueValue(event.getY());
                        deliver.run();
                        cancelGesture();
                        return true;
                    }
                    cancelGesture();
                    break;
                case MotionEvent.ACTION_CANCEL:
                    cancelGesture();
                    break;
            }
            return false;
        }

        private boolean startDrag(MotionEvent event) {
            float dy = Math.abs(event.getY() - downY);
            return tracking && (dragging || (dy > slop && dy >= Math.abs(event.getX() - downX)));
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                case MotionEvent.ACTION_MOVE:
                case MotionEvent.ACTION_UP:
                    if (tracking && (onRail || dragging || startDrag(event))) {
                        queueValue(event.getY());
                        if (event.getActionMasked() == MotionEvent.ACTION_UP) deliver.run();
                    }
                    if (event.getActionMasked() == MotionEvent.ACTION_UP) cancelGesture();
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                case MotionEvent.ACTION_CANCEL:
                    cancelGesture();
                    break;
            }
            return true;
        }

        private void queueValue(float y) {
            dragging = true;
            double span = range.max / range.min;
            double from = onRail ? range.min : startRatio;
            double distance = onRail ? getHeight() - dp(10) - y : downY - y;
            pendingRatio = range.clamp((float) (from * Math.pow(span, distance / travel())));
            if (!pending) {
                pending = true;
                postOnAnimation(deliver);
            }
        }

        void cancelGesture() {
            removeCallbacks(deliver);
            pending = false;
            tracking = false;
            dragging = false;
            if (getParent() != null) getParent().requestDisallowInterceptTouchEvent(false);
        }

        @Override protected void onDetachedFromWindow() {
            cancelGesture();
            super.onDetachedFromWindow();
        }

        @Override public boolean onKeyDown(int key, KeyEvent event) {
            if (key == KeyEvent.KEYCODE_DPAD_UP || key == KeyEvent.KEYCODE_DPAD_DOWN) {
                change.apply(range.step(ratio, key == KeyEvent.KEYCODE_DPAD_UP));
                return true;
            }
            return super.onKeyDown(key, event);
        }

        @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
            super.onInitializeAccessibilityNodeInfo(info);
            info.setClassName("android.widget.SeekBar");
            info.setRangeInfo(AccessibilityNodeInfo.RangeInfo.obtain(
                    AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_FLOAT, range.min, range.max, ratio));
            info.setScrollable(true);
            info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS);
            if (ratio < range.max) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD);
            if (ratio > range.min) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD);
        }

        @Override public boolean performAccessibilityAction(int action, Bundle args) {
            float target;
            if (action == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD || action == AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) {
                target = range.step(ratio, action == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
            } else if (action == AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId() && args != null
                    && args.containsKey(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE)) {
                target = args.getFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE);
                if (!Float.isFinite(target)) return false;
                target = range.clamp(target);
            } else {
                return super.performAccessibilityAction(action, args);
            }
            if (target == ratio) return false;
            change.apply(target);
            return true;
        }
    }
}
