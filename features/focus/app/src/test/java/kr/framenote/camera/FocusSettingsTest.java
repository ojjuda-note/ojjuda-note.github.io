package kr.framenote.camera;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import java.time.Duration;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class FocusSettingsTest {
    static View find(View root,String label) {
        if (root.getVisibility()!=View.VISIBLE) return null;
        if (root instanceof TextView && label.contentEquals(((TextView)root).getText())) return root;
        if (label.equals(root.getContentDescription())) return root;
        if (root instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)root;
            for (int i=0;i<group.getChildCount();i++) {
                View match=find(group.getChildAt(i),label);
                if (match!=null) return match;
            }
        }
        return null;
    }
    @Test public void cameraStartsAutomaticAndOptionalReviewChoicesSurviveAnUpdate(){
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();
            assertTrue(camera.autoOn);
            assertEquals(-1,camera.locked);
            assertEquals(0,camera.style);
            assertFalse(camera.lens.manualZoom);
            assertFalse(camera.autoReview);
            assertTrue(camera.getPreferences(0).getBoolean("cameraPermissionRequested",false));
            camera.onRequestPermissionsResult(41,new String[]{android.Manifest.permission.CAMERA},
                    new int[]{android.content.pm.PackageManager.PERMISSION_DENIED});
            camera.access(false);
            assertFalse(camera.cameraPermissionPending);
            camera.settings();
            Intent intent=Shadows.shadowOf(camera).getNextStartedActivity();
            try(ActivityController<FocusSettingsActivity> screen=Robolectric.buildActivity(FocusSettingsActivity.class,intent).setup()){
                View root=screen.get().getWindow().getDecorView();
                assertNull(find(root,"사진 저장 방식 · 보정본 바로 저장"));
                find(root,"촬영·저장").performClick();
                find(root,"사진 저장 방식 · 보정본 바로 저장").performClick();
                pick(3);
                assertNotNull(find(root,"사진 저장 방식 · 보정본 저장 후 보기 · 추가 편집"));
            }
            owner.pause().resume();
            assertTrue(camera.autoReview);
            assertTrue(camera.getPreferences(0).getBoolean("chooseEdits",false));
        }
    }
    static void pick(int index) {
        ListView list = ShadowAlertDialog.getLatestAlertDialog().getListView();
        list.performItemClick(list.getAdapter().getView(index,null,list),index,list.getItemIdAtPosition(index));
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
    }

    @Test public void categoriesKeepOneOpenAndRestoreItAfterRecreation() {
        try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup()) {
            View root=settings.get().getWindow().getDecorView();
            assertNull(find(root,"참고 사진 추가"));
            assertNull(find(root,"촬영 상태"));
            assertNull(find(root,"셔터·촬영 안내"));
            find(root,"촬영·저장").performClick();
            assertNotNull(find(root,"셔터·촬영 안내"));
            find(root,"참고 사진").performClick();
            assertNull(find(root,"셔터·촬영 안내"));
            assertNotNull(find(root,"참고 사진 추가"));
            settings.recreate();
            root=settings.get().getWindow().getDecorView();
            assertNotNull(find(root,"참고 사진 추가"));
            find(root,"참고 사진 접기").performClick();
            boolean shortcuts=find(root,"오쭈다 앱 바로가기")!=null;
            if(shortcuts){
                assertNotNull(find(root,"오쭈다 마음"));
                assertNull(find(root,"참고 사진 추가"));
                return;
            }
            assertNull(find(root,"참고 사진 추가"));
            assertNotNull(find(root,"오쭈다 마음 · 익명 카드로 나누는 일상 열기"));
        }
    }

    @Test public void openingUnifiedSettingsPreservesMixedEarlierChoices() {
        android.content.Context app=RuntimeEnvironment.getApplication();
        DetailReviewClient.setConsent(app,false);
        ReferenceReviewClient.setConsent(app,true);
        CommunityLearning.preferences(app).edit().putBoolean(ReferenceAlbum.OVERLAY,false).commit();
        try(ActivityController<FocusSettingsActivity> screen=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
            View root=screen.get().getWindow().getDecorView();
            find(root,"참고 사진").performClick();
            assertNotNull(find(root,"구도·색감 자동 적용 · 일부 적용"));
            find(root,"사진 AI 학습 · 참고 사진만").performClick();
            ShadowAlertDialog.getLatestAlertDialog().cancel();
            assertFalse(DetailReviewClient.allowed(app));
            assertTrue(ReferenceReviewClient.allowed(app));
        }
    }

    @Test public void oldStorageCombinationsKeepTheirMeaningWhenSettingsOpens() {
        String[] labels={"보정본 바로 저장","보정본 저장 후 보기","보정본 저장 · 추가 편집 보관","보정본 저장 후 보기 · 추가 편집"};
        android.content.Context context=RuntimeEnvironment.getApplication();
        android.content.SharedPreferences prefs=context.getSharedPreferences("existing-camera",0);
        Intent launch=new Intent(context,FocusSettingsActivity.class).putExtra("preferences","existing-camera");
        for(int index=0;index<labels.length;index++) {
            boolean chooseEdits=index>=2, review=index%2==1;
            prefs.edit().putBoolean("chooseEdits",chooseEdits).putBoolean("autoReview",review).commit();
            try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class,launch).setup()) {
                View root=settings.get().getWindow().getDecorView();
                find(root,"촬영·저장").performClick();
                find(root,"사진 저장 방식 · "+labels[index]).performClick();
                assertEquals(index,ShadowAlertDialog.getLatestAlertDialog().getListView().getCheckedItemPosition());
                ShadowAlertDialog.getLatestAlertDialog().cancel();
                assertEquals(chooseEdits,prefs.getBoolean("chooseEdits",!chooseEdits));
                assertEquals(review,prefs.getBoolean("autoReview",!review));
            }
        }
    }

    @Test public void settingsLinksAndExistingSwitchesWorkWithoutCameraPermission() {
        try(ActivityController<MainActivity> camera=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity app=camera.get();app.lens.front=true;
            app.getPreferences(0).edit().putBoolean("blur",false).commit();app.settings();
            Intent intent=Shadows.shadowOf(app).getNextStartedActivity();
            assertEquals(FocusSettingsActivity.class.getName(),intent.getComponent().getClassName());
            try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class,intent).setup()){
                FocusSettingsActivity screen=settings.get();View root=screen.getWindow().getDecorView();
                find(root,"촬영·저장").performClick();
                find(root,"화면·인물 보정").performClick();
                AlertDialog picture=ShadowAlertDialog.getLatestAlertDialog();
                View options=picture.getWindow().getDecorView();
                String title="얼굴 보정 스타일 · ";
                find(options,title+"한국식 내추럴 · 자동").performClick();
                pick(1);
                assertEquals(1,app.getPreferences(0).getInt("faceFinishStyle",-1));
                find(options,title+"남성형").performClick();
                pick(2);
                assertEquals(2,app.getPreferences(0).getInt("faceFinishStyle",-1));
                assertNotNull(find(options,title+"여성형"));
                find(options,"체형 보정 · 자연스러운 균형").performClick();
                pick(2);
                assertEquals(Proportions.SHOULDERS,app.getPreferences(0).getInt(Proportions.STYLE_KEY,-1));
                Switch blur=(Switch)find(options,"복잡한 인물 배경 부드럽게");
                assertFalse(blur.isChecked());blur.performClick();
                assertTrue(app.getPreferences(0).getBoolean("blur",false));
                assertNotNull(find(options,"셀카를 미리보기 방향으로 저장"));
                picture.dismiss();
                find(root,"도움말·앱 정보").performClick();
                assertNull(find(root,"오쭈다 서비스 사용법"));
                String[][] destinations={
                    {"오쭈다 라운지 · 우리 모임의 파티룸 열기","/world.html?tab=hub"},
                    {"오쭈다 마음 · 익명 카드로 나누는 일상 열기","/park/"},
                    {"오쭈다 소개팅 · 만 19세 이상 · 질문으로 만나는 소개팅 열기","/features/pajang/"},
                    {"오쭈다 서비스 이용약관","/terms.html"}
                };
                // The current settings screen uses text shortcuts instead of banners.
                boolean shortcuts=find(root,"오쭈다 앱 바로가기")!=null;
                if(shortcuts)destinations=new String[][]{
                    {"오쭈다 라운지","/world.html?tab=hub"},
                    {"오쭈다 마음","/park/"},
                    {"오쭈다 소개팅","/pajang/"},
                    {"오쭈다 별밤","/star/"},
                    {"오쭈다 건강노트","/lifetime/"},
                    {"오쭈다 서비스 이용약관","/terms.html"}
                };
                for(String[] item:destinations){
                    View link=find(root,item[0]);
                    assertNotNull(item[0],link);
                    if (link instanceof LinearLayout) {
                        LinearLayout banner=(LinearLayout)link;
                        assertNotNull(((ImageView)banner.getChildAt(1)).getDrawable());
                    }
                    assertTrue(link.performClick());
                    Intent next=Shadows.shadowOf(screen).getNextStartedActivity();
                    assertEquals(Intent.ACTION_VIEW,next.getAction());assertEquals("https://ojjuda.kr"+item[1],next.getDataString());
                }
                find(root,"개인정보 보호").performClick();AlertDialog privacy=ShadowAlertDialog.getLatestAlertDialog();
                assertTrue(privacy.isShowing());privacy.getButton(AlertDialog.BUTTON_NEGATIVE).performClick();
                Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                assertEquals("https://ojjuda.kr/features/focus/privacy.html",Shadows.shadowOf(screen).getNextStartedActivity().getDataString());
                // The camera's initial permission request is also in Robolectric's shared launch history.
                Shadows.shadowOf(screen).clearNextStartedActivities();
                if(shortcuts){
                    find(root,"오쭈다 소개").performClick();
                    Intent guide=Shadows.shadowOf(screen).getNextStartedActivity();
                    assertEquals(Intent.ACTION_VIEW,guide.getAction());
                    assertEquals("https://ojjuda.kr/guide.html#main",guide.getDataString());
                }else{
                    find(root,"오쭈다 소개").performClick();AlertDialog about=ShadowAlertDialog.getLatestAlertDialog();
                    assertTrue(about.isShowing());
                    assertNull(find(about.getWindow().getDecorView(),"제작자 소개"));
                    about.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
                    Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
                    assertNull(Shadows.shadowOf(screen).getNextStartedActivity());
                }
                find(root,"촬영·저장 사용법").performClick();assertTrue(ShadowAlertDialog.getLatestAlertDialog().isShowing());
                ShadowAlertDialog.getLatestAlertDialog().dismiss();find(root,"상황별 촬영 팁").performClick();
                Intent tips=Shadows.shadowOf(screen).getNextStartedActivity();assertEquals(TipsActivity.class.getName(),tips.getComponent().getClassName());
                assertTrue(tips.getBooleanExtra("selfie",false));
            }
        }
    }
    @Test public void downloadsOnlyOfferFocusAndOpenItsStoreAndTestPages() {
        try(ActivityController<FocusSettingsActivity> settings=Robolectric.buildActivity(FocusSettingsActivity.class).setup()){
            FocusSettingsActivity screen=settings.get();
            View root=screen.getWindow().getDecorView();
            find(root,"도움말·앱 정보").performClick();
            find(root,"앱 다운로드").performClick();
            View downloads=ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView();
            assertNull(find(downloads,"오쭈다 라운지 Google Play에서 보기"));
            assertNull(find(downloads,"오쭈다 소개팅 Google Play에서 보기"));
            assertNull(find(downloads,"오쭈다 마음 Google Play에서 보기"));
            String[][] apps={{"오쭈다 카메라","kr.framenote.camera.studio"}};
            for(String[] app:apps){
                find(downloads,app[0]+" Google Play에서 보기").performClick();
                Intent store=Shadows.shadowOf(screen).getNextStartedActivity();
                assertEquals(Intent.ACTION_VIEW,store.getAction());
                assertEquals("https://play.google.com/store/apps/details?id="+app[1]+"&hl=ko",store.getDataString());
                find(downloads,app[0]+" 비공개 테스트 참여").performClick();
                Intent join=Shadows.shadowOf(screen).getNextStartedActivity();
                assertEquals(Intent.ACTION_VIEW,join.getAction());
                assertEquals("https://play.google.com/apps/testing/"+app[1]+"?hl=ko",join.getDataString());
            }
        }
    }
    @Test public void softnessRequiresSceneStructureAndRejectsEvenOneFocusedRegion() {
        int w=240,h=320;int[] rgb=new int[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            int value=(int)(128+80*Math.sin(x*.083)*Math.cos(y*.061));rgb[y*w+x]=0xff000000|(value*0x010101);
        }
        assertTrue(LensClarity.globallySoft(rgb,w,h));
        for(int y=82;y<103;y++)for(int x=90;x<120;x++)rgb[y*w+x]=((x/3+y/4)%2==0)?0xff111111:0xffeeeeee;
        assertFalse(LensClarity.globallySoft(rgb,w,h));
        Arrays.fill(rgb,0xffdddddd);assertFalse(LensClarity.globallySoft(rgb,w,h));
    }
    @Test public void previewNoticeRequiresContinuousSoftFramesAndDisappearsOnRecovery(){
        try(ActivityController<MainActivity> camera=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity app=camera.get();app.autoOn=false;
            Vision.Result r=new Vision.Result();r.still=true;r.globallySoft=true;r.frameZoom=1;
            r.light=new Guide.Light();r.light.mean=r.light.face=.5f;
            r.p=FramingThresholdTest.portrait(.5f,.36f);r.advice=Guide.frame(0,r.p,0,0);
            for(int i=0;i<7;i++){
                ShadowSystemClock.advanceBy(Duration.ofMillis(400));r.frameTime=SystemClock.elapsedRealtime();
                ReflectionHelpers.setField(app.lens,"observedAt",r.frameTime);app.apply(r);
                assertEquals(i==6,LensClarity.MESSAGE.contentEquals(app.hint.getText()));
            }
            r.globallySoft=false;r.frameTime++;app.apply(r);assertFalse(LensClarity.MESSAGE.contentEquals(app.hint.getText()));
            r.globallySoft=true;
            for(int i=0;i<8;i++){
                ShadowSystemClock.advanceBy(Duration.ofMillis(400));r.frameTime=SystemClock.elapsedRealtime();
                ReflectionHelpers.setField(app.lens,"observedAt",r.frameTime);ReflectionHelpers.setField(app.lens,"focusScanning",true);app.apply(r);
                assertFalse(LensClarity.MESSAGE.contentEquals(app.hint.getText()));
            }
            LensClarity timer=new LensClarity();assertFalse(timer.update(true,0));assertFalse(timer.update(true,4000));assertFalse(timer.update(false,4001));
        }
    }
}
