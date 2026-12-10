package kr.framenote.camera;

final class SelfieTips {
    static final String CATEGORY="셀카";
    static String current(Vision.Result r,int preset,float shake){
        Guide.Light l=r.light;
        if(r.group!=null){
            if(r.group.faces.size()<2)return "sf_group";
            android.graphics.RectF b=r.group.bounds;
            if(b.left<.06f||b.right>.94f||b.top<.065f||b.bottom>.945f)return "sf_edges";
            if(shake>.55f)return "sf_steady";
            if(Portrait.backlit(l))return "sf_window";
            return preset==Selfie.STAGGERED?"sf_levels":"sf_group";
        }
        if(!r.p.person)return "sf_setup";
        if(shake>.5f)return "sf_steady";
        if(Portrait.eyeSpan(r.p)>.23f||r.p.top<.025f)return "sf_distance";
        if(Portrait.backlit(l))return "sf_window";
        if(l.faceBlown>.20f||l.faceLit>.14f&&l.faceDark>.20f)return "sf_diffuse";
        if(l.mean<.22f)return "sf_night";
        if(l.busyBackdrop)return "sf_background";
        switch(r.advice.id){
            case Selfie.FLOWER:return "sf_flower";
            case Selfie.HEAD_TILT:return "sf_tilt";
            case 1:return "sf_turn";
            case 5:return "sf_high";
            case 13:return "sf_cheek";
            default:return "sf_gaze";
        }
    }
    static String cue(String key){
        switch(key){
            case "sf_setup":return "렌즈를 눈높이에 놓고 시작해요";
            case "sf_steady":return "폰을 받치고 잠시 멈춰요";
            case "sf_distance":return "팔을 조금 더 뻗어 얼굴에 여백을 줘요";
            case "sf_window":return "밝은 쪽으로 얼굴을 조금 돌려요";
            case "sf_diffuse":return "얼굴에 부드럽게 빛이 드는 자리로 옮겨요";
            case "sf_night":return "빛이 얼굴 앞에 오는 자리로 옮겨요";
            case "sf_background":return "머리 뒤에 빈 공간이 오게 옮겨요";
            case "sf_cheek":return "손끝을 가볍게 · 눈가는 비워요";
            case "sf_flower":return "손바닥을 펴고 턱은 가볍게";
            case "sf_turn":return "한쪽 어깨는 뒤로 · 시선은 렌즈로";
            case "sf_high":return "턱은 편하게 · 시선만 렌즈로";
            case "sf_tilt":return "어깨 힘을 빼고 렌즈를 봐요";
            case "sf_edges":return "폰을 더 멀리 · 양끝에 여백을 남겨요";
            case "sf_group":return "옆 사람과 가까이 · 모두 렌즈를 봐요";
            case "sf_levels":return "얼굴 높이를 살짝 다르게 맞춰요";
            case "sf_gaze":return "화면 속 내 얼굴에서 렌즈로 시선을 옮겨요";
            default:return null;
        }
    }
}
