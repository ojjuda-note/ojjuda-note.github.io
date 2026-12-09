package kr.framenote.camera;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class SceneMeterTest {
    static int rgb(int r,int g,int b){return 0xff000000|(r<<16)|(g<<8)|b;}
    static int[] indoorChart(boolean mixed) {
        int[] chart=new int[64*64];
        for(int y=0;y<64;y++)for(int x=0;x<64;x++){
            int g=65+x*2;
            int tint=mixed && y>=32?-1:1;
            chart[y*64+x]=rgb(g+Math.round(g*.065f)*tint,g,g-Math.round(g*.052f)*tint);
        }
        return chart;
    }
    @Test public void neutralPatchesGuideIndoorWhiteBalanceWithoutErasingMixedLight(){
        SceneMeter.Reading cast=SceneMeter.measure(indoorChart(false),64,64);
        assertTrue(cast.red<0);assertTrue(cast.blue>0);
        SceneMeter.Reading mixed=SceneMeter.measure(indoorChart(true),64,64);
        assertEquals(0,mixed.red);assertEquals(0,mixed.blue);
    }
    @Test public void sunsetAndBlackAndWhiteKeepTheirOwnColors(){
        int[] chart=new int[4096];
        for(int i=0;i<chart.length;i++)chart[i]=rgb(200+i%52,99+i%40,45+i%20);
        SceneMeter.Reading sunset=SceneMeter.measure(chart,64,64);
        assertEquals(0,sunset.red);assertEquals(0,sunset.blue);assertEquals(0,sunset.saturation);
        for(int i=0;i<chart.length;i++){int grey=i%256;chart[i]=rgb(grey,grey,grey);}
        SceneMeter.Reading mono=SceneMeter.measure(chart,64,64);
        assertEquals(0,mono.red);assertEquals(0,mono.blue);assertEquals(0,mono.saturation);
    }
    @Test public void redChannelClippingMattersEvenWhenLumaIsWellBelowWhite(){
        int[] chart=new int[4096];
        for(int i=0;i<chart.length;i++)chart[i]=i%8==0?rgb(255,45,15):rgb(105,110,118);
        Guide.Light light=new Guide.Light();light.samplesAvailable=true;light.mean=.45f;
        light.meter=SceneMeter.measure(chart,64,64);
        assertTrue(light.meter.clippedColor>.08f);
        assertEquals(-1,SceneMeter.generalEv(light,0,1f/3));
        assertEquals(-2,SceneMeter.generalEv(light,-2,1f/3));
        light.mean=.07f;assertEquals(0,SceneMeter.generalEv(light,0,1f/3));
    }
    @Test public void brightWhiteBackgroundStaysBrightWithoutAnExposurePenalty(){
        Guide.Light light=new Guide.Light();light.samplesAvailable=true;
        light.mean=.91f;light.clipped=.16f;light.darkArea=.01f;
        assertEquals(0,SceneMeter.generalEv(light,0,1f/3));
    }
    @Test public void captureReviewReportsOnlyRecordedCameraValues(){
        assertEquals("1/250초 · f/1.8 · ISO 160",Photo.captureSettings(.004,1.8,160));
        assertEquals("1/125초",Photo.captureSettings(.008,Double.NaN,0));
        assertNull(Photo.captureSettings(0,0,0));
    }
    @Test public void availableAperturesFollowMotionAndLightBudget(){
        float[] stops={4f,1.5f,2.4f};
        assertEquals(4f,SceneMeter.aperture(stops,1.5f,1.5f,1000000,80,160,400,1.5f),.0001);
        assertEquals(2.4f,SceneMeter.aperture(stops,1.5f,1.5f,5000000,130,160,400,1.5f),.0001);
        assertEquals(1.5f,SceneMeter.aperture(stops,1.5f,1.5f,30000000,640,160,400,2.4f),.0001);
        assertEquals(1.8f,SceneMeter.aperture(new float[]{1.8f},1.8f,1.8f,1000000,50,125,400,1.8f),.0001);
    }
    @Test public void aBriefHandOrHeldPalmCannotTriggerMultipleCountdowns(){
        PalmShutter.Latch latch=new PalmShutter.Latch();
        assertFalse(latch.update(true,100));assertFalse(latch.update(false,320));
        assertFalse(latch.update(true,600));assertTrue(latch.update(true,1000));
        assertFalse(latch.update(true,4500));assertFalse(latch.update(false,4600));
        assertFalse(latch.update(false,5200));assertFalse(latch.update(true,5500));
        assertTrue(latch.update(true,6000));
    }
    @Test public void bothEyesMustBeReliable(){
        assertFalse(GroupEyes.confidentlyOpen(.98f,null,0,0,140));
        assertFalse(GroupEyes.confidentlyOpen(.95f,.2f,0,0,140));
        assertFalse(GroupEyes.confidentlyOpen(.99f,.99f,40,0,140));
        assertTrue(GroupEyes.confidentlyOpen(.94f,.86f,8,3,140));
    }
    @Test public void fewerDetectedPeopleCannotWinAgainstTheFullGroup(){
        Context c=RuntimeEnvironment.getApplication();
        try(BurstAlbum album=new BurstAlbum(c)){
            String batch=java.util.UUID.randomUUID().toString();
            Uri full=Uri.parse("file:///"+batch+"a"),missing=Uri.parse("file:///"+batch+"b"),blink=Uri.parse("file:///"+batch+"c");
            album.add(batch,full,70,1);album.add(batch,missing,96,2);album.add(batch,blink,90,3);
            album.rate(full,3,3);album.rate(missing,2,2);album.rate(blink,3,2);
            assertEquals(full,album.frame(batch,-1).uri);
            assertEquals(3,album.frame(batch,-1).allOpenFaces);
        }
    }
    @Test public void upgradingKeepsExistingBurstWithoutInventingEyeScores(){
        try(SQLiteDatabase db=SQLiteDatabase.create(null); BurstAlbum album=new BurstAlbum(RuntimeEnvironment.getApplication())){
            db.execSQL("CREATE TABLE frames(id INTEGER PRIMARY KEY,batch TEXT,uri TEXT,score REAL,taken INTEGER)");
            db.execSQL("INSERT INTO frames VALUES(1,'old','old-uri',7,100)");
            album.onUpgrade(db,1,2);
            try(android.database.Cursor row=db.rawQuery("SELECT score,faces,opened FROM frames",null)){
                assertTrue(row.moveToFirst());assertEquals(7,row.getInt(0));assertEquals(-1,row.getInt(1));assertEquals(0,row.getInt(2));
            }
        }
    }

    @Test public void singleAndPartialGroupsPreferOpenEyesUnlessTheFrameIsVerySoft(){
        try (BurstAlbum album=new BurstAlbum(RuntimeEnvironment.getApplication())) {
            String batch=java.util.UUID.randomUUID().toString();
            Uri a=Uri.parse("file:///"+batch+"a"), b=Uri.parse("file:///"+batch+"b");
            album.add(batch,a,79,1); album.add(batch,b,94,2);
            album.rate(a,1,1); album.rate(b,1,0);
            assertEquals(a,album.frame(batch,-1).uri);
            assertEquals(1,album.frame(batch,-1).allOpenFaces);
            album.rate(a,3,2); album.rate(b,3,1);
            assertEquals(a,album.frame(batch,-1).uri);
            assertEquals(0,album.frame(batch,-1).allOpenFaces);
            Uri blurred=Uri.parse("file:///"+batch+"c");
            album.add(batch,blurred,15,3); album.rate(blurred,3,3);
            assertEquals(a,album.frame(batch,-1).uri);
            album.rate(b,3,2);
            assertEquals(b,album.frame(batch,-1).uri);
        }
    }
}
