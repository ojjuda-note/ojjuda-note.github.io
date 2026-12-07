package kr.framenote.camera;

/** Conservative, testable transport/image checks. Semantic quality requires a human review. */
final class AiQualityRules {
    static final int MAX_OUTPUT_BYTES=25*1024*1024;
    static final int MIN_LONG_EDGE=900;
    static final int MAX_LONG_EDGE=8192;
    private AiQualityRules(){}
    static boolean output(long length,int width,int height){
        return length>=1024&&length<=MAX_OUTPUT_BYTES&&width>0&&height>0
                &&Math.max(width,height)>=MIN_LONG_EDGE&&Math.max(width,height)<=MAX_LONG_EDGE;
    }
    static boolean preservesOrientation(int inWidth,int inHeight,int outWidth,int outHeight){
        return inWidth>0&&inHeight>0&&outWidth>0&&outHeight>0&&
                (inWidth>=inHeight)==(outWidth>=outHeight);
    }
    static boolean preservesAspect(int inputW,int inputH,int outputW,int outputH){
        if(!preservesOrientation(inputW,inputH,outputW,outputH))return false;
        double a=inputW/(double)inputH, b=outputW/(double)outputH;
        return a/b>=0.82 && a/b<=1.18;
    }
    static boolean needsReference(String operation){
        AiEditOperation o=AiEditOperation.of(operation);
        return o!=null&&o.secondImage;
    }
    static boolean safeImageHeader(byte[] data){
        if(data==null||data.length<12)return false;
        boolean png=(data[0]&255)==0x89&&data[1]=='P'&&data[2]=='N'&&data[3]=='G';
        boolean jpg=(data[0]&255)==0xff&&(data[1]&255)==0xd8;
        // Publication supports only PNG/JPEG; do not mislabel a WebP file as PNG.
        return png||jpg;
    }
}
