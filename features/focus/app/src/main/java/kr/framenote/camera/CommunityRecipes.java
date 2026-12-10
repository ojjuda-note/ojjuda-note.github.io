package kr.framenote.camera;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The only fields that can cross the community learning boundary. */
final class CommunityRecipes {
    static final String[] FIELDS={"k","l","r","w","t","s","x","y","z"};
    private static final int[] LOW={0,0,0,-4,-4,0,0,0,0};
    private static final int[] HIGH={4,8,8,4,4,8,4,4,4};

    static int[] coarse(ReferenceLook look){
        ReferenceLook.Stats s=look.stats;
        float[] values={look.kind,s.light*8,s.range*8,s.warm*4,s.tint*4,s.saturation*8,
                look.x*4,look.y*4,look.size*4};
        int[] row=new int[FIELDS.length];
        for(int i=0;i<row.length;i++){
            if(!Float.isFinite(values[i]))return null;
            row[i]=Math.max(LOW[i],Math.min(HIGH[i],Math.round(values[i])));
        }
        return row;
    }

    static List<ReferenceLook> decode(JSONObject body)throws JSONException{
        if(body.length()!=2||body.getInt("v")!=1)throw new JSONException("Unknown recipe format");
        JSONArray recipes=body.getJSONArray("recipes");
        if(recipes.length()>16)throw new JSONException("Too many recipes");
        List<ReferenceLook> result=new ArrayList<>();
        for(int i=0;i<recipes.length();i++){
            JSONObject object=recipes.getJSONObject(i);
            if(object.length()!=FIELDS.length)throw new JSONException("Invalid recipe fields");
            int[] a=new int[FIELDS.length];
            for(int j=0;j<a.length;j++){
                Object value=object.get(FIELDS[j]);
                if(!(value instanceof Number))throw new JSONException("Expected integer");
                double n=((Number)value).doubleValue();
                if(!Double.isFinite(n)||n!=Math.rint(n)||n<LOW[j]||n>HIGH[j])throw new JSONException("Invalid bucket");
                a[j]=(int)n;
            }
            float size=a[8]/4f;
            if((a[0]==ReferenceLook.PORTRAIT||a[0]==ReferenceLook.FULL)&&size==0)continue;
            ReferenceLook.Stats tone=new ReferenceLook.Stats(a[1]/8f,a[2]/8f,a[3]/4f,a[4]/4f,a[5]/8f);
            result.add(new ReferenceLook(tone,a[0],Guide.clamp(a[6]/4f,.15f,.85f),
                    Guide.clamp(a[7]/4f,.15f,.85f),size));
        }
        return Collections.unmodifiableList(result);
    }

    static ReferenceLook match(List<ReferenceLook> recipes,Vision.Result frame,ReferenceLook previous){
        if(recipes.isEmpty()||frame.referenceStats==null||frame.light==null||frame.light.almostBlack()||frame.tracking)
            return null;
        int kind=ReferenceLook.COLOR;
        if(frame.group!=null||frame.referencePeople>=2)kind=ReferenceLook.LAYOUT;
        else if(frame.p!=null&&frame.p.person)kind=frame.p.full?ReferenceLook.FULL:ReferenceLook.PORTRAIT;
        else if(frame.scenic&&frame.light.subjectFrame!=null&&Float.isFinite(frame.light.subjectFrame.horizon))
            kind=ReferenceLook.HORIZON;
        ReferenceLook best=null;float closest=.24f;
        for(ReferenceLook recipe:recipes){
            if(recipe.kind!=kind)continue;
            ReferenceLook.Stats a=recipe.stats,b=frame.referenceStats;
            float light=Math.abs(a.light-b.light);
            if(light>.20f)continue;
            float distance=light+.16f*Math.abs(a.range-b.range)+.16f*Math.abs(a.warm-b.warm)
                    +.12f*Math.abs(a.tint-b.tint)+.16f*Math.abs(a.saturation-b.saturation);
            if(recipe==previous)distance-=.025f;
            if(distance<closest){closest=distance;best=recipe;}
        }
        return best;
    }
}
