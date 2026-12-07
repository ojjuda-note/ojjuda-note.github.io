package kr.framenote.camera;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ActivityInfo;

enum ScreenDirection {
    AUTO("자동 회전", ActivityInfo.SCREEN_ORIENTATION_FULL_USER, R.drawable.ic_rotation_auto),
    LANDSCAPE("가로 고정", ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE, R.drawable.ic_rotation_landscape),
    PORTRAIT("세로 고정", ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT, R.drawable.ic_rotation_portrait);

    final String label;
    final int orientation;
    final int icon;

    ScreenDirection(String label, int orientation, int icon) {
        this.label = label;
        this.orientation = orientation;
        this.icon = icon;
    }

    static ScreenDirection saved(Context context) {
        int value = context.getSharedPreferences("viewfinder", Context.MODE_PRIVATE)
                .getInt("screenDirection", AUTO.orientation);
        for (ScreenDirection choice : values()) {
            if (choice.orientation == value) return choice;
        }
        return AUTO;
    }

    void select(Activity activity) {
        activity.getSharedPreferences("viewfinder", Context.MODE_PRIVATE).edit()
                .putInt("screenDirection", orientation).apply();
        apply(activity);
    }

    void apply(Activity activity) {
        if (activity.getRequestedOrientation() != orientation) {
            activity.setRequestedOrientation(orientation);
        }
    }
}
