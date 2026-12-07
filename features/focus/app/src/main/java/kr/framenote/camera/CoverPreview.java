package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Binder;
import android.os.Build;
import android.os.SystemClock;

import android.widget.ImageView;
import android.widget.Toast;
import androidx.core.util.Consumer;
import androidx.window.area.*;
import androidx.window.java.area.WindowAreaControllerCallbackAdapter;
import java.util.List;

/** Only the device's designated rear-facing presentation area may receive camera frames. */
final class CoverPreview {
    private final MainActivity camera;
    private WindowAreaControllerCallbackAdapter controller;
    private Binder available,transferArea;
    private WindowAreaSession transferred;
    private WindowAreaSessionPresenter session;
    private ImageView screen;
    private Bitmap buffer;
    private long lastFrame;
    private boolean visible,requesting;
    private int generation;
    private Consumer<List<WindowAreaInfo>> listener;
    private void updateAreas(List<WindowAreaInfo> areas){
        available=null;transferArea=null;
        for(WindowAreaInfo area:areas){
            if(area.getType()!=WindowAreaInfo.Type.TYPE_REAR_FACING)continue;
            if(area.getCapability(WindowAreaCapability.Operation.OPERATION_PRESENT_ON_AREA).getStatus()
                    ==WindowAreaCapability.Status.WINDOW_AREA_STATUS_AVAILABLE)available=area.getToken();
            WindowAreaCapability.Operation move=WindowAreaCapability.Operation.OPERATION_TRANSFER_ACTIVITY_TO_AREA;
            WindowAreaCapability.Status status=area.getCapability(move).getStatus();
            if(status==WindowAreaCapability.Status.WINDOW_AREA_STATUS_AVAILABLE)transferArea=area.getToken();
            if(status==WindowAreaCapability.Status.WINDOW_AREA_STATUS_ACTIVE && transferred==null)
                transferred=area.getActiveSession(move);
        }
    }
    CoverPreview(MainActivity camera){this.camera=camera;}
    void resume(){
        if(Build.VERSION.SDK_INT<30 || controller!=null)return;
        try{
            WindowAreaControllerCallbackAdapter subscribed=new WindowAreaControllerCallbackAdapter(WindowAreaController.getOrCreate());
            controller=subscribed;
            listener=areas->{if(controller==subscribed)updateAreas(areas);};
            subscribed.addWindowAreaInfoListListener(camera.getMainExecutor(),listener);
        }catch(RuntimeException|LinkageError e){controller=null;listener=null;}
    }
    boolean offered(){return active() || (available!=null || transferArea!=null) && !requesting;}
    boolean active(){return session!=null || transferred!=null;}
    String actionLabel(){
        if(transferred!=null)return "안쪽 화면으로";
        if(session!=null)return "바깥 화면 끄기";
        return available!=null?"바깥 화면 함께 보기":"바깥 화면으로";
    }
    void toggle(){
        if(active()){close();return;}
        if(controller==null||requesting||!camera.resumed||camera.lens==null||camera.lens.front
                ||available==null&&transferArea==null)return;
        final int token=++generation;
        requesting=true;
        try{
            if(available==null){
                controller.transferActivityToWindowArea(transferArea,camera,camera.getMainExecutor(),new WindowAreaSessionCallback(){
                    private WindowAreaSession accepted;
                    public void onSessionStarted(WindowAreaSession opened){
                        if(token!=generation||camera.isDestroyed()){closeSession(opened);return;}
                        requesting=false;
                        accepted=transferred=opened;
                    }
                    public void onSessionEnded(Throwable error){
                        // An active transfer can span onStop while Android moves the activity.
                        if(transferred==accepted)transferred=null;
                        if(token!=generation)return;
                        transferred=null;requesting=false;
                        if(error!=null)unavailable();
                    }
                });
                return;
            }
            controller.presentContentOnWindowArea(available,camera,camera.getMainExecutor(),new WindowAreaPresentationSessionCallback(){
                public void onSessionStarted(WindowAreaSessionPresenter started){
                    if(token!=generation||camera.isDestroyed()){closeSession(started);return;}
                    requesting=false;session=started;
                    try{
                        screen=new ImageView(started.getContext());screen.setScaleType(ImageView.ScaleType.FIT_CENTER);
                        screen.setBackgroundColor(Color.BLACK);screen.setScaleX(-1f);
                        screen.setContentDescription("촬영 중인 후면 카메라");
                        started.setContentView(screen);visible=true;
                    }catch(RuntimeException detached){close();unavailable();}
                }
                public void onContainerVisibilityChanged(boolean show){if(token==generation){visible=show;if(!show)blank();}}
                public void onSessionEnded(Throwable error){if(token==generation){reset();if(error!=null)unavailable();}}
            });
        }catch(RuntimeException error){close();unavailable();}
    }
    private static void closeSession(WindowAreaSession ended){
        if(ended!=null)try{ended.close();}
        catch(RuntimeException detached){android.util.Log.w("OjjudaFocus","Closing rear display",detached);}
    }
    void close(){
        generation++;
        WindowAreaSession oldTransfer=transferred;
        WindowAreaSessionPresenter oldPresentation=session;
        transferred=null;
        reset();
        closeSession(oldTransfer);
        closeSession(oldPresentation);
    }
    private void unavailable(){if(camera.resumed)Toast.makeText(camera,"지금은 바깥 화면을 열 수 없어요",Toast.LENGTH_SHORT).show();}
    void frame(){
        if(!visible || screen==null || camera.lens==null || camera.lens.front ||
            !camera.resumed || !camera.connected || camera.dialogOpen || camera.openingCameraForCover())return;
        long now=SystemClock.uptimeMillis();
        if(now-lastFrame<(camera.batterySaver?125:67))return;
        lastFrame=now;
        int w=camera.view.getWidth(),h=camera.view.getHeight();if(w<=0||h<=0)return;
        float scale=Math.min(1f,640f/Math.max(w,h));w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
        if(buffer==null || buffer.getWidth()!=w || buffer.getHeight()!=h)buffer=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        try{if(camera.view.getBitmap(buffer)!=null){screen.setColorFilter(camera.tonePaint.getColorFilter());screen.setImageBitmap(buffer);screen.invalidate();}}
        catch(IllegalStateException e){blank();}
    }
    void blank(){if(screen!=null)screen.setImageDrawable(null);}
    private void reset(){blank();buffer=null;screen=null;session=null;visible=requesting=false;}
    void destroy(){close();}
    void stop(){
        generation++;
        WindowAreaControllerCallbackAdapter subscribed=controller;
        controller=null;
        if(subscribed!=null&&listener!=null)subscribed.removeWindowAreaInfoListListener(listener);
        listener=null;available=transferArea=null;
        WindowAreaSessionPresenter old=session;reset();closeSession(old);
    }
}
