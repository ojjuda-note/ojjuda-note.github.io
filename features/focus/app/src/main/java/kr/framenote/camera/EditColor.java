package kr.framenote.camera;

import android.graphics.Bitmap;
import android.graphics.RectF;
import java.io.*;
import java.util.*;

/** One light and colour analysis per photograph. Face light is measured separately for each face. */
final class EditColor {
    private final int[] tone=new int[256];
    final int red,blue;
    float noise;
    private final int saturation;
    final boolean lowLight,developed;
    private final List<Portrait> faces=new ArrayList<>();
    CatalogLight cheek;
    StyleFrames.Grade grade;
    private final List<Float> fill=new ArrayList<>();
    private final Table[] tables=new Table[PhotoEdit.SOFT+1];
    // After the capture development, these immutable look tables only depend on the night flag.
    private static final Table[][] finishedTables=new Table[2][PhotoEdit.SOFT+1];

    EditColor(int[] pixels,boolean developed){
        this.developed=developed;
        SceneMeter.Reading reading=SceneMeter.measure(pixels,64,64);
        red=reading.red;blue=reading.blue;saturation=reading.saturation;
        AutoToneCurve capture=new AutoToneCurve(pixels,true);
        int dark=0,lit=0;
        for(int c:pixels){int y=luma(c);if(y<53)dark++;if(y>116)lit++;}
        lowLight=dark>=pixels.length*.5f && lit<pixels.length*.15f;
        int previous=0;
        for(int i=0;i<256;i++){
            // Smooth the highlight shoulder, preserving the endpoints and luminance ordering.
            int value=Math.max(previous,Math.min(255,i+capture.delta[i]));
            tone[i]=value-i;previous=value;
        }
    }
    void measureFaces(Bitmap frame,PhotoEdit.Subject subject){
        List<RectF> bounds=subject.faces;
        if(bounds.isEmpty() && !subject.headUnseen && subject.people==1 && subject.heads!=null)bounds=Collections.singletonList(subject.heads);
        float aspect=frame.getWidth()/(float)frame.getHeight();
        for(RectF b:bounds){
            if(b.width()*frame.getWidth()<12||b.height()*frame.getHeight()<14)continue;
            float radius=Math.min(b.width()*.48f,b.height()/(aspect*2.5f));
            for(RectF other:bounds)if(other!=b){
                float distance=(float)Math.hypot(b.centerX()-other.centerX(),(b.centerY()-other.centerY())/(1.25f*aspect));
                radius=Math.min(radius,distance*b.width()/(b.width()+other.width()));
            }
            if(radius<.009f)continue;
            Portrait region=new Portrait(b.centerX(),b.centerY(),radius,aspect,false);
            if((subject.campaign!=CampaignStudy.NONE||subject.decoratedTree)&&subject.visibleEyes&&subject.faces.size()==1)
                cheek=CatalogLight.measure(frame,region);
            float gain=region.measureGain(frame);
            if(gain>=.035f){faces.add(region);fill.add(gain);}
        }
    }
    private static int luma(int c){return (54*(c>>16&255)+183*(c>>8&255)+19*(c&255)+128)>>8;}
    private static float smooth(float t){t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);}
    private static final class Table{
        final byte[] red,green,blue;
        final int[] mono=new int[256];
        Table(EditColor color,int kind){
            boolean gray=kind==PhotoEdit.BW;
            float sat=kind==PhotoEdit.FILM?.94f:kind==PhotoEdit.SOFT?.92f:1;
            if(!color.developed && !color.lowLight)sat+=color.saturation*.006f;
            float rg=color.developed?0:color.red*.004f,bg=color.developed?0:color.blue*.004f;
            float gg=-(.2126f*rg+.0722f*bg)/.7152f;
            boolean sameChannels=kind!=PhotoEdit.FILM && rg==0 && bg==0;
            red=gray?null:new byte[65536];
            green=gray||sameChannels?red:new byte[65536];
            blue=gray||sameChannels?red:new byte[65536];
            int last=0;
            for(int y=0;y<256;y++){
                float mid=(float)Math.sin(Math.PI*y/255);
                float contrast=kind==PhotoEdit.FILM?.055f:kind==PhotoEdit.DETAIL?.075f:gray?.11f:kind==PhotoEdit.SOFT?-.075f:0;
                int lift=(color.developed?0:color.tone[y])+Math.round((y-118)*contrast*mid);
                // A film look should keep night shadows and coloured lights recognisable.
                if(color.lowLight && y<55)lift=Math.round(lift*smooth(y/55f));
                last=Math.min(255,Math.max(last,y+lift));mono[y]=last;lift=last-y;
                if(gray)continue;
                float balance=smooth(y/40f)*smooth((255-y)/46f);
                float warmth=kind==PhotoEdit.FILM?3*balance*mid:0;
                for(int v=0;v<256;v++){
                    int index=(y<<8)|v;
                    float base=lift+(v-y)*(sat-1);
                    if(sameChannels){red[index]=protect(v,base);continue;}
                    red[index]=protect(v,base+warmth+v*rg*balance);
                    green[index]=protect(v,base+v*gg*balance);
                    blue[index]=protect(v,base-warmth+v*bg*balance);
                }
            }
        }
        private static byte protect(int code,float delta){
            int room=delta>0?255-code:code;
            return (byte)Math.min(255,Math.max(0,code+Math.round(delta*Math.min(1,room/24f))));
        }
    }
    private synchronized Table table(int kind){
        if(developed){
            Table[] group=finishedTables[lowLight?1:0];
            synchronized(group){
                if(group[kind]==null)group[kind]=new Table(this,kind);
                return group[kind];
            }
        }
        if(tables[kind]==null)tables[kind]=new Table(this,kind);
        return tables[kind];
    }
    private static final int[] catalogShift=new int[256];
    static {
        for(int y=0;y<256;y++){
            float shadows=smooth((y-8)/40f)*(1-smooth((y-51)/72f));
            float highlights=smooth((y-165)/51f)*(1-smooth((y-222)/32f));
            catalogShift[y]=Math.round(4*shadows-3*highlights);
        }
    }
    private static int boundChannel(int x){return Math.max(0,Math.min(255,x));}
    void apply(Bitmap image,PhotoEdit.Look look){
        int kind=look.kind;
        if(developed && kind==PhotoEdit.NATURAL)return;
        boolean catalog=kind==PhotoEdit.CATALOG;
        Table table=catalog?null:table(kind);
        int w=image.getWidth(),h=image.getHeight();
        StyleFrames.Grade reference=catalog&&look.id.startsWith("ref")?grade:null;
        int[] tone=reference==null?null:reference.tone();
        int[] rows=new int[w*Math.min(32,h)];
        for(int top=0;top<h;top+=32){
            int n=Math.min(32,h-top);image.getPixels(rows,0,w,0,top,w,n);
            for(int i=0;i<w*n;i++){
                int c=rows[i],y=luma(c),index=y<<8;
                if(catalog){
                    int r=c>>16&255,g=c>>8&255,b=c&255;
                    int delta=catalogShift[y];
                    if(reference!=null){
                        int dx=i%w,dy=top+i/w;
                        float bg=reference.background(look.crop.left+(dx+.5f)*look.crop.width()/w,
                                look.crop.top+(dy+.5f)*look.crop.height()/h);
                        delta=Math.round(tone[y]*(.30f+.70f*bg));
                        float amount=bg*Math.min(1,Math.min(y,255-y)/38f);
                        float sat=amount*reference.saturation*.01f;
                        r=boundChannel(r+Math.round(reference.warm*amount+(r-y)*sat));
                        g=boundChannel(g+Math.round((g-y)*sat));
                        b=boundChannel(b+Math.round(-reference.warm*amount+(b-y)*sat));
                    }
                    // Equal offsets preserve differences between color channels, including saturated print.
                    delta=Math.max(-Math.min(r,Math.min(g,b)),Math.min(255-Math.max(r,Math.max(g,b)),delta));
                    rows[i]=0xff000000|(r+delta)<<16|(g+delta)<<8|(b+delta);
                }else if(table.red==null)rows[i]=0xff000000|table.mono[y]*0x010101;
                else rows[i]=0xff000000|(table.red[index|(c>>16&255)]&255)<<16|
                        (table.green[index|(c>>8&255)]&255)<<8|(table.blue[index|(c&255)]&255);
            }
            image.setPixels(rows,0,w,0,top,w,n);
        }
        if(catalog&&cheek!=null)CaptureFinish.applyFace(image,look.crop,cheek.region,cheek.gain);
        if(!developed||kind==PhotoEdit.DETAIL||catalog){
            for(int i=0;i<faces.size();i++)
                CaptureFinish.applyFace(image,look.crop,faces.get(i),fill.get(i)*(kind==PhotoEdit.DETAIL?1f:.70f));
        }
    }
    void write(DataOutput out)throws IOException{
        out.writeBoolean(developed);out.writeBoolean(lowLight);out.writeInt(red);out.writeInt(blue);out.writeInt(saturation);out.writeFloat(noise);
        for(int v:tone)out.writeByte(v);
        out.writeInt(faces.size());
        for(int i=0;i<faces.size();i++){Portrait f=faces.get(i);out.writeFloat(f.x);out.writeFloat(f.y);
            out.writeFloat(f.radius);out.writeFloat(f.aspect);out.writeFloat(fill.get(i));}
    }
    EditColor(DataInput in)throws IOException{
        developed=in.readBoolean();lowLight=in.readBoolean();red=in.readInt();blue=in.readInt();saturation=in.readInt();noise=in.readFloat();
        for(int i=0;i<256;i++)tone[i]=in.readByte();
        int n=in.readInt();if(n<0||n>64)throw new IOException("Face count");
        for(int i=0;i<n;i++){faces.add(new Portrait(in.readFloat(),in.readFloat(),in.readFloat(),in.readFloat(),false));fill.add(in.readFloat());}
    }
}
