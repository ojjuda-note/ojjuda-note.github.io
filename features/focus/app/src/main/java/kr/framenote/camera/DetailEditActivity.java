package kr.framenote.camera;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.PointF;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.HorizontalScrollView;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class DetailEditActivity extends Activity {
    private static final int PICK_PHOTO=24, PREVIEW_EDGE=1024;
    private final ExecutorService work=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final int count=DetailedRetouch.KEYS.length;
    private int[] values=new int[count];
    private DetailLook look=DetailLook.NONE;
    private int power=65;
    private int[][] recipes=new int[DetailLook.values().length][count];
    private final TextView[] looks=new TextView[DetailLook.values().length];
    private SeekBar presetStrength;
    private TextView presetTitle;
    private float[] manualX=new float[count],manualY=new float[count],manualRadius=new float[count];
    private int selected;
    private enum Review { LOCAL, QUEUED, RETRY }
    // Accessed on the main looper. A recreated editor can join a full-resolution write in progress.
    private static final HashMap<String,CompletableFuture<SaveResult>> pendingCopies=new HashMap<>();
    private static final class SaveResult {
        final Uri uri;
        final Review review;
        final boolean identical;
        SaveResult(Uri uri,Review review,boolean identical){this.uri=uri;this.review=review;this.identical=identical;}
    }
    private boolean restoreSave,loadFailed;
    private DetailConsent consent;
    private Runnable unregisterBack;
    private boolean placing,comparing,busy,queued,retry;
    private volatile boolean closed;
    private volatile long revision;
    private String editId=UUID.randomUUID().toString();
    private Uri source,saved;
    private Bitmap base,preview;
    private DetailedRetouch.Target target,detected;
    private LinearLayout layout,toolPanel,selectors,sections;
    private ScrollView tools;
    private TextView valueTitle,scopeTitle,status,compare,placement,save,send,reset,reopen,remember;
    private SeekBar amount,scope;
    private DetailFrame frame;
    private final Runnable generate=this::generatePreview;

    static void open(Context context,Uri uri){
        Intent intent=new Intent(context,DetailEditActivity.class);
        if(uri!=null)intent.setData(uri);
        context.startActivity(intent);
    }

    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        consent=new DetailConsent(this,state);
        Arrays.fill(manualX,-1);
        source=getIntent().getData();
        if(state!=null)restore(state);
        build();
        if(source!=null)load();
        else if(state==null)pick();
    }

    private void restore(Bundle s){
        source=s.getParcelable("source");
        saved=s.getParcelable("saved");
        editId=s.getString("editId",editId);
        queued=s.getBoolean("queued");retry=s.getBoolean("retry");
        restoreSave=s.getBoolean("saving")&&saved==null;
        int[] settings=s.getIntArray("values");
        if(settings!=null)values=Arrays.copyOf(settings,count);
        int index=s.getInt("look",0);
        if(index>=0 && index<DetailLook.values().length)look=DetailLook.values()[index];
        power=Math.max(0,Math.min(100,s.getInt("strength",power)));
        float[] x=s.getFloatArray("mx"),y=s.getFloatArray("my"),r=s.getFloatArray("radius");
        if(x!=null&&y!=null&&r!=null&&x.length==y.length&&y.length==r.length){
            int n=Math.min(count,x.length);
            System.arraycopy(x,0,manualX,0,n);System.arraycopy(y,0,manualY,0,n);System.arraycopy(r,0,manualRadius,0,n);
        }
        selected=Math.max(0,Math.min(count-1,s.getInt("selected")));
        placing=s.getBoolean("placing");
        comparing=s.getBoolean("comparing");
    }

    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);
        consent.saveState(out);
        out.putParcelable("source",source);out.putParcelable("saved",saved);
        out.putBoolean("saving",restoreSave||busy&&saved==null);
        out.putString("editId",editId);out.putBoolean("queued",queued);out.putBoolean("retry",retry);
        out.putInt("look",look.ordinal());out.putInt("strength",power);
        out.putIntArray("values",values);out.putFloatArray("mx",manualX);
        out.putFloatArray("my",manualY);out.putFloatArray("radius",manualRadius);
        out.putInt("selected",selected);out.putBoolean("placing",placing);out.putBoolean("comparing",comparing);
    }

    private void pick(){
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try{startActivityForResult(pick,PICK_PHOTO);}
        catch(android.content.ActivityNotFoundException unavailable){toast("사진 선택기를 열 수 없어요");finish();}
    }

    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=PICK_PHOTO)return;
        if(result!=RESULT_OK||data==null||data.getData()==null){finish();return;}
        source=data.getData();
        load();
    }

    private void build(){
        LinearLayout page=column();
        page.setBackgroundColor(Skin.DARK);setContentView(page);
        if(Build.VERSION.SDK_INT>=35)page.setOnApplyWindowInsetsListener((v,insets)->{
            android.graphics.Insets a=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            v.setPadding(a.left,a.top,a.right,a.bottom);return insets;
        });
        LinearLayout header=row();
        page.addView(header,-1,-2);
        ImageButton back=Skin.tool(this,R.drawable.ic_back,"상세보정 닫기");
        back.setOnClickListener(v->onBackPressed());header.addView(back,dp(48),dp(48));
        header.addView(Skin.text(this,"상세보정",22,Skin.LIGHT,true),new LinearLayout.LayoutParams(0,-2,1));
        compare=button("보정 전 보기",()->{comparing=!comparing;refresh();});
        header.addView(compare,-2,dp(48));

        layout=new LinearLayout(this);page.addView(layout,new LinearLayout.LayoutParams(-1,0,1));
        frame=new DetailFrame(this,(x,y)->{if(target!=null)place(x,y,target.radius(selected));});
        layout.addView(frame);
        tools=new ScrollView(this);tools.setFillViewport(false);layout.addView(tools);
        toolPanel=column();toolPanel.setPadding(dp(12),dp(4),dp(12),dp(12));tools.addView(toolPanel);
        HorizontalScrollView lookScroll=new HorizontalScrollView(this);
        lookScroll.setHorizontalScrollBarEnabled(false);toolPanel.addView(lookScroll,-1,dp(44));
        LinearLayout presets=row();lookScroll.addView(presets);
        for(DetailLook option:DetailLook.values()){
            TextView chip=button(option.label,()->chooseLook(option));
            presets.addView(chip,-2,dp(40));looks[option.ordinal()]=chip;
        }
        presetTitle=Skin.text(this,"스타일 강도",14,Skin.MUTED,false);toolPanel.addView(presetTitle,-1,-2);
        presetStrength=new SeekBar(this);presetStrength.setMax(100);presetStrength.setContentDescription("스타일 강도");
        toolPanel.addView(presetStrength,-1,dp(40));
        presetStrength.setOnSeekBarChangeListener(listener(p->{
            if(power!=p){power=p;changed();}
        }));
        sections=row();toolPanel.addView(sections,-1,dp(44));
        sections.addView(button("얼굴",()->choose(0)),new LinearLayout.LayoutParams(0,-1,1));
        sections.addView(button("체형",()->choose(DetailedRetouch.BODY_START)),new LinearLayout.LayoutParams(0,-1,1));
        HorizontalScrollView rail=new HorizontalScrollView(this);rail.setHorizontalScrollBarEnabled(false);
        toolPanel.addView(rail,-1,dp(52));selectors=row();rail.addView(selectors);
        LinearLayout names=row();toolPanel.addView(names,-1,-2);
        valueTitle=Skin.text(this,"",16,Skin.LIGHT,true);
        names.addView(valueTitle,new LinearLayout.LayoutParams(0,-2,1));
        placement=button("위치·범위",()->{placing=!placing;comparing=false;refresh();});
        names.addView(placement,-2,dp(44));
        amount=new SeekBar(this);amount.setMax(200);toolPanel.addView(amount,-1,dp(48));
        amount.setOnSeekBarChangeListener(listener(p->{
            int value=p-100;
            if(values[selected]==value)return;
            values[selected]=value;changed();
        }));
        scopeTitle=Skin.text(this,"보정 범위",13,Skin.MUTED,false);toolPanel.addView(scopeTitle,-1,-2);
        scope=new SeekBar(this);scope.setMax(98);scope.setContentDescription("보정 범위");
        toolPanel.addView(scope,-1,dp(44));scope.setOnSeekBarChangeListener(listener(p->{
            PointF center=target.anchor(selected);
            if(center!=null)place(center.x,center.y,(p+2)/200f);
        }));
        status=Skin.text(this,"사진을 여는 중…",14,Skin.MUTED,false);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        toolPanel.addView(status,-1,-2);
        reopen=button("사진 다시 열기",this::load);
        toolPanel.addView(reopen,-1,dp(48));
        LinearLayout actions=row();toolPanel.addView(actions,-1,dp(52));
        reset=button("초기화",this::reset);actions.addView(reset,-2,-1);
        save=button("복사본 저장",()->{
            if(DetailLook.any(manualChanges()))consent.beforeSave(this::saveCopy);
            else saveCopy();
        });
        actions.addView(save,new LinearLayout.LayoutParams(0,-1,1));
        remember=button("이 정도로 기억",()->{
            if(PersonalRetouch.remember(CommunityLearning.preferences(this),target,manualChanges(),base))
                Toast.makeText(this,"직접 조절한 값을 기억했어요. 피부 밝기와 온기는 비슷한 조명에서 적용해요.",Toast.LENGTH_SHORT).show();
        });
        toolPanel.addView(remember,-1,dp(48));
        send=button("검토용 사진 다시 보내기",this::retryQueue);
        toolPanel.addView(send,-1,dp(48));
        arrange();choices();refresh();
    }

    private void arrange(){
        boolean wide=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;
        layout.setOrientation(wide?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        frame.setLayoutParams(wide?new LinearLayout.LayoutParams(0,-1,1.2f):new LinearLayout.LayoutParams(-1,0,1.1f));
        tools.setLayoutParams(wide?new LinearLayout.LayoutParams(0,-1,1):new LinearLayout.LayoutParams(-1,0,1));
    }

    @Override public void onConfigurationChanged(Configuration config){super.onConfigurationChanged(config);arrange();}

    private interface Slide { void moved(int progress); }

    private SeekBar.OnSeekBarChangeListener listener(Slide slide){
        return new SeekBar.OnSeekBarChangeListener(){
            @Override public void onProgressChanged(SeekBar bar,int progress,boolean user){
                if(user&&target!=null&&!busy)slide.moved(progress);
            }
            @Override public void onStartTrackingTouch(SeekBar bar){}
            @Override public void onStopTrackingTouch(SeekBar bar){}
        };
    }

    private void choices(){
        selectors.removeAllViews();
        boolean face=!DetailedRetouch.isBody(selected);
        for(int i=0;i<count;i++){
            if(DetailedRetouch.isBody(i)==face)continue;
            final int index=i;
            TextView chip=button(DetailedRetouch.LABELS[i],()->choose(index));
            selectors.addView(chip,-2,dp(44));style(chip,i==selected);
        }
        style((TextView)sections.getChildAt(0),face);
        style((TextView)sections.getChildAt(1),!face);
    }

    private void choose(int index){
        boolean categoryChanged=DetailedRetouch.isBody(index)!=DetailedRetouch.isBody(selected);
        selected=index;comparing=false;
        if(target!=null)placing=target.anchor(selected)==null;
        choices();
        if(categoryChanged)((HorizontalScrollView)selectors.getParent()).scrollTo(0,0);
        refresh();
    }

    private void chooseLook(DetailLook next){
        if(busy||target==null||look==next)return;
        if(next!=DetailLook.NONE&&!DetailLook.any(recipes[next.ordinal()]))return;
        look=next;
        changed();
    }

    private void refreshRecipes(){
        for(DetailLook option:DetailLook.values())recipes[option.ordinal()]=option.recipe(target,base);
    }

    private int[] baseline(){
        return DetailLook.scaled(recipes[look.ordinal()],power);
    }

    private int[] manualChanges(){
        int[] style=baseline();
        int[] delta=DetailLook.delta(DetailLook.combine(style,values),style);
        for(int i=0;i<count;i++)if(target==null||target.anchor(i)==null)delta[i]=0;
        return delta;
    }

    private void load(){
        loadFailed=false;
        refresh();
        final Uri input=source;
        work.execute(()->{
            Bitmap decoded=null;
            try{
                decoded=DetailPhotoSource.read(this,input,PREVIEW_EDGE);
                final Bitmap shown=decoded;
                main.post(()->{if(!closed){base=shown;preview=base;refresh();}});
                DetailedRetouch.Target found;
                try{found=DetailedRetouch.Target.detect(this,decoded);}
                catch(Exception|LinkageError|OutOfMemoryError unavailable){found=DetailedRetouch.Target.empty(decoded.getWidth()/(float)decoded.getHeight());}
                final DetailedRetouch.Target positions=found;
                final Bitmap ready=decoded;
                main.post(()->{
                    if(closed){ready.recycle();return;}
                    base=ready;preview=base;
                    detected=positions;target=positions;
                    for(int i=0;i<count;i++)if(manualX[i]>=0)target=target.at(i,manualX[i],manualY[i],manualRadius[i]);
                    if(target.anchor(selected)==null)placing=true;
                    refreshRecipes();refresh();
                    if(edited())generatePreview();
                    if(restoreSave){restoreSave=false;saveCopy();}
                    else consent.restorePrompt(this::saveCopy);
                });
            }catch(IOException|RuntimeException|OutOfMemoryError failure){
                android.util.Log.w("OjjudaFocus","Unable to load detailed editing photo",failure);
                if(decoded!=null)decoded.recycle();
                main.post(()->{
                    if(closed)return;
                    loadFailed=true;
                    refresh();
                });
            }
        });
    }

    private void place(float x,float y,float r){
        if(busy||target==null)return;
        target=target.at(selected,x,y,r);
        manualX[selected]=x;manualY[selected]=y;manualRadius[selected]=r;
        refreshRecipes();
        if(values[selected]!=0||look!=DetailLook.NONE)changed();else refresh();
    }

    private void changed(){
        revision++;
        editId=UUID.randomUUID().toString();
        saved=null;queued=false;retry=false;comparing=false;
        main.removeCallbacks(generate);
        main.postDelayed(generate,45);
        refresh();
    }

    private void reset(){
        values=new int[count];Arrays.fill(manualX,-1);look=DetailLook.NONE;power=65;
        target=detected;placing=target.anchor(selected)==null;
        refreshRecipes();changed();
    }

    private void generatePreview(){
        if(closed||base==null)return;
        long version=revision;
        final int[] settings=DetailLook.combine(baseline(),values);
        final DetailedRetouch.Target positions=target;
        final Bitmap input=base;
        work.execute(()->{
            if(closed||version!=revision)return;
            Bitmap rendered;
            try{rendered=DetailedRetouch.render(input,positions,settings);}
            catch(RuntimeException|OutOfMemoryError failure){
                main.post(()->{if(!closed&&revision==version)status.setText("미리보기를 만들 수 없어요. 강도를 다시 조절해 주세요.");});
                return;
            }
            main.post(()->{
                if(closed||version!=revision){if(rendered!=input)rendered.recycle();return;}
                preview=rendered;refresh();
            });
        });
    }

    private boolean edited(){
        if(target==null)return false;
        int[] combined=DetailLook.combine(baseline(),values);
        for(int i=0;i<count;i++)if(combined[i]!=0&&target.anchor(i)!=null)return true;
        return false;
    }

    private void refresh(){
        boolean ready=target!=null&&!busy;
        reopen.setVisibility(loadFailed?View.VISIBLE:View.GONE);
        for(DetailLook option:DetailLook.values()){
            TextView chip=looks[option.ordinal()];
            boolean available=option==DetailLook.NONE||DetailLook.any(recipes[option.ordinal()]);
            chip.setEnabled(ready&&available);chip.setAlpha(available?1f:.55f);style(chip,look==option);
        }
        int powerVisibility=look==DetailLook.NONE?View.GONE:View.VISIBLE;
        presetTitle.setVisibility(powerVisibility);presetStrength.setVisibility(powerVisibility);
        presetTitle.setText("스타일 강도  "+power);presetStrength.setEnabled(ready);
        presetStrength.setProgress(power);
        PointF center=target==null?null:target.anchor(selected);
        String label=DetailedRetouch.LABELS[selected];
        valueTitle.setText(label+"  "+(values[selected]>0?"+":"")+values[selected]);
        amount.setProgress(100+values[selected]);amount.setEnabled(ready&&center!=null);
        amount.setContentDescription(label+" 보정 강도");
        scopeTitle.setVisibility(placing?View.VISIBLE:View.GONE);scope.setVisibility(placing?View.VISIBLE:View.GONE);
        scope.setEnabled(ready&&center!=null);
        float r=target==null?0:target.radius(selected);scope.setProgress(Math.round(r*200)-2);
        placement.setText(placing?"위치 조절 완료":"위치·범위");placement.setEnabled(ready);
        compare.setText(comparing?"보정 후 보기":"보정 전 보기");compare.setEnabled(ready);
        reset.setEnabled(ready&&(edited()||hasManualTarget()));
        remember.setEnabled(ready&&DetailLook.any(manualChanges()));
        save.setText(saved==null?"복사본 저장":"갤러리에 저장됨");
        save.setEnabled(ready&&saved==null&&edited());style(save,save.isEnabled());
        send.setVisibility(retry&&DetailReviewClient.allowed(this)?View.VISIBLE:View.GONE);send.setEnabled(ready);
        if(!busy){
            if(loadFailed)status.setText("사진을 열 수 없어요. 원본을 확인한 뒤 다시 시도해 주세요.");
            else if(target==null)status.setText("사진에서 보정할 위치를 찾는 중…");
            else if(queued)status.setText("갤러리에 저장했어요. 검토용 자료는 인터넷에 연결되면 전달돼요.");
            else if(retry)status.setText("사진은 저장했어요. 검토용 자료를 준비하지 못했어요.");
            else if(placing)status.setText("사진에서 "+label+" 위치를 눌러 주세요.");
            else if(saved!=null)status.setText("갤러리에 상세보정 복사본을 저장했어요.");
            else if(center==null)status.setText("‘위치·범위’에서 보정할 곳을 선택하세요.");
            else if(look!=DetailLook.NONE&&!DetailLook.any(manualChanges()))status.setText("스타일만 적용한 사진은 갤러리에만 저장해요.");
            else if(!DetailReviewClient.hasChoice(this))status.setText("저장할 때 사진 AI 학습 참여를 선택할 수 있어요.");
            else status.setText(DetailReviewClient.allowed(this)?DetailConsent.SCOPE:"AI 학습에 참여하지 않아 내 갤러리에만 저장해요.");
        }
        frame.display(comparing?base:preview,center,r,placing&&ready&&!comparing);
        if(Build.VERSION.SDK_INT>=33)updateSystemBack();
        frame.setContentDescription(placing?label+" 위치 선택. 방향키로 이동할 수 있어요.":comparing?"보정 전 사진":"보정 후 사진");
    }

    private boolean hasManualTarget(){
        for(float x:manualX)if(x>=0)return true;
        return false;
    }

    private void saveCopy(){
        if(busy||saved!=null||!edited())return;
        busy=true;refresh();status.setText("원래 해상도로 저장 중…");
        final String id=editId;
        CompletableFuture<SaveResult> existing=pendingCopies.get(id);
        if(existing==null){
            final DetailedRetouch.Target positions=target;
            final int[] style=baseline(),settings=DetailLook.combine(style,values),manual=manualChanges();
            final Uri original=source;
            existing=CompletableFuture.supplyAsync(()->renderCopy(id,original,positions,style,settings,manual),work);
            pendingCopies.put(id,existing);
        }
        final CompletableFuture<SaveResult> operation=existing;
        operation.whenCompleteAsync((result,problem)->{
            pendingCopies.remove(id,operation);
            if(closed)return;
            busy=false;
            saved=result==null?null:result.uri;
            queued=result!=null&&result.review==Review.QUEUED;retry=result!=null&&result.review==Review.RETRY;
            refresh();
            if(result!=null&&result.identical)status.setText("이 설정에서는 사진이 달라지지 않았어요. 보정 위치나 강도를 조절해 주세요.");
            else if(saved==null)status.setText("원래 해상도로 저장할 수 없어요. 저장 공간을 확인해 주세요.");
            else{tools.post(()->tools.fullScroll(View.FOCUS_DOWN));toast("상세보정 복사본을 저장했어요");}
        },main::post);
    }

    private SaveResult renderCopy(String id,Uri original,DetailedRetouch.Target positions,int[] style,int[] settings,int[] manual){
        Bitmap full=null,result=null,reviewPreview=null;
        Uri published=null;
        Review review=Review.LOCAL;
        boolean noChange=false;
        try{
            full=DetailPhotoSource.read(this,original,0);
            result=DetailedRetouch.render(full,positions,settings);
            noChange=result==full||result.sameAs(full);
            if(!noChange){
                published=Photo.publishDetailCopy(this,result,id);
                if(DetailLook.any(manual)&&DetailReviewClient.hasChoice(this)&&DetailReviewClient.allowed(this)){
                    review=Review.RETRY;
                    reviewPreview=reviewSize(result);
                    if(result!=full){result.recycle();result=null;}
                    review=enqueuePair(full,reviewPreview,id,manual,style,positions);
                }
            }
        }catch(Exception|OutOfMemoryError failed){android.util.Log.w("OjjudaFocus","Saving detail edit",failed);}
        finally{
            if(reviewPreview!=null)reviewPreview.recycle();
            if(result!=null&&result!=full)result.recycle();
            if(full!=null)full.recycle();
        }
        return new SaveResult(published,review,noChange);
    }

    private void retryQueue(){
        if(!retry||saved==null||busy||!DetailReviewClient.allowed(this))return;
        busy=true;refresh();status.setText("검토용 사진을 준비하는 중…");
        final int[] style=baseline();
        final int[] manual=manualChanges();
        final int[] settings=DetailLook.combine(style,values);
        final DetailedRetouch.Target positions=target;
        final String id=editId;
        work.execute(()->{
            Bitmap full=null,result=null,after=null;
            Review review=Review.RETRY;
            try{
                full=DetailPhotoSource.read(this,source,0);
                result=DetailedRetouch.render(full,positions,settings);
                after=reviewSize(result);
                if(result!=full){result.recycle();result=null;}
                review=enqueuePair(full,after,id,manual,style,positions);
            }catch(Exception|OutOfMemoryError failed){android.util.Log.w("OjjudaFocus","Unable to retry detail review",failed);}
            finally{
                if(after!=null)after.recycle();
                if(result!=null&&result!=full)result.recycle();
                if(full!=null)full.recycle();
            }
            final Review state=review;
            main.post(()->{
                if(closed)return;
                busy=false;queued=state==Review.QUEUED;retry=state==Review.RETRY;refresh();
            });
        });
    }

    // Sample both pre-JPEG renders identically. Gallery compression is never a training signal.
    private Review enqueuePair(Bitmap full,Bitmap after,String id,int[] manual,int[] style,DetailedRetouch.Target positions)throws IOException{
        Bitmap styled=null,before=null;
        try{
            styled=DetailLook.any(style)?DetailedRetouch.render(full,positions,style):full;
            before=reviewSize(styled);
            if(before.sameAs(after))return Review.LOCAL;
            DetailReviewClient.enqueue(getApplicationContext(),id,before,after,manual);
            return DetailReviewClient.allowed(this)?Review.QUEUED:Review.LOCAL;
        }catch(DetailReviewClient.IdenticalReview invisible){
            return Review.LOCAL;
        }finally{
            if(before!=null)before.recycle();
            if(styled!=null&&styled!=full)styled.recycle();
        }
    }

    private static Bitmap reviewSize(Bitmap image){
        int w=image.getWidth(),h=image.getHeight(),longer=Math.max(w,h);
        if(longer<=768)return image.copy(Bitmap.Config.ARGB_8888,false);
        double scale=768.0/longer;
        return Bitmap.createScaledBitmap(image,Math.max(1,(int)Math.round(w*scale)),Math.max(1,(int)Math.round(h*scale)),true);
    }

    private boolean hasUnsavedChanges(){
        return saved==null&&(target==null?look!=DetailLook.NONE||DetailLook.any(values):edited());
    }

    @android.annotation.TargetApi(33)
    private void updateSystemBack(){
        boolean intercept=busy||restoreSave||hasUnsavedChanges();
        if(intercept&&unregisterBack==null){
            android.window.OnBackInvokedDispatcher dispatcher=getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback=this::onBackPressed;
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,callback);
            unregisterBack=()->dispatcher.unregisterOnBackInvokedCallback(callback);
        }else if(!intercept&&unregisterBack!=null){
            unregisterBack.run();unregisterBack=null;
        }
    }

    @Override public void onBackPressed(){
        if(busy||restoreSave&&!loadFailed){toast("작업이 끝날 때까지 잠시 기다려 주세요");return;}
        if(hasUnsavedChanges()){
            Skin.bottomDialog(this,new FocusMenu(this,"상세보정을 닫을까요?")
                    .setMessage("아직 복사본을 저장하지 않았어요.")
                    .setNegativeButton("계속 보정",null).setPositiveButton("닫기",(d,w)->finish()).create());
        }else super.onBackPressed();
    }

    @Override protected void onDestroy(){
        closed=true;main.removeCallbacks(generate);
        consent.close();
        if(unregisterBack!=null){unregisterBack.run();unregisterBack=null;}
        if(busy)work.shutdown();else work.shutdownNow();
        super.onDestroy();
    }

    private void style(TextView v,boolean active){
        v.setTextColor(active?Skin.BLACK:Skin.LIGHT);
        v.setBackground(Skin.button(this,active?Skin.ACCENT:Skin.PANEL,0,12));
        v.setSelected(active);
    }

    private TextView button(String label,Runnable action){
        TextView b=Skin.text(this,label,14,Skin.LIGHT,true);
        b.setGravity(Gravity.CENTER);b.setPadding(dp(10),0,dp(10),0);
        b.setOnClickListener(v->action.run());b.setFocusable(true);
        style(b,false);return b;
    }

    private int dp(float d){return Skin.dp(this,d);}
    private LinearLayout row(){LinearLayout r=new LinearLayout(this);r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    private LinearLayout column(){LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);return c;}
    private void toast(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
}
