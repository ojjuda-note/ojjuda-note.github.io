package kr.framenote.camera;

import android.content.Context;
import android.graphics.*;
import android.net.Uri;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.UUID;

/** A bounded, evictable cache of camera JPEGs for non-destructive review. */
final class ReviewEdits {
    private static final long BUDGET=96L*1024*1024;
    private static final int MAX_JPEG=40*1024*1024,MAX_PHOTOS=24,OLD_FORMAT=0x46524332,GEOMETRY_FORMAT=0x46524333,FORMAT=0x46524334;
    private static final int PAIR_FORMAT=0x46524335,BODY_PAIR_FORMAT=0x46524336;
    private final File entry;
    private final UUID pairId;
    private final int direction;
    private final boolean rewrite;
    private final float halfNoise;
    private final int nativeEdge,pairWidth,pairHeight;
    private final float[] halfMatrix,gains;
    private final AutoToneCurve halfCurve;
    private final ReviewGeometry geometry;
    private final Portrait[] faces;

    private static File file(Context context,Uri uri){
        String name=UUID.nameUUIDFromBytes(uri.toString().getBytes(StandardCharsets.UTF_8))+".edit";
        return new File(new File(context.getCacheDir(),"photo-review"),name);
    }

    static void remember(Context context,Uri uri,byte[] jpeg,int orientation,boolean rewrite,float[] matrix,
                         AutoToneCurve curve,Portrait[] faces,float[] gains,ReviewGeometry geometry)throws IOException{
        remember(context,uri,jpeg,orientation,rewrite,matrix,curve,faces,gains,geometry,0);
    }
    static void remember(Context context,Uri uri,byte[] jpeg,int orientation,boolean rewrite,float[] matrix,
                         AutoToneCurve curve,Portrait[] faces,float[] gains,ReviewGeometry geometry,float noise)throws IOException{
        if(jpeg.length>MAX_JPEG)return;
        File entry=file(context,uri),directory=entry.getParentFile();
        if(!directory.isDirectory()&&!directory.mkdirs()&&!directory.isDirectory())throw new IOException("Review cache");
        File temp=File.createTempFile("capture-", ".part", directory);
        try{
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(temp)))){
                boolean pair=geometry!=null&&geometry.finishPair!=null;
                boolean bodyOnly=!pair&&geometry!=null&&geometry.body!=null&&geometry.body.isPair()
                        &&geometry.framing==null&&geometry.blurMask==null;
                out.writeInt(pair?PAIR_FORMAT:bodyOnly?BODY_PAIR_FORMAT:FORMAT);
                if(pair||bodyOnly){
                    UUID id=UUID.randomUUID();
                    out.writeLong(id.getMostSignificantBits());out.writeLong(id.getLeastSignificantBits());
                }
                out.writeByte(orientation);out.writeBoolean(rewrite);
                out.writeBoolean(matrix!=null);
                if(matrix!=null){
                    float[] identity=new ColorMatrix().getArray();
                    for(int i=0;i<20;i++)out.writeFloat((matrix[i]+identity[i])*.5f);
                }
                out.writeBoolean(curve!=null&&curve.changes);
                if(curve!=null&&curve.changes)curve.writeHalf(out);
                int count=gains==null||faces==null?0:Math.min(64,Math.min(gains.length,faces.length));
                out.writeByte(count);
                for(int i=0;i<count;i++){
                    out.writeFloat(faces[i].x);out.writeFloat(faces[i].y);out.writeFloat(faces[i].radius);
                    out.writeFloat(gains[i]*.5f);
                }
                out.writeBoolean(geometry!=null);if(geometry!=null)geometry.write(out);
                if(pair)geometry.finishPair.write(out);
                out.writeFloat(noise*.5f);
                if(noise>0){
                    BitmapFactory.Options size=bounds(jpeg);
                    out.writeInt(Math.max(size.outWidth,size.outHeight));
                }
                out.writeInt(jpeg.length);out.write(jpeg);
            }
            Files.move(temp.toPath(),entry.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
            trim(directory);
        }finally{temp.delete();}
    }

    private static synchronized void trim(File directory){
        File[] files=directory.listFiles();
        if(files==null)return;
        Arrays.sort(files,Comparator.comparingLong(File::lastModified).reversed());
        long bytes=0;int count=0;
        for(File item:files){
            if(item.getName().endsWith(".part")){
                if(System.currentTimeMillis()-item.lastModified()>86400000L)item.delete();
                continue;
            }
            bytes+=item.length();
            if(++count>MAX_PHOTOS||bytes>BUDGET)item.delete();
        }
    }

    private ReviewEdits(File entry,DataInputStream in,boolean readBounds)throws IOException{
        int format=in.readInt();
        boolean identified=format==PAIR_FORMAT||format==BODY_PAIR_FORMAT;
        if(!identified && format!=FORMAT && format!=GEOMETRY_FORMAT && format!=OLD_FORMAT)throw new IOException("Review format");
        pairId=identified?new UUID(in.readLong(),in.readLong()):null;
        this.entry=entry;direction=in.readUnsignedByte();rewrite=in.readBoolean();
        if(direction<1||direction>8)throw new IOException("Review orientation");
        if(in.readBoolean()){
            halfMatrix=new float[20];for(int i=0;i<20;i++)halfMatrix[i]=in.readFloat();
        }else halfMatrix=null;
        halfCurve=in.readBoolean()?new AutoToneCurve(in):null;
        int count=in.readUnsignedByte();
        if(count>64)throw new IOException("Review faces");
        faces=new Portrait[count];gains=new float[count];
        for(int i=0;i<count;i++){
            faces[i]=new Portrait(in.readFloat(),in.readFloat(),in.readFloat(),1,false);
            gains[i]=in.readFloat();
        }
        ReviewGeometry shape=in.readBoolean()?ReviewGeometry.read(in,format!=OLD_FORMAT):null;
        if(identified){
            if(shape==null||shape.framing!=null||shape.blurMask!=null||shape.body!=null&&!shape.body.isPair())
                throw new IOException("Invalid paired review");
            if(format==PAIR_FORMAT)shape=new ReviewGeometry(null,shape.body,null,NaturalFaceFinish.PairReplay.read(in));
            else if(shape.body==null)throw new IOException("Missing body pair");
        }
        geometry=shape;
        halfNoise=format==FORMAT||identified?in.readFloat():0;
        if(!(halfNoise>=0&&halfNoise<=1))throw new IOException("Invalid noise strength");
        nativeEdge=halfNoise>0?in.readInt():0;
        if(halfNoise>0&&nativeEdge<1)throw new IOException("Invalid photo size");
        // Use the existing JPEG header without decoding the full image or changing old recipes.
        if(readBounds&&geometry!=null&&(geometry.finishPair!=null||geometry.body!=null&&geometry.body.isPair())){
            int length=in.readInt();
            if(length<2||length>MAX_JPEG||length>entry.length())throw new IOException("Review size");
            BitmapFactory.Options size=new BitmapFactory.Options();
            size.inJustDecodeBounds=true;
            BitmapFactory.decodeStream(in,null,size);
            int degrees=Photo.rotationDegrees(direction);
            boolean swap=degrees==90||degrees==270;
            pairWidth=swap?size.outHeight:size.outWidth;
            pairHeight=swap?size.outWidth:size.outHeight;
        }else{pairWidth=pairHeight=0;}
    }

    static void published(Context c,Uri privateUri,Uri galleryUri){
        File pending=file(c,privateUri);
        if(!pending.isFile())return;
        try{Files.move(pending.toPath(),file(c,galleryUri).toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);}
        catch(IOException problem){android.util.Log.w("OjjudaFocus","Comparison cache unavailable",problem);}
    }

    static ReviewEdits find(Context c,Uri uri)throws IOException{
        File entry=file(c,uri);
        if(!entry.isFile())return null;
        try(DataInputStream in=stream(entry)){return new ReviewEdits(entry,in,true);}
    }

    private static DataInputStream stream(File entry)throws IOException{
        return new DataInputStream(new BufferedInputStream(new FileInputStream(entry)));
    }

    // Open a fresh descriptor on every action. Eviction between review and save is recoverable.
    private byte[] jpeg()throws IOException{
        try(DataInputStream in=stream(entry)){
            // A URI can be reused while a previous comparison is still open.
            ReviewEdits current=new ReviewEdits(entry,in,false);
            if(!java.util.Objects.equals(pairId,current.pairId))throw new IOException("Review replaced");
            int length=in.readInt();
            if(length<2||length>MAX_JPEG||length>entry.length())throw new IOException("Review size");
            byte[] jpeg=new byte[length];in.readFully(jpeg);return jpeg;
        }
    }

    boolean hasHalf(){
        if(halfNoise>0||geometry!=null||halfMatrix!=null||halfCurve!=null&&halfCurve.changes)return true;
        for(float gain:gains)if(gain>0)return true;
        return false;
    }

    Bitmap preview()throws IOException{
        byte[] jpeg=jpeg();
        BitmapFactory.Options options=bounds(jpeg);
        int rawWidth=options.outWidth,rawHeight=options.outHeight;
        options.inJustDecodeBounds=false;
        options.inSampleSize=1;
        while(Math.max(options.outWidth,options.outHeight)/(options.inSampleSize*2)>=Photo.REVIEW_EDGE)options.inSampleSize*=2;
        Bitmap decoded=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,options);
        if(decoded==null)throw new IOException("Original preview");
        try{return Photo.reviewBitmap(decoded,Photo.rotationDegrees(direction),Photo.isReflected(direction),rawWidth,rawHeight);}
        finally{decoded.recycle();}
    }

    // JPEG subsampling can erase eye detail or change the torso warp even
    // when no face finish was recorded. Legacy records without a snapshot
    // ID retain their projected preview instead of reopening a reused URI.
    private boolean needsSaveGrid(int w,int h){
        if(pairId==null||pairWidth<=w||pairHeight<=h)return false;
        boolean subsampled=Math.max(pairWidth,pairHeight)>=2*Photo.REVIEW_EDGE;
        // Scaling alone can erase a subpixel shift in a dark jacket. Test both
        // torsos at save resolution even when JPEG decoding used sample size 1.
        if(geometry.body==null
                &&(geometry.finishPair==null||!geometry.finishPair.losesDetailAt(w,h,subsampled)))return false;
        // Do not transfer edits to a cropped or differently sized preview.
        float ratio=Photo.REVIEW_EDGE/(float)Math.max(pairWidth,pairHeight);
        return w==Math.round(pairWidth*ratio)&&h==Math.round(pairHeight*ratio);
    }

    boolean needsNativePreview(int w,int h,long available){
        long pixels=(long)pairWidth*pairHeight;
        return needsSaveGrid(w,h)&&pixels<=16_000_000L&&available>pixels*12+entry.length()*2+32L*1024*1024;
    }

    private Bitmap nativePreview(Bitmap upright,byte[] data){
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inMutable=true;
        options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        Bitmap base=BitmapFactory.decodeByteArray(data,0,data.length,options);
        if(base==null)return null;
        Bitmap reference=null;
        try{
            int degrees=Photo.rotationDegrees(direction);
            boolean reflect=Photo.isReflected(direction);
            boolean swap=degrees==90||degrees==270;
            if(base.getWidth()!=(swap?pairHeight:pairWidth)||base.getHeight()!=(swap?pairWidth:pairHeight)
                    ||base.getColorSpace()==null||!base.getColorSpace().isSrgb()
                    ||android.os.Build.VERSION.SDK_INT>=34&&base.hasGainmap())return null;
            if(Math.max(pairWidth,pairHeight)>=2*Photo.REVIEW_EDGE)
                reference=Photo.reviewBitmap(base,degrees,reflect);
            ShadowChroma.apply(base,halfNoise);
            NativePhoto.applyTone(base,halfMatrix,halfCurve);
            Bitmap reduced=geometry.previewNative(base,degrees,reflect,
                    Portrait.separateFills(faces,pairWidth/(float)pairHeight),gains);
            try{
                if(reference!=null)transferChanges(upright,reference,reduced);
                return reduced;
            }catch(RuntimeException|OutOfMemoryError failure){reduced.recycle();throw failure;}
        }finally{base.recycle();if(reference!=null)reference.recycle();}
    }

    // JPEG subsampling and resizing a full decode round differently. Transfer
    // only the edit so a long press cannot make unchanged background shimmer.
    private static void transferChanges(Bitmap original,Bitmap reference,Bitmap edited){
        int width=edited.getWidth();
        int[] src=new int[width],before=new int[width],after=new int[width];
        for(int y=0;y<edited.getHeight();y++){
            original.getPixels(src,0,width,0,y,width,1);
            reference.getPixels(before,0,width,0,y,width,1);
            edited.getPixels(after,0,width,0,y,width,1);
            for(int x=0;x<width;x++)after[x]=transfer(src[x],before[x],after[x]);
            edited.setPixels(after,0,width,0,y,width,1);
        }
    }

    private static int transfer(int src,int before,int after){
        if(before==after)return src;
        if(before==src)return after;
        int color=src&0xff000000;
        for(int shift=0;shift<24;shift+=8){
            int value=((src>>shift)&255)+((after>>shift)&255)-((before>>shift)&255);
            color|=Math.max(0,Math.min(255,value))<<shift;
        }
        return color;
    }

    // Keep full-resolution color when it fits. With a smaller budget use the
    // usual reduced tone as a base, then add only the native local changes.
    boolean needsRegionPreview(int w,int h,long available){
        return regionPlan(w,h,available)!=null;
    }

    // Tone and fill must precede reduction, including outside the cheeks.
    // Process bounded horizontal bands, keeping both faces in one band
    // so the skin sampler never sees a clipped partner or a partial guide.
    private RegionPlan skinBands(long room){
        int rows=(int)(Math.min(READ_PIXELS,room/8)/pairWidth)-6;
        if(rows<1||pairWidth>1600||pairHeight>16*rows)return null;
        NaturalFaceFinish.PairReplay pair=geometry.finishPair;
        Matrix scale=new Matrix();
        scale.setScale(pairWidth/(float)pair.width,pairHeight/(float)pair.height);
        RectF area=new RectF(pair.faces[0].bounds);
        area.union(pair.faces[1].bounds);
        scale.mapRect(area);
        if(!area.intersect(0,0,pairWidth,pairHeight))return null;
        int top=Math.max(0,(int)Math.floor(area.top)-2);
        int bottom=Math.min(pairHeight,(int)Math.ceil(area.bottom)+2);
        if(bottom-top>rows)return null;
        RegionPlan plan=new RegionPlan(null,Portrait.separateFills(faces,pairWidth/(float)pairHeight),scale);
        plan.compact=true;
        plan.bands=true;
        Rect frame=new Rect(0,0,pairWidth,pairHeight);
        int from=Math.max(0,Math.min(top,pairHeight-rows));
        int to=Math.min(pairHeight,from+rows);
        for(int y=0;y<from;y+=rows)plan.tiles.add(new FaceTile(frame,y,Math.min(y+rows,from),false));
        plan.tiles.add(new FaceTile(frame,from,to,true));
        for(int y=to;y<pairHeight;y+=rows)plan.tiles.add(new FaceTile(frame,y,Math.min(y+rows,pairHeight),false));
        return plan.tiles.size()<=16?plan:null;
    }

    // Subsampling can remove both eyes even when a native pass was
    // recorded. Transfer only the change at the review taps, keeping
    // the original subsampled JPEG as the base. Never retry a full decode.
    private RegionPlan compactFaces(int w,int h,long available){
        if(geometry.body!=null||geometry.finishPair==null)return null;
        boolean subsampled=Math.max(pairWidth,pairHeight)>=2*Photo.REVIEW_EDGE;
        if(!subsampled&&!geometry.finishPair.skinOnly())return null;
        // With a subsampled base, paintTile applies the same noise and
        // tone to both native references. Only the local light and face
        // changes are transferred, so no full-resolution bands are needed.
        if(!subsampled&&(halfMatrix!=null||halfCurve!=null||halfNoise!=0||faces.length!=0)){
            // Output, encoded bytes and decoder copy, then 1.75 MiB for
            // filter buffers, axes and decoder overhead. Two ARGB bands
            // coexist only until the sensor read has been rotated.
            long room=available-4L*w*h-entry.length()*2-(1792L<<10);
            return room>0?skinBands(room):null;
        }
        long encoded=entry.length();
        long fixed=encoded*2+4L*w*h+(2L<<20);
        if(available<=fixed)return null;
        RegionPlan plan=planPatches();
        if(plan==null||plan.tiles.isEmpty()||plan.tiles.size()>2||(!subsampled&&plan.joinReads))return null;
        if(compactReads(plan,w,h,available-fixed-1,subsampled)){
            plan.compact=true;
            return plan;
        }
        // A sparse edit need not hold the output while filtering. Use
        // the same allowance for the decoder and strips in both phases.
        if(halfNoise!=0||halfMatrix!=null||halfCurve!=null)return null;
        // planPatches already merged interacting filters. The two
        // remaining regions can share padding, never edited pixels.
        long capacity=0,workspace=0;
        for(FaceTile tile:plan.tiles){
            Rect r=tile.crop;
            if(!tile.finish||r.width()>768||r.height()>768)return null;
            tile.readRows=Integer.MAX_VALUE;
            // A run starts at the first column or after an unchanged
            // pixel. At most one extra position per row is needed.
            long columns=((long)r.width()*w+pairWidth-1)/pairWidth;
            long lines=((long)r.height()*h+pairHeight-1)/pairHeight;
            capacity+=(columns+1)*lines;
            // Each sensor read is recycled before reference sampling.
            long pixels=(long)r.width()*r.height();
            long scratch=Math.max(Math.min(pixels,READ_PIXELS),columns*lines);
            workspace=Math.max(workspace,pixels+scratch);
        }
        // Charge the decoder copy only while filtering. Recycle it
        // before allocating the output. Keep the entire fixed reserve
        // in both phases, and count the original JPEG in both.
        long room=available-fixed-1;
        long filtering=room+4L*((long)w*h-workspace);
        // Only dense edits need to reserve every possible run. Keep
        // the smaller, fallible buffer for sparse landmark adjustments.
        boolean dense=plan.joinReads||geometry.finishPair.hasSkin();
        long output=dense?room+encoded:room;
        if(filtering<4)return null;
        plan.pending=(int)Math.min(capacity,Math.min(READ_PIXELS,Math.min(filtering,output)/4));
        if(plan.pending==0||(dense&&plan.pending<capacity))return null;
        plan.compact=true;
        return plan;
    }

    private boolean compactReads(RegionPlan plan,int w,int h,long room,boolean subsampled){
        for(FaceTile tile:plan.tiles){
            Rect r=tile.crop;
            // Keep the whole filter support, including both cheeks and
            // shared light. Only the sensor read is split. The fixed reserve
            // covers filter strips, masks, axes and decoder overhead.
            int edge=plan.joinReads||!subsampled?768:512;
            if(!tile.finish||r.width()>edge||r.height()>edge)return false;
            long pixels=(long)r.width()*r.height();
            long spare=room/4-pixels;
            if(spare>=pixels)continue;
            // The toned reference is retained only after recycling the
            // sensor bitmap. Bound it independently on both review axes.
            if(!subsampled)return false;
            long columns=((long)r.width()*w+pairWidth-1)/pairWidth;
            long lines=((long)r.height()*h+pairHeight-1)/pairHeight;
            if(spare<columns*lines)return false;
            // Balance the reads, bounding total decoder calls even when
            // only a fraction of a second ARGB buffer fits.
            int rows=(int)Math.min(spare,READ_PIXELS)/r.width();
            if(rows<1)return false;
            int parts=(r.height()+rows-1)/rows;
            if(parts>4)return false;
            tile.readRows=(r.height()+parts-1)/parts;
        }
        return true;
    }

    private RegionPlan regionPlan(int w,int h,long available){
        if(!needsSaveGrid(w,h)||faces.length>2)return null;
        long reserve=(geometry.body==null?24L:36L)*1024*1024;
        if(available<=entry.length()*2+reserve)return compactFaces(w,h,available);
        if((halfMatrix!=null||halfCurve!=null||halfNoise!=0||geometry.body!=null)
                &&needsNativePreview(w,h,available))return null;
        RegionPlan plan=planPatches();
        // The larger face workspace and its reference samples are reused
        // sequentially. Retain the reduced preview if headroom is marginal.
        if(plan!=null&&plan.joinReads&&available<=entry.length()*2+reserve+(4L<<20))return null;
        return plan;
    }

    private static final int READ_PIXELS=512*512;

    private static final class RegionPlan {
        boolean joinReads,compact,bands;
        int pending;
        final ArrayList<FaceTile> tiles=new ArrayList<>(2);
        final Rect[] protectedRegions;
        final Portrait[] lights;
        final Matrix scale;
        RegionPlan(Rect[] protectedRegions,Portrait[] lights,Matrix scale){
            this.protectedRegions=protectedRegions;
            this.lights=lights;this.scale=scale;
        }

        // Keep the filter and all its inputs together. A shadow fill is
        // pointwise, so its upper and lower margins can run independently.
        boolean add(Rect patch,Rect core){
            int rows=READ_PIXELS/patch.width();
            if(patch.height()<=rows){
                tiles.add(new FaceTile(patch,patch.top,patch.bottom,true));
                return true;
            }
            if(core==null)return false;
            if(core.isEmpty()){
                // Lighting without a face pass needs no central filter tile.
                // Balance the strips so the last one is never a sliver.
                int step=rows-6;
                if(step<=0||patch.height()>3*step)return false;
                int count=(patch.height()+step-1)/step;
                for(int i=0;i<count;i++){
                    int from=patch.top+i*patch.height()/count;
                    int to=patch.top+(i+1)*patch.height()/count;
                    tiles.add(new FaceTile(patch,from,to,false));
                }
                return true;
            }
            if(!core.intersect(patch))return false;
            if(rows<core.height()+6){
                // Both cheek references, the complexion guide and the jaw mask
                // need the same complete face. Join at most two bounded reads
                // before processing, never two independently filtered halves.
                if(patch.height()>2*rows)return false;
                joinReads=true;
                tiles.add(new FaceTile(patch,patch.top,patch.bottom,true));
                return true;
            }
            int top=Math.max(patch.top,core.centerY()-rows/2+3);
            int bottom=Math.min(patch.bottom,top+rows-6);
            if(top-patch.top+3>rows||patch.bottom-bottom+3>rows)return false;
            if(top>patch.top)tiles.add(new FaceTile(patch,patch.top,top,false));
            tiles.add(new FaceTile(patch,top,bottom,true));
            if(bottom<patch.bottom)tiles.add(new FaceTile(patch,bottom,patch.bottom,false));
            return true;
        }
    }

    private static final class FaceTile {
        final Rect crop;
        final int from,to;
        final boolean finish;
        int readRows=Integer.MAX_VALUE;
        FaceTile(Rect patch,int from,int to,boolean finish){
            this.from=from;this.to=to;this.finish=finish;
            // Adjacent tiles share the interpolation and denoiser taps.
            // Transfer each review row only in the tile owning its first tap.
            crop=new Rect(patch.left,Math.max(patch.top,from-3),patch.right,Math.min(patch.bottom,to+3));
        }
    }

    interface RegionSource { Bitmap read(Rect sensor); }

    @SuppressWarnings("deprecation")
    private Bitmap regionPreview(Bitmap upright,RegionPlan plan,byte[] data){
        BitmapRegionDecoder decoder;
        try{decoder=BitmapRegionDecoder.newInstance(data,0,data.length,false);}
        catch(IOException|RuntimeException unsupported){return null;}
        if(decoder==null)return null;
        PendingPixels pending;
        try{
            boolean swap=direction>=5;
            if(decoder.getWidth()!=(swap?pairHeight:pairWidth)||decoder.getHeight()!=(swap?pairWidth:pairHeight))return null;
            BitmapFactory.Options options=new BitmapFactory.Options();
            options.inPreferredConfig=Bitmap.Config.ARGB_8888;
            RegionSource source=rect->decoder.decodeRegion(rect,options);
            if(plan.pending==0)return regionPreview(upright,source,plan);
            pending=collectChanges(upright,source,plan);
        }finally{decoder.recycle();}
        return pending==null?null:pending.applyTo(upright);
    }

    private static long combinedPixels(Rect a,Rect b){
        Rect joint=new Rect(a);
        joint.union(b);
        return (long)joint.width()*joint.height();
    }

    // Validate the combined footprint before copying the JPEG or opening
    // the decoder. Two individually small face crops may merge into one.
    private RegionPlan planPatches(){
        NaturalFaceFinish.PairReplay pair=geometry.finishPair;
        Matrix scale=new Matrix();
        if(pair!=null)scale.setScale(pairWidth/(float)pair.width,pairHeight/(float)pair.height);
        Portrait[] lights=Portrait.separateFills(faces,pairWidth/(float)pairHeight);
        Rect[] patches={new Rect(),new Rect()};
        // A smaller decode must never shrink the body mesh exclusion zone.
        // Keep both original padded faces and the final crops including lights.
        Rect[] protectedRegions=geometry.body==null?null:new Rect[]{new Rect(),new Rect(),null,null};
        for(int i=0;i<2;i++)if(pair!=null&&pair.passes[i]!=0){
            RectF box=new RectF();
            scale.mapRect(box,pair.faces[i].bounds);
            // Include the detail filter's 9% border, swatches and JPEG edge taps.
            float pad=.12f*Math.min(box.width(),box.height())+8;
            box.inset(-pad,-pad);
            box.roundOut(patches[i]);
            Rect patch=patches[i];
            boolean oversized=(long)patch.width()*patch.height()>READ_PIXELS;
            if(protectedRegions!=null)protectedRegions[i].set(patch);
            if(protectedRegions==null||oversized){
                NaturalFaceFinish.Features face=pair.faces[i].map(scale);
                RectF support=pair.detailSupport(i,face);
                if(support!=null){
                    if(support.intersect(box))support.roundOut(patch);
                }else if(oversized){
                    NaturalFaceFinish.faceSupport(face).roundOut(patch);
                }
            }
        }
        Rect[] cores={new Rect(patches[0]),new Rect(patches[1])};
        // Lighting can arrive in a different detection order. Group by spatial
        // support only. Merge touching filters before either face is painted.
        Rect[] fills=new Rect[lights.length];
        for(int i=0;i<lights.length;i++)if(gains[i]>0){
            Portrait f=lights[i];
            float cx=f.x*pairWidth,cy=f.y*pairHeight,rx=f.radius*pairWidth,ry=rx*1.25f;
            Rect light=fills[i]=new Rect();
            new RectF(cx-rx-8,cy-ry-8,cx+rx+8,cy+ry+8).roundOut(light);
            if(Rect.intersects(patches[0],light))patches[0].union(light);
            else if(Rect.intersects(patches[1],light))patches[1].union(light);
            else if(patches[0].isEmpty())patches[0].set(light);
            else if(patches[1].isEmpty())patches[1].set(light);
            else if(geometry.body!=null)return null;
            else{
                // A fill between two compact landmark crops can be read
                // with either. Keep a single owner and recheck intersections.
                int owner=combinedPixels(patches[0],light)<=combinedPixels(patches[1],light)?0:1;
                patches[owner].union(light);
            }
        }
        RegionPlan plan=new RegionPlan(protectedRegions,lights,scale);
        boolean shared=Rect.intersects(patches[0],patches[1]);
        if(shared){
            Rect joint=new Rect(patches[0]);
            joint.union(patches[1]);
            if(!joint.intersect(0,0,pairWidth,pairHeight))return null;
            // Keep both exclusion masks on the same native grid. If the pair
            // fits the existing two-read workspace, join before either pass,
            // so shared light and skin references are evaluated only once.
            int rows=READ_PIXELS/joint.width();
            if(joint.height()<=rows||joint.height()<=2*rows&&pair!=null
                    &&!cores[0].isEmpty()&&!cores[1].isEmpty()
                    &&!pair.independentFilters(scale,patches)){
                plan.joinReads=joint.height()>rows;
                patches[0]=joint;
                patches[1].setEmpty();
            }else{
                if(geometry.body!=null)return null;
                // Test the final bounds after all unions. A shadow fill
                // touching both tiles would be added twice in the overlap.
                for(Rect fill:fills)if(fill!=null&&Rect.intersects(fill,patches[0])
                        &&Rect.intersects(fill,patches[1]))return null;
                if(!pair.independentFilters(scale,patches))return null;
            }
        }
        for(int i=0;i<patches.length;i++)if(!patches[i].isEmpty()){
            if(shared&&plan.joinReads){
                plan.tiles.add(new FaceTile(patches[i],patches[i].top,patches[i].bottom,true));
                continue;
            }
            boolean canSplit=!shared&&(pair==null||!cores[i].isEmpty());
            if(!patches[i].intersect(0,0,pairWidth,pairHeight)
                    ||!plan.add(patches[i],canSplit?cores[i]:null))return null;
        }
        if(protectedRegions!=null)System.arraycopy(patches,0,protectedRegions,2,2);
        return plan;
    }

    Bitmap regionPreview(Bitmap upright,RegionSource source){
        RegionPlan plan=planPatches();
        return plan==null?null:regionPreview(upright,source,plan);
    }

    Bitmap regionPreview(Bitmap upright,RegionSource source,long available){
        RegionPlan plan=regionPlan(upright.getWidth(),upright.getHeight(),available);
        return plan==null?null:regionPreview(upright,source,plan);
    }

    // Save only changed runs. Each starts with a nonnegative position
    // followed by opaque (negative) JPEG pixels. A dense edit or failed
    // read discards the buffer before any output bitmap is allocated.
    private static final class PendingPixels {
        private final int[] data;
        private int size,next=-1;
        PendingPixels(int limit){data=new int[limit];}
        boolean add(int x,int y,int width,int color){
            int pos=y*width+x;
            boolean start=x==0||pos!=next;
            if(color>=0||size+(start?2:1)>data.length)return false;
            if(start)data[size++]=pos;
            data[size++]=color;
            next=pos+1;
            return true;
        }
        Bitmap applyTo(Bitmap upright){
            Bitmap out=upright.copy(Bitmap.Config.ARGB_8888,true);
            if(out==null)return null;
            try{
                apply(out);
                return out;
            }catch(RuntimeException|OutOfMemoryError e){out.recycle();throw e;}
        }
        private void apply(Bitmap out){
            int w=out.getWidth();
            for(int i=0;i<size;){
                int pos=data[i++],first=i;
                while(i<size&&data[i]<0)i++;
                out.setPixels(data,first,i-first,pos%w,pos/w,i-first,1);
            }
        }
    }

    private PendingPixels collectChanges(Bitmap upright,RegionSource source,RegionPlan plan){
        PendingPixels pending=new PendingPixels(plan.pending);
        Photo.ReviewAxis x=new Photo.ReviewAxis(pairWidth,upright.getWidth(),false);
        Photo.ReviewAxis y=new Photo.ReviewAxis(pairHeight,upright.getHeight(),false);
        for(FaceTile tile:plan.tiles){
            RegionSamples samples=new RegionSamples(tile.crop,x,y);
            samples.pending=pending;
            if(!paintRegion(upright,source,samples,plan.lights,new Matrix(plan.scale)))return null;
        }
        return pending;
    }

    private Bitmap regionPreview(Bitmap upright,RegionSource source,RegionPlan plan){
        if(plan.pending!=0){
            PendingPixels pending=collectChanges(upright,source,plan);
            return pending==null?null:pending.applyTo(upright);
        }
        Bitmap out=plan.bands?Bitmap.createBitmap(upright.getWidth(),upright.getHeight(),Bitmap.Config.ARGB_8888)
                :upright.copy(Bitmap.Config.ARGB_8888,true);
        boolean complete=false;
        try{
            if(!plan.bands){
                reduceNoise(out);
                NativePhoto.applyTone(out,halfMatrix,halfCurve);
            }
            Photo.ReviewAxis x=new Photo.ReviewAxis(pairWidth,out.getWidth(),false);
            Photo.ReviewAxis y=new Photo.ReviewAxis(pairHeight,out.getHeight(),false);
            if(geometry.body!=null&&!geometry.body.applyReview(out,.5f,pairWidth,pairHeight,plan.protectedRegions,
                    bands->paintBody(upright,out,source,x,y,bands)))return null;
            for(FaceTile tile:plan.tiles){
                RegionSamples samples=new RegionSamples(tile.crop,x,y,tile.crop.left,tile.crop.right,tile.from,tile.to);
                samples.replace=plan.bands;
                samples.readRows=tile.readRows;
                if(!paintRegion(out,source,samples,plan.lights,tile.finish?new Matrix(plan.scale):null))return null;
            }
            complete=true;
            return out;
        }finally{if(!complete)out.recycle();}
    }

    private boolean paintBody(Bitmap upright,Bitmap out,RegionSource source,Photo.ReviewAxis x,Photo.ReviewAxis y,
                              DetailMeshSampler.PairBands bands){
        for(int i=0;;i++){
            Rect band=bands.band(i);
            if(band==null){
                if(!bands.bothChanged()){
                    // A native veto is final. Rebuild the toned base before face
                    // passes, without retrying a projected warp on different pixels.
                    int width=out.getWidth();
                    int[] row=new int[width];
                    for(int j=0;j<out.getHeight();j++){
                        upright.getPixels(row,0,width,0,j,width,1);
                        out.setPixels(row,0,width,0,j,width,1);
                    }
                    reduceNoise(out);
                    NativePhoto.applyTone(out,halfMatrix,halfCurve);
                }
                return true;
            }
            Rect crop=bands.crop(i);
            RegionSamples samples=new RegionSamples(crop,x,y,band.left,band.right);
            if(!paintTile(out,source,samples,tile->bands.draw(tile,crop,band)))return false;
        }
    }

    private boolean paintRegion(Bitmap out,RegionSource source,RegionSamples samples,Portrait[] lights,Matrix scale){
        Rect patch=samples.patch;
        int degrees=Photo.rotationDegrees(direction);
        boolean reflect=Photo.isReflected(direction);
        return paintTile(out,source,samples,tile->{
            for(int i=0;i<lights.length;i++)if(gains[i]>0){
                Portrait f=lights[i];
                float rx=f.radius*pairWidth;
                Portrait.fillShadows(tile,gains[i],f.x*pairWidth-patch.left,f.y*pairHeight-patch.top,rx,rx*1.25f);
            }
            if(scale==null||geometry.finishPair==null)return;
            scale.postTranslate(-patch.left,-patch.top);
            PointF origin=ReviewGeometry.sensorOrigin(degrees,reflect,pairWidth,pairHeight);
            origin.offset(-patch.left,-patch.top);
            Rect frame=new Rect(-patch.left,-patch.top,pairWidth-patch.left,pairHeight-patch.top);
            geometry.finishPair.applyHalf(tile,scale,origin,frame);
        });
    }

    private interface TileEdit { void apply(Bitmap tile); }

    private boolean paintTile(Bitmap out,RegionSource source,RegionSamples samples,TileEdit edit){
        Rect patch=samples.patch;
        int degrees=Photo.rotationDegrees(direction);
        boolean reflect=Photo.isReflected(direction);
        Bitmap tile=Bitmap.createBitmap(patch.width(),patch.height(),Bitmap.Config.ARGB_8888);
        try{
            Canvas canvas=new Canvas(tile);
            Matrix sensorMap=ReviewGeometry.toSensor(degrees,reflect,pairWidth,pairHeight);
            int step=Math.min(samples.readRows,READ_PIXELS/patch.width());
            if(step<=0)return false;
            for(int top=patch.top;top<patch.bottom;top+=step){
                Rect part=new Rect(patch.left,top,patch.right,Math.min(top+step,patch.bottom));
                if(!readPart(source,canvas,sensorMap,part,top-patch.top,degrees,reflect))return false;
            }
            // The padded border covers the denoiser's one-pixel neighborhood.
            ShadowChroma.apply(tile,halfNoise);
            // Use the same tone on both sides of the subtraction. Applying
            // the raw-to-toned difference here would double the global edit.
            NativePhoto.applyTone(tile,halfMatrix,halfCurve);
            if(!samples.replace)samples.read(tile,null);
            edit.apply(tile);
            return samples.read(tile,out);
        }finally{tile.recycle();}
    }

    private static boolean readPart(RegionSource source,Canvas canvas,Matrix sensorMap,Rect part,
                                    int offset,int degrees,boolean reflect){
        RectF mapped=new RectF(part);
        sensorMap.mapRect(mapped);
        Rect sensor=new Rect();mapped.round(sensor);
        Bitmap raw;
        try{raw=source.read(sensor);}
        catch(RuntimeException unavailable){return false;}
        if(raw==null)return false;
        int state=canvas.save();
        try{
            if(raw.getWidth()!=sensor.width()||raw.getHeight()!=sensor.height()
                    ||raw.getConfig()!=Bitmap.Config.ARGB_8888||raw.hasAlpha()
                    ||raw.getColorSpace()==null||!raw.getColorSpace().isSrgb()
                    ||android.os.Build.VERSION.SDK_INT>=34&&raw.hasGainmap())return false;
            canvas.translate(0,offset);
            if(reflect)canvas.scale(-1,1,part.width()*.5f,part.height()*.5f);
            Photo.drawUpright(canvas,raw,degrees,part.width(),part.height(),new Paint(Paint.FILTER_BITMAP_FLAG));
            return true;
        }finally{canvas.restoreToCount(state);raw.recycle();}
    }

    // Retain the toned reference only at output pixel centers. The original
    // and edited tile use identical full-frame taps, even at fractional scales.
    static final class RegionSamples {
        private static final int STRIP=16;
        final Rect patch;
        private final Photo.ReviewAxis x,y;
        private final int left,right,top,bottom;
        private int[] before,strip;
        private boolean replace;
        private PendingPixels pending;
        private int readRows=Integer.MAX_VALUE;

        RegionSamples(Rect patch,Photo.ReviewAxis x,Photo.ReviewAxis y){
            this(patch,x,y,patch.left,patch.right);
        }

        RegionSamples(Rect patch,Photo.ReviewAxis x,Photo.ReviewAxis y,int from,int to){
            this(patch,x,y,from,to,patch.top,patch.bottom);
        }

        RegionSamples(Rect patch,Photo.ReviewAxis x,Photo.ReviewAxis y,int from,int to,int firstRow,int limit){
            this.patch=patch;this.x=x;this.y=y;
            left=start(x,from);right=Math.min(start(x,to),end(x,patch.right,left));
            top=start(y,firstRow);bottom=Math.min(start(y,limit),end(y,patch.bottom,top));
        }

        private static int start(Photo.ReviewAxis axis,int min){
            int i=0;
            while(i<axis.first.length&&axis.first[i]<min)i++;
            return i;
        }

        private static int end(Photo.ReviewAxis axis,int max,int start){
            int i=axis.second.length;
            while(i>start&&axis.second[i-1]>=max)i--;
            return i;
        }

        int count(){return (right-left)*(bottom-top);}

        // Allocate after the sensor bitmap has been recycled. The first
        // pass records samples, the second transfers only changed pixels.
        boolean read(Bitmap tile,Bitmap out){
            if(count()==0)return true;
            int width=patch.width();
            if(out==null||replace){
                if(!replace)before=new int[count()];
                strip=new int[width*Math.min(STRIP,patch.height())];
            }
            int[] row=out==null?null:new int[right-left];
            int first=-1,limit=-1,index=0;
            for(int j=top;j<bottom;j++){
                // A pair of taps can straddle a strip boundary.
                if(y.second[j]>=limit){
                    first=y.first[j];
                    limit=Math.min(first+STRIP,patch.bottom);
                    tile.getPixels(strip,0,width,0,first-patch.top,width,limit-first);
                }
                int up=(y.first[j]-first)*width,down=(y.second[j]-first)*width;
                boolean changed=replace;
                for(int i=left;i<right;i++,index++){
                    int l=x.first[i]-patch.left,r=x.second[i]-patch.left;
                    int pixel=Photo.reviewPixel(strip[up+l],strip[up+r],strip[down+l],strip[down+r],x.weight[i],y.weight[j]);
                    if(out==null){before[index]=pixel;continue;}
                    if(replace){row[i-left]=pixel;continue;}
                    if(before[index]==pixel)continue;
                    if(!changed)out.getPixels(row,0,row.length,left,j,row.length,1);
                    changed=true;
                    row[i-left]=transfer(row[i-left],before[index],pixel);
                    if(pending!=null&&!pending.add(i,j,out.getWidth(),row[i-left]))return false;
                }
                if(changed&&pending==null)out.setPixels(row,0,row.length,left,j,row.length,1);
            }
            return true;
        }
    }

    private void reduceNoise(Bitmap edited){
        if(halfNoise>0){
            float scale=(float)Math.max(edited.getWidth(),edited.getHeight())/nativeEdge;
            ShadowChroma.apply(edited,halfNoise*Guide.clamp(2*scale-1,0,1));
        }
    }

    // A translated tile can shift bilinear complexion taps even with a
    // working region decoder. A rotated JPEG temporarily needs two full
    // bitmaps. Release the sensor before filtering and scaling the display.
    boolean canPreviewSkinDirectly(int w,int h,long available){
        long pixels=(long)pairWidth*pairHeight;
        long peak=pixels*4+Math.max(direction==1?0L:pixels*4,4L*w*h);
        return geometry!=null&&geometry.body==null&&geometry.finishPair!=null
                &&geometry.finishPair.hasSkin()
                &&Math.max(pairWidth,pairHeight)<2*Photo.REVIEW_EDGE&&pixels<=4_000_000L
                &&needsSaveGrid(w,h)&&available>entry.length()*2
                    +Math.max(24L<<20,peak+(14L<<20));
    }

    // A null plan renders the small SDR pair directly. Otherwise borrow
    // bounded crops when a region decoder rejected the same JPEG.
    private Bitmap sensorPreview(Bitmap upright,RegionPlan plan,byte[] data,long available){
        long pixels=(long)pairWidth*pairHeight;
        // Direct replay and regional replay have separate admission checks.
        // Both must fit the sensor and scratch space before decoding.
        if(geometry.body!=null||pixels>4_000_000L
                ||available<=pixels*4+2L*data.length+(14L<<20))return null;
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        options.inMutable=plan==null;
        Bitmap sensor=BitmapFactory.decodeByteArray(data,0,data.length,options);
        if(sensor==null)return null;
        try{
            boolean swap=direction>=5;
            if(sensor.getWidth()!=(swap?pairHeight:pairWidth)||sensor.getHeight()!=(swap?pairWidth:pairHeight)
                    ||sensor.getConfig()!=Bitmap.Config.ARGB_8888||sensor.hasAlpha()
                    ||sensor.getColorSpace()==null||!sensor.getColorSpace().isSrgb()
                    ||android.os.Build.VERSION.SDK_INT>=34&&sensor.hasGainmap())return null;
            if(plan==null){
                if(!sensor.isMutable())return null;
                // Match the save order before rotating. Tone and denoising
                // reuse the sensor and only need narrow scratch strips.
                ShadowChroma.apply(sensor,halfNoise);
                NativePhoto.applyTone(sensor,halfMatrix,halfCurve);
                return geometry.previewNative(sensor,Photo.rotationDegrees(direction),Photo.isReflected(direction),
                        Portrait.separateFills(faces,pairWidth/(float)pairHeight),gains,true);
            }
            return regionPreview(upright,r->Bitmap.createBitmap(sensor,r.left,r.top,r.width(),r.height()),plan);
        }finally{if(!sensor.isRecycled())sensor.recycle();}
    }

    Bitmap sourcePreview(Bitmap upright,long available)throws IOException{
        int w=upright.getWidth(),h=upright.getHeight();
        // A broad light can span both faces and exceed the tile limit.
        // The single-sensor path edits the entire display once, so it
        // does not depend on a valid partition into independent tiles.
        if(canPreviewSkinDirectly(w,h,available)){
            byte[] data=jpeg();
            if(new JpegSource(data).auxiliaryImage)return null;
            return sensorPreview(upright,null,data,available);
        }
        RegionPlan plan=regionPlan(w,h,available);
        boolean full=needsNativePreview(w,h,available);
        if(plan==null&&!full)return null;
        // Validate the private record once per action. If the decoder cannot
        // read a region, reuse this snapshot only until this action returns.
        byte[] data=jpeg();
        if((plan!=null||geometry.finishPair==null)&&new JpegSource(data).auxiliaryImage)return null;
        if(plan!=null){
            Bitmap result=regionPreview(upright,plan,data);
            if(result!=null)return result;
            if(plan.compact)return null;
            if(!full)return sensorPreview(upright,plan,data,available);
        }
        return full?nativePreview(upright,data):null;
    }

    Bitmap previewHalf(Bitmap upright){
        Runtime runtime=Runtime.getRuntime();
        long available=runtime.maxMemory()-runtime.totalMemory()+runtime.freeMemory();
        try{
            Bitmap result=sourcePreview(upright,available);
            if(result!=null)return result;
        }catch(IOException invalid){throw new IllegalStateException(invalid);}
        catch(OutOfMemoryError unavailable){/* Retry on the original preview. */}
        return reducedPreview(upright);
    }

    Bitmap reducedPreview(Bitmap upright){
        Portrait[] fills=Portrait.separateFills(faces,upright.getWidth()/(float)upright.getHeight());
        boolean changeColor=halfMatrix!=null||halfCurve!=null&&halfCurve.changes;
        if(!changeColor&&halfNoise==0&&geometry!=null)return geometry.preview(upright,Photo.isReflected(direction),fills,gains,pairWidth,pairHeight,Photo.rotationDegrees(direction));
        Bitmap edited=upright.copy(Bitmap.Config.ARGB_8888,true);
        reduceNoise(edited);
        if(changeColor)NativePhoto.applyTone(edited,halfMatrix,halfCurve);
        // Identified pairs cannot have framing or blur. The toned copy is
        // already upright, so finish it without another full-size canvas.
        if(pairId!=null){
            geometry.finishReview(edited,fills,gains,pairWidth,pairHeight,
                    Photo.rotationDegrees(direction),Photo.isReflected(direction));
            return edited;
        }
        if(geometry!=null){
            try{return geometry.preview(edited,Photo.isReflected(direction),fills,gains,pairWidth,pairHeight,Photo.rotationDegrees(direction));}
            finally{edited.recycle();}
        }
        for(int i=0;i<fills.length;i++)fills[i].fillShadows(edited,gains[i]);
        return edited;
    }

    private static BitmapFactory.Options bounds(byte[] jpeg)throws IOException{
        BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,options);
        if(options.outWidth<=0||options.outHeight<=0)throw new IOException("Original image");
        return options;
    }

    NativePhoto.Edited halfCopy(byte[] jpeg,JpegSource source)throws IOException{
        BitmapFactory.Options size=bounds(jpeg);
        int degrees=Photo.rotationDegrees(direction);
        boolean swap=degrees==90||degrees==270;
        float aspect=swap?size.outHeight/(float)size.outWidth:size.outWidth/(float)size.outHeight;
        return NativePhoto.edit(jpeg,source,size.outColorSpace,degrees,Photo.isReflected(direction),
                halfMatrix,halfCurve,Portrait.separateFills(faces,aspect),gains,rewrite,direction,geometry,null,null,halfNoise);
    }

    Uri saveCopy(Context context,boolean half)throws Exception{
        byte[] jpeg=jpeg();
        JpegSource source=new JpegSource(jpeg);
        if(half&&hasHalf()){
            NativePhoto.Edited edited=halfCopy(jpeg,source);
            if(edited==null)throw new IOException("Unable to retain native photo format");
            try{return Photo.publish(context,null,edited.jpeg,"_은은하게");}
            finally{edited.review.recycle();}
        }
        byte[] output=rewrite?source.oriented(direction):jpeg;
        if(output==null)throw new IOException("Original orientation");
        return Photo.publish(context,null,output,"_원본");
    }
}
