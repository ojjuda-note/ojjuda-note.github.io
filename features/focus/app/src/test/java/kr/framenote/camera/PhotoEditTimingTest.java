package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import java.io.*;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PhotoEditTimingTest {
    @Test public void twelveMegapixelPhotoDevelopsAtItsNativeSize() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        File src=File.createTempFile("photo-qa-", ".jpg", app.getCacheDir());
        File dst=File.createTempFile("edit-qa-", ".jpg", app.getCacheDir());
        long[] grid=new long[5], export=new long[5];
        try {
            Bitmap picture=BitmapFactory.decodeResource(app.getResources(), R.drawable.welcome_frame);
            Bitmap full=Bitmap.createScaledBitmap(picture,4032,3024,true);
            try(FileOutputStream stream=new FileOutputStream(src)){
                assertTrue(full.compress(Bitmap.CompressFormat.JPEG,96,stream));
            }
            picture.recycle();full.recycle();
            for(int i=-1;i<5;i++){
                long start=System.nanoTime();
                int[] size=new int[2];
                Bitmap working=PhotoEdit.read(src,1152,size);
                PhotoEdit.Plan plan=PhotoEdit.plan(working,null,size[0],size[1],false);
                for(PhotoEdit.Look choice:plan.looks)PhotoEdit.preview(working,plan,choice,360).recycle();
                long afterGrid=System.nanoTime();
                PhotoEdit.Look film=plan.looks.stream().filter(c->c.kind==PhotoEdit.FILM).findFirst().get();
                PhotoEdit.export(src,dst,plan,film);
                long end=System.nanoTime();
                working.recycle();
                if(i>=0){grid[i]=(afterGrid-start)/1000000;export[i]=(end-afterGrid)/1000000;}
            }
            Arrays.sort(grid);Arrays.sort(export);
            System.out.println("PHOTO_QA_MEDIAN_MS grid="+grid[2]+" film="+export[2]+" grid_runs="+Arrays.toString(grid)+" film_runs="+Arrays.toString(export));
            BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
            BitmapFactory.decodeFile(dst.toString(),bounds);
            assertEquals(4032,bounds.outWidth);assertEquals(3024,bounds.outHeight);
        } finally {src.delete();dst.delete();}
    }
}
