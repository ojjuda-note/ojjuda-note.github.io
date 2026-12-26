package kr.framenote.camera;

import java.io.File;
import java.io.RandomAccessFile;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class GroupCaptureRecoveryTest {
    @Test public void compositionCountOverridesASoloPoseWithoutCappingCrowds(){
        Vision.Result frame=new Vision.Result();
        assertEquals(1,frame.capturePeople(1));
        GroupSelfie.Face face=new GroupSelfie.Face(new android.graphics.RectF(.2f,.2f,.3f,.3f),.98f);
        for(int count:new int[]{2,3}){
            frame.measuredFaces=java.util.Collections.nCopies(count,face);
            frame.referencePeople=2;
            Photo.CaptureSubjects subjects=Photo.captureSubjects(false,frame.capturePeople(1),null,null);
            assertTrue(subjects.multiple());
            assertEquals(count==3,subjects.crowded());
        }
        frame.measuredFaces=java.util.Collections.singletonList(face);
        assertEquals(3,frame.capturePeople(3));
        assertEquals(1,new Vision.Result().capturePeople(1));
    }

    @Test public void countSurvivesEvenWhenOnlyOnePersonNeedsLight()throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        File file=File.createTempFile("group",".tmp",context.getCacheDir());
        try{
            MainActivity.Shot shot=new MainActivity.Shot();
            shot.id=-1; // No group preset (for example, holiday lighting).
            shot.fills=new Portrait[]{new Portrait(.28f,.26f,.11f,.75f,true)};
            byte[] marker={1,2,3};
            for(int people:new int[]{2,3}){
                shot.previewPeople=people;
                PendingPhotoRecipe recipe=new PendingPhotoRecipe(context,shot);
                recipe.expectOriginal(marker);
                recipe.write(file);
                MainActivity.Shot restored=new PendingPhotoRecipe(file).shot;
                assertEquals(people,restored.previewPeople);
                assertEquals(1,restored.fills.length);
                assertTrue(restored.fills[0].nightLights);
                for(MainActivity.Shot state:new MainActivity.Shot[]{shot,restored}){
                    Photo.CaptureSubjects subjects=Photo.captureSubjects(false,state.previewPeople,null,state.fills);
                    assertTrue(subjects.multiple());
                    assertEquals(people==3,subjects.crowded());
                    assertEquals(0,Photo.captureFills(null,null,state.fills,subjects).length);
                }
            }
            try(RandomAccessFile data=new RandomAccessFile(file,"rw")){
                data.seek(data.length()-4);data.writeInt(-1);
            }
            assertThrows(java.io.IOException.class,()->new PendingPhotoRecipe(file));
            // Version 5 ends immediately after the horizon flag.
            try(RandomAccessFile data=new RandomAccessFile(file,"rw")){
                data.writeInt(5);data.setLength(data.length()-4);
            }
            MainActivity.Shot legacy=new PendingPhotoRecipe(file).shot;
            assertEquals(0,legacy.previewPeople);
            assertEquals(1,legacy.fills.length);
            assertTrue(Photo.captureSubjects(true,legacy.previewPeople,null,legacy.fills).multiple());
        }finally{file.delete();}
    }
}
