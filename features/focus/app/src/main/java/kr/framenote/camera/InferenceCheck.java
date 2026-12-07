package kr.framenote.camera;

import java.util.Arrays;

final class InferenceCheck {
    enum Task {
        LOW_LIGHT("liteie_curves.tflite","rgb",LowLightTone.COUNT,new long[]{1,32,32,3}),
        POSE("pose.onnx","input",51,new long[]{1,192,192,3}),
        SCENE("scene.onnx","pixel_values",512,new long[]{1,3,224,224}),
        MASK("person_mask.onnx","pixel_values",256*256,new long[]{1,3,256,256});
        final String file,input;
        final int values;
        final long[] shape;
        Task(String file,String input,int values,long[] shape){this.file=file;this.input=input;this.values=values;this.shape=shape;}
    }
    static boolean valid(Task task,float[] values){
        if(values==null||values.length!=task.values)return false;
        for(float value:values)if(!Float.isFinite(value))return false;
        return true;
    }
    static boolean agrees(Task task,float[] reference,float[] result){
        if(!valid(task,reference)||!valid(task,result))return false;
        double error=0,signal=0,peak=0;
        for(int i=0;i<result.length;i++){
            double delta=Math.abs((double)reference[i]-result[i]);
            if(task==Task.POSE && delta>(i%3==2?.025:.008))return false;
            peak=Math.max(peak,delta);error+=delta*delta;signal+=(double)reference[i]*reference[i];
        }
        if(task==Task.SCENE)return signal>0 && error<=signal*.000025;
        return task==Task.POSE || peak<=.075 && error/result.length<=.000025;
    }
    static boolean suitable(Task task,float[] result){
        if(!valid(task,result))return false;
        if(task!=Task.POSE)return true;
        int seen=0;
        for(int i=2;i<result.length;i+=3)if(result[i]>=.35f)seen++;
        return seen>=4;
    }
    static boolean faster(long[] baseline,long[] candidate){
        Arrays.sort(baseline);Arrays.sort(candidate);
        int middle=baseline.length/2;
        return baseline[middle]>0 && candidate[middle]>0 && candidate[middle]<=baseline[middle]*.90;
    }
}
