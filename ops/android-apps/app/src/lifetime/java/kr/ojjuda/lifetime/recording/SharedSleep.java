package kr.ojjuda.lifetime.recording;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.health.connect.datatypes.SleepSessionRecord;
import org.json.JSONArray;

/** Foreground, read-only. Never save external sleep to the phone journal. */
public final class SharedSleep {
    static final String READ="android.permission.health.READ_SLEEP";
    private static volatile int epoch;
    private static volatile String result="[]";
    static volatile String status="";
    static boolean linked(Context c){return c.getSharedPreferences("lifetimeSources",0).getBoolean("sleep",false);}
    static boolean allowed(Context c){return Build.VERSION.SDK_INT>=34&&c.checkSelfPermission(READ)==PackageManager.PERMISSION_GRANTED;}
    static void link(Context c,boolean on){
        epoch++;result="[]";status="";
        c.getSharedPreferences("lifetimeSources",0).edit().putBoolean("sleep",on).apply();
        if(on)refresh(c);
    }
    static JSONArray snapshot(Context c)throws Exception{
        return linked(c)&&allowed(c)?new JSONArray(result):new JSONArray();
    }
    public static void refresh(Context c){
        if(!linked(c))return;
        if(!allowed(c)){link(c,false);return;}
        int token=++epoch;
        status="수면 기록 확인 중";
        try{if(Build.VERSION.SDK_INT>=34)Reader.read(c.getApplicationContext(),token);}
        catch(RuntimeException|LinkageError e){status="헬스 커넥트를 확인해 주세요.";}
    }
    @android.annotation.TargetApi(34)
    private static class Reader {
        static void read(Context c,int token){
            android.health.connect.HealthConnectManager manager=c.getSystemService(android.health.connect.HealthConnectManager.class);
            if(manager==null){status="이 기기는 연동을 지원하지 않아요.";return;}
            java.time.Instant now=java.time.Instant.now();
            android.health.connect.TimeRangeFilter range=new android.health.connect.TimeInstantRangeFilter.Builder()
                .setStartTime(now.minus(java.time.Duration.ofDays(14))).setEndTime(now).build();
            android.health.connect.ReadRecordsRequest<SleepSessionRecord> request=
                new android.health.connect.ReadRecordsRequestUsingFilters.Builder<>(SleepSessionRecord.class)
                .setTimeRangeFilter(range).setPageSize(270).setAscending(false).build();
            manager.readRecords(request,c.getMainExecutor(),new android.os.OutcomeReceiver<android.health.connect.ReadRecordsResponse<SleepSessionRecord>,android.health.connect.HealthConnectException>(){
                public void onResult(android.health.connect.ReadRecordsResponse<SleepSessionRecord> data){
                    if(token!=epoch||!linked(c)||!allowed(c))return;
                    JSONArray rows=new JSONArray();
                    for(SleepSessionRecord rec:data.getRecords()){
                        long start=rec.getStartTime().toEpochMilli(),end=rec.getEndTime().toEpochMilli(),awake=0;
                        if(end>now.toEpochMilli()||end-start<60000||end-start>86400000L)continue;
                        for(SleepSessionRecord.Stage stage:rec.getStages()){
                            int kind=stage.getType();
                            if(kind==SleepSessionRecord.StageType.STAGE_TYPE_AWAKE||
                               kind==SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED||
                               kind==SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED)
                                awake+=Math.max(0,stage.getEndTime().toEpochMilli()-stage.getStartTime().toEpochMilli());
                        }
                        rows.put(new JSONArray().put(start).put(end).put(Math.round(awake/60000.0)));
                    }
                    result=rows.toString();
                    status=rows.length()>0?"최근 14일 수면 연동 완료":"공유된 수면이 없어요. 삼성 헬스 등의 공유 설정을 확인하세요.";
                }
                public void onError(android.health.connect.HealthConnectException e){
                    if(token==epoch){status="수면 연동을 다시 확인해 주세요.";result="[]";}
                }
            });
        }
    }
}
