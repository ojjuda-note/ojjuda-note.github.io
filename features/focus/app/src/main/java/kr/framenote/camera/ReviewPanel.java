package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/** Compare at the same scale. Only explicit saves create a second gallery photo. */
final class ReviewPanel extends LinearLayout {
    private enum Look { ORIGINAL, HALF, FINISHED }
    private final MainActivity camera;
    private final Uri uri;
    private final Bitmap finished;
    private Bitmap original,half;
    private ReviewEdits source;
    private final Picture picture;
    private final LinearLayout choices;
    private final TextView before,soft,after,caption,save;
    private Look selected=Look.FINISHED;
    private boolean loaded,loadingHalf,saving;
    private Uri originalCopy,halfCopy;

    ReviewPanel(MainActivity camera,Uri uri,Bitmap finished,Bitmap original,Runnable gallery){
        super(camera);this.camera=camera;this.uri=uri;this.finished=finished;this.original=original;
        setOrientation(VERTICAL);
        picture=new Picture();
        picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
        picture.setBackground(Skin.box(camera,Skin.DARK,0,14));picture.setClipToOutline(true);
        picture.setOnClickListener(v->{if(selected==Look.FINISHED)gallery.run();});
        picture.setOnLongClickListener(v->{
            if(this.original==null||selected==Look.ORIGINAL)return false;
            if(!picture.touching){select(Look.ORIGINAL);return true;}
            picture.holding=true;picture.getParent().requestDisallowInterceptTouchEvent(true);
            showImage();return true;
        });
        android.util.DisplayMetrics screen=getResources().getDisplayMetrics();
        int w=Math.min(screen.widthPixels-camera.dp(56),camera.dp(504));
        int h=Math.min(Math.round(screen.heightPixels*.45f),Math.round(w*finished.getHeight()/(float)finished.getWidth()));
        addView(picture,-1,Math.max(camera.dp(96),h));
        choices=camera.line();choices.setPadding(camera.dp(3),camera.dp(3),camera.dp(3),camera.dp(3));
        choices.setBackground(Skin.box(camera,Skin.DARK,Skin.LINE,15));
        LayoutParams controls=new LayoutParams(-2,camera.dp(54));controls.gravity=Gravity.CENTER_HORIZONTAL;controls.topMargin=camera.dp(8);
        addView(choices,controls);
        before=choice("원본",Look.ORIGINAL);soft=choice("약하게",Look.HALF);after=choice("보정",Look.FINISHED);
        caption=camera.label("",12,Skin.MUTED,false);caption.setGravity(Gravity.CENTER);addView(caption,-1,-2);
        save=camera.pill("",14);
        LayoutParams action=new LayoutParams(-1,camera.dp(48));action.topMargin=camera.dp(6);addView(save,action);
        save.setOnClickListener(v->saveCopy());
        update();
    }

    @Override protected void onAttachedToWindow(){
        super.onAttachedToWindow();
        if(loaded||camera.writer.isShutdown())return;
        final boolean needPreview=original==null;
        camera.writer.execute(()->{
            ReviewEdits item=null;Bitmap decoded=null;
            try{
                item=ReviewEdits.find(camera,uri);
                if(needPreview&&item!=null)decoded=item.preview();
            }catch(Exception|OutOfMemoryError ex){android.util.Log.w("OjjudaFocus","Read review source",ex);item=null;}
            final ReviewEdits available=item;final Bitmap preview=decoded;
            camera.main.post(()->{
                if(!isAttachedToWindow()){if(preview!=null)preview.recycle();return;}
                source=available;if(preview!=null)original=preview;
                loaded=true;update();
            });
        });
    }

    @android.annotation.SuppressLint("AppCompatCustomView") // This control uses the app’s platform Material theme.
    private final class Picture extends ImageView {
        boolean touching,holding;
        Picture(){super(ReviewPanel.this.camera);}
        @Override public boolean onTouchEvent(MotionEvent event){
            int action=event.getActionMasked();
            if(action==MotionEvent.ACTION_DOWN)touching=true;
            if(action==MotionEvent.ACTION_UP&&holding){
                MotionEvent cancel=MotionEvent.obtain(event);
                cancel.setAction(MotionEvent.ACTION_CANCEL);
                super.onTouchEvent(cancel);cancel.recycle();
                touching=false;holding=false;getParent().requestDisallowInterceptTouchEvent(false);
                showImage();return true;
            }
            boolean result=super.onTouchEvent(event);
            if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){
                touching=false;
                if(holding){
                    holding=false;getParent().requestDisallowInterceptTouchEvent(false);showImage();
                }
            }
            return result;
        }
    }

    private TextView choice(String name,Look look){
        TextView button=camera.label(name,13,Skin.LIGHT,true);
        choices.addView(button,camera.dp(72),-1);
        button.setFocusable(true);button.setOnClickListener(v->select(look));
        return button;
    }

    private void select(Look look){
        selected=look;picture.holding=false;
        if(look==Look.HALF&&half==null&&source!=null&&!loadingHalf){
            loadingHalf=true;
            camera.writer.execute(()->{
                Bitmap result=null;
                try{result=source.previewHalf(original);}
                catch(RuntimeException|OutOfMemoryError e){android.util.Log.w("OjjudaFocus","Weak preview",e);}
                final Bitmap rendered=result;
                camera.main.post(()->{
                    if(!isAttachedToWindow()){if(rendered!=null)rendered.recycle();return;}
                    half=rendered;loadingHalf=false;
                    if(half==null&&selected==Look.HALF){selected=Look.FINISHED;toast("미리보기를 만들 수 없어요");}
                    update();
                });
            });
        }
        update();
    }

    private void highlight(TextView view,Look look){
        boolean active=selected==look;view.setSelected(active);
        view.setBackground(Skin.button(camera,active?Skin.ACCENT:Color.TRANSPARENT,0,11));
        view.setTextColor(active?Skin.DARK:Skin.MUTED);
    }

    private void update(){
        if(original==null&&choices.getParent()==this)removeView(choices);
        else if(original!=null&&choices.getParent()==null)addView(choices,1);
        soft.setVisibility(source!=null&&source.hasHalf()?VISIBLE:GONE);
        highlight(before,Look.ORIGINAL);highlight(soft,Look.HALF);highlight(after,Look.FINISHED);
        showImage();
        String help="";
        if(original==null&&loaded)help="비교할 촬영 원본이 따로 보관되지 않았어요";
        else if(selected==Look.FINISHED&&original!=null)help="사진을 꾹 눌러 원본 보기";
        else if(selected==Look.ORIGINAL&&loaded&&source==null)help="촬영 원본의 미리보기만 남아 있어요";
        else if(selected==Look.ORIGINAL&&source!=null)help="촬영 당시의 비율과 구도로 저장해요";
        else if(selected==Look.HALF)help=loadingHalf?"미리보기 준비 중":"구도를 유지하고 보정 강도를 절반으로 줄여요";
        caption.setText(help);caption.setVisibility(help.isEmpty()?GONE:VISIBLE);
        boolean canSave=source!=null&&selected!=Look.FINISHED;
        save.setVisibility(canSave?VISIBLE:GONE);save.setEnabled(!saving&&!loadingHalf);
        Uri copy=selected==Look.HALF?halfCopy:originalCopy;
        save.setText(saving?"복사본 저장 중":copy!=null?"저장한 복사본 보기":selected==Look.HALF?"약하게 보정한 복사본 저장":"촬영 원본 복사본 저장");
    }

    private void showImage(){
        boolean raw=picture.holding||selected==Look.ORIGINAL;
        Bitmap image=raw?original:selected==Look.HALF&&half!=null?half:finished;
        picture.setImageBitmap(image);
        picture.setContentDescription(raw?"원본 사진":selected==Look.HALF?"약하게 보정한 사진":"보정 사진");
        picture.setClickable(selected==Look.FINISHED);
        picture.setLongClickable(original!=null&&selected!=Look.ORIGINAL);
    }

    private void saveCopy(){
        if(saving||source==null||selected==Look.FINISHED)return;
        boolean reduced=selected==Look.HALF;
        Uri copy=reduced?halfCopy:originalCopy;
        if(copy!=null){camera.openGallery(copy);return;}
        saving=true;update();
        camera.writer.execute(()->{
            Uri result=null;
            try{result=source.saveCopy(camera,reduced);}
            catch(Exception|OutOfMemoryError ex){android.util.Log.w("OjjudaFocus","Review copy not saved",ex);}
            final Uri saved=result;
            camera.main.post(()->{
                saving=false;if(reduced)halfCopy=saved;else originalCopy=saved;
                if(camera.resumed&&!camera.isDestroyed())toast(saved!=null?"갤러리에 복사본을 저장했어요":"복사본을 저장할 수 없어요");
                if(isAttachedToWindow())update();
            });
        });
    }
    private void toast(String text){Toast.makeText(camera,text,Toast.LENGTH_SHORT).show();}
}
