package kr.framenote.camera;

import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.*;

public class TipsActivity extends Activity {
    private static final String ALL="전체", NOW="지금 장면";
    FieldTips book;
    LinearLayout base;
    ListView list;
    EditText search;
    TextView picker,count;
    LinearLayout empty;
    TextView allAction;
    int scene,subject;
    String selected,category;
    boolean context,selfie;
    private final ArrayList<FieldTips.Item> found=new ArrayList<>();
    private final BaseAdapter adapter=new BaseAdapter(){
        public int getCount(){return found.size();}
        public FieldTips.Item getItem(int i){return found.get(i);}
        public long getItemId(int i){return i;}
        public View getView(int i,View recycled,ViewGroup parent){
            Row row=recycled==null?new Row():(Row)recycled;
            row.bind(getItem(i));return row;
        }
    };
    private int d(float v){return Skin.dp(this,v);}
    private LinearLayout horizontal(){
        LinearLayout l=new LinearLayout(this);l.setGravity(Gravity.CENTER_VERTICAL);return l;
    }
    private final class Row extends FrameLayout {
        final TextView group,title,body;
        Row(){
            super(TipsActivity.this);setPadding(0,0,0,0);
            LinearLayout card=new LinearLayout(TipsActivity.this);card.setOrientation(LinearLayout.VERTICAL);card.setPadding(d(16),d(16),d(16),d(16));card.setBackground(Skin.button(TipsActivity.this,Skin.CARD,Skin.BORDER,15));addView(card);
            LinearLayout meta=horizontal();card.addView(meta,-1,-2);
            group=Skin.text(TipsActivity.this,"",12,Skin.DEEP,true);meta.addView(group,new LinearLayout.LayoutParams(0,-2,1));
            ImageView arrow=new ImageView(TipsActivity.this);arrow.setImageDrawable(Skin.icon(TipsActivity.this,R.drawable.ic_right,Skin.SECONDARY,15));meta.addView(arrow,d(17),d(17));
            title=Skin.text(TipsActivity.this,"",19,Skin.BLACK,true);title.setLetterSpacing(-.02f);title.setPadding(0,d(6),0,d(5));card.addView(title,-1,-2);
            body=Skin.text(TipsActivity.this,"",15,Skin.SECONDARY,false);body.setLineSpacing(d(3),1);card.addView(body,-1,-2);
        }
        void bind(FieldTips.Item t){group.setText(t.category);title.setText(t.title);body.setText(t.body);}
    }
    public void onCreate(Bundle state){
        super.onCreate(state);ScreenDirection.saved(this).apply(this);getWindow().setStatusBarColor(Skin.PAPER);getWindow().setNavigationBarColor(Skin.PAPER);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        base=new LinearLayout(this);base.setOrientation(LinearLayout.VERTICAL);base.setFocusableInTouchMode(true);base.setBackgroundColor(Skin.PAPER);setContentView(base);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        try{book=new FieldTips(this);}catch(Exception e){Toast.makeText(this,"팁을 열 수 없어요",Toast.LENGTH_SHORT).show();finish();return;}
        scene=getIntent().getIntExtra("scene",-1);subject=getIntent().getIntExtra("subject",-1);selected=getIntent().getStringExtra("key");
        selfie=getIntent().getBooleanExtra("selfie",false);
        context=scene>=0||subject>=0||book.byKey.containsKey(selected);category=state!=null?state.getString("category",ALL):scene==Holiday.MODE||selected!=null&&selected.startsWith("tree_")?NOW:selfie?SelfieTips.CATEGORY:context?NOW:ALL;
        LinearLayout heading=new LinearLayout(this);heading.setOrientation(LinearLayout.VERTICAL);heading.setPadding(d(19),d(4),d(19),d(18));heading.setBackgroundColor(Skin.PAPER);base.addView(heading,-1,-2);
        if(Build.VERSION.SDK_INT>=35)base.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets z=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(z.left,0,z.right,z.bottom);heading.setPadding(d(19),z.top+d(4),d(19),d(18));return i;});
        TextView back=Skin.text(this,getIntent().getBooleanExtra("fromSettings",false)?"설정":"카메라",14,Skin.SECONDARY,false);Skin.iconText(back,R.drawable.ic_back,Skin.SECONDARY,16);back.setBackground(Skin.button(this,0,0,12));back.setGravity(Gravity.CENTER_VERTICAL);heading.addView(back,-2,d(48));back.setOnClickListener(v->finish());
        TextView title=Skin.text(this,"촬영 팁",28,Skin.BLACK,true);heading.addView(title,-1,-2);

        LinearLayout filters=horizontal();filters.setPadding(d(15),0,d(15),0);base.addView(filters,-1,d(65));
        search=new EditText(this);search.setSingleLine(true);search.setTextSize(15);search.setTextColor(Skin.BLACK);search.setHintTextColor(Skin.SECONDARY);search.setHint("팁 검색");search.setContentDescription("촬영 팁 검색");
        search.setBackground(Skin.box(this,Skin.CARD,Skin.BORDER,13));search.setPadding(d(12),0,d(9),0);Skin.iconText(search,R.drawable.ic_search,Skin.SECONDARY,18);filters.addView(search,new LinearLayout.LayoutParams(0,d(48),1));
        picker=Skin.text(this,"",13,Skin.LIGHT,true);picker.setGravity(Gravity.CENTER);picker.setPadding(d(11),0,d(9),0);picker.setBackground(Skin.button(this,Skin.PANEL,0,13));
        picker.setCompoundDrawablesRelative(null,null,Skin.icon(this,R.drawable.ic_angle,Skin.AMBER,15),null);picker.setCompoundDrawablePadding(d(3));
        LinearLayout.LayoutParams pp=new LinearLayout.LayoutParams(-2,d(48));pp.leftMargin=d(7);filters.addView(picker,pp);picker.setOnClickListener(v->choose());
        count=Skin.text(this,"",13,Skin.SECONDARY,true);count.setPadding(d(18),0,d(18),d(6));base.addView(count,-1,d(30));
        list=new ListView(this);list.setDivider(new ColorDrawable(android.graphics.Color.TRANSPARENT));list.setDividerHeight(d(8));list.setSelector(new ColorDrawable(0x16313132));list.setDrawSelectorOnTop(true);list.setCacheColorHint(0);list.setClipToPadding(false);list.setPadding(d(16),0,d(16),d(12));
        base.addView(list,new LinearLayout.LayoutParams(-1,0,1));list.setAdapter(adapter);list.setOnItemClickListener((parent,v,i,id)->detail(found.get(i)));
        empty=new LinearLayout(this);empty.setOrientation(LinearLayout.VERTICAL);empty.setGravity(Gravity.CENTER);empty.setPadding(d(18),d(16),d(18),d(16));base.addView(empty,new LinearLayout.LayoutParams(-1,0,1));
        empty.addView(Skin.text(this,"다른 단어로 검색해보세요",16,Skin.SECONDARY,false));
        allAction=Skin.text(this,"전체에서 검색",14,Skin.BLACK,true);allAction.setPadding(d(16),0,d(16),0);allAction.setBackground(Skin.button(this,Skin.ACCENT,0,16));LinearLayout.LayoutParams ep=new LinearLayout.LayoutParams(-2,d(48));ep.topMargin=d(10);empty.addView(allAction,ep);
        allAction.setOnClickListener(v->{category=ALL;render();});
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int b,int c){}public void afterTextChanged(Editable e){}public void onTextChanged(CharSequence s,int st,int before,int added){render();}});
        if(state!=null)search.setText(state.getString("search",""));render();
    }
    protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);b.putString("category",category);b.putString("search",search.getText().toString());}
    void choose(){
        LinkedHashSet<String> groups=new LinkedHashSet<>();groups.add(ALL);if(context)groups.add(NOW);for(FieldTips.Item t:book.all)groups.add(t.category);
        String[] names=groups.toArray(new String[0]);AlertDialog d=new FocusMenu(this,"촬영 상황").setSingleChoiceItems(names,Arrays.asList(names).indexOf(category),(dlg,i)->{category=names[i];dlg.dismiss();render();}).create();
        Skin.bottomDialog(this,d);
    }
    void detail(FieldTips.Item t){
        AlertDialog.Builder builder=new FocusMenu(this,t.title).setMessage(t.body+"\n\n참고 자료\n"+t.sourceTitle).setNegativeButton("닫기",null);
        if(!t.url.isEmpty())builder.setPositiveButton("원문 보기",(dlg,i)->{
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(t.url)));}catch(ActivityNotFoundException e){Toast.makeText(this,"원문을 열 브라우저가 없어요",Toast.LENGTH_SHORT).show();}
        });
        Skin.bottomDialog(this,builder.create());
    }
    void render(){
        picker.setText(category);found.clear();String[] terms=search.getText().toString().trim().toLowerCase(Locale.ROOT).split("\\s+");
        for(FieldTips.Item t:book.all){
            if(category.equals(NOW)&&!FieldTips.isContext(t,scene,subject,selected))continue;
            if(!category.equals(NOW)&&!category.equals(ALL)&&!category.equals(t.category))continue;
            boolean match=true;for(String term:terms)if(!t.search.contains(term)){match=false;break;}
            if(match)found.add(t);
        }
        if(category.equals(NOW)||category.equals(SelfieTips.CATEGORY))Collections.sort(found,(a,b)->Boolean.compare(b.key.equals(selected),a.key.equals(selected)));
        String name=scene==Holiday.MODE||selected!=null&&selected.startsWith("tree_")?Holiday.NAME:"groupselfie".equals(selected)?"단체 셀카":scene>=0&&scene<Guide.NAMES.length?Guide.NAMES[scene]:FieldTips.subjectName(subject);
        count.setText((category.equals(NOW)&&!name.isEmpty()?name:category)+"  ·  "+found.size()+"개");
        list.setVisibility(found.isEmpty()?View.GONE:View.VISIBLE);empty.setVisibility(found.isEmpty()?View.VISIBLE:View.GONE);allAction.setVisibility(category.equals(ALL)?View.GONE:View.VISIBLE);
        adapter.notifyDataSetChanged();list.setSelection(0);
    }
}
