package kr.framenote.camera;

import android.graphics.RectF;
import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.zip.CRC32;

/** Save the six decisions, not six full images. A reopened capture reuses its measured light and crops. */
final class EditPlanStore {
    private static final int VERSION=0x46504518, WITH_CHEEK=0x46504519, WITH_GRADE=0x4650451A;
    private static long crc(byte[] bytes){
        CRC32 check=new CRC32();check.update(bytes);return check.getValue();
    }
    static byte[] encode(PhotoEdit.Plan plan)throws IOException{
        ByteArrayOutputStream memory=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(memory)){
            out.writeInt(plan.color.grade!=null?WITH_GRADE:plan.color.cheek==null?VERSION:WITH_CHEEK);out.writeInt(plan.nativeWidth);out.writeInt(plan.nativeHeight);
            plan.color.write(out);
            if(plan.color.grade!=null){
                plan.color.grade.write(out);out.writeBoolean(plan.color.cheek!=null);
            }
            if(plan.color.cheek!=null)plan.color.cheek.write(out);
            for(PhotoEdit.Look look:plan.looks){
                out.writeUTF(look.id);out.writeUTF(look.title);out.writeInt(look.kind);
                RectF b=look.crop;out.writeFloat(b.left);out.writeFloat(b.top);out.writeFloat(b.right);out.writeFloat(b.bottom);
            }
        }
        return memory.toByteArray();
    }
    static String signature(PhotoEdit.Plan plan)throws IOException{return Long.toHexString(crc(encode(plan)));}
    private static long stamp(File file){return file.length()*31+file.lastModified();}
    static void save(EditDraft draft,EditSession session,PhotoEdit.Plan plan)throws IOException{
        byte[] data=encode(plan);
        File tmp=File.createTempFile("plan-",".part",draft.directory);
        try{
            try(DataOutputStream out=new DataOutputStream(new FileOutputStream(tmp))){
                out.writeLong(stamp(session.original.file));out.writeLong(stamp(session.camera.file));
                out.writeLong(crc(data));out.writeInt(data.length);out.write(data);
            }
            Files.move(tmp.toPath(),new File(draft.directory,"suggestions").toPath(),
                    StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{tmp.delete();}
    }
    static PhotoEdit.Plan load(EditDraft draft,EditSession session){
        File file=new File(draft.directory,"suggestions");if(!file.isFile())return null;
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(file)))){
            if(in.readLong()!=stamp(session.original.file)||in.readLong()!=stamp(session.camera.file))return null;
            long sum=in.readLong();int count=in.readInt();
            if(count<=0||count>16384)return null;
            byte[] data=new byte[count];in.readFully(data);
            if(sum!=crc(data)||in.read()!=-1)return null;
            try(DataInputStream record=new DataInputStream(new ByteArrayInputStream(data))){
                int version=record.readInt();
                if(version!=VERSION&&version!=WITH_CHEEK&&version!=WITH_GRADE)return null;
                int w=record.readInt(),h=record.readInt();
                if(w!=session.original.uprightW||h!=session.original.uprightH)return null;
                EditColor color=new EditColor(record);
                if(version==WITH_GRADE)color.grade=StyleFrames.Grade.read(record);
                if(version==WITH_CHEEK||version==WITH_GRADE&&record.readBoolean())color.cheek=CatalogLight.read(record);
                if(color.developed!=session.developed)return null;
                PhotoEdit.Plan plan=new PhotoEdit.Plan(new PhotoEdit.Subject(),color,w,h);
                HashSet<String> ids=new HashSet<>();
                for(int i=0;i<6;i++){
                    String id=record.readUTF(),title=record.readUTF();int kind=record.readInt();
                    RectF crop=new RectF(record.readFloat(),record.readFloat(),record.readFloat(),record.readFloat());
                    if(!ids.add(id)||kind<0||kind>PhotoEdit.CATALOG||(i==5)!=(kind==PhotoEdit.ORIGINAL)||
                            !(crop.width()>0&&crop.height()>0&&EditSession.FRAME.contains(crop)))return null;
                    plan.looks.add(new PhotoEdit.Look(id,title,crop,kind));
                }
                return record.read()==-1?plan:null;
            }
        }catch(IOException ignored){return null;}
    }
}
