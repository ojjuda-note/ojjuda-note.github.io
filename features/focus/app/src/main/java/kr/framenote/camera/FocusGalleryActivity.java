package kr.framenote.camera;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.LruCache;
import android.util.Size;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;


/** Opt-in photo picker plus private, scoped gallery. No broad media permission or photo upload. */
public final class FocusGalleryActivity extends Activity {
    private final SystemBackGuard backGuard=new SystemBackGuard();
    private static final int PICK=701, MAX=GalleryImport.CAPACITY;
    private static final String PICKED="focus.gallery.picked";
    private final ArrayList<Item> items=new ArrayList<>();
    private final LinkedHashSet<String> selected=new LinkedHashSet<>();
    private final ExecutorService thumbs=Executors.newFixedThreadPool(2);
    private final ExecutorService scan=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final LruCache<String,Bitmap> cache=new LruCache<String,Bitmap>(48){
        protected int sizeOf(String key,Bitmap bmp){return Math.max(1,bmp.getByteCount()/65536);}
    };
    private GridView grid;private BaseAdapter adapter;
    private TextView total,edit,quickAction,more,importButton,selectButton;private boolean closed;
    private String group="all";
    private LinearLayout page,nav,bottom;
    private AlertDialog toolsDialog;
    private volatile int indexGeneration;
    private int loadGeneration;
    private boolean resumed,selecting;
    private TextView title,emptyTitle,emptyHint,emptyAction;
    private FrameLayout emptyStage;
    private boolean loaded;
    private void primary(TextView button){
        button.setBackground(Skin.button(this,Skin.STUDIO_ACCENT,0,12));
        button.setTextColor(Skin.STUDIO_ON_ACCENT);
    }
    private FrameLayout emptyGallery(){
        FrameLayout canvas=new FrameLayout(this);
        ImageView cover=new ImageView(this);
        cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        cover.setImageResource(R.drawable.welcome_frame);
        canvas.addView(cover,new FrameLayout.LayoutParams(-1,-1));
        View shade=new View(this);
        shade.setBackground(new android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x24080b08,0x51080b08,0xf416141e}));
        canvas.addView(shade,new FrameLayout.LayoutParams(-1,-1));
        LinearLayout copy=new LinearLayout(this);copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(20),dp(12),dp(20),dp(20));
        emptyTitle=text("",24,true);copy.addView(emptyTitle);
        emptyHint=text("",14,false);emptyHint.setPadding(0,dp(4),0,dp(10));copy.addView(emptyHint);
        emptyAction=action("사진 불러오기",()->{
            if(items.isEmpty())pick();
            else if(!group.equals("all")||!category.isEmpty())displayGroup("all");
            else pick();
        });
        primary(emptyAction);copy.addView(emptyAction,-2,dp(48));
        canvas.addView(copy,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        canvas.setBackground(Skin.box(this,Skin.PANEL,0,16));canvas.setClipToOutline(true);
        canvas.setVisibility(View.GONE);return canvas;
    }
    private TextView filters,editedFilter;
    private final HashMap<String,JSONObject> tags=new HashMap<>();
    private String category="",value="";
    private volatile int classifyTask;
    private final ExecutorService classifier=Executors.newSingleThreadExecutor();
    private boolean classifying;
    private static final int MAX_SELECTION=GalleryImport.SELECTION_LIMIT;
    private static boolean edited(String n){return n.startsWith("AI_")||n.startsWith("Focus_Edit_")||n.endsWith("_보정.jpg")||n.endsWith("_상세보정.jpg");}
    static void open(Context c){c.startActivity(new Intent(c,FocusGalleryActivity.class));}
    private static final class Item {
        final Uri uri;final String label;final boolean focus;long date;
        Item(Uri u,String l,boolean focus){this.uri=u;this.label=l;this.focus=focus;}
    }
    private int dp(float value){return Skin.dp(this,value);}
    private TextView text(String str,int size,boolean bold){return Skin.text(this,str,size,Skin.LIGHT,bold);}
    private TextView action(String label,Runnable click){
        TextView v=text(label,14,true);v.setGravity(Gravity.CENTER);v.setPadding(dp(11),0,dp(11),0);
        v.setMinHeight(dp(48));v.setFocusable(true);
        v.setBackground(Skin.button(this,Skin.PANEL,0,12));v.setOnClickListener(x->click.run());return v;
    }
    private LinearLayout row(){LinearLayout r=new LinearLayout(this);r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    @Override public void onCreate(Bundle state){super.onCreate(state);
        if(state!=null){
            group=state.getString("group","all");
            category=state.getString("category","");value=state.getString("value","");
            ArrayList<String> ids=state.getStringArrayList("selected");if(ids!=null)selected.addAll(ids);
            selecting=state.getBoolean("selecting",!selected.isEmpty());
        }
        page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setBackgroundColor(Skin.DARK);setContentView(page);
        if(Build.VERSION.SDK_INT>=35)page.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets z=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            v.setPadding(z.left,z.top,z.right,z.bottom);return i;
        });
        LinearLayout header=row();header.setPadding(dp(8),dp(6),dp(12),dp(6));page.addView(header,-1,-2);
        ImageButton back=Skin.tool(this,R.drawable.ic_back,"뒤로");back.setOnClickListener(v->onBackPressed());header.addView(back,dp(48),dp(48));
        title=text("갤러리",24,true);header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        selectButton=action("선택",()->{
            if(selecting)clearSelection();
            else{selecting=true;adapter.notifyDataSetChanged();updateActions();}
        });
        header.addView(selectButton,-2,-2);
        importButton=action("사진 열기",this::pick);header.addView(importButton,-2,-2);
        LinearLayout tabs=row();tabs.setPadding(dp(12),0,dp(12),0);page.addView(tabs,-1,-2);
        total=text("",13,false);total.setTextColor(Skin.MUTED);total.setPadding(dp(4),0,dp(8),0);
        total.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        tabs.addView(total,new LinearLayout.LayoutParams(0,-2,1));
        filters=action("전체",this::chooseFilter);tabs.addView(filters,-2,-2);
        editedFilter=action("편집본",()->displayGroup(group.equals("works")?"all":"works"));
        tabs.addView(editedFilter,-2,-2);
        FrameLayout photos=new FrameLayout(this);page.addView(photos,new LinearLayout.LayoutParams(-1,0,1));
        grid=new GridView(this);grid.setNumColumns(GridView.AUTO_FIT);grid.setColumnWidth(dp(102));
        grid.setVerticalSpacing(dp(5));grid.setHorizontalSpacing(dp(5));grid.setPadding(dp(12),dp(5),dp(12),dp(5));
        grid.setClipToPadding(false);grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);photos.addView(grid,new FrameLayout.LayoutParams(-1,-1));
        emptyStage=emptyGallery();FrameLayout.LayoutParams inset=new FrameLayout.LayoutParams(-1,-1);
        inset.setMargins(dp(12),dp(4),dp(12),dp(10));photos.addView(emptyStage,inset);
        adapter=new BaseAdapter(){
            @Override public void notifyDataSetChanged(){
                filteredItems=null;
                super.notifyDataSetChanged();
            }
            @Override public int getCount(){return visible().size();}
            @Override public Object getItem(int position){return visible().get(position);}
            @Override public long getItemId(int position){return position;}
            @Override public View getView(int p,View old,android.view.ViewGroup parent){
                Item item=visible().get(p);FrameLayout frame;
                ImageView photo;TextView check;
                if(old instanceof FrameLayout){frame=(FrameLayout)old;photo=(ImageView)frame.getChildAt(0);check=(TextView)frame.getChildAt(1);}
                else{frame=new FrameLayout(FocusGalleryActivity.this);frame.setBackground(Skin.box(FocusGalleryActivity.this,Skin.PANEL,0,9));
                    frame.setClipToOutline(true);photo=new ImageView(FocusGalleryActivity.this);photo.setScaleType(ImageView.ScaleType.CENTER_CROP);frame.addView(photo,new FrameLayout.LayoutParams(-1,-1));
                    check=text("",12,true);check.setGravity(Gravity.CENTER);check.setBackground(Skin.box(FocusGalleryActivity.this,0xd0202224,Skin.LIGHT,12));
                    FrameLayout.LayoutParams cb=new FrameLayout.LayoutParams(dp(28),dp(28),Gravity.TOP|Gravity.END);cb.setMargins(0,dp(5),dp(5),0);frame.addView(check,cb);
                }
                int tile=grid.getColumnWidth()>0?grid.getColumnWidth():dp(110);
                if(frame.getLayoutParams()==null || frame.getLayoutParams().height!=tile)
                    frame.setLayoutParams(new android.widget.AbsListView.LayoutParams(-1,tile));
                String key=item.uri.toString();Bitmap found=cache.get(key);
                // A selection badge refresh can rebind a tile before decoding finishes.
                android.os.CancellationSignal pending=(android.os.CancellationSignal)photo.getTag();
                if(found!=null || pending==null || pending.isCanceled() || !key.equals(frame.getTag())){
                    if(pending!=null)pending.cancel();
                    frame.setTag(key);
                    photo.setTag(null);
                    photo.setImageBitmap(found);
                    if(found==null)thumbnail(item.uri,key,photo);
                }
                boolean active=selected.contains(key);boolean starred=favorite(item);check.setVisibility(selecting||starred?View.VISIBLE:View.GONE);
                check.setBackground(Skin.box(FocusGalleryActivity.this,active?Skin.STUDIO_ACCENT:0xc0242031,selecting&&!active?Skin.LIGHT:0,14));
                check.setTextColor(active?Skin.STUDIO_ON_ACCENT:Skin.LIGHT);
                check.setText(active?String.valueOf(new ArrayList<>(selected).indexOf(key)+1):!selecting&&starred?"★":"");
                check.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                frame.setSelected(active);
                frame.setContentDescription(item.label+(starred?", 즐겨찾기":"")+(selecting?(active?", 선택됨":", 선택 안 됨"):""));
                return frame;
            }
        };
        grid.setAdapter(adapter);
        grid.setOnItemClickListener((parent,cell,position,id)->{
            Item item=visible().get(position);
            if(selecting)toggleSelection(item);
            else if(group.equals("works")||edited(item.label))viewWork(item.uri);
            else previewSuggestion(item.uri);
        });
        grid.setOnItemLongClickListener((parent,cell,position,id)->{
            selecting=true;toggleSelection(visible().get(position));return true;
        });
        bottom=row();bottom.setPadding(dp(12),dp(6),dp(12),dp(6));page.addView(bottom,-1,-2);
        bottom.setBackgroundColor(Skin.DARK);
        edit=action("추천 편집",this::openEditor);primary(edit);
        bottom.addView(edit,new LinearLayout.LayoutParams(0,-2,1));
        quickAction=action("자동 지우기",()->{
            if(selected.size()==1)studio("clean",false);
            else if(selected.size()<=2)studio("tone",false);
            else studio("auto",true);
        });
        LinearLayout.LayoutParams shortcut=new LinearLayout.LayoutParams(0,-2,1);
        shortcut.setMargins(dp(6),0,dp(6),0);bottom.addView(quickAction,shortcut);
        more=action("도구",this::showTools);more.setContentDescription("편집 도구 더보기");bottom.addView(more,-2,-2);
        nav=StudioNav.bar(this,"갤러리");page.addView(nav,-1,dp(52));
        updateActions();
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
    }
    private void displayGroup(String next){
        if(next.equals(group)&&category.isEmpty()&&!classifying)return;
        classifyTask++;classifying=false;
        group=next;category="";value="";clearSelection();
    }
    private void toggleSelection(Item item){
        String key=item.uri.toString();
        if(!selected.remove(key)){
            if(selected.size()>=MAX_SELECTION){toast("한 번에 최대 24장까지 선택할 수 있어요");return;}
            selected.add(key);
        }
        adapter.notifyDataSetChanged();updateActions();
    }
    private void clearSelection(){
        selected.clear();selecting=false;adapter.notifyDataSetChanged();updateActions();
    }
    @Override public void onBackPressed(){
        if(selecting)clearSelection();else super.onBackPressed();
    }
    private void previewSuggestion(Uri uri){
        startActivity(new Intent(this,FocusAiEditorActivity.class).setData(uri).putExtra("tool","suggest"));
    }
    private void viewWork(Uri uri){
        FrameLayout stage=new FrameLayout(this);
        ImageView image=new ImageView(this);image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setContentDescription("저장된 사진");
        stage.addView(image,new FrameLayout.LayoutParams(-1,-1));
        TextView status=text("사진을 여는 중…",14,false);status.setGravity(Gravity.CENTER);stage.addView(status,new FrameLayout.LayoutParams(-1,-1));
        int height=Math.min(dp(480),Math.round(getResources().getDisplayMetrics().heightPixels*.54f));
        LinearLayout content=new LinearLayout(this);content.addView(stage,new LinearLayout.LayoutParams(-1,height));
        AlertDialog viewer=new AlertDialog.Builder(this).setTitle("사진 보기").setView(content)
            .setNegativeButton("닫기",null).setPositiveButton("편집", (d,i)->previewSuggestion(uri)).show();
        viewer.setOnDismissListener(d->image.setImageDrawable(null));
        scan.execute(()->{
            Bitmap preview=null;
            try{preview=AiPhotoFiles.decode(getApplicationContext(),uri,1600);}catch(Exception|OutOfMemoryError ignored){}
            Bitmap result=preview;
            main.post(()->{
                if(closed||!viewer.isShowing()){if(result!=null)result.recycle();return;}
                if(result==null){status.setText("이 사진을 열 수 없어요");return;}
                image.setImageBitmap(result);status.setVisibility(View.GONE);
            });
        });
    }
    private boolean favorite(Item i){return StudioWork.prefs(this).getStringSet("photos",Collections.emptySet()).contains(i.uri.toString());}
    private void toast(String msg){Toast.makeText(this,msg,Toast.LENGTH_LONG).show();}
    @Override protected void onResume(){super.onResume();resumed=true;refresh();}
    @Override protected void onPause(){resumed=false;indexGeneration++;super.onPause();}

    // GridView asks for counts and individual rows repeatedly during a fling.
    // Keep one filtered snapshot on the UI thread until its inputs change.
    private java.util.List<Item> filteredItems;
    private java.util.List<Item> visible(){
        if(group.equals("all")&&category.isEmpty())return items;
        if(filteredItems!=null)return filteredItems;
        List<Item> out=new ArrayList<>();for(Item item:items){
            if(group.equals("works")&&!edited(item.label)||group.equals("original")&&edited(item.label)||group.equals("favorites")&&!favorite(item))continue;
            if(!category.isEmpty()){
                JSONObject meta=tags.get(item.uri.toString());if(meta==null)continue;
                if(category.equals("date")||category.equals("place")){if(!value.equals(meta.optString(category)))continue;}
                else if(!meta.optBoolean(category))continue;
            }
            out.add(item);
        }
        filteredItems=out;
        return out;
    }
    private void chooseFilter(){
        String[] labels={"전체","원본","편집본","즐겨찾기","날짜","인물 사진","장소","셀피","야경"};
        String[] groups={"all","original","works","favorites"},keys={"date","person","place","selfie","night"};
        new AlertDialog.Builder(this).setTitle("갤러리 분류").setItems(labels,(d,i)->{
            int token=++classifyTask;indexGeneration++;classifying=false;
            if(i<4){displayGroup(groups[i]);updateActions();return;}
            final String key=keys[i-4];ArrayList<Item> snapshot=new ArrayList<>(items);classifying=true;updateActions();
            classifier.execute(()->{
                Map<String,JSONObject> result=new HashMap<>();for(Item item:snapshot){
                    if(Thread.currentThread().isInterrupted()||token!=classifyTask)return;
                    result.put(item.uri.toString(),GalleryTags.get(getApplicationContext(),item.uri,item.date));
                }
                main.post(()->{if(closed||token!=classifyTask)return;classifying=false;tags.putAll(result);
                    if(!category.isEmpty())adapter.notifyDataSetChanged();
                    updateActions();
                    if(key.equals("date")||key.equals("place")){
                        TreeSet<String> values=new TreeSet<>(Collections.reverseOrder());
                        for(JSONObject j:result.values())if(j.has(key))values.add(j.optString(key));
                        if(values.isEmpty()){toast("확인할 수 있는 "+labels[i]+" 정보가 없어요");return;}
                        String[] options=values.toArray(new String[0]);new AlertDialog.Builder(this).setTitle(labels[i]).setItems(options,(di,k)->setFilter(key,options[k])).show();
                    }else setFilter(key,"");
                });
            });
        }).show();
    }
    private void setFilter(String key,String selectedValue){
        if(group.equals("all")&&category.equals(key)&&value.equals(selectedValue))return;
        group="all";category=key;value=selectedValue;clearSelection();
    }
    private void showTools(){
        if(selected.isEmpty())return;
        dismissTools();
        LinearLayout list=new LinearLayout(this);list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(16),dp(6),dp(16),dp(6));
        int n=selected.size();
        Set<String> starred=StudioWork.prefs(this).getStringSet("photos",Collections.emptySet());
        boolean unstar=starred.containsAll(selected);
        menuRow(list,unstar?"즐겨찾기 해제":"즐겨찾기에 추가",()->{
            Set<String> updated=new LinkedHashSet<>(StudioWork.prefs(this).getStringSet("photos",Collections.emptySet()));
            if(unstar)updated.removeAll(selected);else updated.addAll(selected);
            StudioWork.prefs(this).edit().putStringSet("photos",updated).apply();
            if(group.equals("favorites")&&unstar)clearSelection();
            else{adapter.notifyDataSetChanged();updateActions();}
        });
        String recent=StudioWork.prefs(this).getString("recent","");
        AiEditOperation last=AiEditOperation.of(recent);
        if(last!=null && accepts(last,n) && !recent.equals("suggest") && !recent.equals("auto") && !recent.equals("clean"))
            menuRow(list,"최근 · "+last.label,()->openTool(last));
        ArrayList<String> favorites=new ArrayList<>();
        for(AiEditOperation item:AiEditOperation.ALL)
            if(accepts(item,n) && StudioWork.prefs(this).getStringSet("styles",Collections.emptySet()).contains(item.id))favorites.add(item.id);
        if(!favorites.isEmpty())menuRow(list,"즐겨찾는 도구",()->chooseTools("즐겨찾는 도구",favorites.toArray(new String[0])));
        if(n==1){
            menuRow(list,"직접 지우기",()->studio("repair",false));
            menuRow(list,"인물 골라 지우기",()->studio("people",false));
            menuRow(list,"얼굴·체형 상세 보정",this::openDetail);
        }else menuRow(list,"배경 사람 일괄 지우기",()->studio("people",true));
        menuRow(list,"밝기·색감만 보정",()->studio("auto",n>1));
        menuRow(list,"셀피 자연 보정",()->studio("selfie",n>1));
        if(n==1)menuRow(list,"색감·조명 복사",()->studio("tone",false));
        menuRow(list,"촬영 참고 앨범에 추가",this::saveReference);
        ScrollView scroll=new ScrollView(this);scroll.addView(list);
        toolsDialog=new AlertDialog.Builder(this).setTitle("편집 도구").setView(scroll).setNegativeButton("닫기",null).create();
        toolsDialog.show();
    }
    private boolean accepts(AiEditOperation op,int count){
        return !(count>2 && op.secondImage || count>1 && (op.id.equals("repair") || op.id.equals("clean")));
    }
    private void menuRow(LinearLayout list,String label,Runnable run){
        TextView item=action(label,()->{dismissTools();run.run();});
        item.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        item.setBackground(Skin.button(this,0x00000000,0,8));
        list.addView(item,-1,-2);
    }
    private void dismissTools(){if(toolsDialog!=null){toolsDialog.dismiss();toolsDialog=null;}}
    private void openTool(AiEditOperation tool){studio(tool.id,selected.size()>1&&!tool.secondImage);}
    private void chooseTools(String heading,String[] ids){
        ArrayList<AiEditOperation> tools=new ArrayList<>();
        for(String id:ids){
            AiEditOperation item=AiEditOperation.of(id);
            if(item!=null && accepts(item,selected.size()))tools.add(item);
        }
        String[] names=new String[tools.size()];for(int i=0;i<tools.size();i++)names[i]=tools.get(i).label;
        new AlertDialog.Builder(this).setTitle(heading).setItems(names,(d,i)->openTool(tools.get(i))).show();
    }
    private void saveReference(){
        if(selected.isEmpty())return;
        ReferenceImport importer=ReferenceImport.shared;
        if(importer.busy){toast("이미 참고 사진을 등록 중이에요");return;}
        ArrayList<ImportQueue.Item> photos=new ArrayList<>();
        for(String uri:selected)photos.add(new ImportQueue.Item(Uri.parse(uri),false));
        PhotoLearning.beforeImport(this,()->{
            if(importer.busy){toast("이미 참고 사진을 등록 중이에요");return;}
            importer.start(getApplicationContext(),CommunityLearning.preferences(this),photos);
            toast("참고 사진 "+photos.size()+"장 등록을 시작했어요");
        });
    }
    private void updateActions(){
        backGuard.update(this,selecting);
        int n=selected.size(),count=visible().size();
        // The two-photo editor can start with its own picker, before any import.
        boolean emptyLibrary=loaded&&items.isEmpty()&&group.equals("all")&&category.isEmpty();
        bottom.setVisibility(n>0||emptyLibrary?View.VISIBLE:View.GONE);
        edit.setVisibility(n>0?View.VISIBLE:View.GONE);
        more.setVisibility(n>0?View.VISIBLE:View.GONE);
        edit.setText(n>1?n+"장 추천 편집":"추천 편집");
        quickAction.setText(n==1?"자동 지우기":n>2?"밝기·색감 보정":"색감·조명 복사");
        boolean empty=loaded&&count==0;
        emptyStage.setVisibility(empty?View.VISIBLE:View.GONE);
        boolean emptyWork=group.equals("works")&&category.isEmpty();
        emptyTitle.setText(emptyWork?"저장된 편집본이 없어요":items.isEmpty()?"편집할 사진을 열어 주세요":"이 분류에 사진이 없어요");
        emptyHint.setText(emptyWork?"원본에서 만든 편집 사본이 여기에 모여요.":items.isEmpty()?"오쭈다 카메라에서 찍은 사진도 여기에 모여요.":"다른 분류에서 사진을 볼 수 있어요.");
        emptyAction.setText(items.isEmpty()?"사진 열기":"전체 사진 보기");
        importButton.setVisibility(empty&&items.isEmpty()?View.GONE:View.VISIBLE);
        String groupLabel=group.equals("favorites")?"즐겨찾기":group.equals("works")?"편집본":group.equals("original")?"원본":"전체";
        String filterLabel=category.isEmpty()?groupLabel:!value.isEmpty()?value:category.equals("person")?"인물 사진":category.equals("selfie")?"셀피":"야경";
        filters.setText(classifying?"분류 중…":emptyWork?"분류 ▾":filterLabel+" ▾");
        filters.setContentDescription("사진 분류, "+filterLabel);
        editedFilter.setSelected(emptyWork);
        editedFilter.setBackground(Skin.button(this,emptyWork?Skin.STUDIO_ACCENT:Skin.PANEL,0,12));
        editedFilter.setTextColor(emptyWork?Skin.STUDIO_ON_ACCENT:Skin.LIGHT);
        editedFilter.setContentDescription(emptyWork?"편집본 선택됨, 전체 사진 보기":"편집본 보기");
        selectButton.setVisibility(count>0||selecting?View.VISIBLE:View.GONE);
        selectButton.setText(selecting?"취소":"선택");selectButton.setSelected(selecting);
        selectButton.setContentDescription(selecting?"사진 선택 취소":"사진 여러 장 선택");
        total.setText(selecting?(n==0?"사진을 선택해 주세요":n+"장 선택됨"):count>0?count+"장의 사진":"");
        total.setVisibility(selecting||count>0?View.VISIBLE:View.GONE);
    }
    private void refresh(){
        final int request=++loadGeneration;
        final String album=getString(R.string.app_name);
        scan.execute(()->{
            LinkedHashMap<String,Item> found=new LinkedHashMap<>();
            try(Cursor c=getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    new String[]{MediaStore.Images.Media._ID,MediaStore.Images.Media.DISPLAY_NAME,MediaStore.Images.Media.RELATIVE_PATH,MediaStore.Images.Media.DATE_TAKEN,MediaStore.Images.Media.DATE_ADDED},
                    null,null,MediaStore.Images.Media.DATE_ADDED+" DESC")){
                if(c!=null)while(c.moveToNext()&&found.size()<MAX){
                    String name=c.getString(1),path=c.getString(2);boolean ours=path!=null&&path.startsWith("Pictures/"+album+"/");
                    if(!ours)continue;
                    Uri u=ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,c.getLong(0));
                    Item item=new Item(u,name==null?"사진":name,true);item.date=c.getLong(3)>0?c.getLong(3):c.getLong(4)*1000L;found.put(u.toString(),item);
                }
            }catch(SecurityException|android.database.SQLException ignored){/* SAF imports still work */}
            for(String value:getPreferences(MODE_PRIVATE).getStringSet(PICKED,Collections.emptySet())){
                try{Uri u=Uri.parse(value);if(!found.containsKey(value)){Item picked=new Item(u,"가져온 사진",false);found.put(value,picked);}}
                catch(RuntimeException ignored){}
            }
            final Map<String,JSONObject> cachedTags=new HashMap<>();
            SharedPreferences metadata=getSharedPreferences("photo_tags_v1",0);
            for(Item item:found.values())try{
                String key=item.uri.toString(),json=metadata.getString(key,null);
                if(json!=null)cachedTags.put(key,new JSONObject(json));
            }catch(org.json.JSONException ignored){}
            main.post(()->{if(closed||request!=loadGeneration)return;loaded=true;tags.clear();tags.putAll(cachedTags);items.clear();items.addAll(found.values());
                selected.retainAll(found.keySet());adapter.notifyDataSetChanged();updateActions();indexMissing();
            });
        });
    }
    private void indexMissing(){
        if(!resumed||classifying)return;
        ArrayList<Item> pending=new ArrayList<>();
        for(Item item:items){
            JSONObject known=tags.get(item.uri.toString());
            if(known==null||known.optLong("stamp",-1)!=item.date)pending.add(item);
        }
        if(pending.isEmpty())return;
        int generation=++indexGeneration;
        classifier.execute(()->{
            Map<String,JSONObject> result=new HashMap<>();
            for(Item item:pending){
                if(Thread.currentThread().isInterrupted()||generation!=indexGeneration)return;
                result.put(item.uri.toString(),GalleryTags.get(getApplicationContext(),item.uri,item.date));
            }
            main.post(()->{
                if(closed||generation!=indexGeneration)return;
                tags.putAll(result);if(!category.isEmpty()){adapter.notifyDataSetChanged();updateActions();}
            });
        });
    }
    private void thumbnail(Uri uri,String key,ImageView view){
        if(closed)return;
        int tile=grid.getColumnWidth();
        int edge=Math.min(384,tile>0?tile:dp(120));
        android.os.CancellationSignal request=new android.os.CancellationSignal();
        view.setTag(request);
        thumbs.execute(()->{
            if(request.isCanceled())return;
            Bitmap result=null;
            try{
                try{result=getContentResolver().loadThumbnail(uri,new Size(edge,edge),request);}
                catch(java.io.IOException|RuntimeException ignored){/* Some providers expose only the original. */}
                if(result==null&&!request.isCanceled()&&!Thread.currentThread().isInterrupted()){
                    result=AiPhotoFiles.decode(getApplicationContext(),uri,edge);
                }
            }catch(java.io.IOException|RuntimeException|OutOfMemoryError ignored){/* This photo is unavailable. */}
            if(result==null){
                main.post(()->{if(view.getTag()==request)view.setTag(null);});
                return;
            }
            Bitmap preview=result;
            main.post(()->{
                if(closed||request.isCanceled()){preview.recycle();return;}
                cache.put(key,preview);
                if(view.getTag()==request){view.setTag(null);view.setImageBitmap(preview);}
            });
        });
    }
    private void pick(){
        PhonePhotoPicker.open(this,PICK,MAX_SELECTION);
    }
    @Override protected void onActivityResult(int request,int code,Intent result){super.onActivityResult(request,code,result);
        if(request!=PICK||code!=RESULT_OK||result==null)return;
        Set<String> refs=new LinkedHashSet<>(getPreferences(MODE_PRIVATE).getStringSet(PICKED,Collections.emptySet()));
        LinkedHashSet<String> requested=new LinkedHashSet<>();
        collectPicked(requested,result.getData());
        ClipData clips=result.getClipData();
        if(clips!=null)for(int i=0;i<clips.getItemCount();i++)collectPicked(requested,clips.getItemAt(i).getUri());
        GalleryImport batch=new GalleryImport(refs,requested);
        if(batch.message!=null)toast(batch.message);
        // A failed import must leave the current filter and selection intact.
        if(batch.accepted.isEmpty())return;
        classifyTask++;classifying=false;
        for(String key:batch.accepted){
            try{getContentResolver().takePersistableUriPermission(Uri.parse(key),Intent.FLAG_GRANT_READ_URI_PERMISSION);}
            catch(SecurityException ignored){/* Some pickers grant session access only. */}
        }
        refs.addAll(batch.accepted);
        selected.clear();selected.addAll(batch.selection);
        getPreferences(MODE_PRIVATE).edit().putStringSet(PICKED,refs).apply();
        group="all";category="";value="";refresh();
        if(selected.size()==1 && !selecting && batch.message==null){
            Uri photo=oneSelected();selected.clear();previewSuggestion(photo);
        }else selecting=true;
        adapter.notifyDataSetChanged();updateActions();
    }
    private static void collectPicked(Set<String> requested,Uri uri){
        if(uri!=null && "content".equals(uri.getScheme()))requested.add(uri.toString());
    }
    private Uri oneSelected(){if(selected.size()!=1)return null;return Uri.parse(selected.iterator().next());}
    private void openDetail(){Uri one=oneSelected();if(one!=null)DetailEditActivity.open(this,one);}
    private void openEditor(){studio("suggest",selected.size()>1);}
    private void studio(String tool,boolean batch){
        Intent intent=new Intent(this,FocusAiEditorActivity.class);
        if(selected.isEmpty()){
            AiEditOperation operation=AiEditOperation.of(tool);
            if(operation==null||!operation.secondImage)return;
        }else intent.setData(Uri.parse(selected.iterator().next()));
        intent.putStringArrayListExtra("photos",new ArrayList<>(selected));intent.putExtra("tool",tool);intent.putExtra("batch",batch);startActivity(intent);
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);
        out.putBoolean("selecting",selecting);out.putString("category",category);out.putString("value",value);out.putString("group",group);out.putStringArrayList("selected",new ArrayList<>(selected));
    }
    @Override protected void onDestroy(){backGuard.clear();closed=true;classifyTask++;indexGeneration++;dismissTools();classifier.shutdownNow();scan.shutdownNow();thumbs.shutdownNow();cache.evictAll();super.onDestroy();}
}
