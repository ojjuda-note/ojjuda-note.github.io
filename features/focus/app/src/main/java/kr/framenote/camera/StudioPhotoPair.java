package kr.framenote.camera;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.IntConsumer;

/** Two independently replaceable, ordered inputs. The activity owns picker and URI permissions. */
final class StudioPhotoPair extends LinearLayout implements AutoCloseable {
    private final Slot[] slots=new Slot[2];
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService thumbnails=Executors.newSingleThreadExecutor();
    private final Context app;
    private boolean compact,closed;

    StudioPhotoPair(Context context,IntConsumer onPick){
        super(context);
        app=context.getApplicationContext();
        setOrientation(HORIZONTAL);
        setGravity(Gravity.CENTER);
        setBaselineAligned(false);
        setPadding(dp(8),dp(3),dp(8),dp(3));
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        for(int i=0;i<slots.length;i++){
            Slot slot=new Slot(context,i);
            slots[i]=slot;
            LayoutParams layout=new LayoutParams(0,LayoutParams.MATCH_PARENT,1);
            layout.setMargins(dp(3),0,dp(3),0);
            addView(slot,layout);
            final int index=i;
            slot.setOnClickListener(v->onPick.accept(index));
        }
    }

    void bind(AiEditOperation tool,Uri first,Uri second,boolean small,boolean enabled){
        if(closed)return;
        if(tool==null || !tool.secondImage){
            for(Slot slot:slots)if(slot.uri!=null)slot.release();
            return;
        }
        if(compact!=small){
            compact=small;
            for(Slot slot:slots)slot.arrange();
            requestLayout();
        }
        String[] roles=roles(tool);
        slots[0].bind(roles[0],first,enabled);
        slots[1].bind(roles[1],second,enabled);
    }

    private static String[] roles(AiEditOperation tool){
        if(tool!=null)switch(tool.id){
            case "face": return new String[]{"가져올 얼굴","적용할 인물"};
            case "tone": return new String[]{"참고할 색감","적용할 사진"};
            case "background": return new String[]{"남길 인물","새 배경"};
            case "couple": return new String[]{"추가할 인물","함께 찍을 사진"};
            case "garment": return new String[]{"옷을 바꿀 인물","참고할 의상"};
            case "hair": return new String[]{"머리를 바꿀 인물","참고할 헤어"};
            case "pose": return new String[]{"포즈를 바꿀 인물","참고할 포즈"};
        }
        return new String[]{"첫 번째 사진","두 번째 사진"};
    }

    private int dp(float value){return Skin.dp(getContext(),value);}

    @Override protected void onMeasure(int widthSpec,int heightSpec){
        int width=MeasureSpec.getSize(widthSpec);
        float fontScale=getResources().getConfiguration().fontScale;
        int textSpace=dp(13*Math.max(0,fontScale-1));
        int desired=compact?dp(64)+textSpace:Math.min(dp(250),Math.max(dp(132),width*47/100+dp(42)))+textSpace;
        int height=resolveSize(desired,heightSpec);
        super.onMeasure(widthSpec,MeasureSpec.makeMeasureSpec(height,MeasureSpec.EXACTLY));
    }

    private final class Slot extends LinearLayout {
        private final FrameLayout well;
        private final ImageView thumb,placeholder;
        private final LinearLayout caption;
        private final TextView label,action;
        private final String position;
        private String role="";
        private Uri uri;
        private Future<?> pending;
        private int generation;
        private boolean loading,failed;

        Slot(Context context,int index){
            super(context);
            position=index==0?"첫 번째 사진":"두 번째 사진";
            setBackground(Skin.box(context,Skin.PANEL,Skin.LINE,13));
            setClipToOutline(true);
            setForeground(new RippleDrawable(ColorStateList.valueOf(0x42889683),null,Skin.box(context,0xffffffff,0,13)));
            setFocusable(true);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
            well=new FrameLayout(context);
            well.setBackground(Skin.box(context,0xff191c1c,0,9));
            well.setClipToOutline(true);
            thumb=new ImageView(context);
            thumb.setScaleType(ImageView.ScaleType.FIT_CENTER);
            well.addView(thumb,new FrameLayout.LayoutParams(-1,-1));
            placeholder=new ImageView(context);
            placeholder.setImageDrawable(Skin.icon(context,R.drawable.ic_studio_add_photo,Skin.STUDIO_ACCENT,24));
            placeholder.setScaleType(ImageView.ScaleType.FIT_CENTER);
            well.addView(placeholder,new FrameLayout.LayoutParams(dp(27),dp(27),Gravity.CENTER));
            caption=new LinearLayout(context);
            caption.setGravity(Gravity.CENTER_VERTICAL);
            label=Skin.text(context,"",14,Skin.LIGHT,true);
            label.setMaxLines(2);
            label.setEllipsize(TextUtils.TruncateAt.END);
            action=Skin.text(context,"",12,Skin.MUTED,false);
            action.setSingleLine();
            well.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            caption.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            arrange();
        }

        void arrange(){
            removeAllViews();
            caption.removeAllViews();
            setOrientation(compact?HORIZONTAL:VERTICAL);
            setGravity(Gravity.CENTER_VERTICAL);
            int inset=compact?dp(6):dp(3);
            setPadding(inset,inset,inset,inset);
            caption.setOrientation(compact?VERTICAL:HORIZONTAL);
            if(compact){
                addView(well,new LayoutParams(dp(36),dp(40)));
                caption.setPadding(dp(6),0,0,0);
                addView(caption,new LayoutParams(0,-1,1));
                caption.addView(label,new LayoutParams(-1,-2));
                caption.addView(action,new LayoutParams(-1,-2));
            }else{
                addView(well,new LayoutParams(-1,0,1));
                caption.setPadding(dp(8),dp(4),dp(8),dp(4));
                addView(caption,new LayoutParams(-1,-2));
                caption.setMinimumHeight(dp(40));
                caption.addView(label,new LayoutParams(0,-2,1));
                LayoutParams hint=new LayoutParams(-2,-2);
                hint.setMarginStart(dp(4));
                caption.addView(action,hint);
            }
        }

        void bind(String text,Uri next,boolean enabled){
            if(!role.equals(text)){
                role=text;
                label.setText(role);
            }
            setEnabled(enabled);
            if(!Objects.equals(uri,next)){
                release();
                uri=next;
                loading=next!=null;
                if(next!=null)load(next);
            }
            presentation();
        }

        private void load(Uri location){
            int ticket=generation;
            pending=thumbnails.submit(()->{
                Bitmap bmp=null;
                try{bmp=AiPhotoFiles.decode(app,location,512);}catch(Exception|OutOfMemoryError ignored){}
                final Bitmap decoded=bmp;
                main.post(()->{
                    if(closed||ticket!=generation){
                        if(decoded!=null)decoded.recycle();
                        return;
                    }
                    pending=null;
                    loading=false;
                    failed=decoded==null;
                    thumb.setImageBitmap(decoded);
                    presentation();
                });
            });
        }

        private void presentation(){
            String next=uri==null?"선택":failed?"다시 선택":"변경";
            String captionText=loading?"여는 중":next;
            if(!TextUtils.equals(action.getText(),captionText))action.setText(captionText);
            placeholder.setVisibility(uri==null||failed?VISIBLE:GONE);
            String state=loading?"미리보기 준비 중, ":failed?"미리보기를 열 수 없음, ":"";
            String accessibility=position+", "+role+", "+state+(uri==null?"사진 선택":"사진 변경");
            if(!TextUtils.equals(getContentDescription(),accessibility))setContentDescription(accessibility);
            String tip=role+" "+next;
            if(!TextUtils.equals(getTooltipText(),tip))setTooltipText(tip);
        }

        void release(){
            ++generation;
            if(pending!=null){pending.cancel(true);pending=null;}
            uri=null;
            loading=false;
            failed=false;
            thumb.setImageDrawable(null);
        }

        @Override public CharSequence getAccessibilityClassName(){return Button.class.getName();}
    }

    @Override public void close(){
        if(closed)return;
        closed=true;
        for(Slot slot:slots)slot.release();
        thumbnails.shutdownNow();
    }
}
