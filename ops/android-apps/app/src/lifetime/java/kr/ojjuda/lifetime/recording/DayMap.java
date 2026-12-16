package kr.ojjuda.lifetime.recording;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.location.Location;
import android.net.Uri;
import android.net.http.HttpResponseCache;
import android.view.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;

/** A static Web Mercator overview for the native recording panel. Roads are opt-in. */
final class DayMap extends View {
    private final TrackingActivity owner;
    private final List<double[]> samples=new ArrayList<>();
    private final List<Bitmap> tiles=new ArrayList<>();
    private final List<RectF> boxes=new ArrayList<>();
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private double left=1,right=0,top=1,bottom=0,distance;
    private int zoom;
    private float xOrigin,yOrigin,pixels;
    private volatile boolean closed;

    static void open(TrackingActivity a,Vault db,String day) {
        try{
            LocalDate d=LocalDate.parse(day);
            JSONArray marks=new JSONArray(db.path(day));
            DayMap map=new DayMap(a,marks);
            LinearLayout panel=new LinearLayout(a);
            panel.setOrientation(LinearLayout.VERTICAL);
            int dp=(int)(a.getResources().getDisplayMetrics().density*14);
            panel.setPadding(dp,dp,dp,0);
            if(marks.length()>0)panel.addView(map,new LinearLayout.LayoutParams(-1,dp*17));
            TextView summary=new TextView(a);
            summary.setTextSize(15);summary.setTextColor(0xff202632);summary.setPadding(0,dp/2,0,dp/2);
            summary.setText(marks.length()==0?"이날 저장한 위치가 없어요.":String.format(Locale.KOREA,
                "약 %,.0f m  ·  위치 %,d개",map.distance,marks.length()));
            panel.addView(summary);
            AlertDialog dialog=new AlertDialog.Builder(a).setTitle(day+" 이동 경로").setView(panel)
                .setNegativeButton("날짜 선택",null).setPositiveButton("닫기",null).create();
            if(marks.length()>0){
                Button roads=new Button(a);roads.setText("일반 지도 불러오기");panel.addView(roads);
                roads.setOnClickListener(v->new AlertDialog.Builder(a).setTitle("일반 지도")
                    .setMessage("OpenStreetMap에 지도 영역과 IP 주소가 전달돼요. 경로 파일과 건강 정보는 전송하지 않아요.")
                    .setNegativeButton("취소",null).setPositiveButton("지도 불러오기",(w,n)->{
                        roads.setText("© OpenStreetMap contributors");
                        roads.setOnClickListener(btn->a.open(new Intent(Intent.ACTION_VIEW,Uri.parse("https://www.openstreetmap.org/copyright"))));
                        map.roads();
                    }).show());
                if(!PathService.active||!day.equals(ClockMath.date(System.currentTimeMillis()))){
                    dialog.setButton(AlertDialog.BUTTON_NEUTRAL,"삭제",(DialogInterface.OnClickListener)null);
                }
            }
            dialog.setOnDismissListener(ignored->map.stop());
            dialog.show();
            dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v->{
                DatePickerDialog picker=new DatePickerDialog(a,(calendar,y,m,num)->{
                    dialog.dismiss();open(a,db,LocalDate.of(y,m+1,num).toString());
                },d.getYear(),d.getMonthValue()-1,d.getDayOfMonth());
                picker.getDatePicker().setMaxDate(System.currentTimeMillis());picker.show();
            });
            Button remove=dialog.getButton(AlertDialog.BUTTON_NEUTRAL);
            if(remove!=null)remove.setOnClickListener(v->new AlertDialog.Builder(a).setMessage(day+" 경로를 지울까요?")
                .setNegativeButton("취소",null).setPositiveButton("삭제",(box,b)->{
                    try{
                        if(PathService.active&&day.equals(ClockMath.date(System.currentTimeMillis())))return;
                        db.erasePath(day);dialog.dismiss();
                    }catch(Exception e){Toast.makeText(a,"삭제하지 못했어요.",Toast.LENGTH_SHORT).show();}
                }).show());
        }catch(Exception e){Toast.makeText(a,"이날 경로를 읽을 수 없어요.",Toast.LENGTH_SHORT).show();}
    }
    DayMap(TrackingActivity a,JSONArray marks)throws Exception {
        super(a);owner=a;
        double lat0=0,lon0=0;long t0=0;
        float[] meters=new float[1];
        for(int i=0;i<marks.length();i++){
            JSONObject p=marks.getJSONObject(i);
            double lat=p.getDouble("lat"),lon=p.getDouble("lng");
            long t=p.getLong("t");
            double x=(lon+180)/360;
            double phi=Math.toRadians(Math.max(-85.0511,Math.min(85.0511,lat)));
            double y=(1-Math.log(Math.tan(phi)+1/Math.cos(phi))/Math.PI)/2;
            boolean cut=i==0||p.optBoolean("cut")||t<=t0||t-t0>300000;
            if(!cut){
                Location.distanceBetween(lat0,lon0,lat,lon,meters);
                if(meters[0]>100+(t-t0)*.095)cut=true;else distance+=meters[0];
            }
            samples.add(new double[]{x,y,cut?1:0});
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
            lat0=lat;lon0=lon;t0=t;
        }
        setContentDescription("지도 위의 이동 경로");
    }
    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
        if(samples.isEmpty())return;
        float tile=getResources().getDisplayMetrics().density*256;
        zoom=17;
        while(zoom>0&&((right-left)*(1<<zoom)*tile>.85*w || (bottom-top)*(1<<zoom)*tile>.85*h))zoom--;
        pixels=(1<<zoom)*tile;
        xOrigin=(float)(w/2.0-(left+right)*pixels*.5);
        yOrigin=(float)(h/2.0-(top+bottom)*pixels*.5);
        tiles.clear();boxes.clear();
    }
    @Override protected void onDraw(Canvas canvas){
        canvas.drawColor(0xffeef2f5);
        for(int i=0;i<tiles.size();i++)canvas.drawBitmap(tiles.get(i),null,boxes.get(i),paint);
        android.graphics.Path line=new android.graphics.Path();
        float x=0,y=0;int n=0;
        for(double[] p:samples){
            x=(float)(xOrigin+p[0]*pixels);y=(float)(yOrigin+p[1]*pixels);
            if(n++==0||p[2]>0)line.moveTo(x,y);else line.lineTo(x,y);
        }
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setColor(Color.WHITE);paint.setStrokeWidth(12);canvas.drawPath(line,paint);
        paint.setColor(0xff087657);paint.setStrokeWidth(7);canvas.drawPath(line,paint);
        paint.setStyle(Paint.Style.FILL);
        for(double[] p:samples)if(p[2]>0)canvas.drawCircle((float)(xOrigin+p[0]*pixels),(float)(yOrigin+p[1]*pixels),8,paint);
        paint.setColor(0xff191b27);if(n>0)canvas.drawCircle(x,y,9,paint);
    }
    void roads(){
        if(pixels<=0 || closed)return;
        int count=1<<zoom;float tile=pixels/count;
        int x0=Math.max(0,(int)Math.floor(-xOrigin/tile)),y0=Math.max(0,(int)Math.floor(-yOrigin/tile));
        int x1=Math.min(count-1,(int)Math.floor((getWidth()-xOrigin)/tile));
        int y1=Math.min(count-1,(int)Math.floor((getHeight()-yOrigin)/tile));
        for(int x=x0;x<=x1;x++)for(int y=y0;y<=y1;y++){
            float l=xOrigin+x*tile,t=yOrigin+y*tile;
            RectF box=new RectF(l,t,l+tile,t+tile);
            String path=zoom+"/"+x+"/"+y+".png";
            worker.submit(()->fetch(path,box));
        }
        worker.submit(()->post(()->{
            if(!closed&&tiles.isEmpty())Toast.makeText(owner,"지도를 불러오지 못해 경로만 표시해요.",Toast.LENGTH_SHORT).show();
        }));
    }
    private void fetch(String path,RectF box){
        if(closed)return;
        HttpURLConnection c=null;
        try{
            if(HttpResponseCache.getInstalled()==null)
                HttpResponseCache.install(new File(owner.getCacheDir(),"map-tiles"),24L*1024*1024);
            c=(HttpURLConnection)new URL("https://tile.openstreetmap.org/"+path).openConnection();
            c.setConnectTimeout(5000);c.setReadTimeout(5500);c.setUseCaches(true);c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent","OjjudaLifeClock/2.0 (kr.ojjuda.lifetime; https://ojjuda.kr/lifetime/)");
            if(c.getResponseCode()!=200)return;
            try(InputStream stream=c.getInputStream()){
                Bitmap b=BitmapFactory.decodeStream(stream);
                if(b!=null)post(()->{if(!closed){tiles.add(b);boxes.add(box);invalidate();}});
            }
        }catch(IOException ignored){}finally{if(c!=null)c.disconnect();}
    }
    void stop(){closed=true;worker.shutdownNow();}
    static void clear(Context c) {
        try {
            HttpResponseCache cache=HttpResponseCache.getInstalled();
            if(cache==null && new File(c.getCacheDir(),"map-tiles").exists())
                cache=HttpResponseCache.install(new File(c.getCacheDir(),"map-tiles"),24L*1024*1024);
            if(cache!=null)cache.delete();
        } catch(IOException ignored){}
    }
}
