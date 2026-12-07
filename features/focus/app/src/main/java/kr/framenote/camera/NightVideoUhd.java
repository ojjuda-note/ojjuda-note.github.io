package kr.framenote.camera;

import android.annotation.TargetApi;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.graphics.SurfaceTexture;
import android.media.*;
import android.os.Build;
import android.util.Range;
import android.util.Size;
import java.util.List;

final class NightVideoUhd {
    static final Size SIZE=new Size(3840,2160);
    static final Range<Integer> FPS=new Range<>(30,30);
    private NightVideoUhd(){}

    static int supportedBitrate(String id,CameraCharacteristics info,StreamConfigurationMap map,List<Size> movies,List<Size> textures){
        try{
            if(!movies.contains(SIZE)||!textures.contains(SIZE))return 0;
            Range<Integer>[] ranges=info.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if(ranges==null||!java.util.Arrays.asList(ranges).contains(FPS))return 0;
            long a=map.getOutputMinFrameDuration(MediaRecorder.class,SIZE);
            long b=map.getOutputMinFrameDuration(SurfaceTexture.class,SIZE);
            if(!nativeThirty(a,b))return 0;
            int bits=Build.VERSION.SDK_INT>=31?profile(id):-1;
            if(bits==0)return 0;
            if(bits<0){
                int camera=Integer.parseInt(id);
                if(!CamcorderProfile.hasProfile(camera,CamcorderProfile.QUALITY_2160P))return 0;
                CamcorderProfile p=CamcorderProfile.get(camera,CamcorderProfile.QUALITY_2160P);
                if(p==null||!valid(p.videoFrameWidth,p.videoFrameHeight,p.videoFrameRate,p.videoCodec,p.videoBitRate))return 0;
                bits=p.videoBitRate;
            }
            MediaFormat f=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,SIZE.getWidth(),SIZE.getHeight());
            f.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            f.setInteger(MediaFormat.KEY_FRAME_RATE,30);f.setInteger(MediaFormat.KEY_BIT_RATE,bits);
            MediaCodecList codecs=new MediaCodecList(MediaCodecList.REGULAR_CODECS);
            String encoder=codecs.findEncoderForFormat(f);
            if(encoder!=null)for(MediaCodecInfo codec:codecs.getCodecInfos()){
                if(encoder.equals(codec.getName())&&codec.isEncoder()&&codec.isHardwareAccelerated()
                        &&codec.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).getVideoCapabilities()
                            .areSizeAndRateSupported(SIZE.getWidth(),SIZE.getHeight(),30))return bits;
            }
            return 0;
        }catch(RuntimeException unavailable){return 0;}
    }
    static boolean nativeThirty(long recorder,long texture){
        // Unknown timing cannot justify replacing the established Full HD stream.
        return recorder>0&&texture>0&&recorder<=33_666_666L&&texture<=33_666_666L;
    }
    static boolean valid(int width,int height,int fps,int codec,int bits){
        return width==3840&&height==2160&&fps==30&&codec==MediaRecorder.VideoEncoder.H264&&bits>0;
    }
    @TargetApi(31)
    private static int profile(String id){
        EncoderProfiles profiles=CamcorderProfile.getAll(id,CamcorderProfile.QUALITY_2160P);
        if(profiles==null)return -1;
        for(EncoderProfiles.VideoProfile v:profiles.getVideoProfiles()){
            if(Build.VERSION.SDK_INT>=33&&(v.getBitDepth()!=8||v.getHdrFormat()!=EncoderProfiles.VideoProfile.HDR_NONE))continue;
            if(valid(v.getWidth(),v.getHeight(),v.getFrameRate(),v.getCodec(),v.getBitrate()))return v.getBitrate();
        }
        return 0;
    }
}
