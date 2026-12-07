package kr.framenote.camera;

import android.app.Activity;
import android.content.Context;
import android.os.Binder;
import android.view.View;
import androidx.window.area.*;
import androidx.window.java.area.WindowAreaControllerCallbackAdapter;
import java.util.List;
import java.util.concurrent.Executor;
import kotlinx.coroutines.flow.Flow;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=30)
public class CoverPreviewTest {
    private static final class Fold implements WindowAreaController {
        WindowAreaSessionCallback transfer;
        WindowAreaPresentationSessionCallback presentation;

        @Override public Flow<List<WindowAreaInfo>> getWindowAreaInfos(){
            return kotlinx.coroutines.flow.FlowKt.emptyFlow();
        }
        @Override public void transferActivityToWindowArea(Binder token,Activity host,Executor executor,WindowAreaSessionCallback result){
            transfer=result;
        }
        @Override public void presentContentOnWindowArea(Binder token,Activity host,Executor executor,WindowAreaPresentationSessionCallback result){
            presentation=result;
        }
        void offer(CoverPreview cover,boolean present) {
            ReflectionHelpers.setField(cover,"controller",new WindowAreaControllerCallbackAdapter(this));
            ReflectionHelpers.setField(cover,present?"available":"transferArea",new Binder());
        }
    }

    private static final class DisplaySession implements WindowAreaSessionPresenter {
        final Context context;
        boolean closed,lost;
        View content;
        DisplaySession(Context context){this.context=context;}
        @Override public Context getContext(){return context;}
        @Override public void setContentView(View value){
            if(lost)throw new IllegalStateException("Rear display was detached");
            content=value;
        }
        @Override public void close(){closed=true;}
    }

    @Test public void stoppedTransferCannotReplaceOrClearFreshSession(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity host=owner.get();
            Fold device=new Fold();
            device.offer(host.cover,false);
            host.cover.toggle();
            WindowAreaSessionCallback original=device.transfer;
            owner.pause().stop().restart().start().resume().windowFocusChanged(true);
            device.offer(host.cover,false);
            host.cover.toggle();
            DisplaySession fresh=new DisplaySession(host),late=new DisplaySession(host);
            device.transfer.onSessionStarted(fresh);
            original.onSessionStarted(late);
            assertTrue("Canceled transfer must close its own display",late.closed);
            original.onSessionEnded(null);
            assertTrue(host.cover.active());
            host.cover.toggle();
            assertTrue("Current display must stay attached until user closes it",fresh.closed);
        }
    }

    @Test public void switchingToSelfieWhileCoverOpeningCancelsTheRearDisplay(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity host=owner.get();
            Fold device=new Fold();
            device.offer(host.cover,true);
            host.cover.toggle();
            host.lens.hasFront=host.lens.hasBack=true;
            host.switchLens();
            assertTrue(host.lens.front);
            DisplaySession late=new DisplaySession(host);
            device.presentation.onSessionStarted(late);
            assertTrue(late.closed);
            assertNull(late.content);
            assertFalse(host.cover.active());
        }
    }

    @Test public void acceptedTransferRemainsActiveWhileAndroidMovesTheActivity(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity host=owner.get();
            Fold device=new Fold();
            device.offer(host.cover,false);
            host.cover.toggle();
            DisplaySession transfer=new DisplaySession(host);
            device.transfer.onSessionStarted(transfer);
            owner.pause().stop();
            assertTrue(host.cover.active());
            assertFalse(transfer.closed);
            device.transfer.onSessionEnded(null);
            assertFalse(host.cover.active());
        }
    }

    @Test public void displayDisappearingDuringContentSetupLeavesCameraUsable(){
        try(ActivityController<MainActivity> owner=CameraWindowFixture.open()){
            MainActivity host=owner.get();
            Fold device=new Fold();
            device.offer(host.cover,true);
            host.cover.toggle();
            DisplaySession lost=new DisplaySession(host);
            lost.lost=true;
            device.presentation.onSessionStarted(lost);
            assertTrue(lost.closed);
            assertFalse(host.cover.active());
            device.offer(host.cover,true);
            host.cover.toggle();
            DisplaySession working=new DisplaySession(host);
            device.presentation.onSessionStarted(working);
            assertTrue(host.cover.active());
            assertNotNull(working.content);
            host.cover.toggle();
            assertTrue(working.closed);
        }
    }
}
