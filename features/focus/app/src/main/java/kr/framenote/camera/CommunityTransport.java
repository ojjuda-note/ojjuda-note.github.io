package kr.framenote.camera;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

final class CommunityTransport implements CommunityLearning.Transport {
    private static final String ENDPOINT="https://ziezbdjofcugznowiuda.supabase.co/rest/v1/rpc/";
    private static final String PUBLISHABLE_KEY="sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo";
    static final class HttpFailure extends IOException {
        final int status;
        HttpFailure(int status){super("Community service HTTP "+status);this.status=status;}
    }
    @Override public JSONObject call(String method,JSONObject body)throws IOException,JSONException{
        boolean photo = "focus_detail_submit".equals(method) || "focus_reference_submit".equals(method);
        if(!photo && !"focus_detail_model".equals(method) && !"focus_detail_withdraw".equals(method)
                && !"focus_reference_withdraw".equals(method)
                && !"focus_style_recipes".equals(method)&&!"focus_style_withdraw".equals(method)&&!"focus_style_sync".equals(method))
            throw new IOException("Unknown method");
        byte[] payload=body.toString().getBytes(StandardCharsets.UTF_8);
        if(payload.length>(photo ? 1040*1024 : 8192))throw new IOException("Snapshot too large");
        HttpsURLConnection connection=(HttpsURLConnection)new URL(ENDPOINT+method).openConnection();
        try{
            connection.setConnectTimeout(6000);connection.setReadTimeout(photo ? 25000 : 8000);
            connection.setInstanceFollowRedirects(false);connection.setUseCaches(false);
            connection.setRequestMethod("POST");connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type","application/json; charset=utf-8");
            connection.setRequestProperty("Accept","application/json");
            connection.setRequestProperty("User-Agent","OjjudaFocus");
            connection.setRequestProperty("apikey",PUBLISHABLE_KEY);
            connection.setFixedLengthStreamingMode(payload.length);
            try(OutputStream out=connection.getOutputStream()){out.write(payload);}
            int status=connection.getResponseCode();
            if(status<200||status>=300)throw new HttpFailure(status);
            try(InputStream in=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] block=new byte[1024];int size;
                while((size=in.read(block))!=-1){
                    if(out.size()+size>16*1024)throw new IOException("Invalid response size");
                    out.write(block,0,size);
                }
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{connection.disconnect();}
    }
}
