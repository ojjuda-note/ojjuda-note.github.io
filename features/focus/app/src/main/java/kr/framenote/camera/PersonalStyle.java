package kr.framenote.camera;

import java.util.List;

/** Fit a local recipe for the winning reference from similar, recent examples; preserve distinct poses. */
final class PersonalStyle {
    static ReferenceLook fit(ReferenceAlbum.Entry anchor,List<ReferenceAlbum.Entry> album){
        ReferenceLook original=anchor.look;
        float[] sum=new float[5];float mass=0;
        float cx=0,cy=0,size=0,frameMass=0;
        int inspected=0;
        for(ReferenceAlbum.Entry other:album){
            if(other==anchor||other.id==anchor.id||anchor.people!=other.people||anchor.tree!=other.tree||
                    original.kind!=other.look.kind)continue;
            if(++inspected>64)break;
            int dot=0;
            for(int i=0;i<anchor.scene.length;i++)dot+=anchor.scene[i]*other.scene[i];
            float similarity=dot*anchor.inverseLength*other.inverseLength;
            ReferenceLook.Stats s=other.look.stats,a=original.stats;
            if(similarity<.78f||Math.abs(s.warm-a.warm)>.18f||Math.abs(s.saturation-a.saturation)>.22f||
                    Math.abs(s.light-a.light)>.26f)continue;
            float weight=Math.min(1,(similarity-.76f)/.24f);
            sum[0]+=weight*s.light;sum[1]+=weight*s.range;sum[2]+=weight*s.warm;
            sum[3]+=weight*s.tint;sum[4]+=weight*s.saturation;mass+=weight;
            // Keep left-facing and right-facing compositions separate.
            ReferenceLook p=other.look;
            if(original.outline==null&&p.outline==null&&original.kind!=ReferenceLook.COLOR&&
                    Math.abs(original.x-p.x)<.12f&&Math.abs(original.y-p.y)<.12f&&Math.abs(original.size-p.size)<.16f){
                cx+=weight*p.x;cy+=weight*p.y;size+=weight*p.size;frameMass+=weight;
            }
        }
        if(mass==0)return original;
        ReferenceLook.Stats s=original.stats;
        float[] values={s.light,s.range,s.warm,s.tint,s.saturation};
        for(int i=0;i<5;i++)values[i]=mix(values[i],sum[i],mass);
        ReferenceLook.Stats fitted=new ReferenceLook.Stats(values[0],values[1],values[2],values[3],values[4]);
        return original.withPersonalStyle(fitted,mix(original.x,cx,frameMass),mix(original.y,cy,frameMass),mix(original.size,size,frameMass));
    }
    private static float mix(float base,float sum,float mass){
        if(mass==0)return base;
        float weight=Math.min(.55f,mass/(mass+1.5f));
        return base+weight*(sum/mass-base);
    }
}
