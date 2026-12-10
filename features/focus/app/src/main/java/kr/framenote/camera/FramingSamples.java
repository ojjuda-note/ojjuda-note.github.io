package kr.framenote.camera;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.RectF;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Low-resolution scene luminance and edges. No source images or face embeddings are stored. */
final class FramingSamples {
    private static final int COLS=5, ROWS=6, STEP=6, W=COLS*STEP, H=ROWS*STEP;
    private static final int COMPONENTS=4;
    static final int FEATURE_COUNT=COLS*ROWS*COMPONENTS;
    private final List<float[]>[] examples;
    @SuppressWarnings("unchecked")
    private FramingSamples(int count){
        examples=(List<float[]>[])new List<?>[count];
        for(int i=0;i<examples.length;i++)examples[i]=new ArrayList<>(3);
    }

    static FramingSamples load(AssetManager assets,String filename,String header,int count){
        FramingSamples model=new FramingSamples(count);
        try(BufferedReader in=new BufferedReader(new InputStreamReader(
                assets.open(filename),StandardCharsets.UTF_8))){
            if(!header.equals(in.readLine()))throw new IOException("Unknown format");
            String line;
            while((line=in.readLine())!=null){
                String[] columns=line.split("\\t");
                if(columns.length!=1+FEATURE_COUNT)throw new IOException("Invalid framing sample");
                int label=Integer.parseInt(columns[0]);
                if(label<0||label>=count||model.examples[label].size()>=3)throw new IOException("Invalid label");
                float[] sample=new float[FEATURE_COUNT];
                for(int i=0;i<sample.length;i++){
                    sample[i]=Float.parseFloat(columns[i+1]);
                    if(!Float.isFinite(sample[i])||Math.abs(sample[i])>2.001f)throw new IOException("Invalid feature");
                }
                model.examples[label].add(sample);
            }
            for(List<float[]> row:model.examples)if(row.size()!=3)throw new IOException("Incomplete framing samples");
            return model;
        }catch(IOException|NumberFormatException e){
            android.util.Log.w("OjjudaFocus","Framing examples unavailable: "+filename,e);
            return new FramingSamples(count);
        }
    }

    static float[] describe(Bitmap image){
        if(image==null||image.getWidth()<W||image.getHeight()<H)return null;
        int width=image.getWidth(),height=image.getHeight();
        int[] scanline=new int[width],luma=new int[W*H];
        float sum=0,sumSquares=0;
        for(int y=0;y<H;y++){
            int row=(2*y+1)*height/(2*H);
            image.getPixels(scanline,0,width,0,row,width,1);
            for(int x=0;x<W;x++){
                int rgb=scanline[(2*x+1)*width/(2*W)];
                int lum=(54*(rgb>>16&255)+183*(rgb>>8&255)+19*(rgb&255)+128)/256;
                luma[y*W+x]=lum;sum+=lum;sumSquares+=lum*lum;
            }
        }
        float mean=sum/luma.length;
        float deviation=(float)Math.sqrt(Math.max(0,sumSquares/luma.length-mean*mean));
        if(deviation<8)return null;
        float scale=Math.max(12,deviation),denominator=STEP*STEP*scale;
        float[] features=new float[FEATURE_COUNT];
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int offset=COMPONENTS*((y/STEP)*COLS+x/STEP);
            int dx=luma[y*W+Math.min(x+1,W-1)]-luma[y*W+Math.max(x-1,0)];
            int dy=luma[Math.min(y+1,H-1)*W+x]-luma[Math.max(y-1,0)*W+x];
            features[offset]+=luma[y*W+x]-mean;
            features[offset+1]+=Math.abs(dx);features[offset+2]+=Math.abs(dy);
            features[offset+3]+=(Math.abs(dx+dy)-Math.abs(dx-dy))*.5f;
        }
        for(int i=0;i<features.length;i++){
            float limit=i%COMPONENTS==3?1:2;
            features[i]=Math.max(-limit,Math.min(limit,features[i]/denominator));
        }
        return features;
    }

    float appearance(int index,float[] descriptor,boolean mirror){
        float best=Float.POSITIVE_INFINITY;
        for(float[] prototype:examples[index]){
            float total=0,weight=0;
            for(int y=0;y<ROWS;y++)for(int x=0;x<COLS;x++){
                int col=mirror?COLS-1-x:x;
                // Ignore the bottom outer corners where the source sheet included a playback icon.
                if(y==ROWS-1&&(x==0||x==COLS-1))continue;
                int f=COMPONENTS*(y*COLS+x),p=COMPONENTS*(y*COLS+col);
                total+=.40f*Math.abs(descriptor[f]-prototype[p]);
                total+=.23f*Math.abs(descriptor[f+1]-prototype[p+1]);
                total+=.23f*Math.abs(descriptor[f+2]-prototype[p+2]);
                total+=.14f*Math.abs(descriptor[f+3]-(mirror?-prototype[p+3]:prototype[p+3]));
                weight++;
            }
            best=Math.min(best,total/weight);
        }
        return best;
    }

    static boolean valid(float[] data){
        if(data==null||data.length!=FEATURE_COUNT)return false;
        for(float value:data)if(!Float.isFinite(value))return false;
        return true;
    }
    static float headDistance(RectF actual,RectF sample){
        float location=(float)Math.hypot(actual.centerX()-sample.centerX(),actual.centerY()-sample.centerY());
        float size=(float)Math.abs(Math.log(Math.max(.012f,actual.width())/sample.width()));
        return 2.8f*location+.20f*Math.min(3,size);
    }
}
