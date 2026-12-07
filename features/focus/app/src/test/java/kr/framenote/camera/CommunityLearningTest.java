package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class CommunityLearningTest {
    private static final long NOW=1700000000000L;
    private static final String PUSH="focus_style_sync",PULL="focus_style_recipes",WITHDRAW="focus_style_withdraw";
    private Context context;
    private ReferenceAlbum album;
    private SQLiteDatabase db;
    private SharedPreferences prefs;
    private final TestTransport wire=new TestTransport();

    private static final class TestTransport implements CommunityLearning.Transport {
        final Map<String,List<JSONObject>> calls=new HashMap<>();
        JSONArray recipes=new JSONArray();
        String fail;
        @Override public JSONObject call(String method,JSONObject body) throws IOException,JSONException {
            calls.computeIfAbsent(method,key->new ArrayList<>()).add(new JSONObject(body.toString()));
            if(method.equals(fail))throw new IOException("offline");
            JSONObject result=new JSONObject().put("v",1);
            if(PULL.equals(method))return result.put("recipes",recipes);
            if(PUSH.equals(method))return result.put("revision",body.getLong("p_revision"));
            if(WITHDRAW.equals(method))return result.put("withdrawn",true);
            throw new AssertionError(method);
        }
        List<JSONObject> all(String method){return calls.getOrDefault(method,Collections.emptyList());}
        JSONObject last(String method){List<JSONObject> list=all(method);return list.get(list.size()-1);}
    }

    @Before public void setup() {
        closeAlbum();
        context=RuntimeEnvironment.getApplication();album=ReferenceAlbum.get(context);db=album.getWritableDatabase();
        String name=new android.content.ComponentName(context,MainActivity.class).getShortClassName();
        prefs=context.getSharedPreferences(name.startsWith(".")?name.substring(1):name,Context.MODE_PRIVATE);
    }
    @After public void closeAlbum() {
        ReferenceAlbum existing=ReflectionHelpers.getStaticField(ReferenceAlbum.class,"instance");
        if(existing!=null)existing.close();
        ReflectionHelpers.setStaticField(ReferenceAlbum.class,"instance",null);
    }
    private void sync(long time) throws Exception {CommunityLearning.sync(db,prefs,wire,time);}
    private byte[] preview(int id){return ("private-image-preview-"+id).getBytes(StandardCharsets.UTF_8);}
    private ReferenceAlbum.Entry entry(float brightness) {
        byte[] vector=new byte[ReferenceAlbum.DIMENSIONS];vector[2]=120;
        ReferenceLook look=new ReferenceLook(new ReferenceLook.Stats(brightness,.55f,.12f,-.14f,.45f),ReferenceLook.PORTRAIT,.67f,.37f,.32f);
        return new ReferenceAlbum.Entry(0,look,vector,1,false,"private-name-content://fixture/photo.jpg");
    }
    private JSONObject portraitRecipe() throws JSONException {
        return new JSONObject().put("k",1).put("l",4).put("r",5).put("w",1).put("t",0).put("s",4)
                .put("x",3).put("y",2).put("z",1);
    }
    private Vision.Result scene(ReferenceAlbum.Entry e) {
        Vision.Result r=new Vision.Result();r.referenceStats=e.look.stats;r.referenceScene=e.scene;
        r.referenceInverseLength=e.inverseLength;r.referencePeople=e.people;r.referenceTree=e.tree;
        r.light=new Guide.Light();r.light.mean=.5f;r.light.face=.5f;r.still=true;r.frameZoom=1;
        r.p=FramingThresholdTest.portrait(.65f,.34f);r.advice=Guide.frame(0,r.p,0,0);return r;
    }
    private Set<String> keys(JSONObject obj){Set<String> result=new HashSet<>();obj.keys().forEachRemaining(result::add);return result;}

    @Test public void participationStartsOffAndOnlyNewlyAddedPhotosSupplyCoarseNumbers() throws Exception {
        assertFalse(CommunityLearning.participating(db));
        album.save(entry(.12f),preview(1));
        sync(NOW);assertTrue(wire.all(PUSH).isEmpty());
        assertEquals(0,wire.last(PULL).length());
        CommunityLearning.setParticipation(db,true);
        album.save(entry(.51f),preview(2));album.save(entry(.51f),preview(2));
        sync(NOW+1000);
        assertEquals(2,album.count());
        JSONObject update=wire.last(PUSH);
        assertEquals(new HashSet<>(Arrays.asList("p_token","p_revision","p_samples")),keys(update));
        assertEquals(4,UUID.fromString(update.getString("p_token")).version());
        JSONArray samples=update.getJSONArray("p_samples");assertEquals(1,samples.length());
        JSONObject recipe=samples.getJSONObject(0);
        assertEquals(new HashSet<>(Arrays.asList("k","l","r","w","t","s","x","y","z")),keys(recipe));
        for(String key:keys(recipe)){
            Object v=recipe.get(key);assertTrue(v instanceof Integer || v instanceof Long);
            int n=((Number)v).intValue();
            if(key.equals("w")||key.equals("t"))assertTrue(n>=-4&&n<=4);
            else if(key.equals("l")||key.equals("r")||key.equals("s"))assertTrue(n>=0&&n<=8);
            else assertTrue(n>=0&&n<=4);
        }
        assertEquals(4,recipe.getInt("l"));assertEquals(1,recipe.getInt("k"));
        int writes=wire.all(PUSH).size();
        album.save(entry(.51f),preview(2));sync(NOW+2000);
        assertEquals(writes,wire.all(PUSH).size());
    }

    @Test public void manyPhotosOnOneInstallationProduceOneSummaryPerMatchingBucket() throws Exception {
        CommunityLearning.setParticipation(db,true);
        for(int i=0;i<12;i++)album.save(entry(.50f),preview(i));
        sync(NOW);
        JSONArray samples=wire.last(PUSH).getJSONArray("p_samples");
        assertEquals(12,album.count());assertEquals(1,samples.length());
        assertEquals(4,samples.getJSONObject(0).getInt("l"));
    }

    @Test public void rejectsUnknownFieldsAndOutOfRangePublicValues() throws Exception {
        for(JSONObject invalid:Arrays.asList(portraitRecipe().put("label","unpublished"),portraitRecipe().put("w",9),
                portraitRecipe().put("l",3.2),portraitRecipe().put("x","2"))) {
            try {
                CommunityRecipes.decode(new JSONObject().put("v",1).put("recipes",new JSONArray().put(invalid)));
                fail("Malformed recipe accepted");
            } catch(JSONException expected){ }
        }
    }

    @Test public void failedUpdateRetriesWithSameRevisionAndDeletingPhotoReplacesSnapshot() throws Exception {
        CommunityLearning.setParticipation(db,true);album.save(entry(.5f),preview(1));
        wire.fail=PUSH;
        sync(NOW);
        JSONObject lost=wire.last(PUSH);
        closeAlbum();album=ReferenceAlbum.get(context);db=album.getWritableDatabase();wire.fail=null;
        sync(NOW+60000);
        JSONObject retried=wire.last(PUSH);assertTrue(wire.all(PUSH).size()>=2);
        assertEquals(lost.getString("p_token"),retried.getString("p_token"));
        assertEquals(lost.getLong("p_revision"),retried.getLong("p_revision"));
        assertEquals(lost.getJSONArray("p_samples").toString(),retried.getJSONArray("p_samples").toString());
        album.remove(album.entries().get(0).id);sync(NOW+120000);
        JSONObject removed=wire.last(PUSH);
        assertTrue(removed.getLong("p_revision")>lost.getLong("p_revision"));
        assertEquals(0,removed.getJSONArray("p_samples").length());
        assertEquals(lost.getString("p_token"),removed.getString("p_token"));
    }

    @Test public void withdrawalSurvivesOfflineAndReenrollmentUsesNewIdentity() throws Exception {
        CommunityLearning.setParticipation(db,true);album.save(entry(.5f),preview(1));sync(NOW);
        String first=wire.last(PUSH).getString("p_token");int pushes=wire.all(PUSH).size();
        CommunityLearning.setParticipation(db,false);assertFalse(CommunityLearning.participating(db));
        wire.fail=WITHDRAW;
        sync(NOW+1000);
        assertEquals(first,wire.last(WITHDRAW).getString("p_token"));
        album.save(entry(.3f),preview(2));
        closeAlbum();album=ReferenceAlbum.get(context);db=album.getWritableDatabase();
        wire.fail=null;sync(NOW+60000);
        assertTrue(wire.all(WITHDRAW).size()>=2);assertEquals(pushes,wire.all(PUSH).size());
        assertEquals(first,wire.last(WITHDRAW).getString("p_token"));
        CommunityLearning.setParticipation(db,true);album.save(entry(.80f),preview(3));sync(NOW+120000);
        JSONObject fresh=wire.last(PUSH);assertNotEquals(first,fresh.getString("p_token"));
        assertEquals(1,fresh.getJSONArray("p_samples").length());assertEquals(6,fresh.getJSONArray("p_samples").getJSONObject(0).getInt("l"));
        assertEquals(3,album.count());
    }

    @Test public void freshReaderDownloadsWithoutUploadingAndKeepsLastGoodRecommendationOffline() throws Exception {
        assertEquals(0,album.count());assertFalse(CommunityLearning.participating(db));
        wire.recipes.put(portraitRecipe());sync(NOW);
        String cached=prefs.getString(CommunityLearning.CACHE,null);assertNotNull(cached);
        assertTrue(wire.all(PUSH).isEmpty());assertEquals(0,wire.last(PULL).length());
        wire.fail=PULL;sync(NOW+2*CommunityLearning.DAY);
        assertEquals(1,CommunityLearning.cached(prefs,NOW+2*CommunityLearning.DAY).size());
        assertTrue(CommunityLearning.cached(prefs,NOW+8*CommunityLearning.DAY).isEmpty());
        assertEquals(2,wire.all(PULL).size());assertEquals(cached,prefs.getString(CommunityLearning.CACHE,null));
        prefs.edit().putBoolean(CommunityLearning.USE,false).commit();wire.fail=null;
        sync(NOW+9L*24*3600000);assertEquals(2,wire.all(PULL).size());assertTrue(wire.all(PUSH).isEmpty());
    }

    @Test public void actualCameraMatchesThePublicRecipeThenPrefersItsOwnMatchingAlbumPhoto() throws Exception {
        ReferenceAlbum.Entry local=entry(.5f);
        wire.recipes.put(portraitRecipe());sync(System.currentTimeMillis());
        try(ActivityController<MainActivity> owner=Robolectric.buildActivity(MainActivity.class).setup()){
            MainActivity camera=owner.get();camera.apply(scene(local));
            ReferenceLook shared=ReflectionHelpers.getField(camera,"reference");assertNotNull(shared);
            assertEquals(.75f,shared.x,.001f);
            Vision.Result different=scene(local);different.tracking=true;
            assertNull(CommunityRecipes.match(CommunityRecipes.decode(new JSONObject().put("v",1).put("recipes",wire.recipes)),different,shared));
            owner.pause().stop();album.save(local,preview(1));
            owner.restart().start().resume();camera.apply(scene(local));
            ReferenceLook personal=ReflectionHelpers.getField(camera,"reference");assertNotNull(personal);
            assertEquals(local.look.x,personal.x,.001f);
        }
    }
}
