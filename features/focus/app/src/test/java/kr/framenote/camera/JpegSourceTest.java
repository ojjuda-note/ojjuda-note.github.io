package kr.framenote.camera;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.Test;
import static org.junit.Assert.*;

public class JpegSourceTest {
    private static byte[] segment(int type,String prefix,byte[] tiff) throws IOException{
        ByteArrayOutputStream segment=new ByteArrayOutputStream();
        int length=2+prefix.length()+tiff.length;
        segment.write(new byte[]{(byte)255,(byte)type,(byte)(length>>8),(byte)length});
        segment.write(prefix.getBytes(StandardCharsets.ISO_8859_1));segment.write(tiff);return segment.toByteArray();
    }
    private static ByteBuffer root(byte[] jpeg,String prefix,ByteOrder order){
        int i=new String(jpeg,StandardCharsets.ISO_8859_1).indexOf(prefix)+prefix.length();
        return ByteBuffer.wrap(jpeg,i,jpeg.length-i).slice().order(order);
    }

    @Test public void insertionPreservesOtherExifFieldsAndMpfIndicesInEitherSegmentOrder()throws Exception{
        for(boolean mpfFirst:new boolean[]{false,true}){
            ByteBuffer little=ByteBuffer.allocate(58).order(ByteOrder.LITTLE_ENDIAN);
            little.putShort((short)0x4949).putShort((short)42).putInt(8).putShort((short)1);
            // MP Entry: two 16-byte records.
            little.putShort((short)0xb002).putShort((short)7).putInt(32).putInt(26).putInt(0);
            byte[] mpf=segment(226,"MPF\0",little.array());
            ByteBuffer big=ByteBuffer.allocate(26);
            big.putShort((short)0x4d4d).putShort((short)42).putInt(8).putShort((short)1);
            big.putShort((short)271).putShort((short)2).putInt(4).putInt(0x43616d00).putInt(0);
            byte[] exif=segment(225,"Exif\0\0",big.array());
            ByteArrayOutputStream file=new ByteArrayOutputStream();
            file.write(new byte[]{(byte)255,(byte)216});
            file.write(mpfFirst?mpf:exif);file.write(mpfFirst?exif:mpf);
            file.write(new byte[]{(byte)255,(byte)218,0,2,12,34,56,(byte)255,(byte)217});
            int primary=file.size();byte[] gainmap={(byte)255,(byte)216,99,(byte)255,(byte)217};
            file.write(gainmap);byte[] input=file.toByteArray();
            ByteBuffer entries=root(input,"MPF\0",ByteOrder.LITTLE_ENDIAN);
            entries.putInt(30,primary);entries.putInt(46,gainmap.length);
            int mpfBase=2+(mpfFirst?0:exif.length)+8;
            entries.putInt(50,primary-mpfBase);
            JpegSource source=new JpegSource(input);assertTrue(source.auxiliaryImage);
            byte[] saved=source.oriented(6);assertNotNull(saved);
            int extra=saved.length-input.length;
            ByteBuffer updated=root(saved,"MPF\0",ByteOrder.LITTLE_ENDIAN);
            assertEquals(primary+extra,updated.getInt(30));
            int newMpfBase=mpfBase+(mpfFirst?0:extra);
            int second=newMpfBase+updated.getInt(50);
            assertArrayEquals(gainmap,Arrays.copyOfRange(saved,second,saved.length));
            ByteBuffer metadata=root(saved,"Exif\0\0",ByteOrder.BIG_ENDIAN);
            int newRoot=metadata.getInt(4);
            assertEquals(2,metadata.getShort(newRoot));
            assertEquals(0x43616d00,metadata.getInt(newRoot+10));
            assertEquals(274,metadata.getShort(newRoot+14));
            assertEquals(6,metadata.getShort(newRoot+22));
        }
    }

    @Test public void replacingPrimaryKeepsGainMapBytesAndCorrectsItsIndex()throws Exception{
        ByteArrayOutputStream f=new ByteArrayOutputStream();
        f.write(new byte[]{(byte)255,(byte)216});
        f.write(segment(225,"http://ns.adobe.com/xap/1.0/"," hdr-gain-map/1.0 ".getBytes(StandardCharsets.US_ASCII)));
        ByteBuffer tiff=ByteBuffer.allocate(58).order(ByteOrder.LITTLE_ENDIAN);
        tiff.putShort((short)0x4949).putShort((short)42).putInt(8).putShort((short)1);
        tiff.putShort((short)0xb002).putShort((short)7).putInt(32).putInt(26).putInt(0);
        int base=f.size()+8;f.write(segment(226,"MPF\0",tiff.array()));
        // The coded payload includes byte stuffing and a restart marker.
        f.write(new byte[]{(byte)255,(byte)218,0,2,3,(byte)255,0,7,(byte)255,(byte)209,6,(byte)255,(byte)217});
        int size=f.size();byte[] aux={(byte)255,(byte)216,48,(byte)255,(byte)217};
        f.write(aux);f.write("device trailer".getBytes(StandardCharsets.US_ASCII));
        byte[] original=f.toByteArray();
        ByteBuffer index=root(original,"MPF\0",ByteOrder.LITTLE_ENDIAN);
        index.putInt(30,size);index.putInt(46,aux.length);index.putInt(50,size-base);
        byte[] replacement={(byte)255,(byte)216,(byte)255,(byte)218,0,2,9,8,(byte)255,(byte)217};
        byte[] result=new JpegSource(original).withPrimary(replacement);
        assertNotNull(result);
        ByteBuffer updated=root(result,"MPF\0",ByteOrder.LITTLE_ENDIAN);
        int end=updated.getInt(30);assertEquals(end,base+updated.getInt(50));
        assertArrayEquals(Arrays.copyOfRange(original,size,original.length),Arrays.copyOfRange(result,end,result.length));
        assertEquals((byte)8,result[end-3]);
        index.putInt(50,size-base-5);
        assertNull(new JpegSource(original).withPrimary(replacement));
    }
}
