package kr.framenote.camera;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.*;
import android.os.SystemClock;
import ai.onnxruntime.*;
import java.io.*;
import java.nio.*;
import java.util.*;

final class Vision implements AutoCloseable {
    private HardwareModel pose,scene;
    private final RainScene rainScene = new RainScene();
    private final FireworkScene fireworkScene = new FireworkScene();
    private final LowLightTone lowLightTone = new LowLightTone();
    void estimateLowLight(Bitmap frame, Result result, boolean economy) {
        lowLightTone.estimate(context,result,framePixels,frame.getWidth(),frame.getHeight(),economy);
    }
    private final Context context;
    private final AssetManager assets;
    private GroupSelfie groupDetector;
    private SubjectLock selected;
    void select(float x,float y,Bitmap tapped){
        selected=new SubjectLock(x,y);
        if(tapped==null)return;
        try{
            if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
            int w=tapped.getWidth(),h=tapped.getHeight();int[] pixels=new int[w*h];
            tapped.getPixels(pixels,0,w,0,0,w,h);
            selected.update(groupDetector.detect(tapped),pixels,w,h,SystemClock.elapsedRealtime());
        }catch(Exception e){android.util.Log.w("OjjudaFocus","Tap reference unavailable",e);}
    }

    // A preview bitmap is reused between frames. Only the result for this exact analysis
    // owns these raw detections, so reference checks cannot inherit the previous frame.
    private List<GroupSelfie.Face> liveFaces(Bitmap frame,Result r) throws Exception {
        if(r.fullFrameFaces==null){
            if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
            r.fullFrameFaces=groupDetector.detect(frame);
        }
        return r.fullFrameFaces;
    }

    private boolean groupUnavailable;
    private GroupSelfie.Frame groupFrame;
    private final Guide.Pose noPose=new Guide.Pose(new float[17][3]);
    private long lastFacesAt,holdGroupUntil,jointsAt,fullGroupAt;
    private int recentFaceCount;
    private final SceneCadence cadence=new SceneCadence();
    private Guide.Pose cachedPose;
    private int[] framePixels;
    private final Input poseInput=new Input(192,true);
    private final Input sceneInput=new Input(224,false);
    final float[][] prompts=new float[17][512];
    private final float[][] stylePrompts=new float[SubjectStyle.STYLES.length+3][512];
    private final float[] styleScores=new float[stylePrompts.length];
    private final float[][] personToyPrompts=new float[4][512];
    private boolean toyScene,toyPose;
    private final List<RectF> rejectedFaceRegions=new ArrayList<>(),acceptedFaceRegions=new ArrayList<>();
    private final float[][] holidayPrompts=new float[3][512];
    private boolean holidayMatch,previousCandidate;
    boolean matchingReferences,checkGroupReferences;
    private byte[] previewScene;
    private float previewInverseLength;
    private boolean previewTree;
    private long previewSceneAt,referenceFacesAt;
    private int referenceFaces;
    private CoupleComposition coupleModel;
    private PortraitComposition portraitModel;
    private LandscapeMatcher landscapeModel;
    private final LandscapeComposition.Tracker landscapeGuide=new LandscapeComposition.Tracker();
    private long landscapeChecked,compositionSceneAt;
    private float[] compositionScene;
    private int compositionContext=-1;
    private boolean compositionGuideOnly;
    private final CoupleGuide coupleGuide=new CoupleGuide(),portraitGuide=new CoupleGuide();
    private long coupleChecked,coupleBodiesAt,portraitBodyAt;
    private boolean coupleFromCrops,portraitReflection;
    private int portraitFromCrop=-1;
    private int[] previewLayout;

    private long sceneAt,outfitAt=-1,studyExposureAt=-1;
    private float studyExposure=Float.NaN;
    private final float[][] outfitModel=new float[10][];
    private boolean outfitMatch;
    private final StyleFrames styleFrames=new StyleFrames();
    private final CampaignStudy campaign=new CampaignStudy();
    private final VenueScene.Detector venues=new VenueScene.Detector();
    private final float[] sceneScores=new float[17];
    private final float[][] subjectPrompts=new float[7][512];
    private int proposedSubject=-1,confirmedSubject=-1,subjectVotes;
    private final Food.Angles foodAngles=new Food.Angles();
    private final float[][] foodPrompts=new float[3+Food.FAMILIES.length][512];
    private final float[] foodScores=new float[foodPrompts.length];
    private long poseAt;
    private float previousX=.5f,drift;
    private int last=-1,candidate=-1,votes=0;
    private boolean hadPerson,sceneHadPerson;
    private final List<ByteBuffer> models=new ArrayList<>();

    Vision(Context c) throws Exception {
        context=c.getApplicationContext();this.assets=context.getAssets();
        fireworkScene.load(assets);
        try {
            pose=HardwareModel.acquire(context,InferenceCheck.Task.POSE);
            for(int i=0;i<9;i++)outfitModel[i]=new float[512];
            outfitModel[9]=new float[2];
            readVectors(assets,"outfit_detector.bin",outfitModel);
            readVectors(assets,"venue_detector.bin",venues.weights);
            readVectors(assets,"campaign.bin",campaign.rows);
            readVectors(assets,"reference_frames.bin",styleFrames.rows);
            readVectors(assets,"prompts.bin",prompts);
            readVectors(assets,"person_toy.bin",personToyPrompts);
            readVectors(assets,"holiday.bin",holidayPrompts);
            readVectors(assets,"subjects.bin",subjectPrompts);
            readVectors(assets,"subject_styles.bin",stylePrompts);
            readVectors(assets,"food_angles.bin",foodPrompts);
        } catch(Exception e){close();throw e;}
    }
    private static void readVectors(AssetManager assets,String path,float[][] prompts) throws IOException {
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(assets.open(path)))){
            for(float[] row:prompts)for(int i=0;i<row.length;i++)row[i]=Float.intBitsToFloat(Integer.reverseBytes(in.readInt()));
        }
    }
    static OrtSession.SessionOptions cpuOptions()throws OrtException{
        OrtSession.SessionOptions options=new OrtSession.SessionOptions();
        try{
            options.setIntraOpNumThreads(2);options.setInterOpNumThreads(1);
            options.addConfigEntry("session.intra_op.allow_spinning","0");
            options.addConfigEntry("session.inter_op.allow_spinning","0");return options;
        }catch(OrtException e){options.close();throw e;}
    }
    static OrtSession load(AssetManager assets,String file,List<ByteBuffer> mappings)throws Exception{
        ByteBuffer weights=HardwareModel.map(assets,file);
        try(OrtSession.SessionOptions options=cpuOptions()){
            OrtSession session=HardwareModel.environment().createSession(weights,options);
            mappings.add(weights);return session;
        }
    }
    static final class Input {
        final int size;
        final Bitmap image;
        final Canvas canvas;
        final RectF target=new RectF();
        final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
        final int[] pixels;
        final int[] packedRows;
        final float[] planeRows;
        final IntBuffer packed;
        final FloatBuffer planes;
        final float[][] channels=new float[3][256];
        Input(int n,boolean integer){
            size=n;image=Bitmap.createBitmap(n,n,Bitmap.Config.ARGB_8888);canvas=new Canvas(image);
            pixels=new int[n*n];ByteBuffer bytes=ByteBuffer.allocateDirect(n*n*12).order(ByteOrder.nativeOrder());
            packedRows=integer?new int[n*3*8]:null;planeRows=integer?null:new float[n*8];
            packed=integer?bytes.asIntBuffer():null;planes=integer?null:bytes.asFloatBuffer();
            float[] mean={.48145466f,.4578275f,.40821073f},sd={.26862954f,.26130258f,.27577711f};
            for(int k=0;k<3;k++)for(int i=0;i<256;i++)
                channels[k][i]=n==224?(i/255f-mean[k])/sd[k]:i/255f;
        }
        void prepare(Bitmap src,boolean crop){
            float w=size,h=size;
            if(packed!=null||crop){
                float scale=packed!=null?Math.min((float)size/src.getWidth(),(float)size/src.getHeight()):
                    Math.max((float)size/src.getWidth(),(float)size/src.getHeight());
                w=src.getWidth()*scale;h=src.getHeight()*scale;
                if(packed!=null)canvas.drawColor(Color.BLACK);
            }
            target.set((size-w)/2,(size-h)/2,(size+w)/2,(size+h)/2);
            canvas.drawBitmap(src,null,target,paint);
            image.getPixels(pixels,0,size,0,0,size,size);
            if(packed!=null){
                packed.clear();
                for(int start=0;start<pixels.length;start+=packedRows.length/3){
                    int count=Math.min(packedRows.length/3,pixels.length-start),j=0;
                    for(int i=start;i<start+count;i++){
                        int c=pixels[i];packedRows[j++]=(c>>16)&255;packedRows[j++]=(c>>8)&255;packedRows[j++]=c&255;
                    }
                    packed.put(packedRows,0,j);
                }
                packed.flip();
            }else{
                planes.clear();
                for(int k=0;k<3;k++){
                    int shift=(2-k)*8;float[] lut=channels[k];
                    for(int start=0;start<pixels.length;start+=planeRows.length){
                        int n=Math.min(planeRows.length,pixels.length-start);
                        for(int j=0;j<n;j++)planeRows[j]=lut[(pixels[start+j]>>shift)&255];
                        planes.put(planeRows,0,n);
                    }
                }
                planes.flip();
            }
        }
    }
    float[][] studioJoints(Bitmap frame) throws OrtException {return joints(frame);}
    private float[][] joints(Bitmap frame) throws OrtException {return joints(frame,true);}
    private float[][] joints(Bitmap frame,boolean verifyStillPose) throws OrtException {
        poseInput.prepare(frame,false);
        float[] values=pose.run(poseInput.packed,verifyStillPose);float[][] pts=new float[17][3];
        float max=Math.max(frame.getWidth(),frame.getHeight());
        float sx=frame.getWidth()/max,sy=frame.getHeight()/max;
        for(int i=0;i<17;i++){
            pts[i][0]=(values[i*3]-(1-sy)/2)/sy;
            pts[i][1]=(values[i*3+1]-(1-sx)/2)/sx;
            pts[i][2]=values[i*3+2];
        }
        return pts;
    }
    private static float similarity(float[] image,float[] words,float norm){
        float sum=0;for(int i=0;i<words.length;i++)sum+=image[i]*words[i];return sum/norm;
    }
    private float[] sceneEmbedding(Bitmap frame) throws Exception {
        if(scene==null)scene=HardwareModel.acquire(context,InferenceCheck.Task.SCENE);
        sceneInput.prepare(frame,true);return scene.run(sceneInput.planes);
    }
    private static float vectorNorm(float[] v){
        float sum=0;
        for(float x:v)sum+=x*x;
        return (float)Math.sqrt(Math.max(sum,.000001f));
    }
    private float toyMargin(float[] embedding,float norm){
        float person=Math.max(similarity(embedding,personToyPrompts[0],norm),similarity(embedding,personToyPrompts[1],norm));
        float toy=Math.max(similarity(embedding,personToyPrompts[2],norm),similarity(embedding,personToyPrompts[3],norm));
        return toy>=.32f?toy-person:0;
    }
    private boolean toyInRegion(Bitmap frame, float centerX,float centerY,float side){
        int width=frame.getWidth(),height=frame.getHeight();
        int size=Math.min(Math.min(width,height),Math.round(side));
        if(size<16)return false;
        int x=Math.max(0,Math.min(width-size, Math.round(centerX*width-size*.5f)));
        int y=Math.max(0,Math.min(height-size,Math.round(centerY*height-size*.45f)));
        Bitmap crop=Bitmap.createBitmap(frame,x,y,size,size);
        try{
            float[] local=sceneEmbedding(crop);
            return toyMargin(local,vectorNorm(local))>.025f;
        }catch(Exception e){
            android.util.Log.w("OjjudaFocus","Subject region unavailable",e);
            return false;
        }finally{if(crop!=frame)crop.recycle();}
    }
    // Low-confidence pairs can estimate crop size, but never count as evidence of a person.
    private static float regionSpan(Guide.Pose p,int a,int b,float w,float h){
        if(p.p[a][2]<.18f||p.p[b][2]<.18f)return 0;
        return (float)Math.hypot((p.p[a][1]-p.p[b][1])*w,(p.p[a][0]-p.p[b][0])*h);
    }
    private boolean toyAtPose(Bitmap frame,Guide.Pose p){
        if(p==null||!p.person)return false;
        float w=frame.getWidth(),h=frame.getHeight();
        float shoulder=regionSpan(p,5,6,w,h);
        float side=Math.max(.10f*Math.min(w,h),Math.max(shoulder*.95f,4.3f*regionSpan(p,1,2,w,h)));
        if(p.has(0)||p.has(1)||p.has(2))return toyInRegion(frame,p.mean(1,0,1,2),p.mean(0,0,1,2),side);
        if(p.has(5)&&p.has(6))
            return toyInRegion(frame,p.mean(1,5,6),p.mean(0,5,6)-.43f*shoulder/h,side*1.25f);
        return false;
    }
    private boolean toyInWholeScene(Bitmap image) throws Exception{
        float[] v=sceneEmbedding(image);
        return toyMargin(v,vectorNorm(v))>.055f;
    }
    private static boolean overlapsKnownFace(RectF current,List<RectF> known){
        for(RectF prior:known)if(GroupSelfie.overlap(current,prior)>.60f)return true;
        return false;
    }
    private List<GroupSelfie.Face> humanFacesInToyScene(Bitmap frame,List<GroupSelfie.Face> faces,boolean live){
        List<GroupSelfie.Face> retained=new ArrayList<>();
        for(GroupSelfie.Face face:faces){
            RectF b=face.bounds;
            if(live&&overlapsKnownFace(b,rejectedFaceRegions))continue;
            if(live&&overlapsKnownFace(b,acceptedFaceRegions)){retained.add(face);continue;}
            float side=1.35f*Math.max(b.width()*frame.getWidth(),b.height()*frame.getHeight());
            boolean reject=toyInRegion(frame,b.centerX(),b.centerY(),side);
            if(!reject)retained.add(face);
            if(live)(reject?rejectedFaceRegions:acceptedFaceRegions).add(new RectF(b));
        }
        return retained;
    }
    private boolean recognizesOutfit(float[] vector,float norm){
        float outfit=-1,other=-1;
        for(int i=0;i<9;i++){
            float score=similarity(vector,outfitModel[i],norm);
            if(i<6)other=Math.max(other,score);
            else outfit=Math.max(outfit,score);
        }
        return outfit>=outfitModel[9][0]&&outfit-other>=outfitModel[9][1];
    }
    private void updateScene(Bitmap frame,boolean foodRequested) throws Exception {
        float[] v=sceneEmbedding(frame);float norm=vectorNorm(v);
        compositionScene=v;compositionSceneAt=SystemClock.elapsedRealtime();
        if(foodRequested)venues.reset();else venues.observe(v,norm);
        outfitMatch=!foodRequested&&(recognizesOutfit(v,norm)||campaign.match(v,norm)!=CampaignStudy.NONE);outfitAt=SystemClock.elapsedRealtime();
        // Face and pose detectors can both find plausible human features on the same toy.
        // Require independent scene and local evidence before discarding a person's pose.
        rejectedFaceRegions.clear();acceptedFaceRegions.clear();
        toyScene=toyMargin(v,norm)>.055f;
        toyPose=toyScene&&toyAtPose(frame,cachedPose);
        for(int i=0;i<prompts.length;i++){float dot=0;for(int j=0;j<v.length;j++)dot+=v[j]*prompts[i][j];sceneScores[i]=dot/norm;}
        holidayMatch=Holiday.matches(similarity(v,holidayPrompts[0],norm),
                similarity(v,holidayPrompts[1],norm),similarity(v,holidayPrompts[2],norm));
        studyExposureAt=-1;
        if(holidayMatch&&!foodRequested){
            Guide.Pose person=cachedPose;boolean face=person!=null&&person.person;
            float x=face?person.faceX:.5f,y=face?person.eyeY:.5f;
            float[] m=StyleFrames.measure(ReferenceLook.sample(frame),x,y,face);
            int best=styleFrames.nearest(face?StyleFrames.TREE:StyleFrames.TREE_ONLY,x,y,0,m);
            if(best>=0){
                studyExposure=StyleFrames.exposure(styleFrames.rows[best],m);
                studyExposureAt=SystemClock.elapsedRealtime();
            }
        }
        if(matchingReferences)cacheReferenceScene(v,holidayMatch,frame.getWidth(),frame.getHeight());
        int best=0;float first=-10,second=-10;
        for(int i=0;i<subjectPrompts.length;i++){
            float d=0;for(int j=0;j<v.length;j++)d+=v[j]*subjectPrompts[i][j];d/=norm;
            if(d>first){second=first;first=d;best=i;}else second=Math.max(second,d);
        }
        int next=best<6&&first>.23f&&first-second>.017f?best:-1;
        if(foodRequested||next==0||next<0){
            for(int i=0;i<foodPrompts.length;i++)foodScores[i]=similarity(v,foodPrompts[i],norm);
            // A strong specific dish can resolve an uncertain restaurant/indoor scene.
            if(next<0&&Food.strongDish(foodScores,first)&&similarity(v,subjectPrompts[0],norm)>.23f)next=0;
        }
        if(!foodRequested&&next!=0&&next!=1){
            for(int i=0;i<stylePrompts.length;i++)styleScores[i]=similarity(v,stylePrompts[i],norm);
            next=SubjectStyle.choose(styleScores,next,first);
        }
        if(toyScene&&!foodRequested)next=SubjectStyle.OFFSET+SubjectStyle.OBJECT.ordinal();
        if(next==proposedSubject)subjectVotes++;else{proposedSubject=next;subjectVotes=1;confirmedSubject=-1;}
        if(subjectVotes>=2)confirmedSubject=next;
        if(foodRequested||next==0)foodAngles.observe(foodScores);
        else foodAngles.reset();
    }
    static Guide.Light light(int[] pixels,int w,int h,Guide.Pose p){
        Guide.Light l=new Guide.Light();int n=0,fg=0,sky=0,low=0,background=0;float width=w,height=h;
        float[] blocks=new float[16];int[] counts=new int[16];
        for(int y=1;y<height;y+=4)for(int x=1;x<width;x+=4){
            int c=pixels[y*w+x];float r=(c>>16&255)/255f,g=(c>>8&255)/255f,b=(c&255)/255f;
            float lum=.21f*r+.72f*g+.07f*b;float nx=x/width,ny=y/height;
            l.chroma+=Math.max(r,Math.max(g,b))-Math.min(r,Math.min(g,b));
            if(!p.person || Math.abs(nx-p.faceX)>.08f || Math.abs(ny-p.eyeY)>.08f){
                background++;float peak=Math.max(r,Math.max(g,b));
                if(peak>.62f)l.peaks++;
                if(lum>.94f || peak>.985f&&lum>.61f)l.hot++;
                if(lum<.36f)l.darkArea++;
            }
            int block=4*(4*y/h)+4*x/w;
            blocks[block]+=lum;counts[block]++;
            if(lum<.10f)l.nearBlack++;
            l.mean+=lum;n++;if(lum>.965f)l.clipped++;if(ny<.4){l.sky+=lum;sky++;}
            if(ny<.67 && r>b*1.40 && r>g*1.06 && r>.45)l.warm++;
            boolean green=g>r*1.07 && g>b*1.24 && g>.14;
            if(green)l.green++;
            if(ny>.42 && (nx<.28||nx>.72)){low++;if(green)l.lowerGreen++;}
            if(p.person && Math.abs(nx-p.faceX)<.075 && Math.abs(ny-p.eyeY)<.055){fg++;l.face+=lum;if(lum>.94)l.faceBlown++;if(lum>.75)l.faceLit++;if(lum<.19)l.faceDark++;}
        }
        l.samplesAvailable=n>0;l.chroma/=Math.max(n,1);l.nearBlack/=Math.max(n,1);
        l.mean/=Math.max(n,1);l.sky/=Math.max(sky,1);l.warm/=Math.max(n,1);l.green/=Math.max(n,1);l.lowerGreen/=Math.max(low,1);
        l.hot/=Math.max(1,background);l.peaks/=Math.max(1,background);l.darkArea/=Math.max(1,background);
        l.faceBlown/=Math.max(fg,1);l.faceLit/=Math.max(fg,1);l.faceDark/=Math.max(fg,1);
        l.face=fg>0?l.face/fg:l.mean;l.clipped/=Math.max(n,1);
        if(l.almostBlack()){
            for(int i=0;i<blocks.length;i++)blocks[i]/=Math.max(1,counts[i]);
            java.util.Arrays.sort(blocks);
            // Ignore a lone hot pixel or bright corner. Compare two separated ranks of large regions.
            l.shadowStructure=blocks[14]-blocks[1];
        }
        l.meter=SceneMeter.measure(pixels,w,h);
        if(p.person)l.portraitTone=PortraitTone.measure(pixels,w,h);
        Portrait.assessLight(pixels,w,h,p,l);return l;
    }
    static final class Result{
        boolean rainStreaks,fireworks;
        boolean tracking,still,sceneCut,scenic,recognizedFood,globallySoft; ReferenceLook.Stats referenceStats;
        Guide.Advice referenceFraming;
        byte[] referenceScene;
        int referencePeople,recentPeople;
        long recentPeopleAt;
        int coupleMode=-1,portraitMode=-1,landscapeMode=-1;
        boolean landscapeFlipped,landscapeVerified,landscapeGuideOnly;
        boolean coupleAligned,coupleFlipped,portraitAligned,portraitFlipped;
        private List<GroupSelfie.Face> fullFrameFaces;
        List<GroupSelfie.Face> measuredFaces;
        boolean referenceTree;
        float referenceInverseLength;
        RectF target;
        Food.Frame food;GroupSelfie.Frame group;Guide.Pose p;Guide.Light light;Guide.Advice advice;float motion,frameZoom;long frameTime,subjectAt,sceneEvidenceAt;int period;int subject=-1;boolean sceneMatches;
        // Rear-camera composition may see a group even when the pose detector returns one body.
        // Keep this frame's actual count, not the reference selector's two-person cap.
        int capturePeople(int visible){
            return measuredFaces==null?visible:Math.max(visible,measuredFaces.size());
        }
        boolean preserveDarkExposure(){
            return advice.id==14 || light.holiday && light.peaks>.015f
                    || (p.person||tracking||group!=null) && light.face>.22f;
        }
    }
    void reset(){rainScene.reset();fireworkScene.reset();compositionScene=null;clearLandscape();resetComposition();coupleChecked=coupleBodiesAt=portraitBodyAt=0;lowLightTone.reset();studyExposureAt=-1;venues.reset();outfitAt=-1;outfitMatch=false;previewScene=null;previewLayout=null;previewSceneAt=referenceFacesAt=0;selected=null;toyScene=toyPose=false;rejectedFaceRegions.clear();acceptedFaceRegions.clear();holidayMatch=previousCandidate=false;sceneAt=0;foodAngles.reset();groupFrame=null;lastFacesAt=holdGroupUntil=fullGroupAt=0;recentFaceCount=0;last=candidate=-1;votes=0;cadence.reset();cachedPose=null;poseAt=0;drift=0;hadPerson=sceneHadPerson=false;proposedSubject=confirmedSubject=-1;subjectVotes=0;}
    private void sceneLighting(Bitmap frame, Guide.Light l, long now, boolean rearUpdate,
                               boolean enabled, boolean saver) throws Exception {
        boolean candidate=enabled&&Holiday.possible(l);
        boolean newLighting=candidate&&!previousCandidate;
        boolean due=now-sceneAt>=(cadence.changed?850:3000)*(saver?1.35:1);
        if(now!=sceneAt&&(rearUpdate || candidate && (newLighting || sceneAt==0 || due))){
            updateScene(frame,false);cadence.didScene(now);sceneAt=now;
        }
        previousCandidate=candidate;
        l.holiday=candidate&&holidayMatch;
    }

    Result analyze(Bitmap frame,float tilt,int lock,boolean auto,boolean saver,boolean selfie) throws Exception {
        long now=SystemClock.elapsedRealtime();
        Result r=analyzeComposition(frame,tilt,lock,auto,saver,selfie);
        if(selfie||lock>=0||r.tracking||r.group!=null||r.p.person||r.food!=null){
            rainScene.reset();fireworkScene.reset();
        }else{
            if(r.sceneCut){rainScene.reset();fireworkScene.reset();}
            int w=frame.getWidth(), h=frame.getHeight();
            r.fireworks=fireworkScene.update(framePixels,w,h,SystemClock.elapsedRealtime(),compositionScene,compositionSceneAt);
            boolean rain=rainScene.update(framePixels,w,h,now);
            r.rainStreaks=rain&&!r.fireworks;
        }
        return r;
    }
    private Result analyzeComposition(Bitmap frame,float tilt,int lock,boolean auto,boolean saver,boolean selfie) throws Exception {
        int w=frame.getWidth(),h=frame.getHeight();
        if(framePixels==null||framePixels.length!=w*h)framePixels=new int[w*h];
        frame.getPixels(framePixels,0,w,0,0,w,h);cadence.observe(framePixels,w,h);
        long now=SystemClock.elapsedRealtime();
        if(cadence.cut){
            // A fresh scene may arrive before the next expensive inference is due.
            // Do not keep showing the old subject, reference look, or group in that interval.
            compositionScene=null;previewScene=null;referenceFaces=0;referenceFacesAt=0;
            cachedPose=null;groupFrame=null;holdGroupUntil=fullGroupAt=0;recentFaceCount=0;
            proposedSubject=confirmedSubject=-1;subjectVotes=0;last=candidate=-1;votes=0;
            hadPerson=toyScene=toyPose=holidayMatch=previousCandidate=false;drift=0;
            Arrays.fill(sceneScores,0);foodAngles.reset();lowLightTone.forgetEstimate();
        }
        if(cadence.changed){studyExposureAt=-1;outfitMatch=false;venues.reset();}
        Result r=new Result();
        r.still=!cadence.changed;r.sceneCut=cadence.cut;
        r.globallySoft=r.still && LensClarity.globallySoft(framePixels,w,h);
        if(selected!=null)return analyzeSelected(frame,r,now,auto,saver,selfie,lock,tilt);
        if(selfie){
            long interval=auto?270:cadence.changed?400:saver?1150:720;
            boolean sample=!groupUnavailable&&(groupFrame==null||now-lastFacesAt>=interval);
            if(sample){
                try{
                    List<GroupSelfie.Face> prior=groupFrame==null?Collections.emptyList():groupFrame.faces;
                    List<GroupSelfie.Face> detected=liveFaces(frame,r);
                    if(detected.size()>1){
                        if(cadence.needScene(now,false,false,saver)){
                            updateScene(frame,false);cadence.didScene(now);sceneAt=now;
                        }
                        if(toyScene)detected=humanFacesInToyScene(frame,detected,true);
                    }
                    groupFrame=new GroupSelfie.Frame(detected,prior);
                    int count=groupFrame.faces.size();
                    if(count>=recentFaceCount||now-fullGroupAt>=Photo.GROUP_MEMORY_MS){recentFaceCount=count;fullGroupAt=now;}
                    if(groupFrame.faces.size()>=2){
                        holdGroupUntil=now+1700;
                    }
                }catch(Exception e){
                    android.util.Log.w("OjjudaFocus","group detector unavailable",e);groupUnavailable=true;
                    groupFrame=new GroupSelfie.Frame(Collections.emptyList(),Collections.emptyList());
                }
                lastFacesAt=now;
            }
            // Carry the evidence even when the UI has already switched back to a single pose.
            r.recentPeople=recentFaceCount;
            r.recentPeopleAt=fullGroupAt;
            if(Selfie.groupPose(lock)||now<holdGroupUntil){
                if(groupFrame==null)groupFrame=new GroupSelfie.Frame(Collections.emptyList(),Collections.emptyList());
                r.group=groupFrame;r.advice=groupFrame.advice();Selfie.groupDirection(groupFrame,lock,r.advice);r.sceneMatches=true;r.p=noPose;
                r.light=light(framePixels,w,h,noPose);r.subjectAt=lastFacesAt;cachedPose=null;hadPerson=false;
                if(sample)groupFrame.meter(framePixels,w,h,r.light);
                if(groupFrame.faces.size()<recentFaceCount){
                    r.advice.ready=false;r.advice.message="방금 보이던 얼굴이 모두 들어왔는지 봐요";
                }
                if(groupUnavailable)r.advice.message="단체 얼굴 확인이 어려워요 · 수동 촬영 가능";
                if(!sample&&groupFrame.faces.size()>=2){
                    r.light.face=groupFrame.meanLight;r.light.faceBlown=groupFrame.blown;
                }
                sceneLighting(frame,r.light,now,false,true,saver);
                r.period=cadence.period(auto,true,saver);
                return r;
            }
        }
        boolean forceFood=!selfie&&Food.mode(lock);
        if(forceFood){
            if((lock==Food.AUTO||auto)&&cadence.needScene(now,false,subjectVotes==1,saver)){
                updateScene(frame,true);cadence.didScene(now);sceneAt=now;
            }
            r.p=noPose;r.light=light(framePixels,w,h,noPose);r.subjectAt=now;
        }else{
            if(cachedPose==null||cadence.needPose(now,auto,hadPerson,saver)){
                cachedPose=new Guide.Pose(joints(frame,false),selfie);cadence.didPose(now);jointsAt=now;
            }
            r.p=cachedPose;r.subjectAt=jointsAt;r.light=light(framePixels,w,h,cachedPose);
            boolean inspectSubject=(!selfie||r.p.person)&&cadence.needScene(now,r.p.person!=sceneHadPerson,subjectVotes==1||venues.pending(),saver);
            if(inspectSubject)sceneHadPerson=r.p.person;
            sceneLighting(frame,r.light,now,inspectSubject,selfie||lock<0,saver);
            if(toyPose&&r.p.person){
                r.p=noPose;
                boolean holiday=r.light.holiday;
                r.light=light(framePixels,w,h,noPose);
                r.light.holiday=holiday&&Holiday.possible(r.light);
            }
            if(!selfie&&lock==Holiday.MODE)r.light.holiday=true;
        }
        if(!selfie&&lock<0&&studyExposureAt>=0&&now-studyExposureAt<=4200)
            r.light.referenceEV=studyExposure;
        r.period=cadence.period(auto,r.p.person,saver);
        r.subject=confirmedSubject;r.sceneEvidenceAt=sceneAt;
        if(!selfie&&lock<0&&!r.light.holiday&&SubjectStyle.fromSubject(r.subject)!=null
                &&r.p.person&&r.p.extent<.20f&&r.p.has(5)&&r.p.has(6)
                &&Math.abs(r.p.p[5][1]-r.p.p[6][1])<.035f
                &&!(r.p.has(1)&&r.p.has(2)&&Portrait.eyeSpan(r.p)>.012f)){
            r.p=noPose;r.light=light(framePixels,w,h,noPose);
        }
        r.light.outfit=!selfie&&lock<0&&!toyScene&&outfitMatch&&outfitAt>=0&&now-outfitAt<=4500;
        // A background match must never replace a foreground person, a selfie or a locked mode.
        if(SubjectStyle.fromSubject(r.subject)!=null&&(selfie||lock>=0||r.p.person))r.subject=-1;
        if(forceFood||(!selfie&&!r.light.holiday&&!r.light.almostBlack()&&lock<0&&!r.p.person&&confirmedSubject==0)){
            int angle=forceFood&&lock!=Food.AUTO?lock:foodAngles.choice;
            r.food=Food.sample(framePixels,w,h,angle,!cadence.changed);r.recognizedFood=confirmedSubject==0;
            r.subject=0;r.p=noPose;r.subjectAt=now;r.sceneMatches=true;hadPerson=false;
            r.light.foodTone=r.food.tone;r.light.mean=r.food.mean;r.light.clipped=r.food.clipped;
            r.advice=r.food.advice(tilt);return r;
        }
        if(r.p.person){
            if(hadPerson&&now-poseAt<1800)drift=.55f*drift+.45f*(r.p.x-previousX)*500/Math.max(100,now-poseAt);
            else drift=0;
            previousX=r.p.x;poseAt=now;hadPerson=true;
            int pick=selfie?Selfie.choose(r.p,-tilt):Guide.choose(r.p,r.light,sceneScores,Float.isFinite(tilt)?tilt:0,drift,last);
            if(candidate==pick)votes++;else{candidate=pick;votes=1;}
            if(last<0||votes>=2)last=pick;
        }else{hadPerson=false;last=candidate=-1;votes=0;drift=0;}
        r.motion=drift;int id=lock>=0?lock:last;
        if(!selfie&&r.light.holiday){
            Holiday.locateBulbs(r.light,r.p,framePixels,w,h);
            r.advice=Holiday.frame(r.p,r.light,r.still);r.sceneMatches=true;
            if(!r.p.person){r.scenic=true;r.subject=-1;r.subjectAt=now;}
            return r;
        }
        r.advice=selfie?Selfie.frame(id,r.p,-tilt,w/(float)h):Guide.frame(id,r.p,Float.isFinite(tilt)?tilt:0,drift);
        if(lock<0&&r.p.person)Portrait.frameBackground(r.advice,r.light,selfie);
        r.sceneMatches=lock<0||lock==last;
        if(!selfie && lock>=0 && !r.sceneMatches && r.advice.ready && (lock==1||lock==3||lock==7||lock==9||lock==10||lock==11||lock==14||lock==15)){
            r.advice.ready=false;r.advice.message=Guide.TIPS[lock];
        }
        if(!selfie&&lock<0&&!r.p.person&&!toyScene&&!r.light.darkRoomDetail()&&!r.light.almostBlack()
                &&outfitAt>=0&&now-outfitAt<=4500&&venues.confirmed()!=null){
            r.light.venue=venues.confirmed();
            r.light.outfit=false;
            r.subject=-1;r.scenic=true;r.subjectAt=now;r.advice.ready=r.still;
            r.advice.message=r.still?"구도가 안정됐어요":"화면이 안정될 때까지 잠깐만요";
            return r;
        }
        if(!selfie&&lock<0&&!r.p.person&&r.light.darkRoomDetail()){
            r.subject=-1;r.scenic=true;r.subjectAt=now;r.advice.ready=r.still;
            r.advice.message="야간 촬영을 위해 폰을 잠깐 고정해 주세요";
        }
        if(!selfie&&lock<0&&!r.p.person&&r.subject>0){
            r.scenic=true;r.advice.ready=r.still;
            SubjectStyle style=SubjectStyle.fromSubject(r.subject);
            if(style!=null){
                r.light.subjectFrame=style.sample(framePixels,w,h);
                if(style==SubjectStyle.SEA||style==SubjectStyle.RIVER||style==SubjectStyle.CREEK){
                    r.still|=cadence.backgroundStable;r.advice.ready=r.still;
                }
            }
            r.advice.message=r.still?"구도가 안정됐어요":"화면이 안정될 때까지 잠깐만요";
            if(style==SubjectStyle.FLATLAY&&Float.isFinite(tilt)&&!r.advice.angleFits(67-tilt)){
                r.advice.ready=false;r.advice.move=MotionCoach.Move.TILT_DOWN;r.advice.message=style.cue;
            }
            if(style!=null&&style.product()&&r.light.subjectFrame.extent>.99f){
                r.advice.ready=false;r.advice.move=MotionCoach.Move.BACK;r.advice.message="조금 물러나 물건 전체를 담아요";
            }
        }
        return r;
    }

    private Result analyzeSelected(Bitmap frame,Result r,long now,boolean auto,boolean saver,boolean selfie,int lock,float tilt) throws Exception {
        r.tracking=true;r.subjectAt=now;r.p=noPose;r.advice=new Guide.Advice();
        r.advice.id=-1;r.advice.message="주인공의 얼굴을 다시 터치해 주세요";
        r.period=cadence.period(auto,true,saver);r.light=light(framePixels,frame.getWidth(),frame.getHeight(),noPose);
        if(groupUnavailable)return r;
        List<GroupSelfie.Face> faces;
        try {
            faces=liveFaces(frame,r);
        }catch(Exception e){
            groupUnavailable=true;android.util.Log.w("OjjudaFocus","Subject selection unavailable",e);return r;
        }
        GroupSelfie.Face chosen=selected.update(faces,framePixels,frame.getWidth(),frame.getHeight(),now);
        if(chosen==null)return r;
        RectF box=r.target=new RectF(chosen.bounds);
        // Estimate only inside the tapped subject's column. Reject a pose whose nose
        // belongs to an adjacent face, and retain face metering when joints are hidden.
        int w=frame.getWidth(),h=frame.getHeight();
        int left=Math.max(0,(int)((box.centerX()-1.65f*box.width())*w));
        int right=Math.min(w,(int)Math.ceil((box.centerX()+1.65f*box.width())*w));
        int top=Math.max(0,(int)((box.top-.38f*box.height())*h));
        int bottom=Math.min(h,(int)Math.ceil((box.top+8.5f*box.height())*h));
        if(right>left&&bottom>top){
            Bitmap crop=Bitmap.createBitmap(frame,left,top,right-left,bottom-top);
            try{
                float[][] pts=joints(crop);
                for(float[] pt:pts){pt[0]=(top+pt[0]*(bottom-top))/h;pt[1]=(left+pt[1]*(right-left))/w;}
                Guide.Pose p=new Guide.Pose(pts,selfie);
                if(p.person&&p.has(0)&&box.contains(pts[0][1],pts[0][0]))r.p=p;
            }finally{if(crop!=frame)crop.recycle();}
        }
        r.light=light(framePixels,w,h,r.p);
        if(!r.light.cheeksMeasured)
            new GroupSelfie.Frame(Collections.singletonList(chosen),Collections.emptyList()).meter(framePixels,w,h,r.light);
        if(lock==Holiday.MODE&&!selfie)r.light.holiday=true;
        else sceneLighting(frame,r.light,now,false,selfie||lock<0,saver);
        if(r.p.person&&lock>=0&&!Selfie.groupPose(lock)&&!Food.mode(lock)&&lock!=Holiday.MODE){
            r.advice=selfie?Selfie.frame(lock,r.p,-tilt,w/(float)h):Guide.frame(lock,r.p,Float.isFinite(tilt)?tilt:0,0);
        }else{
            r.advice.id=r.light.holiday&&!selfie?Holiday.MODE:r.p.full?2:0;
            r.advice.ready=r.advice.marginFits(.012f-box.left)&&r.advice.marginFits(box.right-.988f)
                    &&r.advice.marginFits(.018f-box.top)&&r.advice.marginFits(box.bottom-.98f);
            r.advice.message=r.advice.ready?"주인공을 따라가고 있어요":"주인공 얼굴에 여백을 남겨요";
        }
        if(lock<0&&r.p.person)Portrait.frameBackground(r.advice,r.light,selfie);
        return r;
    }
    private Mask editMask;
    private static final class StillSubject {
        final Guide.Pose pose;final List<GroupSelfie.Face> faces;final int maskTurn;
        StillSubject(Guide.Pose p,List<GroupSelfie.Face> f,int t){pose=p;faces=f;maskTurn=t;}
    }
    private StillSubject stillSubject(Bitmap image,boolean crop,float[] embedding,boolean knownPair,
                                      Photo.CaptureSubjects subjects)throws Exception{
        // A required pair is remeasured per crop or rejected. A whole-frame
        // pose can mix people and its single-face rotation cannot pass the pair gate.
        Guide.Pose p=knownPair?noPose:new Guide.Pose(joints(image),crop);
        float aspect=image.getWidth()/(float)image.getHeight();
        int turn=Proportions.detectorTurn(p,aspect);
        boolean complete=Proportions.fullFigure(p,aspect);
        if(!crop&&!complete&&turn==0)return new StillSubject(noPose,Collections.emptyList(),0);
        if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
        List<GroupSelfie.Face> faces=subjects!=null?groupDetector.detectCapturePreview(image,subjects):
                knownPair?groupDetector.detectPairPreview(image):groupDetector.detect(image);
        // A single rotated pose cannot resolve an incomplete group. Avoid
        // another pose pass and scene inference on an already rejected edit.
        if(subjects!=null&&subjects.multiple()&&faces.size()<2)
            return new StillSubject(noPose,Collections.emptyList(),0);
        if(faces.size()<=1 && turn!=0 && (!complete||faces.isEmpty()||!faces.get(0).bounds.contains(p.p[0][1],p.p[0][0]))){
            Bitmap upright=quarterTurn(image,turn);
            try{
                Guide.Pose other=new Guide.Pose(joints(upright));
                if(Proportions.fullFigure(other,1/aspect)||crop&&other.person&&other.has(0)){
                    List<GroupSelfie.Face> rotated=groupDetector.detectRotatedPreview(upright,subjects);
                    if(subjects!=null&&subjects.multiple())
                        return new StillSubject(noPose,Collections.emptyList(),0);
                    if(rotated.size()==1 && !(toyInWholeScene(upright)&&toyAtPose(upright,other))){
                        GroupSelfie.Face face=rotated.get(0);RectF b=restoreFace(face.bounds,turn);
                        if(face.bounds.contains(other.p[0][1],other.p[0][0]) && (faces.isEmpty()||GroupSelfie.overlap(b,faces.get(0).bounds)>=.35f))
                            return new StillSubject(restorePose(other,turn),Collections.singletonList(new GroupSelfie.Face(b,face.score)),turn);
                    }
                }
            }finally{upright.recycle();}
            if(!crop)return new StillSubject(noPose,Collections.emptyList(),0);
        }
        if((p.person||!faces.isEmpty()) && (embedding==null?toyInWholeScene(image):toyMargin(embedding,vectorNorm(embedding))>.055f)){
            faces=humanFacesInToyScene(image,faces,false);
            if(p.person&&toyAtPose(image,p))p=noPose;
        }
        return new StillSubject(p,faces,0);
    }
    private static Bitmap alignedMask(Mask model,Bitmap image,int turn)throws Exception{
        if(turn==0)return model.personAlpha(image);
        Bitmap upright=quarterTurn(image,turn);
        try{
            Bitmap mask=model.personAlpha(upright);if(mask==null)return null;
            try{return quarterTurn(mask,-turn);}finally{mask.recycle();}
        }finally{upright.recycle();}
    }
    PhotoEdit.Subject editSubject(Bitmap image)throws Exception{
        float[] vector=null;
        try{vector=sceneEmbedding(image);}catch(Exception error){android.util.Log.w("OjjudaFocus","Apparel scene unavailable",error);}
        StillSubject person=stillSubject(image,true,vector,false,null);
        PhotoEdit.Subject subject=PhotoEdit.Subject.from(person.pose,person.faces);
        if(subject.people==1 && subject.heads!=null){
            Bitmap mask=null;
            try{
                if(editMask==null)editMask=new Mask(context);
                mask=alignedMask(editMask,image,person.maskTurn);
                if(mask!=null)subject.protectOutline(mask);
            }catch(Exception|OutOfMemoryError ignored){}
            finally{if(mask!=null)mask.recycle();}
        }
        subject.study=styleFrames;
        if(vector!=null){
            float norm=vectorNorm(vector);
            subject.decoratedTree=Holiday.matches(similarity(vector,holidayPrompts[0],norm),
                    similarity(vector,holidayPrompts[1],norm),similarity(vector,holidayPrompts[2],norm));
        }
        if(vector!=null&&subject.people<=1){
            float norm=vectorNorm(vector);
            int match=campaign.match(vector,norm);
            boolean upright=subject.full&&subject.torsoUpright&&Proportions.standing(person.pose);
            if(match==CampaignStudy.MODEL&&!upright&&subject.people==0)match=CampaignStudy.NONE;
            if(match==CampaignStudy.NONE&&upright&&recognizesOutfit(vector,norm))match=CampaignStudy.MODEL;
            subject.campaign=match;
            if(match==CampaignStudy.MODEL&&upright)subject.campaignCrop=campaign.modelCrop(subject,image.getWidth()/(float)image.getHeight());
        }
        return subject;
    }
    Bitmap detailMask(Bitmap frame) throws Exception {
        try(Mask detector=new Mask(context)){return detector.personAlpha(frame);}
    }
    Guide.Pose detailPose(Bitmap frame) throws OrtException {
        return new Guide.Pose(joints(frame),true);
    }
    Guide.Pose referencePose(Bitmap frame) throws Exception {
        Guide.Pose p=new Guide.Pose(joints(frame),true);
        if(!p.person)return p;
        if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
        List<GroupSelfie.Face> faces=groupDetector.detect(frame);
        if(faces.size()!=1 || !faces.get(0).bounds.contains(p.faceX,p.eyeY))return null;
        return p;
    }
    ReferenceAlbum.Entry readReference(Bitmap image,ReferenceImport.Optics optics)throws Exception{
        float[] vector=sceneEmbedding(image);
        float norm=vectorNorm(vector);
        boolean tree=Holiday.matches(similarity(vector,holidayPrompts[0],norm),
                similarity(vector,holidayPrompts[1],norm),similarity(vector,holidayPrompts[2],norm));
        Guide.Pose p=new Guide.Pose(joints(image),true);
        if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
        List<GroupSelfie.Face> faces=groupDetector.detect(image);
        if(toyMargin(vector,norm)>.055f){
            faces=humanFacesInToyScene(image,faces,false);
            if(p.person&&toyAtPose(image,p))p=noPose;
        }
        int people=Math.min(2,Math.max(p.person?1:0,faces.size()));
        boolean single=people==1&&p.person&&(faces.isEmpty()||faces.get(0).bounds.contains(p.faceX,p.eyeY));
        ReferenceLook look=ReferenceLook.analyze(image,p,single);
        if(look.kind!=ReferenceLook.COLOR||!faces.isEmpty())
            look=look.withOutline(ReferenceOutline.from(image.getWidth(),image.getHeight(),single?p:null,faces));
        if(optics!=null)look=look.withOptics(optics.seconds,optics.aperture);
        String label=tree?(people>0?"트리와 인물":"트리 조명"):people==2?"단체 사진":people==1?"인물 사진":
                look.kind==ReferenceLook.HORIZON?"풍경 사진":"참고 사진";
        return new ReferenceAlbum.Entry(0,look,ReferenceAlbum.Entry.quantize(vector),people,tree,label);
    }

    // Compare coarse blocks between scene-model runs so an old match cannot cross a cut.
    private int[] referenceLayout(int w,int h){
        int[] layout=new int[5*5*3];
        for(int y=0;y<15;y++)for(int x=0;x<15;x++){
            int c=framePixels[Math.min(h-1,(2*y+1)*h/30)*w+Math.min(w-1,(2*x+1)*w/30)];
            int i=3*((y/3)*5+x/3);
            layout[i]+=(c>>16)&255;layout[i+1]+=(c>>8)&255;layout[i+2]+=c&255;
        }
        return layout;
    }
    private void cacheReferenceScene(float[] v,boolean tree,int w,int h){
        compositionScene=v;compositionSceneAt=SystemClock.elapsedRealtime();
        previewScene=ReferenceAlbum.Entry.quantize(v);
        int sum=0;for(byte b:previewScene)sum+=b*b;
        previewInverseLength=1f/(float)Math.sqrt(sum);
        previewTree=tree;previewSceneAt=SystemClock.elapsedRealtime();previewLayout=referenceLayout(w,h);
    }
    void measureReference(Bitmap frame,Result r,boolean saver)throws Exception{
        int w=frame.getWidth(),h=frame.getHeight();
        r.referenceStats=referenceStats(w,h);
        if(r.light.almostBlack())return;
        long now=SystemClock.elapsedRealtime(),age=now-previewSceneAt;
        boolean cut=previewScene==null;
        if(!cut&&!cadence.exposureOnly){
            int[] layout=referenceLayout(w,h);long distance=0;
            for(int i=0;i<layout.length;i++)distance+=Math.abs(layout[i]-previewLayout[i]);
            cut=distance>layout.length*9*23;
        }
        if(cut||age>(saver?4700:3200)){
            if(previewSceneAt>0&&age<(saver?700:420))return;
            float[] v=sceneEmbedding(frame);float norm=vectorNorm(v);
            boolean tree=Holiday.matches(similarity(v,holidayPrompts[0],norm),
                    similarity(v,holidayPrompts[1],norm),similarity(v,holidayPrompts[2],norm));
            cacheReferenceScene(v,tree,w,h);
        }
        r.referencePeople=r.group!=null?Math.min(2,r.group.faces.size()):(r.p.person||r.target!=null?1:0);
        if(checkGroupReferences&&r.group==null&&!r.tracking){
            if(referenceFacesAt!=previewSceneAt){
                r.measuredFaces=liveFaces(frame,r);
                referenceFaces=Math.min(2,r.measuredFaces.size());referenceFacesAt=previewSceneAt;
            }
            r.referencePeople=Math.max(r.referencePeople,referenceFaces);
        }
        r.referenceScene=previewScene;r.referenceInverseLength=previewInverseLength;r.referenceTree=previewTree;
    }
    // Both families share the same display-oriented frame, descriptor and face detections.
    void measureCouple(Bitmap frame,Result r,boolean selfie,boolean economy){
        if(r.tracking||toyScene||r.food!=null||r.light.almostBlack()){
            resetComposition();return;
        }
        long now=SystemClock.elapsedRealtime();
        if(cadence.cut)resetComposition();
        List<GroupSelfie.Face> faces=r.measuredFaces;
        long evidence=now;
        if(selfie&&groupFrame!=null&&now-lastFacesAt<=1300){faces=groupFrame.faces;evidence=lastFacesAt;}
        if(faces!=null&&faces.size()>2){resetComposition();return;}
        long interval=economy?1200:750;
        if(coupleChecked!=0&&now-coupleChecked<interval){
            if(faces!=null){
                if(faces.size()!=2&&!coupleFromCrops)coupleGuide.reset();
                if((faces.size()==2)!=portraitReflection||faces.isEmpty()&&portraitFromCrop<0&&(r.p==null||!r.p.person))portraitGuide.reset();
            }
            reportComposition(r,now);return;
        }
        coupleChecked=now;
        try{
            if(coupleModel==null)coupleModel=CoupleComposition.load(assets);
            if(portraitModel==null)portraitModel=PortraitComposition.load(assets);
            float[] descriptor=CoupleComposition.describe(frame);
            int pairVisual=coupleModel.choose(descriptor),singleVisual=portraitModel.visualCandidate(descriptor);
            if(faces==null&&(r.p!=null&&r.p.person||r.referencePeople>=2||pairVisual>=0||singleVisual>=0)){
                faces=liveFaces(frame,r);r.measuredFaces=faces;evidence=now;
            }
            if(faces!=null&&faces.size()>2){resetComposition();return;}
            RectF measuredSingle=faces!=null&&faces.size()==1?faces.get(0).bounds:null;
            boolean singleMatch=measuredSingle!=null&&singleVisual>=0&&singleVisual!=PortraitComposition.REFLECTION
                    &&portraitModel.choose(descriptor,measuredSingle)==singleVisual;
            RectF a=null,b=null;
            if(faces!=null&&faces.size()==2){
                coupleFromCrops=false;a=faces.get(0).bounds;b=faces.get(1).bounds;
            }else if(pairVisual>=0&&!singleMatch){
                // A scene score is never evidence that a second person exists.
                if(coupleBodiesAt==0||now-coupleBodiesAt>=(economy?2500:1550)){
                    coupleBodiesAt=now;
                    boolean mirror=coupleModel.flipped(pairVisual,descriptor,null,null);
                    RectF u=CoupleComposition.anchor(pairVisual,0,mirror),v=CoupleComposition.anchor(pairVisual,1,mirror);
                    if(groupDetector!=null){
                        RectF area=new RectF(u);area.union(v);
                        List<GroupSelfie.Face> recovered=coupleCropFaces(frame,area,4f);
                        if(recovered.size()>2){resetComposition();return;}
                        if(recovered.size()==2){a=recovered.get(0).bounds;b=recovered.get(1).bounds;}
                    }
                    if(a==null&&Math.abs(u.centerX()-v.centerX())>=.095f){
                        float split=(u.centerX()+v.centerX())*.5f;
                        a=bodyHead(frame,u,split);
                        if(a!=null)b=bodyHead(frame,v,split);
                    }
                    coupleFromCrops=a!=null&&b!=null;
                    if(coupleFromCrops)evidence=now;
                }else if(coupleFromCrops){
                    if(coupleGuide.active>=0&&coupleGuide.active!=pairVisual)coupleGuide.reset();
                    reportComposition(r,now);return;
                }
            }
            if(a!=null&&b!=null){
                portraitFromCrop=-1;
                boolean distinct=Math.hypot(a.centerX()-b.centerX(),a.centerY()-b.centerY())
                        >Math.max(.035f,.38f*Math.min(a.width(),b.width()));
                if(!distinct){resetComposition();return;}
                // Only the actual two-face observation can qualify for a glass-reflection guide.
                RectF reflected=faces!=null&&faces.size()==2?portraitModel.reflection(descriptor,a,b):null;
                if(reflected!=null){
                    coupleGuide.reset();portraitReflection=true;
                    int choice=PortraitComposition.REFLECTION;
                    portraitGuide.observePortrait(choice,reflected,portraitModel.flipped(choice,descriptor,reflected),evidence);
                }else{
                    portraitGuide.reset();portraitReflection=false;
                    int choice=coupleModel.choose(descriptor,a,b);
                    coupleGuide.observe(choice,a,b,choice>=0&&coupleModel.flipped(choice,descriptor,a,b),evidence);
                }
            }else{
                coupleGuide.reset();coupleFromCrops=portraitReflection=false;
                RectF head=measuredSingle;
                if(head==null&&r.p!=null&&r.p.person&&r.subjectAt>0&&now-r.subjectAt<=1300){
                    head=measuredHead(r.p,frame.getWidth(),frame.getHeight(),0,0,frame.getWidth(),frame.getHeight(),null);
                    if(head!=null)evidence=r.subjectAt;
                }
                boolean cropped=false;
                if(head==null&&singleVisual>=0 && (portraitBodyAt==0||now-portraitBodyAt>=(economy?2500:1550))){
                    portraitBodyAt=now;
                    boolean mirror=portraitModel.flipped(singleVisual,descriptor,null);
                    RectF target=PortraitComposition.anchor(singleVisual,mirror);
                    if(groupDetector!=null){
                        List<GroupSelfie.Face> found=coupleCropFaces(frame,target,3f);
                        if(found.size()>1){resetComposition();return;}
                        if(found.size()==1)head=found.get(0).bounds;
                    }
                    // A small, distant or turned head may need the surrounding shoulders and hips.
                    if(head==null&&target.width()<.23f)head=bodyHead(frame,target,Float.POSITIVE_INFINITY);
                    cropped=head!=null;evidence=now;
                }else if(head==null&&singleVisual>=0&&singleVisual==portraitFromCrop){
                    reportComposition(r,now);return;
                }
                int choice=head!=null?portraitModel.choose(descriptor,head):-1;
                if(choice==PortraitComposition.REFLECTION)choice=-1;
                portraitFromCrop=cropped?choice:-1;
                portraitGuide.observePortrait(choice,head,choice>=0&&portraitModel.flipped(choice,descriptor,head),evidence);
            }
            reportComposition(r,now);
        }catch(Exception|LinkageError unavailable){resetComposition();}
    }
    void clearLandscape(){
        landscapeGuide.reset();landscapeChecked=0;compositionContext=-1;compositionGuideOnly=false;
    }

    void measureLandscape(Bitmap frame,Result r,boolean selfie,boolean economy){
        if(cadence.cut)clearLandscape();
        int people=Math.max(r.referencePeople,r.p.person||r.portraitMode>=0?1:0);
        if(r.group!=null)people=Math.max(people,r.group.faces.size());
        if(r.measuredFaces!=null)people=Math.max(people,r.measuredFaces.size());
        if(r.coupleMode>=0)people=Math.max(people,2);
        boolean food=r.food!=null;
        if(r.tracking||toyScene||r.light.holiday||r.light.almostBlack()||selfie&&people==0){
            clearLandscape();return;
        }
        int context=Math.min(people,3)+(food?4:0);
        if(compositionContext!=context){clearLandscape();compositionContext=context;}
        long now=SystemClock.elapsedRealtime();
        if(landscapeChecked==0||now-landscapeChecked>=(economy?900:450)){
            if(landscapeModel==null)landscapeModel=LandscapeMatcher.load(assets);
            float[] embedding=now-compositionSceneAt<=4200?compositionScene:null;
            LandscapeMatcher.Frame search=landscapeModel.prepare(framePixels,frame.getWidth(),frame.getHeight(),embedding);
            int choice=search.choose(people>0,food);
            if(choice>=0&&choice<16){
                SubjectStyle style=SubjectStyle.fromSubject(r.subject);
                if(r.light.venue!=null||r.subject==1||r.subject==2||
                        style==SubjectStyle.CITY||style!=null&&style.product())choice=-1;
            }
            if(choice>=36&&choice<56&&!eligiblePortrait(choice,people))choice=-1;
            boolean flip=landscapeModel.mirrored();
            compositionGuideOnly=false;
            if(choice<0&&embedding!=null&&!food&&people<=1){
                // A distant figure, a shadow profile, or the second person in a pair may lack a
                // measurable face. Two agreeing image descriptors may suggest a guide, never trigger a shot.
                int strong=search.strongMatch();
                boolean missingFigure=people==0&&(strong==39||strong==43);
                boolean missingPartner=people==1&&(strong==52||strong==53);
                boolean table=strong==69&&!r.p.person;
                boolean unconfirmedPose=strong>=0&&strong<16&&r.p.person&&r.measuredFaces!=null&&r.measuredFaces.isEmpty()
                        &&r.coupleMode<0&&r.portraitMode<0&&r.light.venue==null&&r.subject!=1&&r.subject!=2;
                if(missingFigure||missingPartner||table||unconfirmedPose){
                    float norm=vectorNorm(embedding);
                    float human=Math.max(similarity(embedding,personToyPrompts[0],norm),
                            similarity(embedding,personToyPrompts[1],norm));
                    if(table||unconfirmedPose&&human<.32f||(missingFigure||missingPartner)&&human>=.34f){
                        choice=strong;flip=landscapeModel.mirrored();compositionGuideOnly=true;
                    }
                }
            }
            landscapeGuide.observe(choice,flip,now);
            landscapeChecked=now;
        }
        r.landscapeMode=landscapeGuide.active;
        r.landscapeFlipped=landscapeGuide.flipped;
        r.landscapeGuideOnly=compositionGuideOnly;
        r.landscapeVerified=landscapeGuide.verified(now)&&!compositionGuideOnly;
    }

    private static boolean eligiblePortrait(int choice,int people){
        // The height/depth examples have two distinct people; glass can yield one or two detections.
        if(choice==52||choice==53)return people==2;
        if(choice==54)return people==1||people==2;
        return people==1;
    }
    private void resetComposition(){
        coupleGuide.reset();portraitGuide.reset();coupleFromCrops=portraitReflection=false;portraitFromCrop=-1;
    }
    private void reportComposition(Result r,long now){
        r.coupleMode=coupleGuide.active;r.coupleFlipped=coupleGuide.flipped;
        r.coupleAligned=coupleGuide.aligned&&r.still&&coupleGuide.recent(now);
        r.portraitMode=portraitGuide.active;r.portraitFlipped=portraitGuide.flipped;
        r.portraitAligned=portraitGuide.aligned&&r.still&&portraitGuide.recent(now);
    }

    private List<GroupSelfie.Face> coupleCropFaces(Bitmap frame,RectF box,float zoom){
        int w=frame.getWidth(),h=frame.getHeight();
        int left=Math.max(0,Math.round((box.centerX()-zoom*box.width()/2)*w));
        int right=Math.min(w,Math.round((box.centerX()+zoom*box.width()/2)*w));
        int top=Math.max(0,Math.round((box.centerY()-zoom*box.height()/2)*h));
        int bottom=Math.min(h,Math.round((box.centerY()+zoom*box.height()/2)*h));
        if(right-left<12||bottom-top<12||(right-left)*(bottom-top)>.94f*w*h)return Collections.emptyList();
        Bitmap crop=Bitmap.createBitmap(frame,left,top,right-left,bottom-top);
        try{
            List<GroupSelfie.Face> found=groupDetector.detect(crop),mapped=new ArrayList<>(found.size());
            for(GroupSelfie.Face face:found){
                RectF b=face.bounds;
                mapped.add(new GroupSelfie.Face(new RectF((left+b.left*(right-left))/w,(top+b.top*(bottom-top))/h,
                        (left+b.right*(right-left))/w,(top+b.bottom*(bottom-top))/h),face.score));
            }
            return mapped;
        }catch(OrtException|RuntimeException unavailable){
            return Collections.emptyList();
        }finally{if(crop!=frame)crop.recycle();}
    }

    private RectF bodyHead(Bitmap frame,RectF target,float split){
        int w=frame.getWidth(),h=frame.getHeight();float cx=target.centerX();
        float half=Math.max(.12f,2.1f*target.width());
        int left=Math.max(0,Math.round(Math.max(cx-half,cx<split?0:split)*w));
        int right=Math.min(w,Math.round(Math.min(cx+half,cx<split?split:1)*w));
        int top=Math.max(0,Math.round((target.top-target.height()*.48f)*h));
        int bottom=Math.min(h,Math.round((target.bottom+Math.max(.27f,5.5f*target.height()))*h));
        if(right-left<18||bottom-top<36)return null;
        Bitmap crop=Bitmap.createBitmap(frame,left,top,right-left,bottom-top);
        try{
            return measuredHead(new Guide.Pose(joints(crop,false)),w,h,left,top,right,bottom,target);
        }catch(OrtException|RuntimeException unavailable){
            return null;
        }finally{if(crop!=frame)crop.recycle();}
    }

    private static RectF measuredHead(Guide.Pose p,int w,int h,int left,int top,int right,int bottom,RectF target){
        float shoulder=Math.max(p.has(5)?p.p[5][2]:0,p.has(6)?p.p[6][2]:0);
        float hip=Math.max(p.has(11)?p.p[11][2]:0,p.has(12)?p.p[12][2]:0);
        if(!p.person||shoulder<.46f||hip<.46f)return null;
        float shoulderX=p.mean(1,5,6),shoulderY=p.mean(0,5,6);
        if(p.mean(0,11,12)-shoulderY<.14f)return null;
        float minX=1,maxX=0,minY=1,maxY=0,sumX=0,sumY=0;int landmarks=0;
        for(int i=0;i<5;i++)if(p.has(i)&&p.p[i][2]>=.38f){
            float x=p.p[i][1],y=p.p[i][0];
            minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
            sumX+=x;sumY+=y;landmarks++;
        }
        if(landmarks>=3){
            float width=Math.max((maxX-minX)*(right-left),(maxY-minY)*(bottom-top))*1.65f/w;
            float x=(left+(sumX/landmarks)*(right-left))/w,y=(top+(sumY/landmarks)*(bottom-top))/h;
            if(width>.023f&&width<.50f&&(target==null||Math.abs(x-target.centerX())<Math.max(.08f,target.width()))){
                float height=width*w/h*1.32f;
                return new RectF(x-width/2,y-height/2,x+width/2,y+height/2);
            }
        }
        if(!p.has(5)||!p.has(6)||Math.min(p.p[5][2],p.p[6][2])<(landmarks>=2?.38f:.46f)
                ||shoulderX<.12f||shoulderX>.88f)return null;
        float headW=Math.abs(p.p[5][1]-p.p[6][1])*(right-left)/w*.63f;
        if(headW<.023f||headW>.35f)return null;
        float headH=headW*w/h*1.32f;
        float x=(left+shoulderX*(right-left))/w,y=(top+shoulderY*(bottom-top))/h-headH*.65f;
        if(target!=null&&Math.abs(x-target.centerX())>Math.max(.08f,target.width())||y<=0||y>=1)return null;
        return new RectF(x-headW/2,y-headH/2,x+headW/2,y+headH/2);
    }
    ReferenceLook.Stats referenceStats(int width,int height){
        return ReferenceLook.Stats.measure(framePixels,width,height);
    }
    // The live detector sees the entire frame. For a distant full figure, give the same model
    // a tighter second view before accepting a contour or declining an upper-body edit.
    private Guide.Pose refineFigure(Bitmap image,Guide.Pose first,RectF face,int turn)throws Exception{
        RectF bounds=new RectF(face);
        for(int i=0;i<17;i++)if(first.has(i))bounds.union(first.p[i][1],first.p[i][0]);
        bounds.inset(-Math.max(.035f,bounds.width()*.18f),-Math.max(.035f,bounds.height()*.11f));
        bounds.intersect(0,0,1,1);
        if(bounds.width()*bounds.height()>.82f)return null;
        Rect area=PhotoEdit.rect(bounds,image.getWidth(),image.getHeight());
        Bitmap view=PhotoEdit.cropBitmap(image,bounds,480),input=view;
        try{
            if(turn!=0)input=quarterTurn(view,turn);
            Guide.Pose local=new Guide.Pose(joints(input));
            if(turn!=0)local=restorePose(local,turn);
            float[][] points=new float[17][3];
            for(int i=0;i<17;i++){
                points[i][0]=(area.top+local.p[i][0]*area.height())/image.getHeight();
                points[i][1]=(area.left+local.p[i][1]*area.width())/image.getWidth();
                points[i][2]=local.p[i][2];
            }
            Guide.Pose second=new Guide.Pose(points);
            float aspect=image.getWidth()/(float)image.getHeight();
            if(!Proportions.fullFigure(second,aspect)||!face.contains(second.p[0][1],second.p[0][0]))return null;
            float scale=(float)Math.hypot((first.mean(1,5,6)-first.mean(1,11,12))*aspect,first.mean(0,5,6)-first.mean(0,11,12));
            for(int i:new int[]{5,6,11,12,13,14,15,16}){
                if(Math.hypot((first.p[i][1]-second.p[i][1])*aspect,first.p[i][0]-second.p[i][0])>.26f*scale)return null;
            }
            return second;
        }finally{if(input!=view)input.recycle();view.recycle();}
    }
    Proportions portraitProportionPlan(Bitmap image, Mask mask, boolean requirePair,RectF[] source) throws Exception {
        return portraitProportionPlan(image,mask,requirePair,source,false,null);
    }
    Proportions portraitProportionPlan(Bitmap image,Mask mask,boolean requirePair,RectF[] source,
                                       boolean recomposed,Photo.CaptureSubjects subjects) throws Exception {
        float scale = Math.min(1f, 480f / Math.max(image.getWidth(), image.getHeight()));
        Bitmap small = Bitmap.createScaledBitmap(image, Math.max(1,Math.round(image.getWidth()*scale)),
                Math.max(1,Math.round(image.getHeight()*scale)), true);
        Bitmap alpha=null;
        try {
            StillSubject subject=stillSubject(small,true,null,requirePair&&source!=null&&source.length==2,subjects);
            // Scene filtering or a rejected warp must not promote one partner to a solo subject.
            if(subjects!=null){
                if(subjects.crowded())return null;
                requirePair|=subjects.multiple();
            }
            Guide.Pose measured=subject.pose;
            if(measured==null||subject.faces.size()>2||(requirePair&&subject.faces.size()!=2))return null;
            int profile=CommunityLearning.preferences(context).getInt(Proportions.STYLE_KEY,Proportions.BALANCED);
            if(subject.faces.size()==2){
                // Check the preview against the source before redetecting the
                // full render. Segment only after all required faces agree.
                PairPortrait.FullFaces full=source==null||recomposed?()->groupDetector.detectPhoto(image):null;
                return PairPortrait.detect(small,subject.faces,source,full,profile,this::joints,
                        ()->alignedMask(mask,small,subject.maskTurn),subject.maskTurn==0?mask::personAlpha:null);
            }
            float aspect=small.getWidth()/(float)small.getHeight();
            List<GroupSelfie.Face> faces=subject.faces;
            if(faces.isEmpty()){
                // With a soft or turned face use real eye/nose and shoulder geometry to seed the mask.
                if(!measured.has(0)||!measured.has(1)||!measured.has(2)||!measured.has(5)||!measured.has(6))return null;
                float span=Math.abs(measured.p[1][1]-measured.p[2][1]);
                float x=measured.mean(1,0,1,2),y=measured.mean(0,1,2);
                if(span<.009f||span>.24f||Math.abs(x-measured.mean(1,5,6))>.24f)return null;
                RectF box=new RectF(Math.max(0,x-1.25f*span),Math.max(0,y-1.35f*span*aspect),
                        Math.min(1,x+1.25f*span),Math.min(1,y+2.05f*span*aspect));
                faces=Collections.singletonList(new GroupSelfie.Face(box,.52f));
            }
            alpha=alignedMask(mask,small,subject.maskTurn);
            if(alpha==null)return null;
            PoseCompletion estimated=PoseCompletion.estimate(measured,aspect);
            Guide.Pose posed=estimated==null?measured:estimated.pose;
            if(Proportions.fullFigure(posed,aspect)){
                Proportions standard=Proportions.plan(small,posed,faces,alpha);
                if(standard!=null)return standard.style(profile,1).protectForearms(measured,aspect).protectInferred(estimated,aspect);
                if(estimated==null){
                    Guide.Pose second=refineFigure(image,measured,faces.get(0).bounds,subject.maskTurn);
                    if(second!=null){
                        Proportions refined=Proportions.plan(small,second,faces,alpha);
                        if(refined!=null)return refined.style(profile,.85f).protectForearms(second,aspect);
                    }
                }
                Proportions inside=Proportions.torsoInteriorPlan(small,posed,faces,alpha);
                if(inside!=null)return inside.style(profile,.82f).protectForearms(measured,aspect).protectInferred(estimated,aspect);
            }
            Proportions upper=Proportions.partialTorsoPlan(small,posed,faces,alpha,profile);
            return upper==null?null:upper.protectInferred(estimated,aspect);
        }finally{
            if(alpha!=null)alpha.recycle();
            if(small!=image)small.recycle();
        }
    }
    static RectF restoreFace(RectF face,int turn){
        return turn>0?new RectF(face.top,1-face.right,face.bottom,1-face.left):
                new RectF(1-face.bottom,face.left,1-face.top,face.right);
    }
    static Guide.Pose restorePose(Guide.Pose detected,int turn){
        float[][] points=new float[17][3];
        for(int i=0;i<points.length;i++){
            float[] pt=detected.p[i];
            points[i][0]=turn>0?1-pt[1]:pt[1];
            points[i][1]=turn>0?pt[0]:1-pt[0];
            points[i][2]=pt[2];
        }
        return new Guide.Pose(points);
    }
    private static Bitmap quarterTurn(Bitmap image,int degrees){
        Matrix rotation=new Matrix();rotation.setRotate(degrees);
        return Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),rotation,false);
    }
    CaptureReview review(Bitmap image,int id,boolean selfie,float pitch){
        Guide.Pose pose=null;List<GroupSelfie.Face> faces=null;
        if(!Food.mode(id)){
            if(selfie&&!groupUnavailable)try{
                if(groupDetector==null)groupDetector=new GroupSelfie(assets,models);
                faces=groupDetector.detect(image);
            }catch(Exception e){android.util.Log.w("OjjudaFocus","Review face detection",e);}
            try{
                boolean toy=false;
                try{toy=toyInWholeScene(image);}
                catch(Exception e){android.util.Log.w("OjjudaFocus","Review scene unavailable",e);}
                if(toy&&faces!=null)faces=humanFacesInToyScene(image,faces,false);
                if(faces==null||faces.size()<2){
                    pose=new Guide.Pose(joints(image),selfie);
                    if(toy&&(!pose.person||toyAtPose(image,pose))){
                        if(id!=Holiday.MODE)return CaptureReview.forSubject(image,SubjectStyle.OBJECT);
                        pose=noPose;
                    }
                }
            }catch(Exception e){android.util.Log.w("OjjudaFocus","Review subject detection",e);}
        }
        return CaptureReview.analyze(image,id,selfie,pitch,pose,faces);
    }
    static final class Mask implements AutoCloseable {
        private final Context context;
        private final Input input=new Input(256,false);
        private HardwareModel mask;
        Mask(Context c){context=c.getApplicationContext();}
    Bitmap personAlpha(Bitmap photo) throws Exception {return personAlpha(photo,0);}
    Bitmap personAlpha(Bitmap photo,int rotation) throws Exception {return personAlpha(photo,rotation,false);}
    Bitmap cleanupMatte(Bitmap photo) throws Exception {return personAlpha(photo,0,true);}
    private Bitmap personAlpha(Bitmap photo,int rotation,boolean preserveCoverage) throws Exception {
        if(mask==null)mask=HardwareModel.acquire(context,InferenceCheck.Task.MASK);
        input.canvas.save();
        try{
            input.canvas.rotate(rotation,input.size*.5f,input.size*.5f);
            input.prepare(photo,false);
        }finally{input.canvas.restore();}
        float[] alpha=mask.run(input.planes);int[] px=input.pixels;float area=0;
        for(int i=0;i<px.length;i++){
            float v=Guide.clamp((alpha[i]-.10f)/.78f,0,1);area+=v;px[i]=((int)(v*255)<<24)|0xffffff;
        }
        if(!preserveCoverage && (area<256*256*.019||area>256*256*.96))return null;
        return Bitmap.createBitmap(px,256,256,Bitmap.Config.ARGB_8888);
    }
        public void close(){if(mask!=null)mask.close();input.image.recycle();}
    }
    public void close(){
        lowLightTone.close();
        if(pose!=null)pose.close();
        if(groupDetector!=null)groupDetector.close();
        if(editMask!=null)editMask.close();
        if(scene!=null)scene.close();
        poseInput.image.recycle();sceneInput.image.recycle();models.clear();
    }
}
