package kr.framenote.camera;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.util.Log;
import java.io.*;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Only needed if the process dies after retaining the camera JPEG, before the development finishes. */
final class PendingPhotoRecipe {
    final MainActivity.Shot shot;
    final boolean naturalFace;
    final int faceStyle;
    private final int[][] learned;
    private int expectedBytes;
    private byte[] expectedHash;

    private static MessageDigest sha256(){
        try{return MessageDigest.getInstance("SHA-256");}
        catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}
    }

    void expectOriginal(byte[] jpeg){
        expectedHash=sha256().digest(jpeg);
        expectedBytes=jpeg.length;
    }

    boolean matchesOriginal(File file)throws IOException{
        if(expectedHash==null||file.length()!=expectedBytes)return false;
        MessageDigest hash=sha256();
        try(InputStream in=new FileInputStream(file)){
            byte[] block=new byte[32*1024];
            for(int n;(n=in.read(block))!=-1;)hash.update(block,0,n);
        }
        return MessageDigest.isEqual(expectedHash,hash.digest());
    }

    PendingPhotoRecipe(Context c,MainActivity.Shot shot){
        this.shot=shot;
        SharedPreferences prefs=CommunityLearning.preferences(c);
        naturalFace=prefs.getBoolean("naturalFace",true);
        faceStyle=prefs.getInt("faceFinishStyle",NaturalFaceFinish.AUTO);
        learned=new int[3][];
        if(shot.style==0&&!Food.mode(shot.id)){
            int[] tones={32,128,224};
            for(int i=0;i<tones.length;i++){
                int v=tones[i];
                learned[i]=ApprovedDetailModel.cached(prefs,shot.takenAt,new int[]{Color.rgb(v,v,v)});
            }
        }
    }
    int[] learned(int[] samples){
        int v=ApprovedDetailModel.light(samples);
        int[] values=learned[v<80?0:v>175?2:1];
        return values==null?null:values.clone();
    }

    void write(File file)throws IOException{
        try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(file)))){
            out.writeInt(6);
            out.writeInt(shot.style);out.writeInt(shot.id);out.writeBoolean(shot.selfieFace);
            out.writeBoolean(shot.blur);out.writeBoolean(shot.proportions);out.writeBoolean(shot.chooseEdits);
            out.writeBoolean(naturalFace);out.writeInt(faceStyle);
            out.writeUTF(shot.reference==null?"":shot.reference.encode());
            out.writeUTF(shot.filter==null?"":shot.filter.name());
            Guide.Light l=shot.light;
            out.writeBoolean(l!=null);
            if(l!=null){
                out.writeFloat(l.mean);out.writeFloat(l.face);out.writeFloat(l.faceBlown);
                out.writeBoolean(l.holiday);out.writeBoolean(l.outfit);out.writeInt(l.aiShadowLift);
                out.writeInt(l.foodTone);out.writeInt(l.landscapeGuide);
                out.writeUTF(l.venue==null?"":l.venue.name());
                out.writeUTF(l.subjectFrame==null?"":l.subjectFrame.style.name());
            }
            out.writeInt(shot.fills==null?0:shot.fills.length);
            if(shot.fills!=null)for(Portrait p:shot.fills){
                out.writeFloat(p.x);out.writeFloat(p.y);out.writeFloat(p.radius);out.writeFloat(p.aspect);out.writeBoolean(p.nightLights);
            }
            writeValues(out,shot.personalRetouch==null?null:shot.personalRetouch.values);
            for(int[] values:learned)writeValues(out,values);
            out.writeBoolean(l!=null&&l.fireworkSky);
            out.writeInt(expectedBytes);
            if(expectedBytes>0)out.write(expectedHash);
            if (shot.personalRetouch!=null) {
                out.writeFloat(shot.personalRetouch.light);
                out.writeFloat(shot.personalRetouch.warmth);
            }
            out.writeBoolean(l!=null&&l.keepReferenceHorizon(shot.reference));
            out.writeInt(shot.previewPeople);
        }
    }
    private static void writeValues(DataOutputStream out,int[] values)throws IOException{
        out.writeInt(values==null?0:values.length);
        if(values!=null)for(int value:values)out.writeInt(value);
    }
    private static int[] readValues(DataInputStream in)throws IOException{
        int n=in.readInt();if(n==0)return null;
        if(n<0||n>256)throw new IOException("Invalid retouch settings");
        int[] result=new int[DetailControl.ALL.length];
        for(int i=0;i<n;i++){int value=in.readInt();if(i<result.length)result[i]=value;}
        return result;
    }
    PendingPhotoRecipe(File file)throws IOException{
        shot=new MainActivity.Shot();learned=new int[3][];
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(file)))){
            int version=in.readInt();
            if(version<1||version>6)throw new IOException("Unknown photo recipe");
            shot.style=in.readInt();shot.id=in.readInt();shot.selfieFace=in.readBoolean();
            shot.blur=in.readBoolean();shot.proportions=in.readBoolean();shot.chooseEdits=in.readBoolean();
            naturalFace=in.readBoolean();faceStyle=in.readInt();
            String reference=in.readUTF(),filter=in.readUTF();
            if(!reference.isEmpty())shot.reference=ReferenceLook.parse(reference);
            if(!filter.isEmpty())shot.filter=SceneFilter.valueOf(filter);
            if(in.readBoolean()){
                Guide.Light l=shot.light=new Guide.Light();
                l.mean=in.readFloat();l.face=in.readFloat();l.faceBlown=in.readFloat();
                l.holiday=in.readBoolean();l.outfit=in.readBoolean();l.aiShadowLift=in.readInt();
                l.foodTone=in.readInt();l.landscapeGuide=in.readInt();
                String venue=in.readUTF(),subject=in.readUTF();
                if(!venue.isEmpty())l.venue=VenueScene.valueOf(venue);
                if(!subject.isEmpty())l.subjectFrame=new SubjectStyle.Frame(SubjectStyle.valueOf(subject));
            }
            int n=in.readInt();
            if(n<0||n>1024)throw new IOException("Invalid face count");
            if(n>0)shot.fills=new Portrait[n];
            for(int i=0;i<n;i++)shot.fills[i]=new Portrait(in.readFloat(),in.readFloat(),in.readFloat(),in.readFloat(),in.readBoolean());
            int[] personal=readValues(in);
            for(int i=0;i<learned.length;i++)learned[i]=readValues(in);
            if(version>=2 && in.readBoolean() && shot.light!=null)shot.light.fireworkSky=true;
            if(version>=3){
                expectedBytes=in.readInt();
                if(expectedBytes<0)throw new IOException("Invalid original length");
                if(expectedBytes>0){expectedHash=new byte[32];in.readFully(expectedHash);}
            }
            if (personal!=null) shot.personalRetouch=new PersonalRetouch(personal,
                    version>=4?in.readFloat():Float.NaN,version>=4?in.readFloat():Float.NaN);
            boolean preserveHorizon=version>=5?in.readBoolean():shot.reference!=null&&shot.reference.kind==ReferenceLook.HORIZON;
            if(shot.light!=null)shot.light.referenceHorizon=preserveHorizon;
            if(version>=6){
                shot.previewPeople=in.readInt();
                if(shot.previewPeople<0||shot.previewPeople>1024)throw new IOException("Invalid preview count");
            }
        }
    }

    void develop(Context c,File original,String id,long takenAt)throws Exception{
        Photo.CameraJpeg capture=new Photo.CameraJpeg(Files.readAllBytes(original.toPath()),0,false);
        capture.resumeDeferred(this,original,id,takenAt);
        EditDraft draft=shot.chooseEdits?EditDraft.create(c,id):null;
        Vision.Mask mask=null;
        Vision vision=null;
        try{
            if(shot.blur||shot.proportions)try{mask=new Vision.Mask(c);}
            catch(RuntimeException|LinkageError|OutOfMemoryError e){Log.w("OjjudaFocus","Portrait effect unavailable",e);}
            if(shot.proportions&&mask!=null)try{vision=new Vision(c);}
            catch(Exception|LinkageError|OutOfMemoryError e){Log.w("OjjudaFocus","Portrait analysis unavailable",e);}
            Photo.finishCapture(c,capture,shot.style,shot.light,shot.id,mask,shot.blur,shot.selfieFace,shot.fills,
                    vision,shot.reference,shot.filter,draft,shot.personalRetouch,shot.previewPeople);
        }finally{
            if(vision!=null)vision.close();
            if(mask!=null)mask.close();
        }
    }
}
