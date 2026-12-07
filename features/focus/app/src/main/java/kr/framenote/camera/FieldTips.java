package kr.framenote.camera;

import android.content.Context;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class FieldTips {
    static final String[] SUBJECTS={"음식","꽃","건축","물에 비친 풍경","풍경","야경"};
    static final String[] CATEGORIES={"카페와 음식","꽃과 가까운 사물","선과 건축","반영과 물","여행과 풍경","노을과 밤"};
    static final String[] SUBJECT_KEYS={"foodlight","flowerfocus","arch","reflect","horizon","nightsteady"};
    static final class Item{
        String key,category,title,body,sourceTitle,url,search;
        Set<Integer> scenes=new HashSet<>();
    }
    final List<Item> all=new ArrayList<>();final Map<String,Item> byKey=new LinkedHashMap<>();
    static String folded(String s){return s.toLowerCase(Locale.ROOT).replaceAll("\\s+","");}
    FieldTips(Context c) throws Exception {
        StringBuilder b=new StringBuilder();try(BufferedReader r=new BufferedReader(new InputStreamReader(c.getAssets().open("tips.json"),StandardCharsets.UTF_8))){
            String line;while((line=r.readLine())!=null)b.append(line);
        }
        JSONObject data=new JSONObject(b.toString());Map<Integer,JSONObject> sources=new HashMap<>();JSONArray rows=data.getJSONArray("sources");
        for(int i=0;i<rows.length();i++){JSONObject s=rows.getJSONObject(i);sources.put(s.getInt("id"),s);}
        rows=data.getJSONArray("tips");
        for(int i=0;i<rows.length();i++){
            JSONObject j=rows.getJSONObject(i),s=sources.get(j.getInt("source"));Item t=new Item();
            t.key=j.getString("key");t.category=j.getString("category");t.title=j.getString("title");t.body=j.getString("body");t.url=s.getString("url");t.sourceTitle=s.getString("title");
            JSONArray hints=j.getJSONArray("scenes");StringBuilder search=new StringBuilder(t.title+" "+t.body+" "+t.category+" "+j.optString("tags"));
            for(int k=0;k<hints.length();k++){int ix=hints.getInt(k);t.scenes.add(ix);search.append(" ").append(Guide.NAMES[ix]);}
            t.search=folded(search.toString());byKey.put(t.key,t);all.add(t);
        }
    }
    static boolean isContext(Item t,int scene,int subject,String selected){
        if(SlowShutterScene.RAIN.tip.equals(selected)||SlowShutterScene.FIREWORKS.tip.equals(selected))return t.key.equals(selected);
        if(scene==Holiday.MODE || selected!=null&&selected.startsWith("tree_"))return t.category.equals(Holiday.CATEGORY);
        SubjectStyle style=SubjectStyle.fromSubject(subject);
        if(style!=null)return t.key.startsWith(style.key()+"_")||t.key.equals(style.key());
        if(t.key.equals(selected))return true;
        if(scene>=0)return t.scenes.contains(scene);
        return subject>=0&&subject<CATEGORIES.length&&t.category.equals(CATEGORIES[subject]);
    }
    static String subjectName(int subject){
        SubjectStyle style=SubjectStyle.fromSubject(subject);
        return style==null?(subject>=0&&subject<SUBJECTS.length?SUBJECTS[subject]:""):style.name;
    }
    static String liveKey(Vision.Result r,float roll,float shake){
        Guide.Pose p=r.p;Guide.Light l=r.light;int id=r.advice.id;
        if(r.food!=null)return r.food.tip();
        if(r.group!=null)return "groupselfie";
        if(!p.person){
            SubjectStyle style=SubjectStyle.fromSubject(r.subject);
            return style!=null?style.key():r.subject>=0&&r.subject<SUBJECT_KEYS.length?SUBJECT_KEYS[r.subject]:null;
        }
        if(shake>.40f && l.mean<.35f)return "nightsteady";
        if(Math.abs(roll)>6 && Math.abs(roll)<32 && (id==3||id==4||id==10||id==12))return "level";
        if(id!=14&&l.clipped>.06f&&Portrait.backlit(l))return "highlightfill";
        if(id!=14 && l.sky-l.face>.27f&&l.face<.43f)return "backlight";
        if(l.mean<.22f&&id!=14)return "nightface";
        if(id!=14&&l.faceBlown>.27f)return "shade";
        if(l.faceLit>.15f&&l.faceDark>.21f&&id!=14)return "dapple";
        if(l.busyBackdrop&&(id==0||id==1||id==5||id==7||id==13))return "busyhead";
        for(int j:new int[]{9,10,13,14})if(p.has(j)&&(p.p[j][0]>.955f||p.p[j][1]<.027f||p.p[j][1]>.973f))return "joint";
        if(id==6)return "track";
        if(id==14)return "profile";
        if(id==15)return "glass";
        if(id==9)return "layers";
        if(id==11)return "diagonal";
        if(id==12)return "scale";
        if(id==13)return "softtouch";
        if(id==8)return "chair";
        if(id==1)return "window";
        if(id==10)return "pole";
        if(id==3)return "lines";
        if(id==7)return "turn";
        if(id==5)return "eye";
        if(id==4)return "weight";
        if(id==2)return "corners";
        return id==0?"eye":null;
    }
    static String cue(String k){
        if(k==null)return null;
        switch(k){
            case "groupselfie":return "모두 렌즈를 봐요";
            case "busyhead":return "옆으로 한 걸음 · 머리 뒤를 단순하게";
            case "highlightfill":return "배경이 밝아요 · 얼굴을 빛 쪽으로";
            case "nightsteady":return "폰을 받치고 잠시 멈춰요";
            case "level":return "세로 격자와 기둥을 맞춰요";
            case "backlight":return "얼굴을 밝은 쪽으로 돌려요";
            case "nightface":return "가게 창빛 쪽으로 조금 이동해요";
            case "shade":return "밝은 하늘이 보이는 그늘로";
            case "dapple":return "얼굴에 고르게 빛이 드는 자리로";
            case "joint":return "손목과 무릎이 잘리지 않게";
            case "flatfood":return "접시 둘레에 여백을 조금 남겨요";
            case "tallfood":return "가장 맛있어 보이는 단면을 앞으로";
            case "food_diagonal":return "앞쪽 재료를 작은 원에 맞춰요";
            case "food_glare":return "흰 반사가 넓으면 찍는 방향을 살짝 바꿔요";
            case "food_neutral":return "접시 색을 보고 한 가지 조명을 써요";
            case "foodlight":return "접시에 옆에서 창빛이 닿게";
            case "flowerfocus":return "꽃술 하나에 초점을 맞춰요";
            case "arch":return "건물 모서리를 세로 격자에";
            case "reflect":return "낮은 각도에서 반영을 확인해요";
            case "horizon":return "하늘과 땅 중 한쪽을 넓게";
            case "track":return "걷는 속도에 맞춰 폰을 따라가요";
            case "profile":return "노을에 옆얼굴 윤곽을 담아요";
            case "glass":return "얼굴과 반영이 겹치지 않게";
            case "layers":return "잎은 눈을 가리지 않게";
            case "diagonal":return "난간이 인물 쪽으로 이어지게";
            case "scale":return "풍경의 크기를 보여줄 자리로";
            case "softtouch":return "손끝만 가볍게 볼에 대요";
            case "chair":return "앉은 상체를 조금만 돌려요";
            case "window":return "고개를 창 쪽으로 살짝 돌려요";
            case "pole":return "머리 뒤에 기둥이 겹치는지 봐요";
            case "lines":return "길의 선이 인물로 이어지게";
            case "turn":return "어깨 너머로 돌아보는 순간에";
            case "eye":return "가까운 눈이 선명한지 확인해요";
            case "weight":return "한쪽 발에 체중을 실어요";
            case "corners":return "네 모서리와 발끝을 확인해요";
            default:
                for(SubjectStyle style:SubjectStyle.STYLES)if(style.key().equals(k))return style.cue;
                for(Food.Family f:Food.FAMILIES)if(f.key.equals(k))return f.cue;
                return SelfieTips.cue(k);
        }
    }
}
