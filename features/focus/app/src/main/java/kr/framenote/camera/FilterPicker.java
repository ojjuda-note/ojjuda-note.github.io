package kr.framenote.camera;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** One unfiltered camera frame is shared by all swatches; no per-filter photo allocations. */
final class FilterPicker {
    static Bitmap example(MainActivity camera){
        BitmapFactory.Options options=new BitmapFactory.Options();options.inSampleSize=8;
        return BitmapFactory.decodeResource(camera.getResources(),R.drawable.welcome_frame,options);
    }
    static void show(MainActivity camera){
        if(camera.saving||camera.dialogOpen)return;
        Bitmap scene=null;
        if(camera.view.isAvailable()&&camera.view.getWidth()>0&&camera.view.getHeight()>0){
            int w=camera.view.getWidth(),h=camera.view.getHeight();
            float scale=192f/Math.max(w,h);
            try{scene=camera.view.getBitmap(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));}
            catch(RuntimeException ignored){}
        }
        if(scene==null)scene=example(camera);
        final Bitmap preview=scene;
        LinearLayout body=new LinearLayout(camera);body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(camera.dp(14),0,camera.dp(14),camera.dp(6));
        CameraFilter selected=CameraFilter.fromKey(camera.style);
        TextView automatic=Skin.text(camera,"오쭈다 자동",16,selected==null?Skin.ACCENT:Skin.LIGHT,true);
        Skin.iconText(automatic,R.drawable.ic_iris,selected==null?Skin.ACCENT:Skin.MUTED,20);
        automatic.setPadding(camera.dp(14),0,camera.dp(12),0);
        automatic.setBackground(Skin.button(camera,Skin.DARK,selected==null?Skin.ACCENT:Skin.LINE,14));
        automatic.setSelected(selected==null);automatic.setFocusable(true);
        automatic.setOnClickListener(v->camera.chooseLook(0));body.addView(automatic,-1,camera.dp(48));

        final int gap=camera.dp(6);
        GridView grid=new GridView(camera);grid.setId(R.id.filter_choices);grid.setNumColumns(GridView.AUTO_FIT);
        grid.setColumnWidth(camera.dp(76));grid.setHorizontalSpacing(gap);grid.setVerticalSpacing(gap);
        grid.setPadding(0,gap,0,gap);grid.setClipToPadding(false);
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        RadioGroup families=new RadioGroup(camera);families.setOrientation(LinearLayout.HORIZONTAL);
        
        RadioButton all=familyButton(camera,families,"전체",null);
        for(CameraFilter.Family family:CameraFilter.Family.values())familyButton(camera,families,family.label,family);
        families.check(all.getId());body.addView(families,-1,camera.dp(52));
        final List<CameraFilter> filters=new ArrayList<>(Arrays.asList(CameraFilter.values()));
        grid.setAdapter(new BaseAdapter(){
            public int getCount(){return filters.size();}
            public CameraFilter getItem(int position){return filters.get(position);}
            public long getItemId(int position){return getItem(position).key;}
            public View getView(int position,View recycled,ViewGroup parent){
                FrameLayout tile=(FrameLayout)recycled;
                if(tile==null){
                    tile=new FrameLayout(camera);tile.setLayoutParams(new AbsListView.LayoutParams(-1,camera.dp(80)));
                    ImageView image=new ImageView(camera);image.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    image.setBackground(Skin.box(camera,Skin.DARK,0,9));image.setClipToOutline(true);
                    tile.addView(image,new FrameLayout.LayoutParams(-1,-1));
                    TextView name=Skin.text(camera,"",12,Skin.LIGHT,true);name.setGravity(Gravity.CENTER);
                    name.setSingleLine(true);name.setBackgroundColor(0xda151619);
                    tile.addView(name,new FrameLayout.LayoutParams(-1,camera.dp(24),Gravity.BOTTOM));
                }
                CameraFilter filter=getItem(position);
                int accent=filter==selected?Skin.ACCENT:Skin.LINE;
                tile.setPadding(camera.dp(2),camera.dp(2),camera.dp(2),camera.dp(2));
                tile.setBackground(Skin.box(camera,accent,0,11));tile.setClipToOutline(true);
                ImageView image=(ImageView)tile.getChildAt(0);image.setImageBitmap(preview);image.setColorFilter(filter.color());
                ((TextView)tile.getChildAt(1)).setText(filter.title);
                tile.setContentDescription(filter.title+(filter==selected?" · 선택됨":""));
                return tile;
            }
        });
        grid.setOnItemClickListener((parent,view,position,id)->camera.chooseLook(filters.get(position).key));
        families.setOnCheckedChangeListener((group,id)->{
            RadioButton button=group.findViewById(id);if(button==null)return;
            CameraFilter.Family family=(CameraFilter.Family)button.getTag();
            filters.clear();
            for(CameraFilter candidate:CameraFilter.values()){
                if(family==null||candidate.family==family)filters.add(candidate);
            }
            ((BaseAdapter)grid.getAdapter()).notifyDataSetChanged();
            grid.setSelection(Math.max(0,filters.indexOf(selected)));
        });
        if(selected!=null)grid.setSelection(filters.indexOf(selected));
        int height=Math.min(camera.dp(270),(int)(camera.getResources().getDisplayMetrics().heightPixels*.43f));
        body.addView(grid,-1,height);
        camera.sheet(new FocusMenu(camera,"촬영 필터").setView(body).setNegativeButton("닫기",null));
    }
    private static RadioButton familyButton(MainActivity camera,RadioGroup group,String label,CameraFilter.Family family){
        RadioButton button=new RadioButton(camera);
        button.setId(View.generateViewId());button.setTag(family);button.setText(label);
        button.setTextSize(14);button.setButtonDrawable((android.graphics.drawable.Drawable)null);
        button.setGravity(Gravity.CENTER);button.setSingleLine(true);button.setPadding(0,0,0,0);
        button.setOnCheckedChangeListener((v,checked)->{
            v.setTextColor(checked?Skin.ACCENT:Skin.MUTED);
            v.setBackground(Skin.button(camera,Skin.DARK,checked?Skin.ACCENT:Skin.LINE,12));
        });
        button.setBackground(Skin.button(camera,Skin.DARK,Skin.LINE,12));button.setTextColor(Skin.MUTED);
        RadioGroup.LayoutParams params=new RadioGroup.LayoutParams(0,-1,1f);
        if(group.getChildCount()>0)params.setMarginStart(camera.dp(5));
        params.topMargin=camera.dp(4);
        group.addView(button,params);return button;
    }
    private FilterPicker(){}
}
