package kr.framenote.camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/** Runs the bundled person segmentation model and composites at the decoded photo size. */
final class FocusLocalEditor {
    private static final int MAX_EDGE = 2560;

    private FocusLocalEditor() {}

    static byte[] render(Context context, Uri source, Uri background) throws Exception {
        return render(context,source,background,MAX_EDGE);
    }

    static byte[] render(Context context, Uri source, Uri background, int edge) throws Exception {
        Bitmap photo = AiPhotoFiles.decode(context, source, edge);
        Bitmap alpha = null;
        Bitmap backdrop = null;
        Bitmap result = null;
        try (Vision.Mask detector = new Vision.Mask(context)) {
            alpha = detector.personAlpha(photo);
            if (alpha == null) throw new IOException("인물 윤곽이 뚜렷한 사진을 골라 주세요");
            int width = photo.getWidth();
            int height = photo.getHeight();
            result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(result);
            Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
            RectF frame = new RectF(0, 0, width, height);
            if (background != null) {
                backdrop = AiPhotoFiles.decode(context, background, edge);
                float scale = Math.max(width / (float) backdrop.getWidth(), height / (float) backdrop.getHeight());
                float cropWidth = backdrop.getWidth() * scale;
                float cropHeight = backdrop.getHeight() * scale;
                float left = (width - cropWidth) / 2f;
                float top = (height - cropHeight) / 2f;
                canvas.drawBitmap(backdrop, null, new RectF(left, top, left + cropWidth, top + cropHeight), paint);
            }

            int layer = canvas.saveLayer(frame, null);
            canvas.drawBitmap(photo, null, frame, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
            canvas.drawBitmap(alpha, null, frame, paint);
            paint.setXfermode(null);
            canvas.restoreToCount(layer);

            ByteArrayOutputStream encoded = new ByteArrayOutputStream();
            if (!result.compress(Bitmap.CompressFormat.PNG, 100, encoded)) {
                throw new IOException("편집 결과를 만들 수 없어요");
            }
            return encoded.toByteArray();
        } finally {
            photo.recycle();
            if (alpha != null) alpha.recycle();
            if (backdrop != null) backdrop.recycle();
            if (result != null) result.recycle();
        }
    }
}
