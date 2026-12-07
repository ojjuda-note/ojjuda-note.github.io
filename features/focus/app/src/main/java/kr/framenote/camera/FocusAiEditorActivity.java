package kr.framenote.camera;

import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;

public final class FocusAiEditorActivity extends Activity {
    private static final int PICK_FIRST=813,PICK_SECOND=812;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ArrayList<Uri> inputs=new ArrayList<>();
    private final ArrayDeque<Recipe> undo=new ArrayDeque<>(),redo=new ArrayDeque<>();
    private static final class Recipe{
        final String id,scope;final int amount;
        Recipe(String id,String scope,int amount){this.id=id;this.scope=scope;this.amount=amount;}
    }
    private AiEditOperation op;
    private Uri reference,saved;
    private String scope="전체";
    private int amount=100,revision;
    private boolean busy,closed,batch,loading,saving,expanded,noChange,batchFinished;
    private boolean brushChanged,suggestedTone,suggestedCleanup;
    private TextView compareButton,originalBadge,toneOnly,cleanOnly;
    private FrameLayout picture;
    private FrameLayout pairArea;
    private StudioPhotoPair photoPair;
    private LinearLayout photoColumn;
    private enum ToolFamily{
        RECOMMEND("추천·색감 보정","추천",R.drawable.ic_studio_suggest,"suggest","auto","night","travel"),
        ERASE("지우기","지우기",R.drawable.ic_studio_erase,"clean","people","repair"),
        STYLE("스타일","스타일",R.drawable.ic_tone,"comic","webtoon","watercolor","illustration","anime","film"),
        PORTRAIT("인물","인물",R.drawable.ic_studio_portrait,"selfie","hairfinish","cutout","face","garment","hair","pose"),
        CROP("자르기","자르기",R.drawable.ic_studio_crop,"profile","insta","square","wall","thumb","banner"),
        COMPOSITE("사진 두 장 합성","더보기",R.drawable.ic_studio_more,"background","couple","tone","face","garment","hair","pose");
        final String title,label;
        final int icon;
        final List<String> operations;
        ToolFamily(String title,String label,int icon,String... operations){
            this.title=title;this.label=label;this.icon=icon;this.operations=Arrays.asList(operations);
        }
    }
    private final EnumMap<ToolFamily,TextView> quickTools=new EnumMap<>(ToolFamily.class);
    private String feedback="";
    private final HashSet<Uri> batchDone=new HashSet<>();
    private TextView adjustments,redoKey,manual,strengthLabel,heading;
    private LinearLayout workspace,dock,advanced,compareRow,choices,editActions;
    private Controls controls;
    private final class Controls extends ScrollView {
        private int limit;
        Controls(){super(FocusAiEditorActivity.this);}
        void setOnMeasureLimit(int pixels){limit=pixels;requestLayout();}
        @Override protected void onMeasure(int width,int height){
            if(limit>0&&MeasureSpec.getMode(height)!=MeasureSpec.EXACTLY)
                height=MeasureSpec.makeMeasureSpec(Math.min(limit,MeasureSpec.getSize(height)),MeasureSpec.AT_MOST);
            super.onMeasure(width,height);
        }
    }
    private final Runnable previewAfterAdjustment=this::previewIfReady;
    private StudioCanvas frame;
    private TextView status,scopeKey,generate,save,brushKey,star,history;
    private SeekBar strength,compare;
    private LinearLayout brushRow,settings,page;
    private Bitmap original,result,refMask;
    private TextView patchKey,autoKey,backgroundKey;
    private byte[] accepted;
    private int dp(int v){return Skin.dp(this,v);}
    private TextView text(String s,int size){return Skin.text(this,s,size,Skin.LIGHT,true);}
    private TextView button(LinearLayout row,String s,Runnable click){
        TextView v=text(s,14);v.setGravity(Gravity.CENTER);v.setBackground(Skin.button(this,Skin.PANEL,Skin.LINE,10));
        LinearLayout.LayoutParams weight=new LinearLayout.LayoutParams(0,-1,1);weight.setMargins(dp(2),dp(2),dp(2),dp(2));
        v.setFocusable(true); row.addView(v,weight);v.setOnClickListener(k->click.run());return v;
    }
    private LinearLayout row(LinearLayout parent,int h){LinearLayout r=new LinearLayout(this);parent.addView(r,-1,dp(h));return r;}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    private android.content.SharedPreferences prefs(){return StudioWork.prefs(this);}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        boolean restoringInputs=state!=null&&state.containsKey("inputs");
        ArrayList<String> incoming=restoringInputs?state.getStringArrayList("inputs"):getIntent().getStringArrayListExtra("photos");
        if(incoming!=null)for(String item:incoming){if(item!=null){Uri u=Uri.parse(item);if("content".equals(u.getScheme()))inputs.add(u);}}
        Uri incomingPhoto=getIntent().getData();
        if(!restoringInputs&&inputs.isEmpty()&&incomingPhoto!=null&&"content".equals(incomingPhoto.getScheme()))inputs.add(incomingPhoto);
        String initial=state==null?getIntent().getStringExtra("tool"):state.getString("tool");
        op=AiEditOperation.of(initial);if(op==null)op=AiEditOperation.of("suggest");
        if(inputs.isEmpty()&&!op.secondImage){finish();return;}
        if(inputs.size()==2)reference=inputs.get(1);
        if(inputs.size()>1)batch=!op.secondImage;
        if(state!=null){reference=state.getParcelable("reference");scope=state.getString("scope","전체");}
        amount=state!=null?state.getInt("amount",100):prefs().getInt("strength."+op.id,100);
        page=new LinearLayout(this);page.setOrientation(1);page.setBackgroundColor(Skin.DARK);setContentView(page);
        if(Build.VERSION.SDK_INT>=35)page.setOnApplyWindowInsetsListener((v,i)->{android.graphics.Insets b=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(b.left,b.top,b.right,b.bottom);return i;});
        expanded=state!=null&&state.getBoolean("expanded");
        LinearLayout head=row(page,58);head.setGravity(Gravity.CENTER_VERTICAL);head.setPadding(dp(6),0,dp(8),0);
        ImageButton back=Skin.tool(this,R.drawable.ic_back,"뒤로");back.setOnClickListener(v->onBackPressed());head.addView(back,dp(48),-1);
        heading=text(op.label,21);heading.setSingleLine();heading.setEllipsize(android.text.TextUtils.TruncateAt.END);head.addView(heading,new LinearLayout.LayoutParams(0,-1,1));
        star=button(head,"☆",()->{StudioWork.toggle(this,"styles",op.id);refresh();});
        star.setLayoutParams(new LinearLayout.LayoutParams(dp(48),dp(48)));star.setTextSize(21);
        star.setBackground(Skin.button(this,0,0,24));
        workspace=new LinearLayout(this);
        page.addView(workspace,new LinearLayout.LayoutParams(-1,0,1));
        photoColumn=new LinearLayout(this);photoColumn.setOrientation(LinearLayout.VERTICAL);workspace.addView(photoColumn);
        picture=new FrameLayout(this);photoColumn.addView(picture,new LinearLayout.LayoutParams(-1,0,1));
        pairArea=new FrameLayout(this);
        photoColumn.addView(pairArea,new LinearLayout.LayoutParams(-1,-2));
        photoPair=new StudioPhotoPair(this,this::pickSlot);
        pairArea.addView(photoPair,new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER));
        addToolRail();

        frame=new StudioCanvas(this);picture.addView(frame,new FrameLayout.LayoutParams(-1,-1));
        originalBadge=Skin.text(this,"원본",13,Skin.LIGHT,true);originalBadge.setGravity(Gravity.CENTER);
        originalBadge.setPadding(dp(12),dp(4),dp(12),dp(4));originalBadge.setBackground(Skin.box(this,0xd91a211b,0,16));
        originalBadge.setVisibility(View.GONE);originalBadge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams badgePosition=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.START);
        badgePosition.setMargins(dp(12),dp(12),dp(12),0);picture.addView(originalBadge,badgePosition);
        frame.comparisonChanged=this::updateComparison;

        frame.onChange=()->{if(!busy){brushChanged=true;invalidateResult();}};
        dock=new LinearLayout(this);dock.setOrientation(LinearLayout.VERTICAL);
        dock.setBackgroundColor(Skin.DARK);workspace.addView(dock);
        controls=new Controls();controls.setFillViewport(false);
        dock.addView(controls);
        settings=new LinearLayout(this);settings.setOrientation(1);settings.setPadding(dp(12),dp(7),dp(12),0);controls.addView(settings);
        LinearLayout summary=new LinearLayout(this);summary.setGravity(Gravity.CENTER_VERTICAL);
        settings.addView(summary,-1,-2);
        status=Skin.text(this,"",14,Skin.LIGHT,false);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setPadding(dp(4),dp(6),dp(6),dp(6));summary.addView(status,new LinearLayout.LayoutParams(0,-2,1));
        compareButton=button(summary,"원본 보기",()->frame.performClick());
        compareButton.setLayoutParams(new LinearLayout.LayoutParams(-2,dp(48)));compareButton.setPadding(dp(10),0,dp(10),0);
        compareButton.setBackground(Skin.button(this,0,0,12));compareButton.setTextColor(Skin.STUDIO_ACCENT);
        compareButton.setTooltipText("사진을 길게 눌러도 원본을 볼 수 있어요");
        choices=row(settings,48);
        manual=button(choices,"직접 칠하기",()->selectTool(AiEditOperation.of("repair")));
        toneOnly=button(choices,"색감만",()->selectTool(AiEditOperation.of("auto"),amount));
        cleanOnly=button(choices,"지우기만",()->selectTool(AiEditOperation.of("clean"),amount));
        advanced=new LinearLayout(this);advanced.setOrientation(LinearLayout.VERTICAL);settings.addView(advanced,-1,-2);
        strengthLabel=Skin.text(this,"",13,Skin.MUTED,false);advanced.addView(strengthLabel);
        strength=new SeekBar(this);strength.setMax(100);strength.setContentDescription("편집 강도");advanced.addView(strength,-1,dp(48));
        compareRow=row(advanced,48);compareRow.setGravity(Gravity.CENTER_VERTICAL);
        compareRow.addView(Skin.text(this,"원본",12,Skin.MUTED,false));
        compare=new SeekBar(this);compare.setMax(100);compare.setProgress(100);compare.setContentDescription("원본·결과 비교");
        compareRow.addView(compare,new LinearLayout.LayoutParams(0,-1,1));compareRow.addView(Skin.text(this,"편집본",12,Skin.MUTED,false));
        compare.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar b){}public void onStopTrackingTouch(SeekBar b){}
            public void onProgressChanged(SeekBar b,int v,boolean user){frame.setSplit(v/100f);}
        });
        editActions=row(advanced,48);scopeKey=button(editActions,"범위",this::chooseScope);
        history=button(editActions,"되돌리기",()->restore(true));redoKey=button(editActions,"다시하기",()->restore(false));
        brushRow=row(advanced,48);brushKey=button(brushRow,"칠하기",()->{
            if(busy)return;
            if(result!=null)invalidateResult();else frame.protect=!frame.protect;
            refresh();
        });
        patchKey=button(brushRow,"참고 영역",this::selectPatch);
        autoKey=button(brushRow,"자동 영역",this::targetParts);
        button(brushRow,"붓 크기",()->new AlertDialog.Builder(this).setItems(new String[]{"작게","중간","넓게"},(d,i)->frame.brushSize=new float[]{.02f,.05f,.10f}[i]).show());
        strength.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar b){main.removeCallbacks(previewAfterAdjustment);if(!busy)remember();}
            public void onProgressChanged(SeekBar b,int v,boolean user){if(user&&!busy){
                amount=v;invalidateResult();
                if(!b.isPressed())schedulePreview();
            }}
            public void onStopTrackingTouch(SeekBar b){prefs().edit().putInt("strength."+op.id,amount).apply();schedulePreview();}
        });
        LinearLayout bottom=row(dock,54);bottom.setPadding(dp(8),dp(1),dp(8),dp(3));
        adjustments=button(bottom,"세부 조정",()->{expanded=!expanded;refresh();});
        generate=button(bottom,"미리보기",this::render);save=button(bottom,"사본 저장",this::save);
        backgroundKey=button(bottom,"백그라운드",this::chooseBackgroundEdit);
        page.addView(StudioNav.bar(this,"갤러리"),-1,dp(52));
        adaptLayout(getResources().getConfiguration());
        reload();
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration config){
        super.onConfigurationChanged(config);adaptLayout(config);
    }
    private void adaptLayout(android.content.res.Configuration config){
        boolean side=config.screenWidthDp>=560&&config.screenWidthDp>config.screenHeightDp;
        workspace.setOrientation(side?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        photoColumn.setLayoutParams(side?new LinearLayout.LayoutParams(0,-1,1):new LinearLayout.LayoutParams(-1,0,1));
        dock.setLayoutParams(new LinearLayout.LayoutParams(side?dp(Math.min(340,config.screenWidthDp/2)):-1,side?-1:-2));
        controls.setLayoutParams(side?new LinearLayout.LayoutParams(-1,0,1):new LinearLayout.LayoutParams(-1,-2));
        controls.setOnMeasureLimit(side?0:Math.max(dp(54),dp(config.screenHeightDp)/3));
    }
    private Uri firstPhoto(){return inputs.isEmpty()?null:inputs.get(0);}
    private Uri destination(){return op.referenceFirst()||op.id.equals("couple")?reference:firstPhoto();}
    private boolean inputsReady(){return firstPhoto()!=null&&(!op.secondImage||reference!=null);}
    private boolean paintMode(){return op.patch()||op.id.equals("repair")||(!batch&&op.id.equals("people"))||scope.equals("칠한 곳");}
    private void remember(){if(undo.size()>=50)undo.removeLast();undo.push(new Recipe(op.id,scope,amount));redo.clear();}
    private void restore(boolean backwards){
        if(busy)return;
        if(paintMode() && (backwards?frame.canUndo():frame.canRedo())){if(backwards)frame.undo();else frame.redo();return;}
        ArrayDeque<Recipe> from=backwards?undo:redo,to=backwards?redo:undo;
        if(from.isEmpty())return;
        to.push(new Recipe(op.id,scope,amount));Recipe s=from.pop();AiEditOperation next=AiEditOperation.of(s.id);
        Uri before=destination();if(op!=next){frame.clear();brushChanged=false;refMask=null;}op=next;scope=s.scope;amount=s.amount;batch=inputs.size()>1&&!op.secondImage;
        if(!Objects.equals(before,destination()))reload();else refreshPreview();
    }
    private void addToolRail(){
        LinearLayout rail=new LinearLayout(this);
        rail.setGravity(Gravity.CENTER_VERTICAL);rail.setPadding(dp(3),dp(3),dp(3),dp(3));
        photoColumn.addView(rail,-1,-2);
        HorizontalScrollView scroll=new HorizontalScrollView(this);
        scroll.setFillViewport(true);scroll.setHorizontalScrollBarEnabled(false);
        rail.addView(scroll,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout shortcuts=new LinearLayout(this);scroll.addView(shortcuts);
        for(ToolFamily family:ToolFamily.values()){
            boolean more=family==ToolFamily.COMPOSITE;
            if(more){
                View divider=new View(this);divider.setBackgroundColor(Skin.LINE);
                divider.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                rail.addView(divider,dp(1),dp(24));
            }
            TextView key=Skin.text(this,family.label,12,Skin.MUTED,true);
            key.setSingleLine();key.setGravity(Gravity.CENTER);key.setPadding(dp(5),dp(4),dp(5),dp(4));
            key.setMinWidth(dp(48));key.setMinHeight(dp(50));key.setFocusable(true);
            key.setCompoundDrawablePadding(dp(3));key.setTooltipText(more?"모든 편집 도구":family.title);
            key.setAccessibilityDelegate(new View.AccessibilityDelegate(){
                @Override public void onInitializeAccessibilityNodeInfo(View view,android.view.accessibility.AccessibilityNodeInfo info){
                    super.onInitializeAccessibilityNodeInfo(view,info);info.setClassName(Button.class.getName());
                }
            });
            if(more)rail.addView(key,-2,-2);
            else shortcuts.addView(key,new LinearLayout.LayoutParams(-2,-2,1));
            quickTools.put(family,key);
            key.setOnClickListener(v->{
                if(busy)return;
                if(more)chooseTool();
                else if(family==ToolFamily.RECOMMEND)selectTool(AiEditOperation.of("suggest"));
                else if(family==ToolFamily.ERASE)selectTool(AiEditOperation.of("clean"));
                else chooseFamily(family);
            });
        }
    }
    private void updateToolRail(){
        ToolFamily current=ToolFamily.COMPOSITE;
        for(ToolFamily family:ToolFamily.values()){
            if(family.operations.contains(op.id)){current=family;break;}
        }
        for(Map.Entry<ToolFamily,TextView> entry:quickTools.entrySet()){
            ToolFamily family=entry.getKey();TextView key=entry.getValue();
            boolean selected=family==current;
            if(key.getCompoundDrawables()[1]==null||key.isSelected()!=selected){
                int tint=selected?Skin.STUDIO_ACCENT:Skin.MUTED;
                key.setSelected(selected);key.setTextColor(tint);
                key.setCompoundDrawablesRelative(null,Skin.icon(this,family.icon,tint,20),null,null);
                key.setBackground(Skin.button(this,selected?0xff293023:0,0,12));
            }
            enabled(key,!busy);
        }
    }
    private List<AiEditOperation> availableTools(ToolFamily family){
        ArrayList<AiEditOperation> available=new ArrayList<>();
        for(String id:family.operations){
            AiEditOperation operation=AiEditOperation.of(id);
            if(operation!=null&&!(operation.secondImage&&inputs.size()>2)&&!(id.equals("repair")&&inputs.size()>1))
                available.add(operation);
        }
        return available;
    }
    private void chooseFamily(ToolFamily family){
        if(busy)return;
        List<AiEditOperation> available=availableTools(family);
        String[] names=new String[available.size()];
        for(int i=0;i<names.length;i++)names[i]=available.get(i).label;
        Skin.bottomDialog(this,new FocusMenu(this,family.title).setSingleChoiceItems(names,available.indexOf(op),(dialog,i)->{
            dialog.dismiss();selectTool(available.get(i));
        }).create());
    }
    private void chooseTool(){
        if(busy)return;
        ArrayList<ToolFamily> groups=new ArrayList<>();
        for(ToolFamily family:ToolFamily.values())if(!availableTools(family).isEmpty())groups.add(family);
        String[] titles=new String[groups.size()];
        for(int i=0;i<titles.length;i++)titles[i]=groups.get(i).title;
        Skin.bottomDialog(this,new FocusMenu(this,"모든 편집 도구").setItems(titles,(dialog,i)->chooseFamily(groups.get(i))).create());
    }
    private void selectTool(AiEditOperation next){
        if(next!=null)selectTool(next,prefs().getInt("strength."+next.id,100));
    }
    private void selectTool(AiEditOperation next,int strength){
        if(busy)return;
        if(op==next)return;
        if(!next.secondImage&&firstPhoto()==null){
            if(reference==null){toast("사진 한 장을 먼저 선택해 주세요");return;}
            inputs.add(reference);reference=null;
        }
        remember();Uri before=destination();op=next;scope="전체";amount=strength;
        batch=inputs.size()>1&&!op.secondImage;frame.clear();brushChanged=false;refMask=null;frame.protect=false;expanded=false;
        if(!Objects.equals(before,destination()))reload();else refreshPreview();
    }
    private void chooseScope(){if(busy||!op.style()&&!op.id.equals("garment")&&!op.id.equals("face"))return;
        String[] opts=op.id.equals("face")?new String[]{"전체","칠한 곳"}:op.id.equals("garment")?new String[]{"전체","상의","하의"}:batch?new String[]{"전체","인물","배경"}:new String[]{"전체","인물","배경","칠한 곳"};
        new AlertDialog.Builder(this).setTitle("적용할 영역").setItems(opts,(d,i)->{remember();scope=opts[i];if(op.patch()){refMask=null;frame.clear();brushChanged=false;}refreshPreview();}).show();
    }
    boolean mayLeave(){if(!saving)return true;toast("사본을 저장하고 있어요");return false;}
    private void targetParts(){
        if(busy||original==null)return;
        final boolean hair=op.id.equals("hair");String range=scope;Uri source=destination();Context app=getApplicationContext();busy=true;refresh();
        worker.execute(()->{
            Bitmap mask=null,sample=null;String fail=null;
            try(StudioParts net=new StudioParts(app)){sample=AiPhotoFiles.decode(app,source,768);mask=StudioParts.maskForTool(app,net,sample,hair,range);}
            catch(Exception|LinkageError|OutOfMemoryError e){fail=error(e);}
            finally{if(sample!=null)sample.recycle();}
            Bitmap ready=mask;String issue=fail;main.post(()->{if(closed)return;busy=false;
                if(issue!=null){refresh();toast(issue);return;}frame.seed(ready);refreshPreview();
            });
        });
    }
    private void selectPatch(){
        if(busy||reference==null)return;
        Uri source=reference;Bitmap prior=refMask;String range=scope;boolean hair=op.id.equals("hair");busy=true;refresh();Context app=getApplicationContext();
        worker.execute(()->{
            Bitmap preview=null;
            try{preview=AiPhotoFiles.decode(app,source,960);}catch(Exception|OutOfMemoryError ignored){}
            Bitmap sample=preview,seed=prior;
            if(sample!=null&&seed==null)try(StudioParts net=new StudioParts(app)){seed=StudioParts.maskForTool(app,net,sample,hair,range);}catch(Exception|LinkageError|OutOfMemoryError ignored){}
            Bitmap suggestion=seed;
            main.post(()->{
                if(closed){if(sample!=null)sample.recycle();return;}
                busy=false;refresh();if(sample==null){toast("참고 사진을 열 수 없어요");return;}
                LinearLayout panel=new LinearLayout(this);panel.setOrientation(1);
                StudioCanvas brush=new StudioCanvas(this);brush.photos(sample,null);brush.editing=true;brush.seed(suggestion);
                panel.addView(brush,-1,dp(Math.min(340,Math.max(120,getResources().getConfiguration().screenHeightDp/2))));
                LinearLayout line=row(panel,44);
                TextView mode=button(line,"칠하기",()->{});mode.setOnClickListener(v->{brush.protect=!brush.protect;mode.setText(brush.protect?"제외":"칠하기");});
                button(line,"붓 크기",()->new AlertDialog.Builder(this).setItems(new String[]{"작게","중간","넓게"},(d,i)->brush.brushSize=new float[]{.02f,.05f,.10f}[i]).show());
                button(line,"되돌리기",brush::undo);button(line,"다시하기",brush::redo);
                AlertDialog dialog=new AlertDialog.Builder(this).setTitle("참고 사진에서 가져올 부분을 칠하세요").setView(panel)
                    .setNegativeButton("취소",null).setPositiveButton("영역 사용",null).create();
                dialog.setOnDismissListener(v->{brush.photos(null,null);sample.recycle();});dialog.show();
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
                    Bitmap value=brush.mask();if(value==null){toast("참고할 영역을 칠해 주세요");return;}
                    refMask=value;refreshPreview();dialog.dismiss();
                });
            });
        });
    }
    private void pickSlot(int slot){
        if(op.secondImage&&!busy&&!loading)PhonePhotoPicker.open(this,slot==0?PICK_FIRST:PICK_SECOND,false);
    }
    @Override protected void onActivityResult(int request,int code,Intent data){super.onActivityResult(request,code,data);
        if((request==PICK_FIRST||request==PICK_SECOND)&&op.secondImage&&code==RESULT_OK&&data!=null&&data.getData()!=null&&"content".equals(data.getData().getScheme())){
            Uri picked=data.getData();
            if(picked.equals(request==PICK_FIRST?firstPhoto():reference))return;
            if(request==PICK_FIRST){if(inputs.isEmpty())inputs.add(picked);else inputs.set(0,picked);}
            else{reference=picked;if(inputs.size()==2)inputs.set(1,picked);}
            refMask=null;
            try{getContentResolver().takePersistableUriPermission(picked,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(SecurityException ignored){}
            reload();
        }
    }
    private void invalidateResult(){
        main.removeCallbacks(previewAfterAdjustment);
        frame.photos(original,null);if(result!=null)result.recycle();result=null;accepted=null;saved=null;
        feedback="";noChange=false;suggestedTone=false;suggestedCleanup=false;batchFinished=false;batchDone.clear();refresh();
    }
    private void reload(){
        int token=++revision;Uri uri=destination();frame.clear();brushChanged=false;invalidateResult();frame.photos(null,null);
        if(original!=null)original.recycle();original=null;loading=uri!=null;refresh();if(uri==null)return;
        worker.execute(()->{
            Bitmap img=null;try{img=AiPhotoFiles.decode(getApplicationContext(),uri,1280);}catch(Exception|OutOfMemoryError ignored){}
            Bitmap loaded=img;main.post(()->{
                if(closed||token!=revision){if(loaded!=null)loaded.recycle();return;}
                loading=false;original=loaded;frame.photos(original,null);
                if(loaded==null)feedback="사진을 열 수 없어요. 갤러리에서 다시 선택해 주세요.";
                refresh();previewIfReady();
            });
        });
    }
    private boolean requiresBrush(){return op.id.equals("repair")||scope.equals("칠한 곳");}
    private void schedulePreview(){
        main.removeCallbacks(previewAfterAdjustment);
        main.postDelayed(previewAfterAdjustment,300);
    }
    private void refreshPreview(){invalidateResult();previewIfReady();}
    private void previewIfReady(){
        if(closed||isFinishing()||busy||loading||original==null||requiresBrush()||!inputsReady())return;
        render();
    }
    private static void enabled(View view,boolean on){view.setEnabled(on);view.setAlpha(on?1f:.45f);}
    private void updateComparison(){
        if(compareButton==null)return;
        boolean available=result!=null,originalVisible=available&&frame.showingOriginal();
        originalBadge.setVisibility(originalVisible?View.VISIBLE:View.GONE);
        compareButton.setVisibility(available?View.VISIBLE:View.GONE);
        compareButton.setText(originalVisible?"편집본 보기":"원본 보기");
        compareButton.setSelected(originalVisible);
    }
    private void refresh(){
        boolean idle=!busy&&!loading;
        boolean showPhoto=!op.secondImage||result!=null||expanded&&paintMode()&&inputsReady()&&original!=null;
        picture.setVisibility(showPhoto?View.VISIBLE:View.GONE);
        pairArea.setVisibility(op.secondImage?View.VISIBLE:View.GONE);
        if(op.secondImage){
            LinearLayout.LayoutParams space=(LinearLayout.LayoutParams)pairArea.getLayoutParams();
            int height=showPhoto?-2:0;
            if(space.height!=height)pairArea.setLayoutParams(new LinearLayout.LayoutParams(-1,height,showPhoto?0:1));
        }
        photoPair.bind(op,firstPhoto(),reference,showPhoto,idle);
        boolean suggestion=op.id.equals("suggest");
        boolean adjustStrength=suggestion||op.style()||op.referenceFirst()||op.patch()||op.id.equals("pose")||op.id.equals("clean");
        boolean scoped=op.style()||op.id.equals("garment")||op.id.equals("face");
        advanced.setVisibility(expanded?View.VISIBLE:View.GONE);
        adjustments.setText(expanded?"조정 닫기":"세부 조정");
        adjustments.setSelected(expanded);
        autoKey.setVisibility(op.patch()?View.VISIBLE:View.GONE);enabled(autoKey,idle&&original!=null);
        patchKey.setVisibility(op.patch()?View.VISIBLE:View.GONE);enabled(patchKey,idle&&reference!=null);
        patchKey.setText(refMask==null?"참고 영역":"참고 다시 칠하기");
        heading.setText(op.label);updateToolRail();
        frame.editing=paintMode()&&idle&&result==null;
        boolean favorite=prefs().getStringSet("styles",Collections.emptySet()).contains(op.id);
        star.setText(favorite?"★":"☆");star.setSelected(favorite);star.setContentDescription(favorite?"즐겨찾기 해제":"즐겨찾기 추가");
        scopeKey.setText("범위 · "+scope);scopeKey.setVisibility(scoped?View.VISIBLE:View.GONE);enabled(scopeKey,idle);
        enabled(history,idle&&(frame.canUndo()||!undo.isEmpty()));enabled(redoKey,idle&&(frame.canRedo()||!redo.isEmpty()));
        editActions.setVisibility(scoped||frame.canUndo()||frame.canRedo()||!undo.isEmpty()||!redo.isEmpty()?View.VISIBLE:View.GONE);
        boolean alternatives=suggestion&&result!=null&&suggestedTone&&suggestedCleanup;
        boolean manualOffered=!batch&&(op.id.equals("clean")||suggestion&&!busy&&!loading&&result==null&&original!=null);
        toneOnly.setVisibility(alternatives?View.VISIBLE:View.GONE);enabled(toneOnly,idle);
        cleanOnly.setVisibility(alternatives?View.VISIBLE:View.GONE);enabled(cleanOnly,idle);
        choices.setVisibility(manualOffered||alternatives?View.VISIBLE:View.GONE);
        manual.setVisibility(manualOffered?View.VISIBLE:View.GONE);enabled(manual,idle&&original!=null);
        brushRow.setVisibility(paintMode()?View.VISIBLE:View.GONE);brushKey.setText(result!=null?"다시 칠하기":frame.protect?"남길 곳":"칠할 곳");
        strength.setVisibility(adjustStrength?View.VISIBLE:View.GONE);strengthLabel.setVisibility(strength.getVisibility());
        strengthLabel.setText("편집 강도  "+amount+"%");strength.setProgress(amount);enabled(strength,idle);
        updateComparison();
        compareRow.setVisibility(result==null?View.GONE:View.VISIBLE);
        boolean canRetry=!op.id.equals("garment")&&!feedback.isEmpty()&&!noChange&&result==null&&original!=null;
        generate.setVisibility(requiresBrush()||brushChanged||canRetry?View.VISIBLE:View.GONE);
        generate.setText(requiresBrush()||brushChanged?"칠한 곳 적용":"다시 시도");
        enabled(generate,idle&&original!=null&&inputsReady()&&(!requiresBrush()||frame.hasApplyRegion()));
        boolean canSave=idle&&!batchFinished&&(accepted!=null||noChange&&batch)&&saved==null;
        enabled(save,canSave);
        enabled(backgroundKey,!saving&&inputsReady()&&(!requiresBrush()||frame.hasApplyRegion()));
        save.setText(saving?"저장 중…":batchFinished||saved!=null?"저장 완료":batch?inputs.size()+"장 저장":"사본 저장");
        save.setBackground(Skin.button(this,canSave?Skin.STUDIO_ACCENT:Skin.PANEL,canSave?0:Skin.LINE,14));
        save.setTextColor(canSave?Skin.STUDIO_ON_ACCENT:Skin.MUTED);
        String message=feedback;
        if(saving)message="편집한 사진을 저장하고 있어요…";
        else if(loading)message="사진을 여는 중…";
        else if(busy)message=suggestion?"밝기와 주변 배경을 살펴보고 있어요…":op.id.equals("clean")?"주변 사람과 작은 얼룩을 찾고 있어요…":"사진을 처리하고 있어요…";
        else if(message.isEmpty()){
            if(batchFinished||saved!=null)message="갤러리의 편집본에서 볼 수 있어요.";
            else if(result!=null&&suggestion){
                String edits=suggestedTone&&suggestedCleanup?"밝기·색감 보정과 배경 정리":suggestedCleanup?"배경 정리":"밝기·색감 보정";
                message=batch?"첫 사진 · "+edits+"\n다른 사진은 각각 분석해요.":edits;
            }
            else if(result!=null)message=batch?"첫 사진 미리보기 · 저장하면 각 사진에 적용해요.":op.label+" 미리보기";
            else if(op.secondImage&&!inputsReady())message=firstPhoto()==null&&reference==null?"두 칸에서 사진을 한 장씩 선택해 주세요.":"빈칸을 눌러 사진을 추가해 주세요.";
            else if(requiresBrush())message=op.id.equals("repair")?"지울 곳을 손가락으로 칠해 주세요.":"사진에서 적용할 곳을 칠해 주세요.";
            else if(op.id.equals("clean"))message="주변 사람과 작은 얼룩을 자동으로 찾아요.";
            else message=op.label;
        }
        if(!message.contentEquals(status.getText()))status.setText(message);
        frame.invalidate();
    }
    private void render(){
        main.removeCallbacks(previewAfterAdjustment);
        if(closed||busy||original==null||!inputsReady())return;Bitmap mask=paintMode()?frame.mask():null;
        if(paintMode()&&mask==null&&!op.patch()&&!op.id.equals("people")){toast("사진 위에 영역을 칠해 주세요");return;}
        busy=true;refresh();AiEditOperation tool=op;Uri first=inputs.get(0),second=reference;int power=amount;String region=scope;Bitmap referenceMask=op.patch()?refMask:op.id.equals("people")?frame.mask(true):null;
        android.util.DisplayMetrics display=getResources().getDisplayMetrics();int w=display.widthPixels,h=display.heightPixels;
        Context app=getApplicationContext();
        worker.execute(()->{
            String job=StudioWork.start(app,tool.label,first);
            byte[] bytes=null;Bitmap image=null;String issue=null;boolean unchanged=false;
            boolean tone=false,cleanup=false;
            try{
                if(tool.id.equals("suggest")){
                    StudioEffects.Suggestion proposal=StudioEffects.suggest(app,first,power);
                    bytes=proposal.bytes;tone=proposal.tone;cleanup=proposal.clean;
                }else bytes=StudioEffects.render(app,tool,first,second,power,region,mask,referenceMask,w,h);
                image=AiPhotoFiles.preview(bytes);
            }
            catch(StudioAuto.NoChange e){unchanged=true;issue=e.getMessage();}
            catch(Exception|LinkageError|OutOfMemoryError e){issue=error(e);}
            finally{if(mask!=null)mask.recycle();if(tool.id.equals("people")&&referenceMask!=null)referenceMask.recycle();}
            StudioWork.finishPreview(app,job);
            final byte[] ready=bytes;Bitmap bmp=image;String fail=issue;boolean keepOriginal=unchanged,appliedTone=tone,appliedCleanup=cleanup;
            main.post(()->{if(closed){if(bmp!=null)bmp.recycle();return;}busy=false;invalidateResult();
                if(fail!=null){feedback=fail;noChange=keepOriginal;refresh();return;}
                suggestedTone=appliedTone;suggestedCleanup=appliedCleanup;brushChanged=false;accepted=ready;result=bmp;frame.photos(original,result);compare.setProgress(100);
                prefs().edit().putString("recent",tool.id).apply();refresh();
            });
        });
    }
    private void chooseBackgroundEdit(){
        if(!inputsReady()||saving)return;
        new AlertDialog.Builder(this).setTitle("백그라운드 편집")
                .setItems(new String[]{"휴대폰 · 표준", "휴대폰 · 고화질", "Gemini API", "GPT 이미지 API"},(d,which)->{
                    if(which<2)startBackgroundEdit(which==1,null,null,null);
                    else if(batch)toast("외부 AI 편집은 한 장 또는 두 장 합성에서 사용할 수 있어요.");
                    else providerEdit(which==2);
                }).show();
    }
    private void providerEdit(boolean gemini){
        String provider=gemini?"Gemini":"OpenAI";
        LinearLayout fields=new LinearLayout(this);fields.setOrientation(LinearLayout.VERTICAL);
        fields.setPadding(dp(20),0,dp(20),0);
        EditText key=new EditText(this);key.setHint(provider+" API 키");
        key.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        EditText prompt=new EditText(this);prompt.setHint("편집 요청");prompt.setText(op.label);
        fields.addView(key);fields.addView(prompt);
        new AlertDialog.Builder(this).setTitle(provider+"로 편집")
                .setMessage("선택한 사진과 요청을 "+provider+"에 전송합니다. API 사용료가 발생할 수 있습니다. 키는 이번 작업에만 사용합니다.")
                .setView(fields).setNegativeButton("취소",null).setPositiveButton("전송", (d,i)->{
                    String secret=key.getText().toString().trim(),request=prompt.getText().toString().trim();
                    key.setText("");
                    if(secret.isEmpty()||request.isEmpty()){toast("API 키와 편집 요청을 입력해 주세요");return;}
                    startBackgroundEdit(true,gemini?"gemini":"openai",secret,request);
                }).show();
    }
    private void startBackgroundEdit(boolean high,String provider,String key,String prompt){
        AiEditOperation tool=op;
        List<Uri> photos=batch?new ArrayList<>(inputs):Collections.singletonList(firstPhoto());
        Uri second=reference;
        int power=amount;
        String region=scope;
        int width=getResources().getDisplayMetrics().widthPixels,height=getResources().getDisplayMetrics().heightPixels;
        Runnable enqueue=()->{
            Bitmap strokes=provider==null&&paintMode()?frame.mask():null;
            Bitmap auxiliary=null;
            if(provider==null&&tool.patch()&&refMask!=null)auxiliary=refMask.copy(Bitmap.Config.ARGB_8888,false);
            if(provider==null&&tool.id.equals("people"))auxiliary=frame.mask(true);
            Bitmap mask=auxiliary;
            try{
                StudioBackgroundService.start(this, app->{
                    try{
                        int stored=0,unchanged=0,failed=0;
                        for(Uri photo:photos){
                            if(Thread.currentThread().isInterrupted())break;
                            try{
                                byte[] image=provider==null
                                        ?StudioEffects.render(app,tool,photo,second,power,region,strokes,mask,width,height,high?3072:1600)
                                        :StudioExternalEdit.render(app,provider,key,prompt,photo,tool.secondImage?second:null);
                                AiPhotoFiles.publish(app,image,tool.id);stored++;
                            }catch(StudioAuto.NoChange e){unchanged++;}
                            catch(Exception|LinkageError|OutOfMemoryError e){failed++;}
                        }
                        return stored+"장 저장"+(unchanged==0?"":" · 원본 유지 "+unchanged+"장")+(failed==0?"":" · 실패 "+failed+"장");
                    }finally{if(strokes!=null)strokes.recycle();if(mask!=null)mask.recycle();}
                });
                toast("편집을 시작했어요. 결과는 갤러리의 편집본에서 볼 수 있어요.");
            }catch(RuntimeException e){
                if(strokes!=null)strokes.recycle();if(mask!=null)mask.recycle();
                toast("백그라운드 편집을 시작하지 못했어요.");
            }
        };
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED
                &&!prefs().getBoolean("askedEditNotifications",false)){
            prefs().edit().putBoolean("askedEditNotifications",true).apply();
            pendingBackgroundEdit=enqueue;
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},814);
        }else enqueue.run();
    }
    private Runnable pendingBackgroundEdit;
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==814&&pendingBackgroundEdit!=null){
            Runnable start=pendingBackgroundEdit;pendingBackgroundEdit=null;start.run();
        }
    }
    private static String error(Throwable e){return e instanceof java.io.IOException&&e.getMessage()!=null?e.getMessage():"사진을 처리할 수 없어요. 다른 사진을 선택해 주세요";}
    private void save(){
        if(busy||batchFinished||saved!=null||accepted==null&&!(noChange&&batch))return;
        busy=true;saving=true;refresh();
        final Context app=getApplicationContext();byte[] firstResult=accepted;AiEditOperation tool=op;
        final String region=scope;final int power=amount;final Uri second=reference;
        List<Uri> photos=batch?new ArrayList<>(inputs):Collections.singletonList(inputs.get(0));
        Set<Uri> doneBefore=new HashSet<>(batchDone);
        android.util.DisplayMetrics dm=getResources().getDisplayMetrics();int w=dm.widthPixels,h=dm.heightPixels;
        worker.execute(()->{
            int count=0,unchanged=0,failed=0;Uri last=null;Set<Uri> completed=new HashSet<>();
            for(int i=0;i<photos.size()&&!Thread.currentThread().isInterrupted();i++){
                Uri from=photos.get(i);
                if(doneBefore.contains(from))continue;
                String job=StudioWork.start(app,tool.label+" 저장",from);
                try{
                    byte[] output=i==0?firstResult:StudioEffects.render(app,tool,from,second,power,region,null,w,h);
                    if(output==null)throw new StudioAuto.NoChange("원본 유지");
                    last=AiPhotoFiles.publish(app,output,tool.id);
                    completed.add(from);count++;StudioWork.update(app,job,tool.label,from,last,false);
                }catch(StudioAuto.NoChange e){completed.add(from);unchanged++;StudioWork.update(app,job,"원본 유지",from,null,false);}
                catch(Exception|LinkageError|OutOfMemoryError e){failed++;StudioWork.update(app,job,tool.label+" · "+error(e),from,null,false);}
                int progress=i+1;main.post(()->{if(!closed)status.setText(progress+" / "+photos.size()+"장 처리");});
            }
            int writes=count,kept=unchanged,errors=failed;Uri output=last;
            main.post(()->{
                if(closed)return;
                busy=false;saving=false;batchDone.addAll(completed);
                batchFinished=errors==0;
                if(batchFinished)saved=output;
                feedback=writes+"장 저장"+(kept==0?"":" · "+kept+"장 원본 유지")+(errors==0?"":" · 실패 "+errors+"장. 저장을 다시 눌러 주세요.");
                refresh();
            });
        });
    }
    @Override public void onBackPressed(){if(mayLeave())super.onBackPressed();}
    @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);
        ArrayList<String> ids=new ArrayList<>();for(Uri uri:inputs)ids.add(uri.toString());
        b.putStringArrayList("inputs",ids);b.putBoolean("expanded",expanded);b.putString("tool",op.id);b.putString("scope",scope);b.putInt("amount",amount);b.putParcelable("reference",reference);}
    @Override protected void onDestroy(){closed=true;main.removeCallbacks(previewAfterAdjustment);worker.shutdownNow();if(photoPair!=null)photoPair.close();if(frame!=null)frame.photos(null,null);if(original!=null)original.recycle();if(result!=null)result.recycle();super.onDestroy();}
}
