package kr.framenote.camera;

import android.app.ActivityManager;
import android.content.*;
import android.content.res.*;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.JsonReader;
import android.util.JsonToken;
import android.util.Log;
import ai.onnxruntime.*;
import ai.onnxruntime.providers.NNAPIFlags;
import java.io.*;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.util.*;
import java.util.concurrent.*;
import static kr.framenote.camera.InferenceCheck.Task;

/** Shares one inference engine per model between live shooting and full-resolution editing. */
final class HardwareModel implements AutoCloseable {
    interface Engine extends AutoCloseable {
        float[] run(Buffer input)throws OrtException;
        @Override void close();
    }
    static final String CPU="cpu",SYSTEM="nnapi",NAMED="neural/";
    private static final long DAY=86_400_000L;
    private static final Map<Task,HardwareModel> live=new EnumMap<>(Task.class);
    private static OrtEnvironment localInference;
    static synchronized OrtEnvironment environment() throws OrtException {
        if(localInference==null){
            OrtEnvironment environment=OrtEnvironment.getEnvironment();
            environment.setTelemetry(false);
            localInference=environment;
        }
        return localInference;
    }
    private static final ExecutorService calibration=Executors.newSingleThreadExecutor(r->{
        Thread t=new Thread(r,"Focus-AI-Calibration");t.setPriority(Thread.MIN_PRIORITY);return t;
    });
    private final Context context;
    private final Task task;
    private final ByteBuffer weights;
    private final SharedPreferences prefs;
    private final Engine cpu;
    private Engine fast;
    private volatile boolean closed;
    private boolean started;
    private long nextPowerCheck;
    private int users,sinceCheck,mismatches;
    private String path=CPU;
    static SharedPreferences preferences(Context c){
        // Requalify after an app/OS update (the system neural driver may have changed).
        return c.getSharedPreferences("inference-v"+BuildConfig.VERSION_CODE+"-"+Build.FINGERPRINT.hashCode(),Context.MODE_PRIVATE);
    }
    HardwareModel(Context c,Task task,ByteBuffer weights,Engine cpu){
        context=c.getApplicationContext();this.task=task;prefs=preferences(c);
        this.weights=weights;this.cpu=cpu;
    }
    static HardwareModel acquire(Context c,Task t)throws Exception{
        synchronized(live){
            HardwareModel m=live.get(t);
            if(m==null){
                ByteBuffer weights=map(c.getAssets(),t.file);
                m=new HardwareModel(c,t,weights,referenceEngine(t,weights));live.put(t,m);
            }
            m.users++;return m;
        }
    }
    private static Engine referenceEngine(Task task, ByteBuffer weights) throws OrtException {
        return task == Task.LOW_LIGHT ? new LowLightTone.Engine(weights,null) : new Onnx(task,weights,null);
    }
    static ByteBuffer map(AssetManager assets,String file)throws IOException{
        try(AssetFileDescriptor asset=assets.openFd(file);FileInputStream in=new FileInputStream(asset.getFileDescriptor())){
            return in.getChannel().map(FileChannel.MapMode.READ_ONLY,asset.getStartOffset(),asset.getDeclaredLength()).order(ByteOrder.nativeOrder());
        }
    }
    float[] run(Buffer input)throws OrtException{return run(input,false);}
    synchronized float[] run(Buffer input,boolean verifyStillPose)throws OrtException{
        if(closed)throw new IllegalStateException("Model closed");
        if(fast!=null){
            try{
                float[] result=fast.run(input);
                if(InferenceCheck.valid(task,result)){
                    if(!verifyStillPose && ++sinceCheck<64)return result;
                    sinceCheck=0;
                    float[] original=cpu.run(input);
                    if(InferenceCheck.agrees(task,original,result)){mismatches=0;return result;}
                    if(++mismatches>=3)stopAcceleration();
                    return original;
                }
            }catch(OrtException|RuntimeException|LinkageError|OutOfMemoryError error){Log.w("FocusAI","Acceleration interrupted: "+task,error);}
            // Retry this same frame; an inference failure must not disable subsequent camera analysis.
            stopAcceleration();
        }
        float[] result=cpu.run(input);
        if(!started && InferenceCheck.suitable(task,result) && prefs.getLong(task+".retry",0)<=System.currentTimeMillis()
                && SystemClock.elapsedRealtime() >= nextPowerCheck && calibrationAllowed()){
            ActivityManager manager=context.getSystemService(ActivityManager.class);
            ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();
            if(manager!=null)manager.getMemoryInfo(memory);
            if(!memory.lowMemory && !(task==Task.SCENE && manager!=null && manager.getMemoryClass()<160)){
                // Keep the CPU output for this frame; all compilation and comparisons run off the camera thread.
                try{
                    Buffer copy=copy(input);started=true;
                    calibration.execute(()->qualify(copy));
                }catch(OutOfMemoryError full){started=false;}
            }
        }
        return result;
    }
    // Defer the optional CPU/accelerator comparison. A qualified engine keeps serving frames.
    private synchronized boolean calibrationAllowed() {
        PowerManager power = context.getSystemService(PowerManager.class);
        if (power == null) return true;
        try {
            if (!power.isPowerSaveMode() && power.getCurrentThermalStatus() < PowerManager.THERMAL_STATUS_MODERATE)
                return true;
        } catch (RuntimeException unavailable) {
            // Some vendor services cannot report thermal state. Retry the optional test later.
        }

        nextPowerCheck = SystemClock.elapsedRealtime() + 5000;
        return false;
    }
    private void stopAcceleration(){
        quarantine(path);fast.close();fast=null;path=CPU;started=false;sinceCheck=0;mismatches=0;setStatus(CPU);
    }
    private List<String> candidates(){
        List<String> paths=new ArrayList<>();
        if(task==Task.POSE || task==Task.LOW_LIGHT)for(String driver:NeuralDevice.names())paths.add(NAMED+driver);
        if(task!=Task.LOW_LIGHT && OrtEnvironment.getAvailableProviders().contains(OrtProvider.NNAPI))paths.add(SYSTEM);
        String known=prefs.getString(task+".preferred",null);
        if(known!=null&&paths.remove(known))paths.add(0,known);
        return paths;
    }
    private void quarantine(String backend){
        prefs.edit().putLong(task+".blocked."+backend,System.currentTimeMillis()+DAY)
            .remove(task+".preferred").remove(task+".retry").apply();
    }
    private boolean stillOpen(){return !closed;}
    private void qualify(Buffer frame){
        if(!stillOpen())return;
        try{
            for(String backend:candidates()){
                if(!stillOpen())return;
                if (!calibrationAllowed()) {
                    synchronized (this) { started = false; }
                    return;
                }
                String key=task+".blocked."+backend;
                if(prefs.getLong(key,0)>System.currentTimeMillis())continue;
                // Persist before native compilation. A vendor process-level crash cannot loop on the next launch.
                if(!prefs.edit().putLong(key,System.currentTimeMillis()+DAY).commit())continue;
                Engine candidate=null;
                try{
                    String prefix=null;
                    if(backend.equals(SYSTEM)){
                        File dir=new File(context.getCacheDir(),"ai-profile");
                        if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())continue;
                        prefix=new File(dir,task.name()+"-"+UUID.randomUUID()).toString();
                    }
                    if (backend.equals(SYSTEM)) candidate = new Onnx(task,weights,prefix);
                    else {
                        String driver = backend.substring(NAMED.length());
                        candidate = task == Task.LOW_LIGHT ? new LowLightTone.Engine(weights,driver) : new NeuralDevice.Pose(context,driver);
                    }
                    // The CPU reference is independent of the running preview. Probe two spatially distinct inputs.
                    boolean timedCheck=!(backend.equals(prefs.getString(task+".preferred",null))
                        && prefs.getLong(task+".timedUntil",0)>System.currentTimeMillis());
                    try(Engine reference=referenceEngine(task,weights)){
                        if(!validate(reference,candidate,frame,timedCheck))continue;
                    }
                    synchronized(this){
                        if(closed)return;
                        fast=candidate;candidate=null;path=backend;
                        SharedPreferences.Editor selected=prefs.edit().remove(key).remove(task+".retry").putString(task+".preferred",backend);
                        if(timedCheck)selected.putLong(task+".timedUntil",System.currentTimeMillis()+7*DAY);
                        selected.apply();
                        setStatus(backend);
                    }
                    return;
                }catch(Exception|LinkageError|OutOfMemoryError problem){Log.i("FocusAI",task+" accelerator unavailable",problem);}
                finally{
                    if(candidate!=null)candidate.close();
                    if(closed)prefs.edit().remove(key).apply();
                }
            }
            synchronized(this){if(!closed){prefs.edit().putLong(task+".retry",System.currentTimeMillis()+DAY).apply();setStatus(CPU);}}
        }catch(RuntimeException|LinkageError|OutOfMemoryError unsupported){
            Log.w("FocusAI","Hardware selection unavailable",unsupported);
            synchronized(this){if(!closed){prefs.edit().putLong(task+".retry",System.currentTimeMillis()+DAY).apply();setStatus(CPU);}}
        }
    }
    boolean validate(Engine ref,Engine candidate,Buffer frame,boolean timedCheck)throws Exception{
        if(!stillOpen() || !InferenceCheck.agrees(task,ref.run(frame),candidate.run(frame)))return false;
        if(candidate instanceof Onnx && !((Onnx)candidate).delegated())return false;
        Buffer reflected=reflect(frame,task);
        if(!stillOpen() || !InferenceCheck.agrees(task,ref.run(reflected),candidate.run(reflected)))return false;
        if(!timedCheck)return true;
        long[] baseline=new long[3],accelerated=new long[3];
        for(int i=0;i<3;i++){
            if(!stillOpen())return false;
            Buffer current=i==1?reflected:frame;
            if(i==1){accelerated[i]=time(candidate,current);baseline[i]=time(ref,current);}
            else{baseline[i]=time(ref,current);accelerated[i]=time(candidate,current);}
        }
        return InferenceCheck.faster(baseline,accelerated);
    }
    private static long time(Engine engine,Buffer input)throws OrtException{
        long start=System.nanoTime();engine.run(input);return System.nanoTime()-start;
    }
    private static ByteBuffer buffer(int count){return ByteBuffer.allocateDirect(count*4).order(ByteOrder.nativeOrder());}
    static Buffer copy(Buffer input){
        if(input instanceof IntBuffer){IntBuffer src=((IntBuffer)input).duplicate(),out=buffer(src.remaining()).asIntBuffer();out.put(src);out.flip();return out;}
        FloatBuffer src=((FloatBuffer)input).duplicate(),out=buffer(src.remaining()).asFloatBuffer();out.put(src);out.flip();return out;
    }
    static Buffer reflect(Buffer src,Task task){
        Buffer result=copy(src);
        int width=(int)task.shape[2];
        if(task==Task.POSE){
            IntBuffer a=(IntBuffer)src,b=(IntBuffer)result;
            for(int i=0;i<a.remaining();i++){int x=i/3%width;b.put(i,a.get(i+(width-1-2*x)*3));}
        }else{
            FloatBuffer a=(FloatBuffer)src,b=(FloatBuffer)result;
            int channels = task == Task.LOW_LIGHT ? 3 : 1;
            for (int i=0; i<a.remaining(); i++) {
                int x = i / channels % width;
                b.put(i,a.get(i + (width - 1 - 2*x) * channels));
            }
        }
        return result;
    }
    private void setStatus(String backend){prefs.edit().putString(task+".last",backend).apply();}
    static String status(Context c,Task task){
        synchronized(live){
            HardwareModel m=live.get(task);
            if(m!=null)synchronized(m){
                if(m.fast!=null)return label(m.path);
                if(m.started && m.prefs.getLong(task+".retry",0)<=System.currentTimeMillis())return "CPU · 가속 확인 중";
                return "CPU";
            }
        }
        String value=preferences(c).getString(task+".last",null);
        return value==null?"사용 시 확인":label(value)+" · 최근 확인";
    }
    private static String label(String path){
        if(path.startsWith(NAMED))return "전용 신경망 가속기 ("+path.substring(NAMED.length())+")";
        return SYSTEM.equals(path)?"안드로이드 하드웨어 가속":"CPU";
    }
    @Override public void close(){
        synchronized(live){
            if(--users>0)return;
            live.remove(task);
            synchronized(this){closed=true;if(fast!=null)fast.close();cpu.close();}
        }
    }
    private static final class Onnx implements Engine {
        final OrtSession session;final Task task;boolean profiling;
        Onnx(Task task,ByteBuffer weights,String prefix)throws OrtException{
            this.task=task;
            try(OrtSession.SessionOptions opt=Vision.cpuOptions()){
                if(prefix!=null){
                    opt.addNnapi(EnumSet.of(NNAPIFlags.CPU_DISABLED));opt.enableProfiling(prefix);profiling=true;
                }
                session=environment().createSession(weights.duplicate(),opt);
            }
        }
        public float[] run(Buffer input)throws OrtException{
            OrtEnvironment env=environment();
            try(OnnxTensor tensor=input instanceof IntBuffer?OnnxTensor.createTensor(env,((IntBuffer)input).duplicate(),task.shape)
                    :OnnxTensor.createTensor(env,((FloatBuffer)input).duplicate(),task.shape);
                OrtSession.Result output=session.run(Collections.singletonMap(task.input,tensor))){
                FloatBuffer data=((OnnxTensor)output.get(0)).getFloatBuffer();
                float[] values=new float[data.remaining()];data.get(values);return values;
            }
        }
        boolean delegated()throws IOException,OrtException{
            String name=session.endProfiling();profiling=false;
            if(name==null||name.isEmpty())return false;
            File file=new File(name);
            try(JsonReader reader=new JsonReader(new BufferedReader(new FileReader(file)))){return dispatched(reader);}
            finally{file.delete();}
        }
        public void close(){
            if(profiling)try{String file=session.endProfiling();if(file!=null&&!file.isEmpty())new File(file).delete();}catch(OrtException ignored){}
            try{session.close();}catch(OrtException ignored){}
        }
    }
    static boolean dispatched(JsonReader reader)throws IOException{
        reader.beginArray();
        while(reader.hasNext()){
            if(reader.peek()!=JsonToken.BEGIN_OBJECT){reader.skipValue();continue;}
            boolean node=false,neural=false;
            reader.beginObject();
            while(reader.hasNext()){
                String key=reader.nextName();
                if(key.equals("cat") && reader.peek()==JsonToken.STRING){node=reader.nextString().equals("Node");continue;}
                if(!key.equals("args")||reader.peek()!=JsonToken.BEGIN_OBJECT){reader.skipValue();continue;}
                reader.beginObject();
                while(reader.hasNext()){
                    if(reader.nextName().equals("provider") && reader.peek()==JsonToken.STRING)
                        neural=reader.nextString().equals("NnapiExecutionProvider");
                    else reader.skipValue();
                }
                reader.endObject();
            }
            reader.endObject();if(node&&neural)return true;
        }
        reader.endArray();return false;
    }
}
