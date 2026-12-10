package kr.framenote.camera;

import android.graphics.ColorMatrixColorFilter;
import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;

/** Lighting profile for a bright decorated tree against a dim background. */
final class Holiday {
    static final int MODE = 50, TONE = 500;
    static final String NAME = "야간 트리", CATEGORY = "트리와 전구빛";

    static boolean possible(Guide.Light light) {
        return light.mean < .59f && light.darkArea > .20f && light.peaks > .002f;
    }

    static boolean matches(float tree, float street, float ordinary) {
        return tree >= .26f && tree >= Math.max(street,ordinary) + .024f;
    }

    static float exposure(Guide.Light light, boolean face, float current, float step) {
        // Leave tiny white bulb cores alone. React to larger patches, or a blown face.
        float target = current;
        if (face && (light.faceBlown > .10f || light.face > .65f)) target = -.67f;
        else if (light.hot > .045f) target = face && light.face < .27f ? -.33f : -.67f;
        else if (light.hot > .018f) target = -.33f;
        else if (light.hot < .012f && (!face || light.face > .35f)) target = 0;
        else if (face && light.face < .31f && light.hot < .008f) target = .33f;
        return Guide.clamp(target,current-step,current+step);
    }

    static void applyCameraModes(CaptureRequest.Builder request,boolean ae,boolean flash,boolean antiBanding) {
        if(ae)request.set(CaptureRequest.CONTROL_AE_MODE,CameraMetadata.CONTROL_AE_MODE_ON);
        if(flash)request.set(CaptureRequest.FLASH_MODE,CameraMetadata.FLASH_MODE_OFF);
        if(antiBanding)request.set(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE,CameraMetadata.CONTROL_AE_ANTIBANDING_MODE_AUTO);
    }

    static int shutter(int people,float movement,float shake,boolean stabilized) {
        int regular = Shutter.targetRate(people,movement,shake,1,stabilized);
        if (movement >= .18f || shake >= .95f) return Math.max(regular,320);
        if (movement >= .055f || shake >= .42f) return Math.max(regular,200);
        return people >= 2 ? 125 : people == 1 ? 80 : regular;
    }

    static void locateBulbs(Guide.Light l,Guide.Pose p,int[] pixels,int w,int h){
        long sumX=0,sumY=0;int total=0,count=0;
        for(int y=2;y<h;y+=5)for(int x=2;x<w;x+=5){
            total++;float nx=x/(float)w,ny=y/(float)h;
            if(p.person&&Math.abs(nx-p.x)<.14f&&ny>=p.top&&ny<=p.bottom)continue;
            int c=pixels[y*w+x],r=c>>16&255,g=c>>8&255,b=c&255;
            int bright=Math.max(r,Math.max(g,b));
            if(bright>182&&(bright-Math.min(r,Math.min(g,b))>46||Math.min(r,Math.min(g,b))>217)){
                count++;sumX+=x;sumY+=y;
            }
        }
        l.bulbs=count/(float)Math.max(1,total);
        if(count>=4){l.bulbX=sumX/(float)count/w;l.bulbY=sumY/(float)count/h;}
    }
    static float portraitZoom(Guide.Pose p,Guide.Light l,float frameZoom,float max){
        if(!p.person||p.full||l.face<.31f||l.mean<.22f)return 1;
        float eyes=Portrait.eyeSpan(p);
        if(eyes<.02f||eyes>.20f)return 1;
        float target=.108f/eyes;
        // Keep the face and the main pool of lights inside the new framing.
        float edge=Math.max(Math.abs(p.faceX-.5f),Math.abs(p.eyeY-.5f));
        if(l.bulbs>.009f)edge=Math.max(edge,Math.max(Math.abs(l.bulbX-.5f),Math.abs(l.bulbY-.5f)));
        target=Math.min(target,.36f/Math.max(.12f,edge));
        float limit=l.mean>.37f&&l.face>.4f?3f:1.55f;
        return Guide.clamp(frameZoom*target,1,Math.min(max,limit));
    }
    static Guide.Advice frame(Guide.Pose pose,Guide.Light l,boolean still) {
        Guide.Advice a = new Guide.Advice();
        a.id = MODE; a.ready = pose.person; a.scale = 1;
        a.message="트리 조명에 맞췄어요";
        if(!pose.person){
            a.ready=still&&l.bulbs>.001f;
            if(!a.ready)a.message="트리 조명을 화면에 담고 잠깐 멈춰요";
        }else if(pose.full&&(!a.marginFits(.028f-pose.top)||!a.marginFits(pose.bottom-.968f))){
            a.ready=false;a.move=MotionCoach.Move.BACK;a.message="조금 물러나 머리와 발끝까지 담아요";
        }else if(!a.positionFits(Math.max(.16f-pose.faceX,pose.faceX-.84f))){
            a.ready=false;a.move=pose.faceX<.16f?MotionCoach.Move.LEFT:MotionCoach.Move.RIGHT;
            a.message="얼굴 바깥쪽에 여백을 남겨요";
        }else if(!a.positionFits(Math.max(.13f-pose.eyeY,pose.eyeY-.62f))){
            a.ready=false;a.move=pose.eyeY<.13f?MotionCoach.Move.TILT_UP:MotionCoach.Move.TILT_DOWN;
            a.message="얼굴을 위쪽 격자 가까이에 담아요";
        }
        return a;
    }

    static String tip(Guide.Light light, boolean face) {
        if (face && light.face < .31f) return "tree_face";
        if (light.hot > .018f) return "tree_bulbs";
        return face ? "tree_distance" : "tree_frame";
    }

    static ColorMatrixColorFilter tone() {
        // Same gentle shoulder in all three channels keeps the original LED colors.
        return new ColorMatrixColorFilter(new float[]{
            .975f,0,0,0,2, 0,.975f,0,0,2, 0,0,.975f,0,2, 0,0,0,1,0});
    }
}
