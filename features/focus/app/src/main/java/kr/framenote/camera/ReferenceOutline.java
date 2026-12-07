package kr.framenote.camera;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.Base64;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.List;

/** Small display-space landmarks from the oriented import, never sampled from the live preview. */
final class ReferenceOutline {
    private static final int[] JOINTS={5,6,11,12,13,14,15,16};
    private static final int[][] EDGES={{0,1},{0,2},{1,3},{2,3},{2,4},{3,5},{4,6},{5,7}};
    private static final int MAX_FACES=8, NONE=255;
    final int width,height;
    private final byte[] joints,faces;
    private ReferenceOutline(int width,int height,byte[] joints,byte[] faces){
        this.width=width;this.height=height;this.joints=joints;this.faces=faces;
    }
    static ReferenceOutline from(int width,int height,Guide.Pose single,List<GroupSelfie.Face> detected){
        boolean hasPose=single!=null&&single.person;
        byte[] joints=new byte[hasPose?2*JOINTS.length:0];
        for(int n=0;n<joints.length/2;n++){
            int joint=JOINTS[n];
            joints[n*2]=single.has(joint)?pack(single.p[joint][1]):(byte)NONE;
            joints[n*2+1]=single.has(joint)?pack(single.p[joint][0]):(byte)NONE;
        }
        if(detected==null)detected=Collections.emptyList();
        byte[] faces=new byte[4*Math.min(MAX_FACES,detected.size())];
        for(int n=0;n<faces.length/4;n++){
            RectF b=detected.get(n).bounds;
            faces[n*4]=pack(b.left);faces[n*4+1]=pack(b.top);
            faces[n*4+2]=pack(b.right);faces[n*4+3]=pack(b.bottom);
        }
        return new ReferenceOutline(width,height,joints,faces);
    }
    private static byte pack(float v){return (byte)Math.round(Guide.clamp(v,0,1)*254);}
    private static float unpack(byte v){return (v&255)/254f;}
    boolean hasFaces(){return faces.length!=0;}
    String encode(){
        ByteBuffer out=ByteBuffer.allocate(6+joints.length+faces.length);
        out.put((byte)1).putShort((short)width).putShort((short)height).put((byte)joints.length);
        out.put(joints).put(faces);
        return Base64.encodeToString(out.array(),Base64.NO_WRAP);
    }
    static ReferenceOutline decode(String value){
        if(value.isEmpty()||value.length()>80)return null;
        try{
            ByteBuffer in=ByteBuffer.wrap(Base64.decode(value,Base64.NO_WRAP));
            if(in.remaining()<6||in.get()!=1)return null;
            int w=in.getShort()&65535,h=in.getShort()&65535,count=in.get()&255;
            if(w<1||h<1||(count!=0&&count!=JOINTS.length*2)||in.remaining()<count)return null;
            byte[] joints=new byte[count];in.get(joints);
            if(in.remaining()%4!=0||in.remaining()>MAX_FACES*4)return null;
            byte[] faces=new byte[in.remaining()];in.get(faces);
            return new ReferenceOutline(w,h,joints,faces);
        }catch(IllegalArgumentException ex){return null;}
    }

    float spanX(float targetRatio){return Math.min(1f,width/(height*targetRatio));}
    float spanY(float targetRatio){return Math.min(1f,height*targetRatio/width);}
    static float position(float normalized,float span){return .5f+(normalized-.5f)*span;}

    void draw(Canvas c,Paint p,float w,float h,boolean flip,boolean layout){
        float sx=spanX(w/h)*w,sy=spanY(w/h)*h;
        float left=(w-sx)*.5f,top=(h-sy)*.5f;
        c.save();
        if(flip)c.scale(-1,1,w*.5f,0);
        c.translate(left,top);
        for(int n=0;n<faces.length;n+=4){
            float x1=unpack(faces[n])*sx,y1=unpack(faces[n+1])*sy;
            float x2=unpack(faces[n+2])*sx,y2=unpack(faces[n+3])*sy;
            if(layout)c.drawRoundRect(x1,y1,x2,y2,6,6,p);
            else c.drawOval(x1,y1,x2,y2,p);
        }
        if(joints.length>0)for(int[] edge:EDGES){
            int a=2*edge[0],b=2*edge[1];
            if((joints[a]&255)==NONE||(joints[b]&255)==NONE)continue;
            c.drawLine(unpack(joints[a])*sx,unpack(joints[a+1])*sy,unpack(joints[b])*sx,unpack(joints[b+1])*sy,p);
        }
        c.restore();
    }
}
