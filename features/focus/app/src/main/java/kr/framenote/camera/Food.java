package kr.framenote.camera;

import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;

final class Food {
    static final int AUTO=30, OVERHEAD=31, SIDE=32, DIAGONAL=33;
    static final String[] MODES={"음식 · 자동 추천","음식 · 위에서","음식 · 옆에서","음식 · 45°"};
    static final int TONE_BASE=1000;
    static final int STEW=34, GRILL=35, SASHIMI=36, FRIED=37, SPREAD=38;
    static final int NOODLES=39, RICE=40, SALAD=41, SAUCY=42;
    static final class Family {
        final int id,pitch,maxSat;
        final float focusY;
        final String name,examples,key,cue,composition,lighting;
        Family(int id,String name,String examples,int pitch,float focusY,int maxSat,String key,
               String cue,String composition,String lighting){
            this.id=id;this.name=name;this.examples=examples;this.pitch=pitch;this.focusY=focusY;this.maxSat=maxSat;this.key=key;
            this.cue=cue;this.composition=composition;this.lighting=lighting;
        }
    }
    // Order is shared with the offline food prompt vectors after the three general angles.
    static final Family[] FAMILIES={
        new Family(STEW,"찌개·전골","김치찌개, 된장찌개, 샤부샤부",45,.58f,1,"food_stew",
            "앞쪽 두부나 건더기에 초점을 맞춰요","국물 위 건더기가 그릇 테두리와 겹치지 않게 담아보세요.","김을 담으려면 어두운 배경에 옆뒤쪽 빛을 써보세요."),
        new Family(GRILL,"고기구이","삼겹살, 갈비, 스테이크",35,.58f,1,"food_grill",
            "노릇하게 구운 면을 앞에 놓아요","앞쪽 한 점을 비스듬히 놓아 구운 면과 단면을 함께 보여주세요.","옆빛이 고기 표면을 스치게 해 구운 결을 살려보세요."),
        new Family(SASHIMI,"회·생선 단면","광어회, 연어회, 참치회",30,.56f,0,"food_sashimi",
            "앞쪽 한 점의 단면을 작은 원에 맞춰요","회 한 점의 단면을 앞에 두고 나머지는 뒤로 사선이 되게 담아보세요.","부드러운 옆빛을 써서 흰 살의 투명함과 연어의 결을 살려보세요."),
        new Family(FRIED,"치킨·튀김","프라이드치킨, 돈가스, 새우튀김",40,.57f,1,"food_fried",
            "튀김옷의 결이 보이는 조각을 앞으로","바삭한 면이 렌즈를 향하도록 한 조각을 앞에 놓아보세요.","부드러운 옆빛이 튀김옷에 작은 그림자를 만들면 결이 살아나요."),
        new Family(SPREAD,"정식·한 상","백반, 정식세트, 반찬, 도시락",90,.50f,1,"food_set",
            "메인 접시를 먼저 잡고 가장자리 그릇까지 담아요","메인과 반찬 사이를 조금 띄우고, 바깥 그릇이 잘리지 않게 폰을 높여보세요.","한쪽 창에서 오는 고른 빛을 쓰면 여러 반찬의 색이 잘 어울려요."),
        new Family(NOODLES,"면·파스타","라멘, 냉면, 칼국수, 스파게티",45,.59f,1,"food_noodles",
            "면발의 흐름과 고명을 함께 담아요","면발이 앞에서 고명으로 이어지도록 그릇을 조금 돌려보세요.","면에 옆빛이 닿게 해 얇은 윤기를 남겨보세요."),
        new Family(RICE,"밥·덮밥","비빔밥, 포케, 볶음밥",60,.53f,1,"food_rice",
            "밥과 고명이 함께 보이게 위쪽에서","그릇을 조금 위에서 보고 서로 다른 색의 고명이 겹치지 않게 담아보세요.","흰밥에 밝은 빛이 몰리면 창과 그릇의 방향을 조금 바꿔보세요."),
        new Family(SALAD,"샐러드·과일","잎채소, 나물, 과일 샐러드",75,.52f,1,"food_salad",
            "서로 다른 색의 재료를 겹치지 않게","큰 잎 뒤에 작은 재료가 가려지지 않게 위에서 살짝 비껴 찍어보세요.","부드러운 창빛을 쓰면 초록 잎과 과일의 색이 자연스러워요."),
        new Family(SAUCY,"볶음·양념","떡볶이, 제육볶음, 양념구이",45,.58f,0,"food_saucy",
            "윤기가 얇게 보이는 재료를 앞으로","양념이 묻은 재료 한 점을 앞에 두고 접시의 깊이가 보이게 담아보세요.","흰 반사가 재료를 덮지 않도록 폰을 살짝 옆으로 옮겨보세요.")
    };
    static Family family(int id){
        int index=id-STEW;return index>=0&&index<FAMILIES.length?FAMILIES[index]:null;
    }
    static boolean mode(int id){return id>=AUTO&&id<=SAUCY;}
    static String name(int id){Family f=family(id);return f==null?MODES[id-AUTO]:"음식 · "+f.name;}
    static int target(int angle){
        Family f=family(angle);return f!=null?f.pitch:angle==OVERHEAD?90:angle==SIDE?10:45;
    }
    static float angleExcess(int angle,float pitch){
        int preferred=target(angle);
        if(preferred==90)return 77-pitch;
        if(angle==SIDE)return Math.max(-4-pitch,pitch-22);
        return Math.abs(pitch-preferred)-12;
    }
    static boolean aligned(int angle,float pitch){
        return new Guide.Advice().angleFits(angleExcess(angle,pitch));
    }
    static boolean strongDish(float[] scores,float sceneScore){
        float best=-1,runnerUp=-1;
        for(float s:scores){
            if(s>best){runnerUp=best;best=s;}else runnerUp=Math.max(runnerUp,s);
        }
        return best>.35f&&best>sceneScore+.05f&&best-runnerUp>.025f;
    }
    static final class Angles {
        private int previous=DIAGONAL,votes;
        int choice=DIAGONAL;
        void reset(){previous=choice=DIAGONAL;votes=0;}
        void observe(float... scores){
            int best=0;float first=-1,second=-1;
            for(int i=0;i<scores.length;i++){
                if(scores[i]>first){second=first;first=scores[i];best=i;}
                else second=Math.max(second,scores[i]);
            }
            boolean specific=best>=3;
            float minimum=specific?.31f:.205f;
            int next=first>minimum&&first-second>.014f?OVERHEAD+best:DIAGONAL;
            if(previous!=next){previous=next;votes=0;}
            if(++votes>=2)choice=next;
        }
    }

    static final class Frame {
        final int angle;
        final float focusY;
        final Family family;
        boolean still;
        int tone;
        float mean,clipped;
        boolean cast;
        Frame(int angle){
            this.angle=angle;family=family(angle);
            focusY=family!=null?family.focusY:angle==DIAGONAL?.60f:angle==SIDE?.54f:.5f;
        }
        String tip(){
            if(clipped>.055f)return "food_glare";
            if(mean<.25f)return "foodlight";
            if(cast)return "food_neutral";
            if(family!=null)return family.key;
            return angle==OVERHEAD?"flatfood":angle==SIDE?"tallfood":"food_diagonal";
        }
        Guide.Advice advice(float pitch){
            Guide.Advice a=new Guide.Advice();a.id=angle;a.aimX=.5f;a.aimY=focusY;
            a.ready=a.angleFits(angleExcess(angle,pitch));
            if(!a.ready&&Float.isFinite(pitch)){
                if(angle==SIDE)a.move=MotionCoach.Move.LOWER;
                else a.move=pitch<target(angle)?MotionCoach.Move.TILT_DOWN:MotionCoach.Move.TILT_UP;
            }
            if(family!=null){
                if(a.ready)a.message=family.cue;
                else if(family.id==SPREAD)a.message="폰을 상 바로 위에 두고 그릇 전체를 담아요";
                else a.message=family.name+" · "+family.pitch+"°로 내려다봐요";
                return a;
            }
            if(a.ready)a.message=angle==OVERHEAD?"고명을 중앙에 담아보세요":angle==SIDE?"단면을 작은 원에 맞춰요":"앞쪽 재료를 작은 원에 맞춰요";
            else if(angle==OVERHEAD)a.message="폰을 접시 바로 위에서 아래로 향해요";
            else if(angle==SIDE)a.message="렌즈를 음식 높이로 낮춰 층을 보여줘요";
            else a.message="앞쪽 재료와 윗면이 보이게 45°로 내려다봐요";
            return a;
        }
        float exposure(float current,float step){
            boolean glossy=angle==STEW||angle==GRILL||angle==SASHIMI||angle==SAUCY;
            if(clipped>(glossy?.048f:.065f))return Math.max(-.67f,current-step);
            if(mean<.27f&&clipped<.01f)return Math.min(.67f,current+step);
            if(clipped<.018f&&mean<.65f&&current<0)return Math.min(0,current+step);
            if(mean>.43f&&current>0)return Math.max(0,current-step);
            return current;
        }
    }

    // Sample the plate area for exposure. For color balance use only bright,
    // near-neutral samples seen across multiple parts of the frame.
    static Frame sample(int[] pixels,int width,int height,int angle,boolean still){
        Frame f=new Frame(angle);f.still=still;
        int dish=0,bright=0,rich=0,samples=0,whites=0,zones=0;
        float total=0,redBias=0,blueBias=0;
        int stride=Math.max(2,Math.min(width,height)/32);
        float insetX=angle==SPREAD?.06f:.16f, insetY=angle==SPREAD?.07f:.18f;
        for(int y=stride/2;y<height;y+=stride)for(int x=stride/2;x<width;x+=stride){
            int rgb=pixels[y*width+x],r=rgb>>16&255,g=rgb>>8&255,b=rgb&255;
            int max=Math.max(r,Math.max(g,b)),min=Math.min(r,Math.min(g,b));
            float lum=(r*.213f+g*.715f+b*.072f)/255f;samples++;
            if(x>=width*insetX&&x<=width*(1-insetX)&&y>=height*insetY&&y<=height*(1-insetY)){
                total+=lum;dish++;if(lum>.955f)bright++;
                if(max-min>85&&max>100)rich++;
            }
            if(min>=136&&max<247&&max-min<=40){
                whites++;redBias+=(r-g)/(float)g;blueBias+=(b-g)/(float)g;
                zones|=1<<((x>=width/2?1:0)+(y>=height/2?2:0));
            }
        }
        f.mean=total/Math.max(1,dish);f.clipped=bright/(float)Math.max(1,dish);
        int red=0,blue=0;
        if(whites>=Math.max(12,samples/20)&&Integer.bitCount(zones)>=3){
            red=Math.round(Guide.clamp(-redBias/whites*25,-2,2));
            blue=Math.round(Guide.clamp(-blueBias/whites*25,-2,2));
        }
        f.cast=Math.abs(red)+Math.abs(blue)>=3;
        int sat=rich>.29f*dish?0:rich>.09f*dish?1:2;
        if(f.family!=null)sat=Math.min(sat,f.family.maxSat);
        int lift=f.mean<.30f&&f.clipped<.025f?1:0;
        f.tone=TONE_BASE+(((red+2)*5+blue+2)*3+sat)*2+lift;
        return f;
    }
    static ColorMatrixColorFilter color(int key){
        int code=key-TONE_BASE;
        int lift=(code%2)*5;code/=2;
        float saturation=1f+.014f*(code%3);code/=3;
        float red=1f+.025f*(code/5-2),blue=1f+.025f*(code%5-2);
        // Keep the brightest possible white within range, including after a channel gain.
        float scale=(1-lift/255f)/Math.max(1f,Math.max(red,blue));
        ColorMatrix m=new ColorMatrix();m.setSaturation(saturation);
        m.postConcat(new ColorMatrix(new float[]{scale*red,0,0,0,lift,0,scale,0,0,lift,0,0,scale*blue,0,lift,0,0,0,1,0}));
        return new ColorMatrixColorFilter(m);
    }
}
