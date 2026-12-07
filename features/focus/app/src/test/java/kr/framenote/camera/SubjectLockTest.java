package kr.framenote.camera;

import android.graphics.RectF;
import java.util.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30)
public class SubjectLockTest {
    private GroupSelfie.Face face(float x){return new GroupSelfie.Face(new RectF(x-.06f,.20f,x+.06f,.38f),.99f);}
    @Test public void tapChestTrackAndDoNotReplaceOccludedPerson(){
        int[] px=new int[10000];Arrays.fill(px,0xff918575);
        GroupSelfie.Face left=face(.25f),right=face(.69f),next=face(.66f);
        SubjectLock lock=new SubjectLock(.68f,.52f);
        assertSame(right,lock.update(Arrays.asList(left,right),px,100,100,1000));
        assertSame(next,lock.update(Arrays.asList(left,next),px,100,100,1210));
        assertNull(lock.update(Arrays.asList(left),px,100,100,1460));
        assertNull(lock.update(Arrays.asList(left,right),px,100,100,3300));
        SubjectLock switched=new SubjectLock(.25f,.27f);
        assertSame(left,switched.update(Arrays.asList(left,next),px,100,100,3500));
    }
    @Test public void ambiguousCrossingAndColorSwapWaitForUser(){
        int[] px=new int[10000];Arrays.fill(px,0xff302e35);
        SubjectLock lock=new SubjectLock(.52f,.27f);
        assertNotNull(lock.update(Arrays.asList(face(.52f)),px,100,100,1000));
        assertNull(lock.update(Arrays.asList(face(.50f),face(.54f)),px,100,100,1280));
        Arrays.fill(px,0xffded2cd);assertNull(lock.update(Arrays.asList(face(.52f)),px,100,100,1500));
    }
}
