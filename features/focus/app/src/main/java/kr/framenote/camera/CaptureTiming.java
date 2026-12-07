package kr.framenote.camera;

import android.content.SharedPreferences;

/** Monotonic stage durations for the last stored capture; excludes time spent deciding when to open the editor. */
final class CaptureTiming {
    private static final String ID="timingPhoto",JPEG="timingJpeg",SAVE="timingSave",GRID="timingGrid";
    static void record(SharedPreferences.Editor edit,String uri,long request,long jpeg,long saved){
        edit.remove(GRID);
        if(request<0||jpeg<request||saved<jpeg){edit.remove(ID).remove(JPEG).remove(SAVE);return;}
        edit.putString(ID,uri).putLong(JPEG,jpeg-request).putLong(SAVE,saved-jpeg);
    }
    static void grid(SharedPreferences prefs,String uri,long elapsed){
        synchronized(MainActivity.class){
            if(elapsed>=0 && uri.equals(prefs.getString(ID,null)) && !prefs.contains(GRID))
                prefs.edit().putLong(GRID,elapsed).apply();
        }
    }
    static String read(SharedPreferences prefs){
        if(!prefs.contains(ID))return "다음 사진을 찍으면 이 휴대폰에서 걸린 시간이 표시돼요.";
        long grid=prefs.getLong(GRID,-1);
        return "촬영 요청 → 사진 데이터 도착   "+prefs.getLong(JPEG,0)+" ms\n"
                +"사진 데이터 도착 → 촬영본 보관   "+prefs.getLong(SAVE,0)+" ms\n"
                +"추천 화면 열기 → 6장 준비   "+(grid<0?"측정 전":grid+" ms");
    }
}
