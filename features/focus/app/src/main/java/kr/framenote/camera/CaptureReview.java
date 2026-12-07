package kr.framenote.camera;

import android.graphics.Bitmap;
import java.util.List;

final class CaptureReview {
    final String next,light;
    final boolean liftShadows;
    CaptureReview(String next,String light,boolean liftShadows){
        this.next=next;this.light=light;this.liftShadows=liftShadows;
    }

    static CaptureReview forSubject(Bitmap image,SubjectStyle style){
        int w=image.getWidth(),h=image.getHeight();int[] pixels=new int[w*h];
        image.getPixels(pixels,0,w,0,0,w,h);
        Guide.Light light=Vision.light(pixels,w,h,new Guide.Pose(new float[17][3]));
        String note=light.clipped>.045f?"밝은 부분의 질감이 사라져요. 빛이 비치는 방향을 살짝 바꿔보세요."
                :style.product()?"부드러운 옆빛이 닿으면 표면의 질감이 더 잘 보여요.":"밝은 곳과 그늘이 겹치는 위치에서 깊이감을 살려보세요.";
        return new CaptureReview(style.cue,note,light.mean<.26f&&light.clipped<.02f);
    }

    static CaptureReview analyze(Bitmap image,int scene,boolean selfie,float pitch,
                                 Guide.Pose pose,List<GroupSelfie.Face> faces){
        int w=image.getWidth(),h=image.getHeight();int[] pixels=new int[w*h];
        image.getPixels(pixels,0,w,0,0,w,h);
        if(Food.mode(scene)){
            Food.Frame dish=Food.sample(pixels,w,h,scene,true);
            String next=dish.family!=null?dish.family.composition:scene==Food.OVERHEAD?"고명은 가운데에 두고 접시 둘레에 여백을 남겨보세요."
                    :scene==Food.SIDE?"속재료가 가장 잘 보이는 단면을 렌즈 쪽으로 돌려보세요."
                    :"앞쪽 재료 하나를 주인공으로 두고 뒤에 그릇 가장자리를 살짝 남겨보세요.";
            if(scene!=Food.AUTO&&Float.isFinite(pitch)&&!Food.aligned(scene,pitch))next=dish.advice(pitch).message+".";
            String light=dish.clipped>.055f&&scene==Food.SASHIMI?"흰 반사가 회의 결을 가려요. 빛이 옆에서 들어오게 옮겨보세요."
                    :dish.clipped>.055f&&scene==Food.SPREAD?"한쪽 그릇에 빛이 몰려요. 상 전체에 부드러운 빛이 들게 해보세요."
                    :dish.clipped>.055f?"음식 부분에 흰 반사가 넓어요. 접시를 조금 돌려 윤기만 남겨보세요."
                    :dish.mean<.25f?"음식 부분이 어두워요. 창 옆으로 옮기거나 흰 종이로 빛을 되돌려보세요."
                    :dish.cast?"밝은 부분에 색이 돌아요. 한 가지 조명 아래 흰 접시를 기준으로 맞춰보세요."
                    :dish.family!=null?dish.family.lighting:"재료에 옆빛을 비춰보세요. 소스의 윤기와 표면의 결이 더 잘 보여요.";
            return new CaptureReview(next,light,dish.mean<.32f&&dish.clipped<.055f);
        }
        if(pose==null)pose=new Guide.Pose(new float[17][3]);
        Guide.Light l=Vision.light(pixels,w,h,pose);
        if(scene==Holiday.MODE){
            boolean group=faces!=null&&faces.size()>=2;
            if(group)new GroupSelfie.Frame(faces,java.util.Collections.emptyList()).meter(pixels,w,h,l);
            String next=group?"모두 비슷한 거리에 서고 트리는 한쪽 어깨 뒤에 담아보세요."
                    :pose.person?"다음 컷은 트리에서 두 걸음 앞으로 나와 보세요. 눈은 선명하고 뒤 전구는 부드럽게 보여요."
                    :"트리 전체를 담은 뒤 마음에 드는 장식 하나도 가까이 찍어보세요.";
            String light=(pose.person||group)&&l.face<.31f?"얼굴이 어두워요. 가까운 가게 창빛 쪽으로 얼굴만 살짝 돌려보세요."
                    :l.hot>.018f?"밝은 전구가 겹쳐 보여요. 다음 컷은 빛이 덜 몰린 쪽을 배경으로 담아보세요."
                    :"전구의 색과 얼굴에 닿는 빛을 함께 확인해보세요.";
            return new CaptureReview(next,light,false);
        }
        String next="가장 보여주고 싶은 부분을 하나 정하고 주변 여백을 조절해보세요.";
        if(faces!=null&&faces.size()>=2){
            boolean edge=false;
            for(GroupSelfie.Face face:faces)if(face.bounds.left<.07f||face.bounds.right>.93f||face.bounds.top<.06f)edge=true;
            next=edge?"바깥쪽 얼굴이 가장자리에 가까워요. 폰을 조금 멀리 두고 모두 가운데로 모여보세요."
                    :"모두 렌즈를 보고 양쪽 사람은 어깨만 가운데로 살짝 돌려보세요.";
        }else if(pose.person){
            if(pose.faceX<.15f||pose.faceX>.85f||pose.eyeY<.12f)next="얼굴이 화면 끝에 가까워요. 폰을 조금 멀리 두고 머리 위에 여백을 남겨보세요.";
            else if(nearEdge(pose,9)||nearEdge(pose,10))next="손목이 화면 끝에 가까워요. 한 걸음 물러나 손끝까지 담아보세요.";
            else if(l.busyBackdrop)next="머리 뒤에 선이 많아요. 옆으로 한 걸음 옮겨 배경을 정리해보세요.";
            else if(selfie)next="다음 컷은 어깨를 살짝 돌리고 눈은 렌즈를 봐요. 얼굴과 어깨 선이 자연스럽게 달라져요.";
            else if(pose.full)next="한쪽 발을 살짝 앞으로 두고 반대쪽 다리에 체중을 실어보세요.";
            else next="몸은 조금 옆으로 돌리고 얼굴만 렌즈 쪽으로 향해보세요.";
        }
        String light=scene==14?"노을 실루엣은 밝은 하늘과 얼굴 윤곽이 겹치는 위치를 찾아보세요."
                :pose.person&&Portrait.backlit(l)?"배경보다 얼굴이 어두워요. 얼굴을 밝은 창 쪽으로 조금 돌려보세요."
                :l.clipped>.07f?"밝은 부분에 흰색이 넓게 남았어요. 다음 컷은 빛이 조금 부드러운 곳에서 찍어보세요."
                :l.mean<.25f?"화면이 어두워요. 피사체를 빛 가까이 두면 어두운 부분의 결이 더 잘 보여요."
                :"밝기와 색은 지금 사진을 기준으로 두고, 다음 컷에서는 빛의 방향만 바꿔보세요.";
        return new CaptureReview(next,light,scene!=14&&(l.mean<.27f||pose.person&&Portrait.backlit(l)));
    }
    static CaptureReview selected(Bitmap image,android.graphics.RectF face){
        int w=image.getWidth(),h=image.getHeight(),total=0,n=0,bright=0;
        for(int j=1;j<=4;j++)for(int i=1;i<=4;i++){
            int x=Math.round(Guide.clamp(face.left+face.width()*i/5,0,1)*(w-1));
            int y=Math.round(Guide.clamp(face.top+face.height()*j/5,0,1)*(h-1));
            int light=Portrait.luminance(image.getPixel(x,y));total+=light;n++;if(light>235)bright++;
        }
        boolean dark=total/n<78;
        String next=face.left<.06f||face.right>.94f||face.top<.06f?"선택한 얼굴 주변에 여백을 조금 더 남겨요.":"다음 컷은 주인공의 어깨만 살짝 돌려보세요.";
        String light=dark?"선택한 얼굴이 어두워요. 밝은 쪽으로 얼굴을 살짝 돌려보세요."
                :bright>4?"선택한 얼굴에 흰 반사가 보여요. 빛이 부드러운 쪽으로 조금 옮겨보세요.":"선택한 얼굴의 밝기가 적당해요.";
        return new CaptureReview(next,light,dark);
    }
    private static boolean nearEdge(Guide.Pose p,int i){
        return p.has(i)&&(p.p[i][0]>.955f||p.p[i][1]<.035f||p.p[i][1]>.965f);
    }
}
