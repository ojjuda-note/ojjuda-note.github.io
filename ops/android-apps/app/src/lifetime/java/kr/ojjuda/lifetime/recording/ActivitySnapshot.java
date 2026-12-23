package kr.ojjuda.lifetime.recording;

import android.content.Context;
import java.time.LocalDate;
import org.json.JSONObject;
import org.json.JSONArray;

/** Single-day map pages with a bounded payload. The caller has no database or service controls. */
public final class ActivitySnapshot {
    public static String read(Context c,String args){
        try{
            if(args.startsWith("cal|"))return CalendarReader.read(c,args);
            if(!args.matches("\\d{4}-\\d{2}-\\d{2}\\|\\d{1,5}\\|-?\\d{1,10}"))return null;
            String[] fields=args.split("\\|");
            LocalDate target=LocalDate.parse(fields[0]),today=LocalDate.now(ClockMath.KOREA);
            if(target.isAfter(today)||target.getYear()<1900)return null;
            int offset=Integer.parseInt(fields[1]),revision=PathService.revision;
            if(offset>86400)return null;
            JSONObject out=new JSONObject().put("kind","lifetime.activity.1").put("d",fields[0])
                .put("walking",WalkService.active).put("gps",PathService.active)
                .put("rev",revision).put("status",PathService.active?PathService.status:"");
            Vault db=Vault.open(c);
            synchronized(db){
                if(revision!=Integer.parseInt(fields[2]))offset=0;
                out.put("strideCm",Recording.strideCm(c)).put("sleepState",SleepReceiver.state(c)).put("sharedSleep",SharedSleep.snapshot(c));
                try{out.put("sleep",SleepReceiver.records(db,System.currentTimeMillis()));}catch(Exception ignored){}
                JSONObject totals=Steps.summary(c);
                JSONObject values=totals.getJSONObject("values"),steps=new JSONObject();
                JSONObject sensor=totals.getJSONObject("sensor");
                JSONObject health=totals.getJSONObject("health");
                // Both the selected chart (including its comparison) and today's summary
                // use this same snapshot. No raw Health Connect records leave the vault.
                for(int i=0;i<91;i++){
                    String day=(i<60?target.minusDays(i):today.minusDays(i-60)).toString();
                    if(!values.has(day))continue;
                    int value=values.getInt(day);
                    int fromHealth=health.optInt(day,-1),fromSensor=sensor.optInt(day,-1);
                    steps.put(day,new JSONObject().put("v",value).put("phone",fromHealth>=0 && value>fromSensor));
                }
                JSONArray points=new JSONArray(db.slice(fields[0],offset));
                return out.put("steps",steps).put("offset",offset).put("points",points)
                    .put("more",points.length()==240).put("linked",totals.optBoolean("linked")).toString();
            }
        } catch(Exception ignored){return null;}
    }
}
