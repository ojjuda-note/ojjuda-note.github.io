package kr.framenote.camera;

import java.util.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class PersonalStyleTest {
    private ReferenceAlbum.Entry entry(int id,float light,boolean tree,float x){
        byte[] scene=new byte[512];scene[0]=120;scene[1]=10;
        ReferenceLook look=new ReferenceLook(new ReferenceLook.Stats(light,.52f,.08f,.01f,.19f),ReferenceLook.FULL,x,.3f,.62f);
        return new ReferenceAlbum.Entry(id,look,scene,1,tree,"착장");
    }
    @Test public void importedExamplesChangeSharedPreferenceAndRemovalRestoresIt(){
        ReferenceAlbum.Entry a=entry(1,.4f,false,.35f),b=entry(2,.55f,false,.39f),holiday=entry(3,.65f,true,.40f);
        ReferenceAlbum.Matcher m=new ReferenceAlbum.Matcher();m.entries=Arrays.asList(a,b,holiday);
        ReferenceLook learned=m.personal(a);
        assertTrue(learned.stats.light>.4f&&learned.stats.light<.55f);
        assertTrue(learned.x>.35f&&learned.x<.39f);
        assertSame(learned,m.personal(a));
        m.entries=Arrays.asList(a,holiday);assertSame(a.look,m.personal(a));
    }
    @Test public void oppositePlacementStaysDistinct(){
        ReferenceAlbum.Entry a=entry(1,.4f,false,.32f),b=entry(2,.51f,false,.69f);
        ReferenceLook learned=PersonalStyle.fit(a,Arrays.asList(a,b));
        assertTrue(learned.stats.light>.4f);assertEquals(a.look.x,learned.x,0);
    }
}
