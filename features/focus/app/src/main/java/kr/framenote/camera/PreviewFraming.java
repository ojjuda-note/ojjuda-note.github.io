package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;

enum PreviewFraming {
    FILL("화면 채우기", "빈 공간 없이 보여요. 가장자리가 일부 잘릴 수 있어요."),
    FIT("원본 비율", "카메라 영상 전체를 보여요. 화면 비율에 따라 여백이 생겨요.");

    static final String MENU = "미리보기 표시";
    private static final String KEY = "fitEntirePreview";
    final String label;
    private final String detail;

    PreviewFraming(String label, String detail) {
        this.label = label;
        this.detail = detail;
    }

    double scale(int width, int height, int imageWidth, int imageHeight) {
        double horizontal = width / (double) imageWidth;
        double vertical = height / (double) imageHeight;
        return this == FIT ? Math.min(horizontal, vertical) : Math.max(horizontal, vertical);
    }

    static PreviewFraming saved(Context context) {
        return context.getSharedPreferences("viewfinder", Context.MODE_PRIVATE)
                .getBoolean(KEY, false) ? FIT : FILL;
    }

    static AlertDialog.Builder picker(Activity host, Runnable changed) {
        PreviewFraming[] choices = values();
        String[] rows = new String[choices.length];
        for (int i = 0; i < rows.length; i++) {
            rows[i] = choices[i].label + "\n" + choices[i].detail;
        }
        return new FocusMenu(host, MENU).setSingleChoiceItems(rows, saved(host).ordinal(), (dialog, index) -> {
            host.getSharedPreferences("viewfinder", Context.MODE_PRIVATE).edit()
                    .putBoolean(KEY, choices[index] == FIT).apply();
            changed.run();
            dialog.dismiss();
        }).setNegativeButton("닫기", null);
    }
}
