package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.util.ReflectionHelpers;

import static org.junit.Assert.assertTrue;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30,qualifiers="ko-rKR-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ViewfinderPixelTest {
    private static final int[] CHART = {
            Color.BLACK, Color.rgb(32,32,32), Color.rgb(96,150,80),
            Color.rgb(192,130,103), Color.rgb(210,215,220), Color.WHITE
    };

    @Test public void photoControlsLeaveActualScenePixelsAtEveryHeight() {
        try (ActivityController<MainActivity> owner = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity photo = owner.get();
            photo.permissionBox.setVisibility(View.GONE);
            insertChart(photo.stage,photo.view);
            verifyBands(photo.root);
            verifyChipContrast(photo.stockCameraButton,photo.stockCameraButton);
            verifyChipContrast(photo.hint,photo.hint);
            verifyChipContrast(photo.mode,(View)photo.mode.getParent());
        }
    }

    @Test public void videoControlsLeaveActualScenePixelsAtEveryHeight() {
        try (ActivityController<VideoActivity> owner = Robolectric.buildActivity(VideoActivity.class).setup()) {
            VideoActivity video = owner.get();
            FrameLayout frame = ReflectionHelpers.getField(video,"frame");
            View preview = ReflectionHelpers.getField(video,"preview");
            insertChart(frame,preview);
            verifyBands(frame);
            TextView status=ReflectionHelpers.getField(video,"status");
            verifyChipContrast(status,status);
        }
    }

    private static void insertChart(FrameLayout parent,View preview) {
        // Supply known scene pixels immediately above the unavailable camera buffer.
        // Any decoration added over the surface is still composed by Android.
        View chart = new View(parent.getContext()) {
            private final Paint paint = new Paint();
            @Override protected void onDraw(Canvas canvas) {
                for (int x=0; x<getWidth(); x+=4) {
                    paint.setColor(CHART[x/4%CHART.length]);
                    canvas.drawRect(x,0,x+4,getHeight(),paint);
                }
            }
        };
        parent.addView(chart,parent.indexOfChild(preview)+1,new FrameLayout.LayoutParams(-1,-1));
    }

    private static void verifyBands(View window) {
        for (int[] size : new int[][]{{360,720},{520,520},{720,360}}) {
            int width=size[0], height=size[1];
            int ws=View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY);
            int hs=View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY);
            window.measure(ws,hs);
            window.layout(0,0,width,height);
            Bitmap image=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
            window.draw(new Canvas(image));
            for (int percent : new int[]{1,8,19,32,50,68,81,92,99}) {
                int y=height*percent/100, preserved=0, colours=0;
                for (int x=0; x<width; x++) {
                    int stripe=x/4%CHART.length;
                    if (CHART[stripe]==image.getPixel(x,y)) {
                        preserved++;
                        colours|=1<<stripe;
                    }
                }
                // Controls and the grid are allowed. An image-wide gradient changes every stripe.
                assertTrue(width+"x"+height+" at "+percent+"% preserved "+preserved+" scene pixels",
                        preserved >= width/20 && Integer.bitCount(colours)>=4);
            }
            image.recycle();
        }
    }

    private static void verifyChipContrast(TextView label,View chip) {
        Drawable backing=chip.getBackground();
        Rect originalBounds=backing.copyBounds();
        backing.setBounds(0,0,120,48);
        Bitmap patch=Bitmap.createBitmap(120,48,Bitmap.Config.ARGB_8888);
        for (int scene : new int[]{Color.BLACK,Color.WHITE}) {
            patch.eraseColor(scene);
            backing.draw(new Canvas(patch));
            double text=Color.luminance(label.getCurrentTextColor());
            double background=Color.luminance(patch.getPixel(60,24));
            double ratio=(Math.max(text,background)+.05)/(Math.min(text,background)+.05);
            assertTrue("Text contrast "+ratio,ratio>=4.5);
        }
        backing.setBounds(originalBounds);
        patch.recycle();
    }
}
