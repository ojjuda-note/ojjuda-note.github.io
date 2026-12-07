package kr.framenote.camera;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import androidx.viewpager.widget.PagerAdapter;
import androidx.viewpager.widget.ViewPager;
import android.view.MotionEvent;
import android.widget.*;
import java.text.DateFormat;
import java.util.*;
import java.util.concurrent.Future;

/** Small previews share a single measured edit plan. Only selected frames are decoded at full resolution. */
final class EditPicker extends LinearLayout {
    private final MainActivity camera;
    private final EditDraft draft;
    private final ViewPager pager;
    private final LinearLayout tools;
    private volatile int thumbEdge=320;
    private final TextView status,save,large,compare;
    private final ImageView hero;
    private final FrameLayout[] tiles=new FrameLayout[6];
    private final ImageView[] images=new ImageView[6];
    private final TextView[] labels=new TextView[6];
    private final PhotoCheck[] checks=new PhotoCheck[6];
    // New and archived plans both keep the evaluated edits in descending score order.
    private static final int TOP_PICK_INDEX=0;
    private static final int ORIGINAL_INDEX=5;
    private static final int PICK_GOLD=0xfff4cd83;
    private static final String PICK_LABEL="가장 추천";
    private final boolean[] chosen=new boolean[6],saved=new boolean[6],exporting=new boolean[6];
    private volatile boolean closed;
    private boolean busy,zoomed,before,holding,originalReady,preparationFailed;
    private int focus;
    private boolean browsed;
    private volatile int largeRequest;
    private Future<?> preparation,largeJob;
    private Bitmap originalLarge,editedLarge,alignedOriginal;
    private int editedIndex=-1,alignedIndex=-1;
    private PhotoEdit.Plan plan;
    private EditSession session;
    private final Bitmap[] thumbs=new Bitmap[6];

    static void open(MainActivity camera,EditDraft draft){
        if(camera.isFinishing()||camera.isDestroyed()||camera.worker.isShutdown())return;
        long openedAt=android.os.SystemClock.elapsedRealtime();
        EditPicker picker=new EditPicker(camera,draft);
        camera.replaceReviewSheet(new FocusMenu(camera,"추천 사진 6장").setView(picker)
            .setPositiveButton("원본 상세보정",(d,i)->DetailEditActivity.open(camera,Uri.fromFile(draft.source())))
            .setNeutralButton("촬영 목록",(d,i)->archive(camera,0)).setNegativeButton("카메라로 돌아가기",null));
        picker.prepare(openedAt);
    }

    EditPicker(MainActivity camera,EditDraft draft){
        super(camera);this.camera=camera;this.draft=draft;setOrientation(VERTICAL);camera.pad(this,12,2);
        pager=new ViewPager(camera);pager.setPageMargin(camera.dp(6));addView(pager,new LayoutParams(-1,1));
        for(int i=0;i<tiles.length;i++){
            final int index=i;
            FrameLayout tile=new FrameLayout(camera);tiles[i]=tile;
            tile.setBackground(Skin.box(camera,Skin.DARK,Skin.LINE,10));tile.setClipToOutline(true);
            camera.pad(tile,3,3);
            images[i]=new ImageView(camera);images[i].setScaleType(ImageView.ScaleType.FIT_CENTER);
            FrameLayout.LayoutParams area=new FrameLayout.LayoutParams(-1,-1);
            area.bottomMargin=camera.dp(28);tile.addView(images[i],area);
            labels[i]=camera.label("",13,Skin.LIGHT,true);labels[i].setBackgroundColor(Skin.PANEL);
            tile.addView(labels[i],new FrameLayout.LayoutParams(-1,camera.dp(28),Gravity.BOTTOM));
            images[i].setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            labels[i].setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            images[i].setOnClickListener(v->{if(index==focus)showLarge();});
            checks[i]=new PhotoCheck(camera);
            tile.addView(checks[i],new FrameLayout.LayoutParams(camera.dp(48),camera.dp(48),Gravity.TOP|Gravity.END));
            checks[i].setOnCheckedChangeListener((v,checked)->changeSelection(index,checked));
        }
        pager.setAdapter(new PagerAdapter(){
            @Override public int getCount(){return tiles.length;}
            @Override public boolean isViewFromObject(View view,Object item){return view==item;}
            @Override public Object instantiateItem(ViewGroup container,int position){
                container.addView(tiles[position]);return tiles[position];
            }
            @Override public void destroyItem(ViewGroup container,int position,Object item){container.removeView((View)item);}
        });
        pager.addOnPageChangeListener(new ViewPager.SimpleOnPageChangeListener(){
            @Override public void onPageScrollStateChanged(int state){if(state==ViewPager.SCROLL_STATE_DRAGGING)browsed=true;}
            @Override public void onPageSelected(int position){focus=position;refreshActions();}
        });
        hero=new ImageView(camera);hero.setScaleType(ImageView.ScaleType.FIT_CENTER);
        hero.setBackgroundColor(Skin.DARK);hero.setVisibility(GONE);hero.setOnClickListener(v->showGrid());
        hero.setOnLongClickListener(v->{
            if(!zoomed||busy||before||plan.looks.get(focus).kind==PhotoEdit.ORIGINAL)return false;
            holding=true;displayLarge();return true;
        });
        hero.setOnTouchListener((v,event)->{
            if(holding&&(event.getActionMasked()==MotionEvent.ACTION_UP||event.getActionMasked()==MotionEvent.ACTION_CANCEL)){
                holding=false;displayLarge();
            }
            return false;
        });
        addView(hero,-1,1);
        status=camera.label("구도와 색감을 고르는 중…",13,Skin.MUTED,false);
        status.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);addView(status,-1,-2);
        tools=camera.line();addView(tools,-1,camera.dp(50));
        large=camera.pill("크게 보기",13);compare=camera.pill("원본 비교",13);save=camera.pill("선택 저장",14);
        tools.addView(large,new LayoutParams(-2,-1));tools.addView(compare,new LayoutParams(-2,-1));
        tools.addView(save,new LayoutParams(0,-1,1));
        large.setOnClickListener(v->{if(zoomed)showGrid();else showLarge();});
        compare.setOnClickListener(v->{before=!before;displayLarge();});
        save.setOnClickListener(v->{if(plan==null || recoverOriginal())saveOriginal();else export();});
        if(draft.uri().equals(camera.latest)){
            Bitmap immediate=camera.reviewOriginal;
            if(immediate==null && camera.reviewPreview!=null && !draft.original.isFile())immediate=camera.reviewPreview;
            if(immediate!=null && !immediate.isRecycled()){
                images[ORIGINAL_INDEX].setImageBitmap(immediate);originalReady=true;
                pager.setCurrentItem(ORIGINAL_INDEX,false);
            }
        }
        refresh();
    }
    @Override protected void onMeasure(int ws,int hs){
        int windowWidth=camera.root.getWidth(),windowHeight=camera.root.getHeight();
        if(windowWidth<=0)windowWidth=getResources().getDisplayMetrics().widthPixels;
        if(windowHeight<=0)windowHeight=getResources().getDisplayMetrics().heightPixels;
        int width=MeasureSpec.getMode(ws)==MeasureSpec.UNSPECIFIED?windowWidth:MeasureSpec.getSize(ws);
        width=Math.max(1,width-getPaddingLeft()-getPaddingRight());
        int available=MeasureSpec.getMode(hs)==MeasureSpec.UNSPECIFIED?windowHeight:MeasureSpec.getSize(hs);
        int labelHeight=Math.max(camera.dp(28),labels[0].getLineHeight()+camera.dp(6));
        int visible=Math.max(1,Math.min(Math.round(windowHeight*.57f),
                available-camera.dp(56)-status.getLineHeight()*2));
        pager.getLayoutParams().height=visible;hero.getLayoutParams().height=visible;
        thumbEdge=camera.budget.thumbEdge(Math.max(width,visible));
        for(int i=0;i<tiles.length;i++){
            labels[i].getLayoutParams().height=labelHeight;
            ((FrameLayout.LayoutParams)images[i].getLayoutParams()).bottomMargin=labelHeight;
        }
        super.onMeasure(ws,hs);
    }
    private void changeSelection(int index,boolean checked){
        if(chosen[index]==checked)return;
        browsed=true;chosen[index]=checked;
        if(!busy)status.setText("");
        refreshSave();
    }
    private void prepare(long openedAt){
        boolean latest=draft.uri().equals(camera.latest)||draft.uri().toString().equals(camera.getPreferences(0).getString("latestEditDraft",null));
        Bitmap captureOriginal=latest?camera.reviewOriginal:null;
        Bitmap captureFinish=latest?camera.reviewPreview:null;
        preparation=camera.worker.submit(()->{
            Bitmap source=null,current=null;
            try{
                if(closed)return;
                if(draft.originalInGallery(camera))camera.main.post(()->{
                    if(closed)return;
                    saved[ORIGINAL_INDEX]=true;chosen[ORIGINAL_INDEX]=false;refresh();
                });
                EditSession inputs=new EditSession(draft);
                boolean hasFinish=inputs.hasCamera;
                PhotoEdit.Source input=inputs.original;
                source=hasFinish?captureOriginal:captureFinish;
                if(source==null||source.isRecycled())source=input.decode(new RectF(0,0,1,1),1152,null);
                if(closed)return;
                current=hasFinish?captureFinish:source;
                if(current==null||current.isRecycled())current=PhotoEdit.read(draft.finished,1152,null);
                if(closed)return;
                Bitmap base=inputs.developed?current:source;
                final PhotoEdit.Plan measured;
                try(EditSession.Previews tiles=new EditSession.Previews(source,current,base)){
                    PhotoEdit.Plan existing=EditPlanStore.load(draft,inputs);
                    if(existing==null){
                        PhotoEdit.Subject subject=null;
                        try{
                            if(camera.vision!=null)subject=camera.vision.editSubject(base);
                            else try(Vision detector=new Vision(camera)){subject=detector.editSubject(base);}
                        }catch(Exception|LinkageError e){android.util.Log.w("OjjudaFocus","Edit subject unavailable",e);}
                        if(closed)return;
                        existing=PhotoEdit.plan(base,subject,input.uprightW,input.uprightH,hasFinish,inputs.developed,tiles.colors());
                        // Match the pixels used to render this edit, including any camera-side denoising.
                        existing.color.noise=ShadowChroma.measure(inputs.developed&&inputs.deferred==null?inputs.camera:input);
                        // If the detector failed to start, allow a later visit to recover the person-specific options.
                        if(subject!=null)try{EditPlanStore.save(draft,inputs,existing);}
                        catch(java.io.IOException e){android.util.Log.w("OjjudaFocus","Cannot cache recommendations",e);}
                    }
                    measured=existing;
                    boolean cameraPublished=hasFinish&&draft.cameraInGallery(camera);
                    int edge=thumbEdge;
                    for(int i=0;i<measured.looks.size();i++){
                        if(closed)return;
                        final int index=i;
                        Bitmap ready=tiles.thumbnail(measured,index,edge);
                        if(!camera.main.post(()->{
                            if(cameraPublished&&measured.looks.get(index).kind==PhotoEdit.CAMERA){
                                saved[index]=true;chosen[index]=false;
                            }
                            showThumbnail(inputs,measured,index,ready,openedAt);
                        })){
                            ready.recycle();return;
                        }
                    }
                }
            }catch(Exception|OutOfMemoryError e){
                android.util.Log.w("OjjudaFocus","Cannot prepare recommendations",e);
                camera.main.post(()->{if(!closed){status.setText("추천을 열 수 없어요. 원본은 보관되어 있어요.");
                    preparationFailed=true;refresh();}});
            }finally{
                if(current!=null && current!=source && current!=captureFinish)current.recycle();
                if(source!=null && source!=captureFinish && source!=captureOriginal)source.recycle();
            }
        });
    }
    private void showThumbnail(EditSession inputs,PhotoEdit.Plan measured,int index,Bitmap ready,long openedAt){
        if(closed){ready.recycle();return;}
        thumbs[index]=ready;images[index].setImageBitmap(ready);
        if(index==TOP_PICK_INDEX){
            session=inputs;plan=measured;markTopPick();
            if(originalReady && !chosen[ORIGINAL_INDEX] && !busy
                    && pager.getCurrentItem()==ORIGINAL_INDEX && !browsed)
                pager.setCurrentItem(TOP_PICK_INDEX,false);
            if(!busy)status.setText("옆으로 넘기고 위쪽 원을 눌러 선택하세요");
        }
        refreshCard(index);
        refreshActions();
        if(index==ORIGINAL_INDEX)
            CaptureTiming.grid(camera.getPreferences(0),draft.uri().toString(),android.os.SystemClock.elapsedRealtime()-openedAt);
    }
    private void markTopPick(){
        FrameLayout tile=tiles[TOP_PICK_INDEX];
        GradientDrawable border=Skin.box(camera,android.graphics.Color.TRANSPARENT,0,10);
        border.setStroke(camera.dp(2),PICK_GOLD);
        tile.setForeground(border);

        TextView tag=camera.label(PICK_LABEL,11,0xff302413,true);
        tag.setSingleLine();
        tag.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        tag.setBackground(Skin.box(camera,PICK_GOLD,0,6));
        camera.pad(tag,6,2);
        FrameLayout.LayoutParams corner=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.START);
        corner.setMarginStart(camera.dp(3));corner.topMargin=camera.dp(3);
        tile.addView(tag,corner);
    }
    private void saveOriginal(){
        if(busy || saved[ORIGINAL_INDEX])return;
        browsed=true;busy=true;exporting[ORIGINAL_INDEX]=true;refresh();
        camera.writer.execute(()->{
            boolean ok;
            try{EditDraft.export(camera,draft,null,new PhotoEdit.Look("original","원본",new android.graphics.RectF(0,0,1,1),PhotoEdit.ORIGINAL));ok=true;}
            catch(Exception|OutOfMemoryError e){ok=false;}
            final boolean success=ok;
            camera.main.post(()->{
                if(closed)return;
                busy=false;exporting[ORIGINAL_INDEX]=false;
                if(success){saved[ORIGINAL_INDEX]=true;chosen[ORIGINAL_INDEX]=false;}
                status.setText(success?"원본을 갤러리에 저장했어요":"저장 공간을 확인하고 다시 시도해 주세요");refresh();
            });
        });
    }
    private void refresh(){
        for(int i=0;i<tiles.length;i++)refreshCard(i);
        refreshActions();
    }
    private boolean available(int index){
        return thumbs[index]!=null || index==ORIGINAL_INDEX && originalReady;
    }
    private void refreshCard(int i){
        boolean ready=available(i);
        String name=thumbs[i]!=null?plan.looks.get(i).title:ready?"원본":"";
        labels[i].setText((i+1)+" / "+tiles.length+"   "+(saved[i]?"저장됨 · ":"")+name);
        String rank=thumbs[i]!=null && i==TOP_PICK_INDEX?PICK_LABEL+", ":"";
        checks[i].setAlpha(saved[i]?.55f:1f);
        checks[i].setChecked(chosen[i]);
        checks[i].setEnabled(ready && !exporting[i] && !saved[i]);
        checks[i].setVisibility(ready?VISIBLE:INVISIBLE);
        checks[i].setContentDescription((i+1)+" / "+tiles.length+", "+rank+name+(saved[i]?", 저장됨":", 저장할 사진 선택"));
    }
    private void refreshActions(){
        large.setEnabled(zoomed || plan!=null && available(focus) && !busy);large.setText(zoomed?"추천 보기":"크게 보기");
        compare.setEnabled(!busy&&!holding);compare.setVisibility(zoomed?VISIBLE:GONE);compare.setText(before?"편집 보기":"원본 비교");
        refreshSave();
    }
    private boolean recoverOriginal(){
        if(!preparationFailed || saved[ORIGINAL_INDEX] || zoomed || available(ORIGINAL_INDEX))return false;
        for(boolean selected:chosen)if(selected)return false;
        return true;
    }
    private void refreshSave(){
        int n=0;
        for(boolean selected:chosen)if(selected)n++;
        boolean earlySave=recoverOriginal() || plan==null && !saved[ORIGINAL_INDEX] && (chosen[ORIGINAL_INDEX]||preparationFailed);
        boolean currentSaved=zoomed && plan!=null && saved[displayedIndex()];
        save.setEnabled(!busy&&!holding&&(earlySave||plan!=null&&(zoomed?!currentSaved:n>0)));
        save.setText(busy?"저장 중…":currentSaved?"저장됨":earlySave?"원본 저장":zoomed?(plan.looks.get(displayedIndex()).kind==PhotoEdit.ORIGINAL?"원본 저장":"이 사진 저장"):n==0?"선택 저장":n+"장 저장");
        save.setAlpha(save.isEnabled()?1:.55f);
    }
    private void showLarge(){
        if(plan==null||!available(focus)||busy)return;
        zoomed=true;before=false;pager.setVisibility(GONE);hero.setVisibility(VISIBLE);displayLarge();
    }
    private int displayedIndex(){return before?plan.looks.size()-1:focus;}
    private void cancelLarge(){
        largeRequest++;
        if(largeJob!=null){largeJob.cancel(false);largeJob=null;}
    }
    private void displayLarge(){
        cancelLarge();
        int index=displayedIndex(),token=largeRequest;
        PhotoEdit.Look look=plan.looks.get(index);
        boolean aligned=holding;
        String caption=aligned?"같은 구도 · 보정 전":index==TOP_PICK_INDEX?PICK_LABEL+" · "+look.title:look.title;
        refresh();status.setText(caption);
        hero.setContentDescription(caption+(look.kind==PhotoEdit.ORIGINAL?"":" · 길게 누르면 같은 구도의 보정 전 사진"));
        Bitmap cached=aligned?(alignedIndex==index?alignedOriginal:null):look.kind==PhotoEdit.ORIGINAL?originalLarge:index==editedIndex?editedLarge:null;
        if(cached!=null){hero.setImageBitmap(cached);return;}
        if(!aligned)hero.setImageDrawable(images[index].getDrawable());
        else status.setText("보정 전 사진을 불러오는 중…");
        if(closed||camera.worker.isShutdown())return;
        int width=Math.max(1,getWidth()-getPaddingLeft()-getPaddingRight());
        if(width<=1)width=getResources().getDisplayMetrics().widthPixels;
        int edge=Math.min(camera.budget.inspectEdge(),Math.max(width,hero.getLayoutParams().height));
        largeJob=camera.worker.submit(()->{
            if(closed||token!=largeRequest)return;
            try{
                Bitmap image=aligned?session.original.decode(look.crop,edge,null):session.render(plan,look,edge);
                camera.main.post(()->{
                    if(closed||token!=largeRequest){image.recycle();return;}
                    if(aligned){alignedIndex=index;alignedOriginal=image;status.setText(caption);}
                    else if(look.kind==PhotoEdit.ORIGINAL)originalLarge=image;
                    else{editedIndex=index;editedLarge=image;}
                    hero.setImageBitmap(image);
                });
            }catch(Exception|OutOfMemoryError problem){
                android.util.Log.w("OjjudaFocus","Cannot enlarge recommendation",problem);
                camera.main.post(()->{if(!closed&&token==largeRequest)status.setText("작은 미리보기 · "+look.title);});
            }
        });
    }
    private void showGrid(){
        zoomed=before=holding=false;cancelLarge();hero.setImageDrawable(null);hero.setVisibility(GONE);
        pager.setVisibility(VISIBLE);if(!busy)status.setText("");refresh();
    }
    private void export(){
        if(busy||holding||plan==null)return;
        boolean[] requested=chosen.clone();
        if(zoomed){Arrays.fill(requested,false);requested[displayedIndex()]=true;}
        System.arraycopy(requested,0,exporting,0,requested.length);
        busy=true;refresh();
        camera.writer.execute(()->{
            boolean[] done=new boolean[6];int count=0,failed=0;
            int edited=0;
            for(int i=0;i<6;i++)if(requested[i] && plan.looks.get(i).kind!=PhotoEdit.ORIGINAL && plan.looks.get(i).kind!=PhotoEdit.CAMERA)edited++;
            try(EditSession.Batch batch=session.batch(edited)){
                for(int i=0;i<6;i++)if(requested[i]){
                    try{EditDraft.export(camera,draft,session,batch,plan,plan.looks.get(i));done[i]=true;count++;}
                    catch(Exception|OutOfMemoryError e){failed++;android.util.Log.w("OjjudaFocus","Selected edit export",e);}
                }
            }
            String message=failed==0?count+"장을 갤러리에 저장했어요":count+"장 저장 · "+failed+"장 다시 시도해 주세요";
            camera.main.post(()->{
                if(closed){Toast.makeText(camera.getApplicationContext(),message,Toast.LENGTH_SHORT).show();return;}
                Arrays.fill(exporting,false);
                for(int i=0;i<6;i++)if(done[i]){saved[i]=true;chosen[i]=false;}
                busy=false;status.setText(message);refresh();
            });
        });
    }
    @Override protected void onDetachedFromWindow(){
        closed=true;cancelLarge();
        if(preparation!=null)preparation.cancel(false);
        hero.setImageDrawable(null);
        originalLarge=editedLarge=alignedOriginal=null;
        super.onDetachedFromWindow();
    }

    static void archive(MainActivity camera,int offset){
        if(camera.isFinishing()||camera.isDestroyed()||camera.writer.isShutdown())return;
        LinearLayout list=new LinearLayout(camera);list.setOrientation(VERTICAL);camera.pad(list,14,4);
        ScrollView scroll=new ScrollView(camera);scroll.addView(list);
        camera.replaceReviewSheet(new FocusMenu(camera,"촬영 목록").setView(scroll).setPositiveButton("카메라로 돌아가기",null));
        camera.writer.execute(()->{
            List<EditDraft> entries=EditDraft.list(camera);
            camera.main.post(()->{
                if(!list.isAttachedToWindow()||camera.worker.isShutdown())return;
                List<Future<?>> thumbnailJobs=new ArrayList<>();
                list.addOnAttachStateChangeListener(new OnAttachStateChangeListener(){
                    public void onViewAttachedToWindow(View v){}
                    public void onViewDetachedFromWindow(View v){
                        for(Future<?> task:thumbnailJobs)task.cancel(false);
                    }
                });
                if(entries.isEmpty())list.addView(camera.label("편집할 촬영본이 없어요",14,Skin.MUTED,false));
                DateFormat time=DateFormat.getDateTimeInstance(DateFormat.SHORT,DateFormat.MEDIUM);
                for(int i=offset;i<Math.min(entries.size(),offset+12);i++){
                    EditDraft d=entries.get(i);LinearLayout row=camera.line();list.addView(row,-1,camera.dp(50));
                    ImageView thumb=new ImageView(camera);thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    row.addView(thumb,camera.dp(48),camera.dp(48));thumb.setOnClickListener(v->open(camera,d));
                    thumbnailJobs.add(camera.worker.submit(()->{
                        try{Bitmap bitmap=PhotoEdit.read(d.finished,112,null);
                            camera.main.post(()->{if(thumb.isAttachedToWindow())thumb.setImageBitmap(bitmap);else bitmap.recycle();});}
                        catch(Exception|OutOfMemoryError ignored){}
                    }));
                    TextView open=camera.pill(time.format(new Date(d.finished.lastModified())),14);
                    row.addView(open,new LayoutParams(0,-1,1));open.setOnClickListener(v->open(camera,d));
                    TextView remove=camera.pill("삭제",12);row.addView(remove,-2,-1);
                    remove.setOnClickListener(v->camera.replaceReviewSheet(new FocusMenu(camera,"앱에 보관한 촬영본을 삭제할까요?")
                        .setMessage("갤러리에 저장한 사진은 계속 볼 수 있어요.").setNegativeButton("취소",(dialog,which)->archive(camera,offset))
                        .setPositiveButton("삭제",(dialog,which)->camera.writer.execute(()->{
                            d.discard();BurstAlbum.get(camera).forget(d.uri());
                            List<EditDraft> remaining=EditDraft.list(camera);Uri next=remaining.isEmpty()?null:remaining.get(0).uri();
                            camera.main.post(()->{if(!camera.isDestroyed()){camera.draftRemoved(d.uri(),next);archive(camera,0);}});
                        }))));
                }
                if(offset>0)addPage(camera,list,"이전",offset-12);
                if(offset+12<entries.size())addPage(camera,list,"다음",offset+12);
            });
        });
    }
    private static void addPage(MainActivity camera,LinearLayout list,String name,int offset){
        TextView btn=camera.pill(name,13);list.addView(btn,-1,camera.dp(48));btn.setOnClickListener(v->archive(camera,offset));
    }
}
