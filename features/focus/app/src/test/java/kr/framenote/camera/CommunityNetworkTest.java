package kr.framenote.camera;

import android.Manifest;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class CommunityNetworkTest {
    @Test public void theAndroidTrustPolicyAcceptsOnlyTheExactSharedLearningHost() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        int resource=app.getResources().getIdentifier("community_network","xml",app.getPackageName());
        assertTrue(resource!=0);
        // Use the actual AOSP XML parser and effective per-host certificate sources.
        Class<?> source=Class.forName("android.security.net.config.ConfigSource");
        Object parsed=Class.forName("android.security.net.config.XmlConfigSource")
                .getConstructor(Context.class,int.class,ApplicationInfo.class).newInstance(app,resource,app.getApplicationInfo());
        Class<?> config=Class.forName("android.security.net.config.ApplicationConfig");
        Object policy=config.getConstructor(source).newInstance(parsed);
        Method lookup=config.getMethod("getConfigForHostname",String.class);
        String service="ziezbdjofcugznowiuda.supabase.co";
        for(String host:new String[]{service,"other."+service,"other-project.supabase.co",
                "firebaselogging.googleapis.com","play.googleapis.com","example.org"}){
            Object effective=lookup.invoke(policy,host);
            assertEquals(Boolean.FALSE,effective.getClass().getMethod("isCleartextTrafficPermitted").invoke(effective));
            List<?> roots=ReflectionHelpers.getField(effective,"mCertificatesEntryRefs");
            assertEquals(host,host.equals(service)?1:0,roots.size());
            if(host.equals(service)){
                Object certificateSource=ReflectionHelpers.getField(roots.get(0),"mSource");
                assertEquals("SystemCertificateSource",certificateSource.getClass().getSimpleName());
            }
        }
    }

    @Test public void telemetryHasNoRegisteredBackendOrUploadJobsInTheInstalledPackage() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        PackageInfo pkg=app.getPackageManager().getPackageInfo(app.getPackageName(),
                PackageManager.GET_PERMISSIONS|PackageManager.GET_SERVICES|PackageManager.GET_RECEIVERS);
        assertTrue(Arrays.asList(pkg.requestedPermissions).contains(Manifest.permission.INTERNET));
        if(pkg.services!=null)for(android.content.pm.ServiceInfo service:pkg.services)
            assertFalse(service.name.startsWith("com.google.android.datatransport."));
        if(pkg.receivers!=null)for(android.content.pm.ActivityInfo receiver:pkg.receivers)
            assertFalse(receiver.name.startsWith("com.google.android.datatransport."));
        // This is the same backend registry used by ML Kit/MediaPipe's DataTransport publisher.
        Class<?> type=Class.forName("com.google.android.datatransport.runtime.backends.MetadataBackendRegistry");
        Class<?> factory=Class.forName("com.google.android.datatransport.runtime.backends.CreationContextFactory");
        Constructor<?> constructor=type.getDeclaredConstructor(Context.class,factory);constructor.setAccessible(true);
        Object registry=constructor.newInstance(app,null);
        Method get=type.getMethod("get",String.class);get.setAccessible(true);
        assertNull(get.invoke(registry,"cct"));
    }

    @Test @Config(application=FocusApplication.class)
    public void applicationBlocksTelemetryServiceBindingsAndRetainsTheBundledFaceDetector() throws Exception {
        FocusApplication app=(FocusApplication)RuntimeEnvironment.getApplication();
        String gms="com.google.android.gms";
        android.content.ComponentName target=new android.content.ComponentName(gms,gms+".TelemetryBroker");
        android.content.Intent named=new android.content.Intent("com.google.android.gms.common.telemetry.service.START").setPackage(gms);
        android.content.Intent resolved=new android.content.Intent().setComponent(target);
        android.content.ServiceConnection connection=new android.content.ServiceConnection(){
            @Override public void onServiceConnected(android.content.ComponentName n,android.os.IBinder binder){}
            @Override public void onServiceDisconnected(android.content.ComponentName n){}
        };
        for(android.content.Intent intent:new android.content.Intent[]{named,resolved}){
            org.robolectric.Shadows.shadowOf(app).setComponentNameAndServiceForBindServiceForIntent(intent,target,new android.os.Binder());
            assertTrue(app.getBaseContext().bindService(intent,connection,Context.BIND_AUTO_CREATE));
            app.getBaseContext().unbindService(connection);
            assertFalse(app.bindService(intent,connection,Context.BIND_AUTO_CREATE));
            assertFalse(app.bindService(intent,Context.BIND_AUTO_CREATE,Runnable::run,connection));
        }
        Class<?> dynamite=Class.forName("com.google.android.gms.dynamite.DynamiteModule");
        int version=(Integer)dynamite.getMethod("getLocalVersion",Context.class,String.class)
                .invoke(null,app,"com.google.mlkit.dynamite.face");
        assertTrue(version>0);
        assertNotNull(Class.forName("com.google.mlkit.vision.face.bundled.internal.ThickFaceDetectorCreator",false,app.getClassLoader()));
    }
}
