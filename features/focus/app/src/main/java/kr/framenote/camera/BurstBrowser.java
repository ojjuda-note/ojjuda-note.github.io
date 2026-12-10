package kr.framenote.camera;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.net.Uri;
import android.widget.Button;
import android.view.Gravity;
import android.view.View;
import android.widget.ScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.DateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.List;

/** Browse one review-sized photo at a time, with the recommended frame selected first. */
final class BurstBrowser {
    private final MainActivity camera;
    private final String batch;
    private final LinearLayout content;
    private final ImageView image;
    private final TextView previous,next,position,more;
    private final LinearLayout navigation;
    private Button edit;
    private boolean expanded;
    private BurstAlbum.Frame selected;
    private int request;

    static void openThumbnail(MainActivity camera){
        String group=camera.getPreferences(0).getString("latestBurst",null);
        String latest=camera.getPreferences(0).getString("latest",null);
        if(group==null||camera.latest==null||!camera.latest.toString().equals(latest)){camera.openLatest();return;}
        if(camera.resumed&&!camera.dialogOpen){
            camera.reviewedBurst=group;
            new BurstBrowser(camera,group).open();
        }
    }

    static void addHistory(MainActivity camera,LinearLayout review){
        if(!camera.getPreferences(0).getBoolean("hasBurstHistory",false))return;
        TextView archive=camera.pill("연사 모아보기",14);
        LinearLayout.LayoutParams row=new LinearLayout.LayoutParams(-1,camera.dp(48));row.topMargin=camera.dp(8);
        review.addView(archive,row);
        archive.setOnClickListener(v->history(camera,0));
    }

    private BurstBrowser(MainActivity camera,String batch){
        this.camera=camera;this.batch=batch;
        content=new LinearLayout(camera);content.setOrientation(LinearLayout.VERTICAL);camera.pad(content,16,4);
        image=new ImageView(camera);image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setBackground(Skin.box(camera,MainActivity.BG,0,12));image.setClipToOutline(true);
        int h=Math.min(camera.dp(360),Math.round(camera.getResources().getDisplayMetrics().heightPixels*.43f));
        content.addView(image,-1,h);
        LinearLayout controls=camera.line();controls.setGravity(Gravity.CENTER);content.addView(controls,-1,camera.dp(52));
        previous=camera.pill("이전",14);previous.setContentDescription("이전 사진");
        next=camera.pill("다음",14);next.setContentDescription("다음 사진");
        position=camera.label("사진 여는 중",14,MainActivity.INK,true);
        position.setFontFeatureSettings("tnum");
        previous.setBackground(Skin.button(camera,Skin.DARK,Skin.LINE,12));
        next.setBackground(Skin.button(camera,Skin.DARK,Skin.LINE,12));
        controls.addView(position,new LinearLayout.LayoutParams(0,-1,1));
        more=camera.pill("",14);more.setVisibility(View.GONE);controls.addView(more,-2,camera.dp(48));
        navigation=camera.line();navigation.setGravity(Gravity.CENTER);navigation.setVisibility(View.GONE);
        content.addView(navigation,-1,camera.dp(50));
        navigation.addView(previous,new LinearLayout.LayoutParams(0,camera.dp(48),1));
        navigation.addView(next,new LinearLayout.LayoutParams(0,camera.dp(48),1));
        more.setOnClickListener(v->{
            if(selected==null)return;
            expanded=!expanded;
            if(!expanded)load(-1);
            updateControls();
        });
        previous.setOnClickListener(v->{if(selected!=null)load(selected.number-1);});
        next.setOnClickListener(v->{if(selected!=null)load(selected.number+1);});
        image.setOnClickListener(v->{if(selected!=null)camera.openGallery(selected.uri);});
    }

    private void open(){
        ScrollView scroll=new ScrollView(camera);scroll.addView(content);
        AlertDialog dialog=camera.replaceReviewSheet(new FocusMenu(camera,"연사 대표 컷").setView(scroll)
                .setNeutralButton("지난 연사",(d,k)->history(camera,0))
                .setNegativeButton("사진 편집",null)
                .setPositiveButton("카메라로 돌아가기",null));
        edit=dialog.getButton(AlertDialog.BUTTON_NEGATIVE);
        edit.setOnClickListener(v->{
            if(selected==null||!edit.isEnabled())return;
            Uri uri=selected.uri;
            dialog.dismiss();
            camera.main.post(()->camera.openStoredReview(uri));
        });
        load(-1);
        android.os.CancellationSignal stop=new android.os.CancellationSignal();
        content.addOnAttachStateChangeListener(new android.view.View.OnAttachStateChangeListener(){
            public void onViewAttachedToWindow(android.view.View v){}
            public void onViewDetachedFromWindow(android.view.View v){stop.cancel();}
        });
        camera.eyeWorker.execute(()->{
            try{GroupEyes.assess(camera.getApplicationContext(),batch,stop);}
            catch(RuntimeException|LinkageError|OutOfMemoryError unavailable){return;}
            camera.main.post(()->{if(!stop.isCanceled() && request==1 && !expanded && content.isAttachedToWindow())load(-1);});
        });
    }

    private void load(int index){
        int token=++request;
        selected=null;
        previous.setEnabled(false);next.setEnabled(false);image.setEnabled(false);
        edit.setEnabled(false);more.setEnabled(false);
        position.setText("사진 여는 중");
        camera.writer.execute(()->{
            BurstAlbum.Frame chosen=null;Bitmap bitmap=null;
            try{
                chosen=BurstAlbum.get(camera).frame(batch,index);
                if(chosen!=null){
                    EditDraft draft=EditDraft.from(camera,chosen.uri);
                    bitmap=draft==null?Photo.readReview(camera,chosen.uri):PhotoEdit.read(draft.finished,Photo.REVIEW_EDGE,null);
                }
            }catch(Exception|OutOfMemoryError problem){android.util.Log.w("OjjudaFocus","Cannot open burst frame",problem);}
            final BurstAlbum.Frame frame=chosen;final Bitmap photo=bitmap;
            camera.main.post(()->{
                if(token!=request||!content.isAttachedToWindow()||camera.isDestroyed()){
                    if(photo!=null)photo.recycle();
                    return;
                }
                selected=frame;
                image.setImageBitmap(photo);
                if(frame==null){position.setText("연사를 열 수 없어요");more.setVisibility(View.GONE);navigation.setVisibility(View.GONE);return;}
                image.setEnabled(photo!=null);edit.setEnabled(photo!=null);more.setEnabled(true);
                image.setContentDescription((frame.best?"대표 컷 · ":"")+(frame.number+1)+"번째 사진 크게 보기");
                updateControls();
            });
        });
    }

    private void updateControls(){
        BurstAlbum.Frame frame=selected;
        if(frame==null)return;
        navigation.setVisibility(expanded?View.VISIBLE:View.GONE);
        more.setText(expanded?"접기":"다른 "+(frame.count-1)+"장 보기");
        more.setVisibility(frame.count>1?View.VISIBLE:View.GONE);
        String rank=frame.allOpenFaces>1?"모두 눈 뜬 컷":frame.allOpenFaces==1?"눈 뜬 컷":"대표 컷";
        position.setText(!image.isEnabled()?"사진을 열 수 없어요":
                expanded?(frame.best?rank+" · ":"")+(frame.number+1)+" / "+frame.count:rank);
        previous.setEnabled(frame.number>0);next.setEnabled(frame.number+1<frame.count);
        previous.setAlpha(previous.isEnabled()?1f:.4f);next.setAlpha(next.isEnabled()?1f:.4f);
    }

    private static void history(MainActivity camera,int offset){
        LinearLayout container=new LinearLayout(camera);container.setOrientation(LinearLayout.VERTICAL);camera.pad(container,16,4);
        TextView status=camera.label("목록 여는 중",14,MainActivity.MUTE,false);container.addView(status,-1,camera.dp(48));
        android.widget.ScrollView scroll=new android.widget.ScrollView(camera);
        scroll.addView(container);
        camera.replaceReviewSheet(new FocusMenu(camera,"지난 연사").setView(scroll)
                .setPositiveButton("카메라로 돌아가기",null));
        camera.writer.execute(()->{
            List<BurstAlbum.Group> groups;
            try{groups=BurstAlbum.get(camera).page(offset,13);}
            catch(RuntimeException problem){groups=Collections.emptyList();}
            final List<BurstAlbum.Group> entries=groups;
            camera.main.post(()->{
                if(!scroll.isAttachedToWindow()||camera.isDestroyed())return;
                container.removeAllViews();
                if(entries.isEmpty())container.addView(camera.label("저장한 연사가 없어요",14,MainActivity.MUTE,false),-1,camera.dp(48));
                DateFormat date=DateFormat.getDateTimeInstance(DateFormat.SHORT,DateFormat.SHORT);
                for(int i=0;i<Math.min(12,entries.size());i++){
                    BurstAlbum.Group group=entries.get(i);
                    historyRow(camera,container,date.format(new Date(group.time))+"  ·  "+group.count+"장",
                            ()->new BurstBrowser(camera,group.batch).open());
                }
                if(offset>0)historyRow(camera,container,"이전 목록",()->history(camera,offset-12));
                if(entries.size()>12)historyRow(camera,container,"다음 목록",()->history(camera,offset+12));
            });
        });
    }
    private static void historyRow(MainActivity camera,LinearLayout box,String text,Runnable action){
        TextView row=camera.pill(text,14);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,camera.dp(48));p.bottomMargin=camera.dp(4);
        box.addView(row,p);row.setOnClickListener(v->action.run());
    }
}
