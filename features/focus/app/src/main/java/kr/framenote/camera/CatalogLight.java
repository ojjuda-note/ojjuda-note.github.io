package kr.framenote.camera;

import android.graphics.Bitmap;
import java.io.*;
import java.util.Arrays;

/** A small feathered fill on the shadowed cheek, only for a face with two visible eyes. */
final class CatalogLight {
    final Portrait region;
    final float gain;
    private CatalogLight(Portrait region,float gain){this.region=region;this.gain=gain;}

    static CatalogLight measure(Bitmap image, Portrait face){
        float rx=face.radius,ry=rx*face.aspect;
        if(rx*image.getWidth()<24)return null;
        int[] luminance=new int[2];
        float[] red=new float[2],blue=new float[2];
        for(int side=0;side<2;side++){
            float cx=face.x+(side==0?-.43f:.43f)*rx,cy=face.y+.20f*ry;
            int[] light=new int[25];int n=0;
            for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
                float px=cx+x*.075f*rx,py=cy+y*.075f*ry;
                if(px<0||px>=1||py<0||py>=1)return null;
                int c=image.getPixel((int)(px*image.getWidth()),(int)(py*image.getHeight()));
                int r=c>>16&255,g=c>>8&255,b=c&255;
                float total=r+g+b;
                if(total<36)return null;
                red[side]+=r/total;blue[side]+=b/total;
                light[n++]=(54*r+183*g+19*b+128)>>8;
            }
            Arrays.sort(light);
            // Reject hair, patterned cloth and edges cutting across a measurement patch.
            if(light[19]-light[5]>39)return null;
            luminance[side]=light[12];
        }
        int dark=luminance[0]<luminance[1]?0:1;
        int low=luminance[dark],high=luminance[1-dark],difference=high-low;
        if(low<34||low>145||high>225||difference<28||
                (Math.abs(red[0]-red[1])+Math.abs(blue[0]-blue[1]))/25>.09f)return null;
        float gain=Math.min(.13f,(difference-18)*.002f);
        float x=face.x+(dark==0?-.43f:.43f)*rx;
        return new CatalogLight(new Portrait(x,face.y+.20f*ry,rx*.46f,face.aspect,false),gain);
    }
    void write(DataOutput out)throws IOException{
        out.writeFloat(region.x);out.writeFloat(region.y);out.writeFloat(region.radius);out.writeFloat(region.aspect);out.writeFloat(gain);
    }
    static CatalogLight read(DataInput in)throws IOException{
        float x=in.readFloat(),y=in.readFloat(),r=in.readFloat(),a=in.readFloat(),gain=in.readFloat();
        if(!(x>=0&&x<=1&&y>=0&&y<=1&&r>0&&r<1&&a>0&&a<32&&gain>0&&gain<=.13f))throw new IOException("Invalid cheek light");
        return new CatalogLight(new Portrait(x,y,r,a,false),gain);
    }
}
