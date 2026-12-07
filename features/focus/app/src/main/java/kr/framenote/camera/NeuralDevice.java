package kr.framenote.camera;

import android.content.Context;
import com.sun.jna.Library;
import com.sun.jna.Native;
import com.sun.jna.Pointer;
import com.sun.jna.ptr.IntByReference;
import com.sun.jna.ptr.PointerByReference;
import java.io.IOException;
import java.nio.*;
import java.util.*;
import org.tensorflow.lite.DataType;
import org.tensorflow.lite.DelegatedGraph;
import org.tensorflow.lite.Interpreter;
import org.tensorflow.lite.nnapi.NnApiDelegate;

/** Names come from Android's public NNAPI device inventory, never the handset's marketing name. */
final class NeuralDevice {
    public interface Driver extends Library {
        int ANeuralNetworks_getDeviceCount(IntByReference count);
        int ANeuralNetworks_getDevice(int index,PointerByReference device);
        int ANeuralNetworksDevice_getType(Pointer device,IntByReference type);
        int ANeuralNetworksDevice_getName(Pointer device,PointerByReference name);
    }
    private static List<String> cached;
    static synchronized List<String> names(){
        if(cached!=null)return cached;
        List<String> names=new ArrayList<>();
        try{
            Driver driver=Native.load("neuralnetworks",Driver.class);
            IntByReference count=new IntByReference();
            if(driver.ANeuralNetworks_getDeviceCount(count)==0){
                for(int i=0;i<count.getValue();i++){
                    PointerByReference device=new PointerByReference(),name=new PointerByReference();
                    IntByReference type=new IntByReference();
                    if(driver.ANeuralNetworks_getDevice(i,device)!=0 || device.getValue()==null)continue;
                    if(driver.ANeuralNetworksDevice_getType(device.getValue(),type)!=0 || type.getValue()!=4)continue;
                    // ANEURALNETWORKS_DEVICE_ACCELERATOR (4) excludes GPU, CPU and unknown drivers.
                    if(driver.ANeuralNetworksDevice_getName(device.getValue(),name)==0 && name.getValue()!=null){
                        String value=name.getValue().getString(0);
                        if(!value.isEmpty()&&!names.contains(value))names.add(value);
                    }
                }
            }
        }catch(RuntimeException|LinkageError unavailable){/* Android may not expose the vendor driver. */}
        cached=Collections.unmodifiableList(names);return cached;
    }
    /** Convert RGB int tensors for the byte-input delegate without modifying the CPU fallback buffer. */
    static void packRgb(IntBuffer source,ByteBuffer destination,int[] words,byte[] bytes){
        IntBuffer in=source.duplicate();
        destination.clear();
        while(in.hasRemaining()){
            int count=Math.min(in.remaining(),words.length);
            in.get(words,0,count);
            for(int i=0;i<count;i++)bytes[i]=(byte)words[i];
            destination.put(bytes,0,count);
        }
        destination.flip();
    }
    static final class Pose implements HardwareModel.Engine {
        private final NnApiDelegate delegate;
        private Interpreter model;
        private final ByteBuffer rgb=ByteBuffer.allocateDirect(192*192*3).order(ByteOrder.nativeOrder());
        private final int[] words=new int[4096];
        private final byte[] bytes=new byte[words.length];
        private final ByteBuffer points=ByteBuffer.allocateDirect(17*3*4).order(ByteOrder.nativeOrder());
        Pose(Context context,String name)throws IOException{
            ByteBuffer weights=HardwareModel.map(context.getAssets(),"pose_npu.tflite");
            Interpreter.Options options=new Interpreter.Options().setNumThreads(2).setUseXNNPACK(false);
            int original;
            try(Interpreter plain=new Interpreter(weights,options)){original=DelegatedGraph.operationCount(plain);}
            NnApiDelegate.Options driver=new NnApiDelegate.Options().setAcceleratorName(name).setUseNnapiCpu(false)
                .setExecutionPreference(NnApiDelegate.Options.EXECUTION_PREFERENCE_SUSTAINED_SPEED);
            delegate=new NnApiDelegate(driver);
            try{
                model=new Interpreter(weights,options.addDelegate(delegate));
                model.allocateTensors();
                if(model.getInputTensor(0).dataType()!=DataType.UINT8 || !Arrays.equals(model.getInputTensor(0).shape(),new int[]{1,192,192,3})
                    ||model.getOutputTensor(0).dataType()!=DataType.FLOAT32 || !Arrays.equals(model.getOutputTensor(0).shape(),new int[]{1,1,17,3})
                    ||DelegatedGraph.operationCount(model)>=original)throw new IllegalStateException("Pose graph was not delegated");
            }catch(RuntimeException|LinkageError|OutOfMemoryError failed){close();throw failed;}
        }
        public float[] run(Buffer frame){
            packRgb((IntBuffer)frame,rgb,words,bytes);
            points.clear();model.run(rgb,points);
            if(delegate.getNnapiErrno()!=0)throw new IllegalStateException("Neural accelerator failed");
            points.rewind();float[] values=new float[51];points.asFloatBuffer().get(values);return values;
        }
        public void close(){try{if(model!=null)model.close();}finally{delegate.close();}}
    }
}
