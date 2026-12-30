package kr.ojjuda.lifetime.recording;

import android.Manifest;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.Bundle;
import android.os.Build;
import android.os.SystemClock;
import org.json.JSONObject;

public final class PathService extends Recording implements LocationListener {
    static volatile boolean active;
    static volatile String status = "";
    static volatile int revision;
    LocationManager locations;
    String provider;
    Location prev;
    private long lastSteps;
    private final WalkingLength stride=new WalkingLength();
    private final android.os.Handler timer=new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean slow;
    private final Runnable idle=()->{
        if(!running||slow)return;
        try{locations.requestLocationUpdates(provider,45000L,12f,this);slow=true;}
        catch(SecurityException denied){finish("위치 권한이 없어 경로 기록을 멈췄어요.");return;}
        catch(RuntimeException ignored){}
    };
    private void moving(){
        timer.removeCallbacks(idle);
        if(slow)try{locations.requestLocationUpdates(provider,12000L,8f,this);slow=false;}
        catch(SecurityException denied){finish("위치 권한이 없어 경로 기록을 멈췄어요.");return;}
        catch(RuntimeException ignored){}
        timer.postDelayed(idle,180000L);
    }
    @Override boolean startReading() {
        locations=getSystemService(LocationManager.class);
        if (Build.VERSION.SDK_INT>=31 && locations.isProviderEnabled(LocationManager.FUSED_PROVIDER))
            provider=LocationManager.FUSED_PROVIDER;
        else if (locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) provider=LocationManager.GPS_PROVIDER;
        else if (locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) provider=LocationManager.NETWORK_PROVIDER;
        if(provider==null)return false;
        if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED)return false;
        status="현재 위치 확인 중";
        try{locations.requestLocationUpdates(provider,12000L,8f,this);}
        catch(SecurityException denied){return false;}
        return true;
    }
    @Override void setActive(boolean on){active=on;if(on)moving();else timer.removeCallbacks(idle);}
    @Override void stopReading(){status="";if(locations!=null)locations.removeUpdates(this);}
    @Override public void onProviderEnabled(String s) {}
    @Override public void onProviderDisabled(String s) {if(s.equals(provider))finish("휴대폰 위치가 꺼져 기록을 멈췄어요.");}
    @Override public void onStatusChanged(String s,int i,Bundle b){}
    @Override public void onLocationChanged(Location l) {
        if(!WalkAccess.routeAllowed(this)){finish("");return;}
        if(!running || started!=generation || !l.hasAccuracy() || !Double.isFinite(l.getLatitude()) || !Double.isFinite(l.getLongitude()))return;
        if(l.getAccuracy()>65) {status="정확한 위치를 기다리고 있어요.";return;}
        long now=System.currentTimeMillis(), t=l.getTime(), last=prev==null?0:prev.getTime();
        if (SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos()>60000000000L) return;
        double meters=prev==null?0:l.distanceTo(prev);
        if(prev!=null&&t-last<=300000&&!ClockMath.plausible(meters,t-last))return;
        if(prev!=null&&t-last<180000&&meters<Math.max(10,Math.min(45,(prev.getAccuracy()+l.getAccuracy())*.65)))return;
        if(!ClockMath.accept(l.getAccuracy(),t,now,last,meters))return;
        try {
            String d=ClockMath.date(t);
            boolean cut=last==0 || t-last>300000 || !d.equals(ClockMath.date(last)) || meters>100+(t-last)*.095;
            JSONObject p=new JSONObject().put("lat",Math.rint(l.getLatitude()*1e6)/1e6)
                .put("lng",Math.rint(l.getLongitude()*1e6)/1e6).put("t",t).put("cut",cut);
            Vault db=Vault.open(this);
            synchronized(db){
                if(started!=generation)return;
                db.add(d,p.toString());
            }
            long steps=WalkService.sensorSteps;
            if(!cut&&prev!=null&&WalkService.active&&!WalkService.estimating){
                int cm=stride.add(WalkingLength.sample(meters,t-last,steps-lastSteps,Math.max(prev.getAccuracy(),l.getAccuracy())));
                if(cm>0)try{db.write("strideCm",Integer.toString(cm));}catch(Exception ignored){}
            }
            lastSteps=steps;
            moving();prev=new Location(l);
            status="위치 기록 중 · "+java.time.Instant.ofEpochMilli(t).atZone(ClockMath.KOREA).toLocalTime().toString().substring(0,5);
            refreshShared();
        } catch(Exception e){finish("경로를 저장하지 못해 기록을 멈췄어요.");}
    }
}
