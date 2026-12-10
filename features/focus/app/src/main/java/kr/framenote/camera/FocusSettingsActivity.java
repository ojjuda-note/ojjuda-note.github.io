package kr.framenote.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.util.LruCache;
import android.view.ViewGroup;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;

/** Camera preferences, locally available help and the official Ojjuda service links. */
public class FocusSettingsActivity extends Activity {
    private static final String SITE = "https://ojjuda.kr";
    private SharedPreferences prefs;
    private LinearLayout content;
    private LinearLayout expandedGroup;

    private ReferenceImport importer;
    private LinearLayout referenceCard;
    private TextView importProgress;
    private final ExecutorService thumbnails=Executors.newSingleThreadExecutor();
    private final LruCache<Long,Bitmap> thumbnailCache=new LruCache<>(36);

    private final ReferenceImport.Listener importListener=this::referenceState;
    private static final int PICK_REFERENCE=72,PICK_FOLDER=73;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        ScreenDirection.saved(this).apply(this);
        String owner = getIntent().getStringExtra("preferences");
        if (owner == null) {
            owner = new android.content.ComponentName(this, MainActivity.class).getShortClassName();
            if (owner.startsWith(".")) owner = owner.substring(1);
        }
        prefs = getSharedPreferences(owner, MODE_PRIVATE);
        getWindow().setStatusBarColor(Skin.PAPER);
        getWindow().setNavigationBarColor(Skin.PAPER);
        LinearLayout page = column();
        page.setBackgroundColor(Skin.PAPER);
        setContentView(page);
        if (Build.VERSION.SDK_INT >= 35) page.setOnApplyWindowInsetsListener((v,i) -> {
            android.graphics.Insets z = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            v.setPadding(z.left,z.top,z.right,z.bottom); return i;
        });

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(8),dp(5),dp(18),dp(5));
        ImageButton back = Skin.tool(this,R.drawable.ic_back,"카메라로 돌아가기");
        back.setColorFilter(Skin.BLACK);
        back.setOnClickListener(v -> finish());
        header.addView(back,dp(48),dp(48));
        header.addView(Skin.text(this,"설정",26,Skin.BLACK,true));
        page.addView(header,-1,-2);
        ScrollView scroll = new ScrollView(this);
        scroll.setId(R.id.focus_settings_scroll);
        scroll.setFillViewport(true);
        page.addView(scroll,-1,-1);
        content = column(); content.setPadding(dp(18),dp(8),dp(18),dp(28)); scroll.addView(content);

        String restore = state == null ? null : state.getString("expandedGroup");
        LinearLayout menu = card();
        LinearLayout options = category(menu,"촬영·저장",restore);
        TextView storage = linkButton(storageLabel(),v -> chooseStorage((TextView)v));
        options.addView(storage,-1,-2);
        TextView framing = linkButton(framingLabel(), v -> {
            AlertDialog.Builder picker = PreviewFraming.picker(this, () -> ((TextView)v).setText(framingLabel()));
            Skin.bottomDialog(this, picker.create());
        });
        options.addView(framing,-1,-2);
        link(options,"포커스 갤러리",() -> FocusGalleryActivity.open(this));
        link(options,"갤러리 사진 상세보정",() -> DetailEditActivity.open(this,null));
        link(options,"화면·인물 보정",this::pictureOptions);
        link(options,"셔터·촬영 안내",this::assistOptions);

        referenceCard = category(menu,"참고 사진",restore);
        importer=ReferenceImport.shared;
        importer.listener=importListener;
        referenceState(false);
        importer.resume(getApplicationContext(),prefs);

        LinearLayout help = category(menu,"도움말·앱 정보",restore);
        link(help,"촬영·저장 사용법",() -> info("촬영·저장 사용법",
                "포커스로 찍으면 원본을 보관하고, 촬영이 끝나면 밝기와 색감을 자동으로 맞춰 갤러리에 저장해요. 최근 사진에는 보정한 결과가 먼저 보여요. 구도 점수가 90% 이상이고 초점·밝기·흔들림이 안정되면 첫 장을 바로 찍어요. 이후에는 최소 0.5초 간격으로 찍어요. 셔터 버튼을 누르면 직접 찍을 수 있어요.\n\n왼쪽 위 색감 버튼을 누르면 필터 목록이 열리고, 하나를 고르면 다시 접혀요.\n\n오른쪽 아래 줌 버튼을 누르면 막대가 위로 열려요. 배수를 누르거나 막대를 위아래로 밀어 조절하세요. 자동 줌을 누르면 카메라가 다시 배율을 정해요. 셔터 옆 ‘동영상’을 누르고 빨간 버튼을 누르면 녹화해요. 자동 색보정을 지원하는 카메라에서는 조명이 바뀔 때 밝기와 색감이 서서히 조절돼요. 사진 셔터를 길게 누르면 바로 동영상 녹화를 시작해요. 손을 떼도 계속 녹화되고, 빨간 정지 버튼을 누르면 저장돼요.\n\n여러 사람 중 주인공을 고르려면 미리보기의 얼굴이나 상반신을 터치하세요. 설정의 ‘촬영·저장’에서 사진 저장 방식을 ‘보정본 저장 후 보기 · 추가 편집’로 바꾸면 보정본이 먼저 열려요. ‘추가 편집 보기’를 눌러 추천 사진을 옆으로 넘겨 보고, 저장할 사진은 오른쪽 위의 원을 눌러 체크하세요. 크게 보기에서 원본과 비교할 수 있어요. 선택한 사진은 갤러리의 오쭈다포커스 앨범에 저장돼요. 촬영 화면의 최근 사진을 길게 누르면 보관 중인 촬영본을 다시 열거나 삭제할 수 있어요."));
        link(help,"상황별 촬영 팁",this::openTips);
        link(help,"자동 보정은 어떻게 하나요?",() -> info("자동 보정",
                "휴대폰에서 장면과 자세를 알아보고 밝기와 색을 측정해요. 자동 색감에서는 풍경·음식·전신 착장·카페 실내·숙소 객실·별장형 외관에 맞는 범위에서 조절하고, 이미 자연스러우면 그대로 둬요. 의류 모델컷과 비슷한 장면에서는 옷 색과 질감을 살린 사진도 추천해요. 서 있는 전신이 잘 보이면 머리와 신발 여백을 함께 맞춰요. 단풍길·트리·착장·2인 사진은 인물 배치와 배경의 명암·색감을 참고 사진과 비교해 추천해요.\n\n배율과 저장할 구도는 포커스가 조절해요. 휴대폰을 움직여야 할 때는 화면에 방향을 알려드려요.",
                "참고 작품 보기",this::showStudyCredits));
        link(help,"개인정보 보호",this::privacy);
        link(help,"오쭈다 서비스 이용약관",() -> web("/terms.html"));
        link(help,"문의하기",() -> launch(new Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:mj830417@gmail.com"))));

        link(help,"촬영 상태",this::captureStatus);
        link(help,"오쭈다 소개",() -> info("오쭈다 소개",
                "오쭈다포커스는 휴대폰 안에서 구도와 밝기를 분석해 사진과 동영상 촬영을 돕는 카메라예요.\n\n버전 "+BuildConfig.VERSION_NAME+" · 제작 정민준(오쭈다)"));

        link(help,"앱 다운로드",this::openDownloads);

        section("오쭈다");
        banner("아지트","우리 모임의 파티룸",R.drawable.service_agit,0xff24364a,"/world.html?tab=hub");
        banner("공원","익명 카드로 나누는 일상",R.drawable.service_park,0xff244139,"/park/");
        banner("파장","만 19세 이상 · 질문으로 만나는 소개팅",R.drawable.service_pajang,0xff40324d,"/features/pajang/");
    }

    private LinearLayout category(LinearLayout menu,String title,String restore) {
        LinearLayout rows = column();
        TextView button = linkButton(title,() -> {
            boolean open = rows != expandedGroup;
            if (expandedGroup != null) setExpanded(expandedGroup,false);
            if (open) setExpanded(rows,true);
        });
        rows.setTag(button);
        menu.addView(button,-1,-2);
        rows.setPadding(dp(8),0,0,dp(4));
        menu.addView(rows,-1,-2);
        setExpanded(rows,title.equals(restore));
        return rows;
    }

    private void setExpanded(LinearLayout rows,boolean open) {
        TextView button = (TextView)rows.getTag();
        rows.setVisibility(open ? View.VISIBLE : View.GONE);
        if (open) expandedGroup = rows;
        else if (expandedGroup == rows) expandedGroup = null;
        button.setContentDescription(button.getText() + (open ? " 접기" : " 펼치기"));
        int icon = open ? R.drawable.ic_expand : R.drawable.ic_right;
        button.setCompoundDrawablesRelative(null,null,Skin.icon(this,icon,Skin.SECONDARY,16),null);
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (expandedGroup != null) {
            TextView button = (TextView)expandedGroup.getTag();
            out.putString("expandedGroup",button.getText().toString());
        }
    }

    private enum StorageMode {
        GALLERY("보정본 바로 저장",false,false),
        GALLERY_REVIEW("보정본 저장 후 보기",false,true),
        CHOOSE_LATER("보정본 저장 · 추가 편집 보관",true,false),
        CHOOSE_NOW("보정본 저장 후 보기 · 추가 편집",true,true);

        final String label;
        final boolean chooseEdits, review;
        StorageMode(String label,boolean chooseEdits,boolean review) {
            this.label=label; this.chooseEdits=chooseEdits; this.review=review;
        }
    }

    private StorageMode storageMode() {
        boolean choose = prefs.getBoolean("chooseEdits",false);
        boolean review = prefs.getBoolean("autoReview",false);
        if (choose) return review ? StorageMode.CHOOSE_NOW : StorageMode.CHOOSE_LATER;
        return review ? StorageMode.GALLERY_REVIEW : StorageMode.GALLERY;
    }
    private String storageLabel() { return "사진 저장 방식 · " + storageMode().label; }

    private void chooseStorage(TextView button) {
        StorageMode[] modes = StorageMode.values();
        String[] labels = new String[modes.length];
        for (int i=0;i<modes.length;i++) labels[i] = modes[i].label;
        Skin.bottomDialog(this,new FocusMenu(this,"사진 저장 방식")
                .setSingleChoiceItems(labels,storageMode().ordinal(),(dialog,index) -> {
                    StorageMode mode = modes[index];
                    prefs.edit().putBoolean("chooseEdits",mode.chooseEdits)
                            .putBoolean("autoReview",mode.review).apply();
                    button.setText(storageLabel());
                    dialog.dismiss();
                }).setNegativeButton("닫기",null).create());
    }

    private void pictureOptions() {
        LinearLayout rows = column();
        toggle(rows,"가로 사진을 16:9로 촬영·저장","wideLandscapePhoto");
        toggle(rows,"셀카를 미리보기 방향으로 저장","mirrorSelfie");
        toggle(rows,"복잡한 인물 배경 부드럽게","blur");
        toggle(rows,"얼굴 결·윤곽 살짝 보정","naturalFace");
        toggle(rows,"전신 비율 살짝 보정","naturalProportions");
        stylePicker(rows,"얼굴 보정 스타일","faceFinishStyle",new String[]{"한국식 내추럴 · 자동","남성형","여성형"},0);
        stylePicker(rows,"체형 보정",Proportions.STYLE_KEY,Proportions.STYLE_NAMES,Proportions.BALANCED);
        if(PersonalRetouch.remembered(prefs)){
            TextView reset=linkButton("기억한 보정 강도 초기화",view->{
                PersonalRetouch.reset(prefs);
                view.setVisibility(View.GONE);
                Toast.makeText(this,"기본 보정 강도로 돌아왔어요.",Toast.LENGTH_SHORT).show();
            });
            rows.addView(reset,-1,-2);
        }
        showOptions("화면·인물 보정",rows);
    }

    private void stylePicker(LinearLayout rows,String title,String key,String[] styles,int first) {
        int index=Math.max(0,Math.min(styles.length-1,prefs.getInt(key,first)-first));
        TextView row=linkButton(title+" · "+styles[index],view -> {
            int current=Math.max(0,Math.min(styles.length-1,prefs.getInt(key,first)-first));
            Skin.bottomDialog(this,new FocusMenu(this,title)
                    .setSingleChoiceItems(styles,current,(dialog,choice) -> {
                        prefs.edit().putInt(key,first+choice).apply();
                        ((TextView)view).setText(title+" · "+styles[choice]);
                        dialog.dismiss();
                    }).setNegativeButton("닫기",null).create());
        });
        rows.addView(row,-1,-2);
    }

    private void assistOptions() {
        LinearLayout rows = column();
        toggle(rows,"셀카 손바닥 셔터 · 3초","palmShutter",false);
        toggle(rows,"촬영 중 상황별 팁","fieldTips");
        toggle(rows,"구도 음성 안내","spokenGuide",false);
        toggle(rows,"구도가 맞으면 진동","framingVibration",false);
        toggle(rows,"연사가 끝나면 대표 컷 보기","burstBestReview",false);
        showOptions("셔터·촬영 안내",rows);
    }

    private void showOptions(String title,LinearLayout rows) {
        ScrollView scroll = new ScrollView(this);
        scroll.addView(rows);
        Skin.bottomDialog(this,new FocusMenu(this,title).setView(scroll).setPositiveButton("닫기",null).create());
    }

    private void captureStatus() {
        info("촬영 상태","최근 촬영 시간\n"+CaptureTiming.read(prefs)+"\n\n최근 촬영음\n"
                +ShutterSound.lastPlayback(this)+"\n\nAI 처리 장치\n자세 · "+HardwareModel.status(this,InferenceCheck.Task.POSE)
                +"\n장면 · "+HardwareModel.status(this,InferenceCheck.Task.SCENE)
                +"\n어두운 장면 보정 · "+HardwareModel.status(this,InferenceCheck.Task.LOW_LIGHT)
                +"\n인물 윤곽 · "+HardwareModel.status(this,InferenceCheck.Task.MASK));
    }

    private void openDownloads() {
        LinearLayout downloads = column();
        TextView firstInstall = Skin.text(this,"처음 설치할 때는 등록된 Google 계정으로 먼저 ‘참여’를 눌러 주세요.",13,Skin.SECONDARY,false);
        firstInstall.setPadding(dp(16),dp(14),dp(16),dp(6));
        downloads.addView(firstInstall,-1,-2);
        downloadRow(downloads,"오쭈다포커스","kr.framenote.camera.studio");
        showOptions("앱 다운로드",downloads);
    }

    private void referenceState(boolean failed){
        if(importer.busy && importProgress!=null){importProgress.setText(importer.status);return;}
        referenceCard.removeAllViews();importProgress=null;
        if(importer.busy){
            importProgress=Skin.text(this,importer.status,14,Skin.SECONDARY,false);
            importProgress.setPadding(dp(16),dp(13),dp(16),0);
            referenceCard.addView(importProgress,-1,-2);
            link(referenceCard,"등록 중지",importer::cancel);
            communityControls();
            return;
        }
        int count;
        try{count=ReferenceAlbum.get(this).count();}
        catch(android.database.sqlite.SQLiteException e){info("참고 사진","저장 목록을 열 수 없어요. 잠시 후 다시 시도해 주세요.");return;}
        ReferenceLook legacy=ReferenceLook.parse(prefs.getString(ReferenceLook.KEY,null));
        String detail=count>0?"저장한 사진 "+count+"장"+(count>1?" · 비슷한 사진의 공통 색감을 반영해요":""):
                legacy!=null?"이전 참고 설정을 사용 중이에요.":
                "사진을 추가하면 내 사진을 먼저 참고해요.";
        int defaults=DefaultLooks.load(getAssets()).size();
        if(defaults>0)detail+="\n기본 구도 "+defaults+"개 · 비슷한 장면에서 색감과 위치를 맞춰요.";
        if(!importer.status.isEmpty())detail+="\n"+importer.status;
        TextView status=Skin.text(this,detail,14,Skin.SECONDARY,false);status.setPadding(dp(16),dp(13),dp(16),0);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);referenceCard.addView(status,-1,-2);
        if(importer.waitingForFolder){
            link(referenceCard,"등록 다시 시도",()->importer.resume(getApplicationContext(),prefs));
            link(referenceCard,"등록 중지",()->importer.discardWaiting(getApplicationContext(),prefs));
        }else link(referenceCard,"참고 사진 추가",() -> Skin.bottomDialog(this,new FocusMenu(this,"참고 사진 추가")
                .setItems(new String[]{"사진 여러 장 선택","폴더째 등록"},(dialog,index) -> {
                    if (index == 0) chooseReference(); else chooseFolder();
                }).setNegativeButton("닫기",null).create()));
        if(count>0||legacy!=null||defaults>0)
            toggle(referenceCard,"촬영 화면에 참고 구도 겹쳐보기",ReferenceAlbum.OVERLAY);
        if(count>0||defaults>0)toggle(referenceCard,"비슷한 장면에 자동 적용",ReferenceAlbum.AUTO);
        if(count>0){
            if(prefs.contains(ReferenceAlbum.PIN))
                link(referenceCard,"지정한 구도 해제",()->{prefs.edit().remove(ReferenceAlbum.PIN).apply();referenceState(false);});
            link(referenceCard,"저장한 사진 보기",()->thumbnails.execute(()->{
                try{
                    List<ReferenceAlbum.SavedPhoto> list=ReferenceAlbum.get(this).photos();
                    runOnUiThread(()->{if(!isFinishing()&&!isDestroyed())openAlbum(list);});
                }catch(android.database.sqlite.SQLiteException e){runOnUiThread(()->Toast.makeText(this,"사진 목록을 열 수 없어요",Toast.LENGTH_SHORT).show());}
            }));
        }else if(legacy!=null)link(referenceCard,"참고 사진 해제",()->{
            prefs.edit().remove(ReferenceLook.KEY).apply();referenceState(false);
        });
        communityControls();
        if(failed)Toast.makeText(this,importer.status,Toast.LENGTH_LONG).show();
    }
    private static final String COMMUNITY_NOTICE="참여 후 새로 등록한 참고 사진의 밝기·색감과 화면 속 위치·크기를 몇 단계로 나눠요. 비슷한 사진끼리 평균을 낸 숫자와 이 설치에서 만든 임의 번호만 서버로 보내요. 사진 원본·축소본, 얼굴 특징, 위치 정보는 휴대폰에 남아요.\n\n같은 조건에 3개 이상의 설치가 참여하면 공동 추천에 반영해요. 등록한 사진을 지우면 통계를 다시 계산해요. 참여를 중단하면 다음 연결 때 서버의 내 기여분도 삭제해요.";
    private void communityControls(){
        referenceCard.addView(DetailConsent.options(this,true,yes->DetailConsent.saveChoice(this,yes)),-1,-2);
        referenceCard.addView(ReferenceConsent.options(this,true,yes->ReferenceConsent.saveChoice(this,yes)),-1,-2);
        toggle(referenceCard,"공동 추천 자동 사용",CommunityLearning.USE,true);
        boolean enrolled;
        try{enrolled=CommunityLearning.participating(ReferenceAlbum.get(this).getReadableDatabase());}
        catch(android.database.sqlite.SQLiteException unavailable){return;}
        if(enrolled)link(referenceCard,"공동 학습 참여 중단",()->setCommunityParticipation(false));
        else link(referenceCard,"공동 학습에 참여하기",()->Skin.bottomDialog(this,
                new FocusMenu(this,"공동 학습에 참여할까요?").setMessage(COMMUNITY_NOTICE)
                        .setNegativeButton("취소",null).setPositiveButton("동의하고 참여",(d,w)->setCommunityParticipation(true)).create()));
    }
    private void setCommunityParticipation(boolean enabled){
        try{
            CommunityLearning.setParticipation(ReferenceAlbum.get(this).getWritableDatabase(),enabled);
            CommunityLearning.schedule(this,prefs);
            if(!enabled)Toast.makeText(this,"참여를 중단했어요. 다음 연결 때 서버의 내 기여분도 삭제해요.",Toast.LENGTH_LONG).show();
            importProgress=null;referenceState(false);
        }catch(android.database.sqlite.SQLiteException e){info("공동 학습","설정을 저장하지 못했어요. 다시 시도해 주세요.");}
    }
    private void openAlbum(List<ReferenceAlbum.SavedPhoto> saved){
        GridView grid=new GridView(this);grid.setNumColumns(3);grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setPadding(dp(12),dp(8),dp(12),dp(8));grid.setHorizontalSpacing(dp(4));grid.setVerticalSpacing(dp(4));
        grid.setAdapter(new BaseAdapter(){
            public int getCount(){return saved.size();}
            public Object getItem(int position){return saved.get(position);}
            public long getItemId(int position){return saved.get(position).id;}
            public View getView(int position,View recycled,ViewGroup parent){
                ImageView image=recycled instanceof ImageView?(ImageView)recycled:new ImageView(FocusSettingsActivity.this);
                ReferenceAlbum.SavedPhoto entry=saved.get(position);
                image.setLayoutParams(new AbsListView.LayoutParams(-1,dp(104)));image.setScaleType(ImageView.ScaleType.CENTER_CROP);
                image.setTag(entry.id);image.setContentDescription(entry.label+" "+(position+1));
                Bitmap cached=thumbnailCache.get(entry.id);image.setImageBitmap(cached);
                if(cached==null)thumbnails.execute(()->{
                    Bitmap b=thumbnailCache.get(entry.id);
                    if(b==null){
                        try{b=ReferenceAlbum.get(FocusSettingsActivity.this).preview(entry.id,4);}
                        catch(android.database.sqlite.SQLiteException ignored){return;}
                        if(b!=null)thumbnailCache.put(entry.id,b);
                    }
                    final Bitmap result=b;
                    runOnUiThread(()->{if(!isDestroyed()&&Long.valueOf(entry.id).equals(image.getTag()))image.setImageBitmap(result);});
                });
                return image;
            }
        });
        AlertDialog album=new FocusMenu(this,"저장한 참고 사진").setView(grid).setNegativeButton("닫기",null).create();
        grid.setOnItemClickListener((parent,v,position,id)->{album.dismiss();showReference(saved.get(position));});
        Skin.bottomDialog(this,album);
    }
    private void showReference(ReferenceAlbum.SavedPhoto entry){
        ImageView image=new ImageView(this);image.setAdjustViewBounds(true);image.setMaxHeight(getResources().getDisplayMetrics().heightPixels/2);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setContentDescription(entry.label);
        try{image.setImageBitmap(ReferenceAlbum.get(this).preview(entry.id,1));}
        catch(android.database.sqlite.SQLiteException e){info("참고 사진","사진을 열 수 없어요.");return;}
        AlertDialog.Builder detail=new FocusMenu(this,entry.label).setView(image)
                .setNegativeButton("닫기",null).setNeutralButton("삭제",(d,w)->{
                    try{
                        String request=ReferenceAlbum.get(this).remove(entry.id);
                        ReferenceReviewClient.withdraw(this,request);
                        thumbnailCache.remove(entry.id);
                        if(prefs.getLong(ReferenceAlbum.PIN,-1)==entry.id)prefs.edit().remove(ReferenceAlbum.PIN).apply();
                        ReferenceImport.notifyChanged(prefs);CommunityLearning.schedule(this,prefs);referenceState(false);}
                    catch(android.database.sqlite.SQLiteException e){info("참고 사진","사진을 삭제하지 못했어요.");}
                });
        if(entry.hasGuide)detail.setPositiveButton("이 구도 겹쳐보기",(d,w)->{
            prefs.edit().putLong(ReferenceAlbum.PIN,entry.id).putBoolean(ReferenceAlbum.OVERLAY,true).apply();
            finish();
        });
        Skin.bottomDialog(this,detail.create());
    }
    private void chooseReference(){
        if(Build.VERSION.SDK_INT>=33){
            try{
                Intent pick=new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES).setType("image/*");
                pick.putExtra(android.provider.MediaStore.EXTRA_PICK_IMAGES_MAX,android.provider.MediaStore.getPickImagesMaxLimit());
                startActivityForResult(pick,PICK_REFERENCE);return;
            }catch(ActivityNotFoundException|SecurityException ignored){}
        }
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        try{startActivityForResult(pick,PICK_REFERENCE);}
        catch(ActivityNotFoundException|SecurityException e){Toast.makeText(this,"사진을 선택할 앱이 없어요",Toast.LENGTH_SHORT).show();}
    }
    private void chooseFolder(){
        try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),PICK_FOLDER);}
        catch(ActivityNotFoundException|SecurityException e){Toast.makeText(this,"폴더를 선택할 앱이 없어요",Toast.LENGTH_SHORT).show();}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if((request!=PICK_REFERENCE&&request!=PICK_FOLDER)||result!=RESULT_OK)return;
        List<ImportQueue.Item> items=ReferenceImport.selection(data,request==PICK_FOLDER);
        if(!items.isEmpty())ReferenceConsent.beforeImport(this,()->importer.start(getApplicationContext(),prefs,items));
    }
    @Override protected void onDestroy(){
        if(importer!=null&&importer.listener==importListener){
            importer.listener=null;
        }
        thumbnails.shutdownNow();
        super.onDestroy();
    }

    private int dp(float n) { return Skin.dp(this,n); }
    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL); return layout;
    }
    private void section(String title) {
        TextView text = Skin.text(this,title,15,Skin.DEEP,true);
        text.setAccessibilityHeading(true); text.setPadding(dp(4),dp(20),0,dp(8)); content.addView(text,-1,-2);
    }
    private LinearLayout card() {
        LinearLayout group = column();
        group.setBackground(Skin.box(this,Skin.CARD,Skin.BORDER,16));
        group.setClipToOutline(true);
        android.graphics.drawable.GradientDrawable divider = new android.graphics.drawable.GradientDrawable();
        divider.setColor(Skin.BORDER);
        divider.setSize(1,dp(1));
        group.setDividerDrawable(divider);
        group.setDividerPadding(dp(16));
        group.setShowDividers(LinearLayout.SHOW_DIVIDER_MIDDLE);
        content.addView(group,-1,-2); return group;
    }
    private void toggle(LinearLayout group,String title,String key) {
        toggle(group,title,key,true);
    }
    private void toggle(LinearLayout group,String title,String key,boolean initial) {
        Switch control = new Switch(this); control.setText(title);
        control.setTextColor(Skin.BLACK); control.setTextSize(15); control.setSwitchPadding(dp(12));
        control.setMinHeight(dp(54)); control.setPadding(dp(16),dp(8),dp(14),dp(8));
        control.setChecked(prefs.getBoolean(key,initial));
        control.setOnCheckedChangeListener((v,checked) -> {
            prefs.edit().putBoolean(key,checked).apply();
            if(CommunityLearning.USE.equals(key)||ReferenceAlbum.AUTO.equals(key))CommunityLearning.schedule(this,prefs);
        });
        group.addView(control,-1,-2);
    }
    private void link(LinearLayout group,String title,Runnable action) {
        group.addView(linkButton(title,action),-1,-2);
    }
    private String framingLabel() {
        return PreviewFraming.MENU + " · " + PreviewFraming.saved(this).label;
    }
    private TextView linkButton(String title,Runnable action) {
        return linkButton(title, v -> action.run());
    }
    private TextView linkButton(String title,View.OnClickListener action) {
        TextView text = Skin.text(this,title,15,Skin.BLACK,false);
        text.setCompoundDrawablesRelative(null,null,Skin.icon(this,R.drawable.ic_right,Skin.SECONDARY,16),null);
        text.setCompoundDrawablePadding(dp(12)); text.setPadding(dp(16),dp(9),dp(14),dp(9));
        text.setMinHeight(dp(52)); text.setBackground(Skin.button(this,Color.TRANSPARENT,0,16));
        text.setFocusable(true); text.setOnClickListener(action); return text;
    }
    private void downloadRow(LinearLayout group,String title,String packageId) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView install = linkButton(title,() -> launch(new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id="+packageId+"&hl=ko"))));
        install.setContentDescription(title+" Google Play에서 보기");
        row.addView(install,new LinearLayout.LayoutParams(0,-2,1));
        TextView join = linkButton("참여",() -> launch(new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/apps/testing/"+packageId+"?hl=ko"))));
        join.setContentDescription(title+" 비공개 테스트 참여");
        join.setCompoundDrawables(null,null,null,null);
        join.setTextColor(Skin.DEEP);
        row.addView(join,-2,-2);
        group.addView(row,-1,-2);
    }
    private void banner(String name,String caption,int art,int background,String path) {
        LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(18),0,0,0);
        row.setBackground(Skin.button(this,background,Skin.LINE,16)); row.setClipToOutline(true);
        row.setContentDescription(name+" · "+caption+" 열기"); row.setFocusable(true);
        row.setOnClickListener(v -> web(path));
        LinearLayout copy = column(); copy.setPadding(0,dp(12),dp(6),dp(12));
        copy.addView(Skin.text(this,name,20,Skin.LIGHT,true));
        copy.addView(Skin.text(this,caption,13,0xffe0e5e1,false));
        copy.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        ImageView image = new ImageView(this); image.setImageResource(art);
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(image,dp(92),dp(78));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1,-2);
        params.topMargin=dp(8); content.addView(row,params);
    }
    @SuppressWarnings("deprecation") private void openTips() {
        Intent intent = getIntent().getParcelableExtra("tips");
        if (intent == null) intent = new Intent(this,TipsActivity.class);
        intent.setClass(this,TipsActivity.class); intent.putExtra("fromSettings",true); startActivity(intent);
    }
    private void privacy() {
        AlertDialog.Builder b = new FocusMenu(this,"개인정보 보호")
                .setMessage("카메라 화면과 얼굴·자세 분석은 휴대폰 안에서 처리해요. 촬영한 원본은 갤러리에 먼저 저장하고 자동 보정한 결과를 보여줘요. 추가 편집을 켜면 편집용 촬영본은 앱 안에 보관하고, 고른 편집본을 갤러리에 따로 저장해요. 촬영 목록에서 보관한 촬영본을 삭제할 수 있어요. 동영상은 갤러리에 저장해요. 동영상 소리를 녹음할 때만 마이크를 사용하며, 오쭈다 서버로 자동 전송하지 않아요.\n\n선택한 참고 사진의 축소본과 장면·색감·구도 정보는 휴대폰의 앱 전용 공간에 저장해요. 원본의 위치 정보는 복사하지 않아요. 설정에서 저장한 사진을 삭제하면 축소본과 분석 정보가 함께 지워져요.\n\n참고 사진 검토에서 ‘예’를 선택하면 이후 새로 추가하는 참고 사진의 축소본(최대 960px)과 장면 종류·밝기·색감·인물 위치·크기 정보를 검토 담당자에게 보내요. 위치·촬영 기기 같은 원본 메타데이터는 지운 뒤 보내요. 사진을 삭제하거나 ‘아니요’를 선택하면 서버에 남은 내 사진도 함께 철회해요. 승인한 구도·색감 정보만 공동 참고 사진 학습 자료로 보관해요.\n\n공동 추천을 사용하면 공개된 색감·구도 통계를 내려받아요. 공동 학습은 별도 동의를 받아요. "+COMMUNITY_NOTICE+"\n\n상세보정은 사진을 새 복사본으로 저장해요. ‘참고 사진’에서 AI 학습에 동의하면 이후 수동으로 상세보정해 저장한 사진의 보정 전·후 축소본과 조절값을 검토 담당자가 비교해요. 동의 여부는 언제든지 바꿀 수 있어요. 승인된 조절값은 ‘공동 추천 자동 사용’을 켠 기기의 AI 보정에 반영돼요.\n\n보정 전후 비교를 위해 최근 보정 사진의 촬영 원본과 보정값을 앱 전용 캐시에 보관해요. 최대 24장·96MiB까지 보관하며, 저장 공간이 부족하면 더 일찍 정리될 수 있어요. 휴대폰 설정에서 오쭈다포커스의 저장공간 → 캐시 삭제를 누르면 지울 수 있어요.\n\n최근 사진 정보와 촬영 설정은 앱 안에 저장해요. 사진과 동영상은 갤러리에서 삭제하고, 카메라와 마이크 권한은 휴대폰 설정에서 관리할 수 있어요.\n\n외부 브라우저로 방문한 웹사이트에는 해당 사이트의 개인정보처리방침이 적용돼요.")
                .setNeutralButton("촬영 권한",(dialog,which) -> launch(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.fromParts("package",getPackageName(),null))))
                .setNegativeButton("방침 전문",(dialog,which) -> web("/features/focus/privacy.html")).setPositiveButton("닫기",null);
        Skin.bottomDialog(this,b.create());
    }
    private void showStudyCredits(){
        java.util.ArrayList<String> names=new java.util.ArrayList<>(),pages=new java.util.ArrayList<>();
        for(String manifest:new String[]{"campaign-study.tsv","photo-study.tsv","venue-study.tsv"}) {
            try(java.io.BufferedReader reader=new java.io.BufferedReader(new java.io.InputStreamReader(
                    getAssets().open("licenses/"+manifest),java.nio.charset.StandardCharsets.UTF_8))){
                reader.readLine();
                String line;
                while((line=reader.readLine())!=null){
                    String[] row=line.split("\t",-1);
                    if(row.length<10)continue;
                    names.add(row[3].replaceFirst("^File:","")+"\n"+row[2]+" · "+row[5]);pages.add(row[4]);
                }
            }catch(java.io.IOException error){info("참고 작품","작품 목록을 열 수 없어요.");return;}
        }
        AlertDialog dialog=new FocusMenu(this,"참고 작품 · 위키미디어 공용")
                .setItems(names.toArray(new String[0]),(d,i)->launch(new Intent(Intent.ACTION_VIEW,Uri.parse(pages.get(i)))))
                .setNegativeButton("닫기",null).create();
        Skin.bottomDialog(this,dialog);
    }
    private void info(String title,String detail) { info(title,detail,null,null); }
    private void info(String title,String detail,String more,Runnable action) {
        AlertDialog.Builder b = new FocusMenu(this,title).setMessage(detail).setPositiveButton("닫기",null);
        if (more != null) b.setNeutralButton(more,(dialog,which) -> action.run());
        Skin.bottomDialog(this,b.create());
    }
    private void web(String path) { launch(new Intent(Intent.ACTION_VIEW,Uri.parse(SITE+path))); }
    private void launch(Intent intent) {
        try { startActivity(intent); }
        catch (ActivityNotFoundException|SecurityException e) { Toast.makeText(this,"연결할 앱이 없어요",Toast.LENGTH_SHORT).show(); }
    }
}
