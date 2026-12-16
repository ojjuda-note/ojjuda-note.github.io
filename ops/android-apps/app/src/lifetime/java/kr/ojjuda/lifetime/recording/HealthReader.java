package kr.ojjuda.lifetime.recording;

import android.annotation.TargetApi;
import android.content.Context;
import android.health.connect.*;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.json.JSONObject;

/** Kept out of pre-34 class loading. Foreground reads only, no writes to Health Connect. */
@TargetApi(34)
final class HealthReader {
    static void read(Context owner, int epoch){
        Context c=owner.getApplicationContext();
        HealthConnectManager manager=c.getSystemService(HealthConnectManager.class);
        if(manager==null){Steps.message="이 기기에서 헬스 커넥트를 사용할 수 없어요.";return;}
        Instant from=LocalDate.now(ClockMath.KOREA).minusDays(13).atStartOfDay(ClockMath.KOREA).toInstant();
        Instant to=Instant.now();
        TimeRangeFilter range=new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build();
        AggregateRecordsRequest<Long> request=new AggregateRecordsRequest.Builder<Long>(range)
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
        Steps.message="최근 14일의 걸음 수를 확인하고 있어요.";
        manager.aggregateGroupByDuration(request,Duration.ofDays(1),c.getMainExecutor(),
            new OutcomeReceiver<List<AggregateRecordsGroupedByDurationResponse<Long>>,HealthConnectException>() {
                @Override public void onResult(List<AggregateRecordsGroupedByDurationResponse<Long>> groups){
                    if(epoch!=Steps.epoch || !Steps.linked(c) || !Steps.permission(c))return;
                    try{
                        JSONObject days=new JSONObject();
                        for(AggregateRecordsGroupedByDurationResponse<Long> g:groups){
                            Long n=g.get(StepsRecord.STEPS_COUNT_TOTAL);
                            if(n==null || n<0 || n>200000 || g.getStartTime().isBefore(from) || g.getStartTime().isAfter(to))continue;
                            days.put(ClockMath.date(g.getStartTime().toEpochMilli()),n);
                        }
                        JSONObject result=new JSONObject().put("days",days).put("updated",System.currentTimeMillis());
                        Vault.open(c).write("connect",result.toString());
                        Steps.message=days.length()>0?"저장된 걸음을 불러왔어요.":"기록이 없어요. 삼성 헬스 등 원본 앱에서 걸음 공유를 확인해 주세요.";
                    }catch(Exception e){Steps.message="걸음 수를 저장할 수 없어요.";}
                }
                @Override public void onError(HealthConnectException e){
                    if(epoch==Steps.epoch)Steps.message="걸음 수를 불러오지 못했어요. 권한과 연결 상태를 확인해 주세요.";
                }
            });
    }
}
