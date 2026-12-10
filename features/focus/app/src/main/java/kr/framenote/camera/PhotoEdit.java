package kr.framenote.camera;

import android.graphics.*;
import android.media.ExifInterface;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.*;

/** All crop coordinates refer to the upright original, including mirrored selfies. */
final class PhotoEdit {
    static final int ORIGINAL=0, NATURAL=1, FILM=2, BW=3, CAMERA=4, DETAIL=5, SOFT=6, CATALOG=7;
    private static final RectF ALL=new RectF(0,0,1,1);
    static final class Subject{
        RectF heads,body,upper,campaignCrop;
        int campaign;
        StyleFrames study;boolean decoratedTree;
        final List<RectF> faces=new ArrayList<>();
        final List<float[]> joints=new ArrayList<>();
        float x=.5f,y=.5f,waist=-1;
        boolean full,torsoUpright,headUnseen,visibleEyes,visibleLeg;
        RectF protectedRegion(){return (full||headUnseen) && body!=null?body:heads;}
        int people;
        static Subject from(Guide.Pose pose,List<GroupSelfie.Face> faces){
            Subject s=new Subject();s.people=faces.size();
            for(GroupSelfie.Face f:faces){
                s.faces.add(new RectF(f.bounds));
                RectF a=new RectF(f.bounds);
                a.inset(-a.width()*.14f,-a.height()*.20f);
                a.intersect(ALL);
                if(s.heads==null)s.heads=a;else s.heads.union(a);
            }
            if(s.heads!=null){s.x=s.heads.centerX();s.y=s.heads.centerY();}
            if(pose!=null && pose.person && s.people<=1 && (s.heads==null||s.heads.contains(pose.faceX,pose.eyeY))){
                s.headUnseen=s.faces.isEmpty() && (!pose.has(0)||pose.p[0][2]<.40f||!pose.has(1)&&!pose.has(2)
                        ||pose.eyeY<.025f||pose.eyeY>.975f||pose.faceX<.02f||pose.faceX>.98f);
                // A skirt may cover both knees while its hem and a shoe are clearly visible.
                s.visibleLeg=pose.feet&&(pose.has(11)||pose.has(12))&&
                        pose.mean(0,15,16)-pose.mean(0,11,12)>.12f;
                s.visibleEyes=pose.has(1)&&pose.has(2)&&Math.abs(pose.p[1][0]-pose.p[2][0])<.40f*Math.abs(pose.p[1][1]-pose.p[2][1]);
                s.people=1;s.x=pose.faceX;s.y=pose.eyeY;
                if(s.headUnseen){s.x=pose.mean(1,5,6);s.y=pose.mean(0,5,6);}
                float span=pose.has(5)&&pose.has(6)?Math.max(.055f,(float)Math.hypot(pose.p[5][1]-pose.p[6][1],pose.p[5][0]-pose.p[6][0])):.15f;
                if(s.heads==null)s.heads=bounded(s.x-span*.48f,pose.top,s.x+span*.48f,s.y+span*.62f);
                float left=s.heads.left,right=s.heads.right;
                for(int i=0;i<17;i++)if(pose.has(i)){
                    left=Math.min(left,pose.p[i][1]);right=Math.max(right,pose.p[i][1]);
                }
                s.body=bounded(left-.035f,Math.min(pose.top,s.heads.top)-.018f,right+.035f,Math.max(pose.bottom,s.heads.bottom)+.035f);
                s.full=!s.headUnseen && pose.full && pose.has(15)&&pose.has(16);
                if(pose.has(11)&&pose.has(12)){
                    s.waist=pose.mean(0,11,12);
                    if(pose.has(5)&&pose.has(6)){
                        s.torsoUpright=s.waist-pose.mean(0,5,6)>Math.abs(pose.mean(1,5,6)-pose.mean(1,11,12));
                        s.upper=new RectF(s.heads);
                        for(int i:new int[]{5,6,11,12})s.upper.union(pose.p[i][1],pose.p[i][0]);
                        s.upper.inset(-.025f,-.025f);s.upper.intersect(ALL);
                    }
                }
                for(int i:new int[]{7,8,9,10,13,14,15,16})if(pose.has(i)&&pose.p[i][2]>=.50f)
                    s.joints.add(new float[]{pose.p[i][1],pose.p[i][0]});
            }
            if(s.body!=null && pose!=null){
                for(int wrist:new int[]{9,10}){
                    int elbow=wrist-2;
                    if(!pose.has(wrist)||!pose.has(elbow)||pose.p[wrist][2]<.48f)continue;
                    float x=pose.p[wrist][1]+.52f*(pose.p[wrist][1]-pose.p[elbow][1]);
                    float y=pose.p[wrist][0]+.52f*(pose.p[wrist][0]-pose.p[elbow][0]);
                    RectF hand=bounded(x-.014f,y-.014f,x+.014f,y+.014f);
                    if(hand.isEmpty())continue;
                    s.body.union(hand);
                    if(s.upper!=null && s.upper.top<y && y<s.upper.bottom)s.upper.union(hand);
                }
            }
            return s;
        }
        // Follow only the component connected to this face. Include hair, headwear, sleeves and shoes.
        void protectOutline(Bitmap mask){
            int w=mask.getWidth(),h=mask.getHeight();
            int[] a=new int[w*h],queue=new int[a.length];mask.getPixels(a,0,w,0,0,w,h);
            int origin=Math.min(h-1,Math.max(0,(int)(y*h)))*w+Math.min(w-1,Math.max(0,(int)(x*w)));
            if((a[origin]>>>24)<145)return;
            RectF crown=new RectF(heads),figure=new RectF(heads);
            float originalTop=heads.top,originalHeight=heads.height(),half=heads.width()*.72f;
            int take=0,end=1;queue[0]=origin;a[origin]=0;
            RectF armOutline=torsoUpright && upper!=null?new RectF(upper):null;
            float[] centersX=new float[w],centersY=new float[h];
            for(int i=0;i<w;i++)centersX[i]=(i+.5f)/w;
            for(int i=0;i<h;i++)centersY[i]=(i+.5f)/h;
            float centerX=heads.centerX(),centerY=heads.centerY();
            int left=w,right=-1,top=h,bottom=-1;
            while(take<end){
                int at=queue[take++],row=at/w,col=at-row*w;
                float px=centersX[col],py=centersY[row];
                left=Math.min(left,col);right=Math.max(right,col);top=Math.min(top,row);bottom=Math.max(bottom,row);
                if(armOutline!=null && py>=upper.top && py<=waist-.02f)armOutline.union(px,py);
                if(Math.abs(px-centerX)<=half && py<=centerY && py>=originalTop-originalHeight)
                    crown.top=Math.min(crown.top,py);
                if(col>0 && (a[at-1]>>>24)>=126){a[at-1]=0;queue[end++]=at-1;}
                if(col+1<w && (a[at+1]>>>24)>=126){a[at+1]=0;queue[end++]=at+1;}
                if(row>0 && (a[at-w]>>>24)>=126){a[at-w]=0;queue[end++]=at-w;}
                if(row+1<h && (a[at+w]>>>24)>=126){a[at+w]=0;queue[end++]=at+w;}
            }
            figure.union(centersX[left],centersY[top]);figure.union(centersX[right],centersY[bottom]);
            if(end<16)return;
            if(crown.top<heads.top)heads.top=Math.max(0,crown.top-.012f);
            if(upper!=null){
                upper.union(heads);
                if(armOutline!=null){armOutline.inset(-.012f,0);armOutline.intersect(ALL);upper.union(armOutline);}
            }
            if((full||headUnseen) && body!=null){
                figure.inset(-.012f,-.014f);figure.intersect(ALL);body.union(figure);
            }
        }
    }
    static final class Look{
        final String id,title; final RectF crop; final int kind;
        Look(String id,String title,RectF crop,int kind){this.id=id;this.title=title;this.crop=new RectF(crop);this.kind=kind;}
    }
    static final class Plan{
        final Subject subject; final List<Look> looks=new ArrayList<>(6);
        final EditColor color;
        final int nativeWidth,nativeHeight;
        Plan(Subject subject,int[] colors,int w,int h){this(subject,new EditColor(colors,false),w,h);}
        Plan(Subject subject,EditColor color,int w,int h){
            this.subject=subject;this.color=color;nativeWidth=w;nativeHeight=h;
        }
    }
    static Plan plan(Bitmap preview,Subject subject,int w,int h,boolean finished){
        return plan(preview,subject,w,h,finished,finished);
    }
    static Plan plan(Bitmap preview,Subject subject,int w,int h,boolean finished,boolean developed){
        return plan(preview,subject,w,h,finished,developed,ReferenceLook.sample(preview));
    }
    static Plan plan(Bitmap preview,Subject subject,int w,int h,boolean finished,boolean developed,int[] pixels){
        if(subject==null)subject=new Subject();
        CropAnalysis scene=new CropAnalysis(pixels);
        if(subject.people==0)scene.locate(subject);
        EditColor color=new EditColor(pixels,developed);
        color.measureFaces(preview,subject);
        Plan plan=new Plan(subject,color,w,h);
        Subject s=subject;float aspect=w/(float)h;
        boolean scenicPortrait=scene.leafyPortrait(s,pixels);
        int group=s.people==2?StyleFrames.DUO:s.decoratedTree&&s.people<=1?(s.people==0?StyleFrames.TREE_ONLY:StyleFrames.TREE)
                :scenicPortrait?StyleFrames.OUTDOOR:s.people==1&&(s.campaign==CampaignStudy.MODEL||!s.full&&s.waist>0&&s.heads!=null)?StyleFrames.APPAREL:0;
        int learned=-1;
        if(s.study!=null&&group!=0){
            float x=s.people==0?.5f:s.x,y=s.people==0?.5f:s.y;
            float[] measured=StyleFrames.measure(pixels,x,y,s.people>0);
            learned=s.study.nearest(group,x,y,s.waist-y,measured);
            if(learned>=0){
                RectF guard=s.body==null?s.heads:s.body;
                if(guard!=null){
                    guard=new RectF(guard);
                    if(s.people==2||!s.full)guard.bottom=1;
                    guard.inset(-.055f,-.04f);guard.intersect(ALL);
                }
                color.grade=StyleFrames.Grade.fit(s.study.rows[learned],measured,guard);
                RectF crop=StyleFrames.safeCrop(s,s.study.rows[learned],group);
                if(crop==null||cutsJoint(s,crop))crop=ALL;
                plan.looks.add(new Look("ref"+learned,StyleFrames.NAMES[learned],crop,CATALOG));
            }
        }
        if(learned<0&&scenicPortrait)plan.looks.add(new Look("scenicPortrait","풍경 속 전신",ALL,CATALOG));
        if(learned<0&&s.campaign!=CampaignStudy.NONE&&(!scenicPortrait||s.campaignCrop!=null)){
            RectF crop=s.campaignCrop;
            if(crop==null||s.body==null||!crop.contains(s.body)||cutsJoint(s,crop))crop=ALL;
            String title=s.campaign==CampaignStudy.FABRIC?"원단 디테일":s.campaign==CampaignStudy.BACK?"의상 뒷면":s.full?"착장 전신":"착장 모델컷";
            if(!scenicPortrait||overlap(crop,ALL)<.90f)plan.looks.add(new Look("catalog",title,crop,CATALOG));
        }
        if(s.people>0){
            RectF protect=s.protectedRegion();
            if(s.full){
                addCrop(plan,"full","여백 있는 전신",bestWindow(plan,scene,around(s.body,.12f,aspect,.64f),s.body),s.body);
                if(plan.looks.isEmpty())plan.looks.add(new Look("full","전신 구도",ALL,DETAIL));
            }
            if(s.people==1 && !s.headUnseen && (s.upper!=null || s.waist>s.heads.bottom+.06f)){
                RectF upper=new RectF(s.heads);
                upper.bottom=Math.min(1,s.waist+.035f);
                if(s.body!=null){float half=Math.min(s.body.width()*.47f,Math.max(.12f,s.heads.width()*1.15f));
                    upper.left=Math.min(upper.left,s.x-half);upper.right=Math.max(upper.right,s.x+half);}
                upper.intersect(ALL);
                if(s.upper!=null)upper=new RectF(s.upper);
                float ratio=upper.width()*aspect>upper.height()*1.15f?1.4f:.82f;
                addCrop(plan,"upper","상반신",bestWindow(plan,scene,around(upper,.10f,aspect,ratio),upper),upper);
            }
            for(int n=0;n<2;n++){
                float third=n==0?.34f:.66f;
                float width=Math.min(.83f,Math.max(.64f,protect.width()+.06f));
                float height=Math.min(1,Math.max(.78f,Math.max(protect.height()+.07f,width*aspect/1.12f)));
                RectF box=protectWindow(s.x-width*third,s.y-height*.35f,width,height,protect);
                float location=(s.x-box.left)/box.width();
                if(Math.abs(location-third)<=.065f)addCrop(plan,n==0?"left":"right",
                        (s.people>1?"단체 ":"인물 ")+(n==0?"왼쪽 구도":"오른쪽 구도"),box,protect);
            }
            if(s.people>1)addCrop(plan,"group","단체 구도",around(s.heads,.26f,aspect,1.45f),s.heads);
        }
        while(plan.looks.size()>4)plan.looks.remove(plan.looks.size()-1);
        boolean cameraInGrid=finished && plan.looks.size()<4;
        if(cameraInGrid)plan.looks.add(new Look("camera","촬영 보정",ALL,CAMERA));
        RectF protect=s.protectedRegion();
        float[] ratios={1,1.25f,.8f,1.7778f};
        String[] titles={"정사각 구도","가로 구도","세로 구도","와이드 구도"};
        for(int i=0;i<ratios.length && plan.looks.size()<4;i++){
            float nw=Math.min(.94f,.94f*ratios[i]/aspect),nh=nw*aspect/ratios[i];
            RectF box=protectWindow(s.x-nw*.50f,s.y-nh*(s.people>0?.35f:.49f),nw,nh,protect);
            addCrop(plan,"format"+i,titles[i],bestWindow(plan,scene,box,protect),protect);
        }
        if(plan.looks.size()<4 && plan.looks.stream().noneMatch(l->l.kind==DETAIL))plan.looks.add(new Look("detail",s.people>0&&!s.headUnseen?"얼굴빛 보정":"명암 보정",ALL,DETAIL));
        if(plan.looks.size()<4)plan.looks.add(new Look("soft","부드러운 톤",ALL,SOFT));
        if(plan.looks.size()<4)plan.looks.add(new Look("mono","흑백",ALL,BW));
        if(plan.looks.size()<4)plan.looks.add(new Look("natural","자연광 보정",ALL,NATURAL));
        if(finished&&!cameraInGrid)plan.looks.add(new Look("camera","촬영 색감",ALL,CAMERA));
        else plan.looks.add(new Look("film",plan.color.lowLight?"야간 필름":"은은한 필름",ALL,FILM));
        // Rank only real previews that fit this source. The original always stays in the same place.
        plan.looks.sort((a,b)->Float.compare(score(plan,b,scene),score(plan,a,scene)));
        plan.looks.add(new Look("original","원본",ALL,ORIGINAL));
        return plan;
    }
    private static float score(Plan plan,Look look,CropAnalysis scene){
        RectF b=look.crop;Subject s=plan.subject;
        if(look.kind==CAMERA)return .77f;
        if(look.kind==FILM||look.kind==BW||look.kind==SOFT)return .56f;
        if(look.id.startsWith("ref"))return .90f+.09f*scene.quality(b);
        if(look.id.equals("scenicPortrait"))return .86f+.13f*scene.quality(b);
        if(look.kind==CATALOG)return .71f+.24f*scene.quality(b);
        float x=(s.x-b.left)/b.width(),y=(s.y-b.top)/b.height();
        float placement=1-Math.min(Math.abs(x-.333f),Math.abs(x-.667f));
        float headroom=s.people==0?1-Math.abs(y-.50f):1-Math.abs(y-.34f);
        return .33f*placement+.24f*headroom+.28f*scene.quality(b)+.15f*(float)Math.sqrt(b.width()*b.height());
    }
    private static boolean cutsJoint(Subject s,RectF b){
        float mx=.025f*b.width(),my=.025f*b.height();
        for(float[] joint:s.joints){
            float x=joint[0],y=joint[1];
            if(y>=b.top-my && y<=b.bottom+my &&
                    (b.left>.002f&&Math.abs(x-b.left)<mx||b.right<.998f&&Math.abs(x-b.right)<mx))return true;
            if(x>=b.left-mx && x<=b.right+mx &&
                    (b.top>.002f&&Math.abs(y-b.top)<my||b.bottom<.998f&&Math.abs(y-b.bottom)<my))return true;
        }
        return false;
    }
    private static RectF bestWindow(Plan plan,CropAnalysis scene,RectF seed,RectF protectedRegion){
        RectF best=null;float bestScore=-Float.MAX_VALUE;
        for(float scale:new float[]{1,.94f,1.045f}){
            float w=Math.min(1,seed.width()*scale),h=Math.min(1,seed.height()*scale);
            for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
                RectF b=protectWindow(seed.centerX()-w*.5f+dx*.055f*w,seed.centerY()-h*.5f+dy*.055f*h,w,h,protectedRegion);
                if(protectedRegion!=null && !b.contains(protectedRegion)||cutsJoint(plan.subject,b))continue;
                if(b.width()*b.height()>.955f)continue;
                float v=scene.quality(b)-.08f*(Math.abs(b.centerX()-seed.centerX())+Math.abs(b.centerY()-seed.centerY()));
                if(v>bestScore){best=b;bestScore=v;}
            }
        }
        return best;
    }
    private static RectF protectWindow(float x,float y,float w,float h,RectF subject){
        if(subject!=null && w>=subject.width() && h>=subject.height()){
            x=Guide.clamp(x,subject.right-w,subject.left);
            y=Guide.clamp(y,subject.bottom-h,subject.top);
        }
        return window(x,y,w,h);
    }
    private static void addCrop(Plan plan,String id,String title,RectF crop,RectF protect){
        if(crop==null || cutsJoint(plan.subject,crop) || crop.width()<.28f || crop.height()<.26f ||
                crop.width()*crop.height()>.955f || protect!=null && !crop.contains(protect))return;
        for(Look other:plan.looks)if(overlap(crop,other.crop)>.90f)return;
        plan.looks.add(new Look(id,title,crop,NATURAL));
    }
    private static float overlap(RectF a,RectF b){
        float shared=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*
                Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
        return shared/(a.width()*a.height()+b.width()*b.height()-shared);
    }
    private static RectF bounded(float l,float t,float r,float b){
        return new RectF(Math.max(0,l),Math.max(0,t),Math.min(1,r),Math.min(1,b));
    }
    private static RectF around(RectF b,float margin,float aspect,float target){
        float w=Math.max(b.width()*(1+2*margin),b.height()*(1+2*margin)*target/aspect);
        float h=Math.max(b.height()*(1+2*margin),w*aspect/target);
        w=Math.min(1,w);h=Math.min(1,h);
        return window(b.centerX()-w*.5f,b.centerY()-h*.5f,w,h);
    }
    private static RectF window(float x,float y,float w,float h){
        x=Guide.clamp(x,0,1-w);y=Guide.clamp(y,0,1-h);
        return new RectF(x,y,Math.min(1,x+w),Math.min(1,y+h));
    }
    static Rect rect(RectF crop,int w,int h){
        int x=Math.min(w-1,Math.max(0,Math.round(crop.left*w))),y=Math.min(h-1,Math.max(0,Math.round(crop.top*h)));
        return new Rect(x,y,Math.max(x+1,Math.min(w,Math.round(crop.right*w))),Math.max(y+1,Math.min(h,Math.round(crop.bottom*h))));
    }
    static Bitmap read(File file,int edge,int[] size)throws IOException{
        return new Source(file).decode(ALL,edge,size);
    }
    /** Decode a crop in upright image coordinates at the requested output resolution. */
    static final class Source{
        final File file;
        final int width,height,uprightW,uprightH,iso;
        private final ByteBuffer jpeg;
        Source(File file)throws IOException{
            this.file=file;
            BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;BitmapFactory.decodeFile(file.toString(),bounds);
            width=bounds.outWidth;height=bounds.outHeight;
            if(width<=0||height<=0)throw new IOException("Invalid JPEG");
            ExifInterface exif=new ExifInterface(file);
            int orientation=exif.getAttributeInt(ExifInterface.TAG_ORIENTATION,1);
            iso=exif.getAttributeInt(ExifInterface.TAG_ISO_SPEED_RATINGS,0);
            int degrees=Photo.rotationDegrees(orientation);
            boolean swap=degrees==90||degrees==270;uprightW=swap?height:width;uprightH=swap?width:height;
            try(FileInputStream input=new FileInputStream(file)){
                FileChannel channel=input.getChannel();
                jpeg=channel.map(FileChannel.MapMode.READ_ONLY,0,channel.size());
            }
        }
        Bitmap decode(RectF crop,int limit,int[] size)throws IOException{
            if(size!=null){size[0]=uprightW;size[1]=uprightH;}
            Rect visible=rect(crop,uprightW,uprightH);
            int longest=Math.max(visible.width(),visible.height());
            double scale=limit<=0?1d:Math.min(1d,(double)limit/longest);
            int dw=Math.max(1,(int)Math.round(visible.width()*scale));
            int dh=Math.max(1,(int)Math.round(visible.height()*scale));
            // ImageDecoder applies EXIF before cropping and allocates the requested output.
            // Use the same decoder for a tight crop on both low-memory and high-memory devices.
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(jpeg.duplicate()),(decoder,info,source)->{
                int targetW=Math.max(dw,(int)Math.round(uprightW*scale));
                int targetH=Math.max(dh,(int)Math.round(uprightH*scale));
                int left=Math.min(targetW-dw,(int)Math.round(visible.left*scale));
                int top=Math.min(targetH-dh,(int)Math.round(visible.top*scale));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                decoder.setMutableRequired(true);
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
                if(targetW!=uprightW||targetH!=uprightH)decoder.setTargetSize(targetW,targetH);
                if(left!=0||top!=0||dw!=targetW||dh!=targetH)
                    decoder.setCrop(new Rect(left,top,left+dw,top+dh));
            });
        }
    }
    static Bitmap preview(Bitmap source,Plan plan,Look look,int edge){
        Bitmap out=cropBitmap(source,look.crop,edge);
        finish(out,plan,look);
        return out;
    }
    static Bitmap cropBitmap(Bitmap source,RectF normalized,int edge){
        try(PreviewPyramid levels=new PreviewPyramid(source)){return cropBitmap(source,levels,normalized,edge);}
    }
    static Bitmap cropBitmap(Bitmap source,PreviewPyramid levels,RectF normalized,int edge){
        Rect crop=rect(normalized,source.getWidth(),source.getHeight());
        float scale=edge<=0?1:Math.min(1,edge/(float)Math.max(crop.width(),crop.height()));
        return levels.crop(crop,Math.max(1,Math.round(crop.width()*scale)),Math.max(1,Math.round(crop.height()*scale)));
    }
    static void finish(Bitmap image,Plan plan,Look look){
        if(look.kind==ORIGINAL||look.kind==CAMERA)return;
        if(android.os.Build.VERSION.SDK_INT>=34 && image.hasGainmap())image.setGainmap(null);
        float nativeEdge=Math.max(plan.nativeWidth*look.crop.width(),plan.nativeHeight*look.crop.height());
        float scale=Math.max(image.getWidth(),image.getHeight())/Math.max(1,nativeEdge);
        if(look.kind!=CATALOG && plan.color.noise>0 && scale>.5f)ShadowChroma.apply(image,plan.color.noise*Math.min(1,2*scale-1));
        plan.color.apply(image,look);
    }
    /** Decode the requested output from camera pixels so a tight crop can fill a large screen. */
    static Bitmap render(File file,Plan plan,Look look,int edge)throws IOException{
        Bitmap selected=new Source(file).decode(look.crop,edge,null);
        try{
            finish(selected,plan,look);
            return selected;
        }catch(RuntimeException|Error failure){selected.recycle();throw failure;}
    }

    static Bitmap filterPreview(File source,CameraFilter filter,int edge)throws IOException{
        Bitmap image=read(source,edge,null);
        try{applyFilter(image,filter);return image;}
        catch(RuntimeException|Error failure){image.recycle();throw failure;}
    }

    static void applyFilter(Bitmap image,CameraFilter filter){
        if(android.os.Build.VERSION.SDK_INT>=34 && image.hasGainmap())image.setGainmap(null);
        ColorMatrix matrix=new ColorMatrix();filter.color().getColorMatrix(matrix);
        NativePhoto.applyTone(image,matrix.getArray(),null);
    }
    static void exportFilter(File source,File destination,CameraFilter filter)throws IOException{
        // Work in the stored orientation and keep its EXIF transform. This avoids a second
        // sensor-sized bitmap for portrait shots on a tight heap.
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inMutable=true;options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        options.inPreferredColorSpace=ColorSpace.get(ColorSpace.Named.SRGB);
        Bitmap full=BitmapFactory.decodeFile(source.toString(),options);
        if(full==null)throw new IOException("Cannot decode original for filter");
        try{
            applyFilter(full,filter);
            encode(full,destination);
        }finally{full.recycle();}
        copyCaptureTags(source,destination,false);
    }
    static void export(File source,File destination,Plan plan,Look look)throws IOException{
        Bitmap selected=render(source,plan,look,0);
        try{encode(selected,destination);}finally{selected.recycle();}
        copyCaptureTags(source,destination,true);
    }
    static void encode(Bitmap selected,File destination)throws IOException{
        try(FileOutputStream os=new FileOutputStream(destination)){
            if(!selected.compress(Bitmap.CompressFormat.JPEG,97,os))throw new IOException("JPEG export");
        }
    }
    static void copyCaptureTags(File source,File destination,boolean upright)throws IOException{
        ExifInterface before=new ExifInterface(source),after=new ExifInterface(destination);
        for(String key:new String[]{ExifInterface.TAG_DATETIME_ORIGINAL,ExifInterface.TAG_SUBSEC_TIME_ORIGINAL,ExifInterface.TAG_MAKE,
                ExifInterface.TAG_MODEL,ExifInterface.TAG_EXPOSURE_TIME,ExifInterface.TAG_F_NUMBER,ExifInterface.TAG_ISO_SPEED_RATINGS,
                ExifInterface.TAG_FOCAL_LENGTH,ExifInterface.TAG_WHITE_BALANCE,ExifInterface.TAG_FLASH}){
            String value=before.getAttribute(key);if(value!=null)after.setAttribute(key,value);
        }
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        BitmapFactory.decodeFile(destination.toString(),bounds);
        if(bounds.outWidth>0 && bounds.outHeight>0){
            String w=Integer.toString(bounds.outWidth),h=Integer.toString(bounds.outHeight);
            after.setAttribute(ExifInterface.TAG_IMAGE_WIDTH,w);after.setAttribute(ExifInterface.TAG_IMAGE_LENGTH,h);
            after.setAttribute(ExifInterface.TAG_PIXEL_X_DIMENSION,w);after.setAttribute(ExifInterface.TAG_PIXEL_Y_DIMENSION,h);
        }
        int orientation=upright?1:before.getAttributeInt(ExifInterface.TAG_ORIENTATION,1);
        after.setAttribute(ExifInterface.TAG_ORIENTATION,Integer.toString(orientation));after.saveAttributes();
    }
}
