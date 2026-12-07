package kr.framenote.camera;

import android.graphics.*;
import android.content.Context;
import java.io.*;
import java.util.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=30) @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class CampaignStudyTest {
    @Test public void savedReferenceLeavesRoomAboveHairAndBelowShoes() throws Exception{
        CampaignStudy model=new CampaignStudy();
        try(DataInputStream in=new DataInputStream(RuntimeEnvironment.getApplication().getAssets().open("campaign.bin"))){
            for(float[] row:model.rows)for(int i=0;i<row.length;i++)row[i]=Float.intBitsToFloat(Integer.reverseBytes(in.readInt()));
            assertEquals(-1,in.read());
        }
        PhotoEdit.Subject s=new PhotoEdit.Subject();s.body=new RectF(.38f,.19f,.63f,.83f);
        RectF b=model.modelCrop(s,1);assertNotNull(b);assertTrue(b.contains(s.body));
        assertTrue((s.body.top-b.top)/b.height()>.05f);assertTrue((b.bottom-s.body.bottom)/b.height()>.04f);
        assertEquals(2f/3,b.width()/b.height(),.001f);
    }
    @Test public void anEnvironmentalPortraitKeepsCanopyAndGround(){
        int[] foliage=new int[64*64];
        for(int y=0;y<64;y++)for(int x=0;x<64;x++)
            foliage[64*y+x]=((x/3+y/3)%2==0)?Color.rgb(188,126,48):Color.rgb(65,92,42);
        PhotoEdit.Subject s=new PhotoEdit.Subject();
        s.people=1;s.visibleLeg=true;s.x=.64f;s.y=.43f;
        s.heads=new RectF(.58f,.39f,.65f,.46f);s.body=new RectF(.53f,.38f,.77f,.90f);
        Bitmap preview=Bitmap.createBitmap(foliage,64,64,Bitmap.Config.ARGB_8888);
        PhotoEdit.Plan plan=PhotoEdit.plan(preview,s,800,1080,true,true,foliage);
        assertEquals(6,plan.looks.size());assertEquals("scenicPortrait",plan.looks.get(0).id);
        assertEquals(EditSession.FRAME,plan.looks.get(0).crop);
        Arrays.fill(foliage,Color.rgb(188,126,48));
        assertFalse(new CropAnalysis(foliage).leafyPortrait(s,foliage));
        preview.recycle();
    }
    @Test public void materialChannelsAndThreadContrastSurviveRetouch(){
        Bitmap photo=Bitmap.createBitmap(160,160,Bitmap.Config.ARGB_8888);
        int[] pixels=new int[160*160];
        for(int i=0;i<pixels.length;i++){int n=i%5;pixels[i]=Color.rgb(111+n,64+n,48+n);}
        photo.setPixels(pixels,0,160,0,0,160,160);
        EditColor colors=new EditColor(ReferenceLook.sample(photo),true);
        colors.apply(photo,new PhotoEdit.Look("catalog","원단 디테일",new RectF(0,0,1,1),PhotoEdit.CATALOG));
        int changed=photo.getPixel(0,0);
        assertNotEquals(pixels[0],changed);
        assertEquals(47,Color.red(changed)-Color.green(changed));
        assertEquals(16,Color.green(changed)-Color.blue(changed));
        assertTrue(Color.green(photo.getPixel(4,0))>Color.green(changed));
        photo.recycle();
    }
    @Test public void localizedFillPreservesBrightSideAndLeavesFlatLightAlone()throws Exception{
        Bitmap image=Bitmap.createBitmap(240,240,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(image);Paint paint=new Paint();
        image.eraseColor(Color.rgb(190,150,125));paint.setColor(Color.rgb(93,72,59));
        c.drawRect(0,0,120,240,paint);
        Portrait face=new Portrait(.5f,.5f,.25f,1,false);
        CatalogLight fill=CatalogLight.measure(image,face);assertNotNull(fill);
        int left=image.getPixel(94,132),right=image.getPixel(146,132),eye=image.getPixel(120,88);
        ByteArrayOutputStream buf=new ByteArrayOutputStream();fill.write(new DataOutputStream(buf));
        CatalogLight saved=CatalogLight.read(new DataInputStream(new ByteArrayInputStream(buf.toByteArray())));
        CaptureFinish.applyFace(image,new RectF(0,0,1,1),saved.region,saved.gain);
        assertTrue(Color.green(image.getPixel(94,132))>Color.green(left));
        assertEquals(right,image.getPixel(146,132));assertEquals(eye,image.getPixel(120,88));
        image.eraseColor(Color.rgb(92,70,58));assertNull(CatalogLight.measure(image,face));
        image.recycle();
    }
}
