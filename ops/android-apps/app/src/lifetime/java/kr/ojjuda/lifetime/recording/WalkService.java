package kr.ojjuda.lifetime.recording;

import android.hardware.*;
import android.os.SystemClock;
import org.json.JSONObject;

public final class WalkService extends Recording implements SensorEventListener {
    static volatile boolean active;
    private final StrideDetector fallback=new StrideDetector();
    static volatile boolean estimating;
    SensorManager sensors;
    long prevCount=-1, prevTime, since;
    static Sensor preferred(SensorManager sm,int type) {
        Sensor s=sm.getDefaultSensor(type,true);
        return s==null?sm.getDefaultSensor(type):s;
    }
    @Override boolean startReading() {
        sensors=getSystemService(SensorManager.class);
        since=SystemClock.elapsedRealtimeNanos();estimating=false;
        for(int type:new int[]{Sensor.TYPE_STEP_DETECTOR,Sensor.TYPE_STEP_COUNTER}){
            Sensor sensor=preferred(sensors,type);
            if(sensor!=null && (sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_UI,0) ||
                sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_NORMAL,0))){
                ensureTodayRow();
                return true;
            }
        }
        Sensor accel=preferred(sensors,Sensor.TYPE_ACCELEROMETER);
        estimating=accel!=null && sensors.registerListener(this,accel,40000,0);
        if(estimating)ensureTodayRow();
        return estimating;
    }
    void ensureTodayRow(){
        try{
            Vault db=Vault.open(this);
            String day=ClockMath.date(System.currentTimeMillis());
            synchronized(db){
                JSONObject totals=new JSONObject(db.read("steps","{}"));
                if(!totals.has(day)){totals.put(day,0);db.write("steps",totals.toString());}
            }
        }catch(Exception ignored){}
    }
    @Override void setActive(boolean on){active=on;}
    @Override void stopReading(){if(sensors!=null)sensors.unregisterListener(this);}
    @Override public void onAccuracyChanged(Sensor s,int accuracy){}
    @Override public void onSensorChanged(SensorEvent event){
        if(!running || started!=generation || event.values.length==0 || !Float.isFinite(event.values[0]))return;
        long time=System.currentTimeMillis()-Math.max(0,(SystemClock.elapsedRealtimeNanos()-event.timestamp)/1000000L);
        int diff;
        if(event.sensor.getType()==Sensor.TYPE_ACCELEROMETER){
            if(event.timestamp<since||event.values.length<3)return;
            diff=fallback.add(event.values[0],event.values[1],event.values[2],event.timestamp/1000000L);
        }else if(event.sensor.getType()==Sensor.TYPE_STEP_DETECTOR){
            if(event.timestamp<since || event.values[0]!=1)return;
            diff=1;
        }else{
            long count=(long)event.values[0];
            if(count<0 || (prevCount>=0 && time<prevTime))return;
            // Some devices report a cached counter before delivering current readings.
            if(event.timestamp<since && prevCount>=0)return;
            time=Math.max(time,System.currentTimeMillis()-(SystemClock.elapsedRealtimeNanos()-since)/1000000L);
            diff=ClockMath.delta(prevCount,count,time,prevTime);
            prevCount=count;prevTime=time;
        }
        if(diff<=0)return;
        try{
            Vault db=Vault.open(this);
            String day=ClockMath.date(time);
            synchronized(db){
                if(started!=generation)return;
                JSONObject totals=new JSONObject(db.read("steps","{}"));
                totals.put(day,Math.min(200000,totals.optInt(day)+diff));
                db.write("steps",totals.toString());
            }
            updateNotice(stepSummaryTitle(this),"실시간 걸음 측정 중 · 탭하면 기록을 볼 수 있어요.");
        }catch(Exception e){finish("저장할 수 없어 걸음 측정을 멈췄어요.");}
    }
}
