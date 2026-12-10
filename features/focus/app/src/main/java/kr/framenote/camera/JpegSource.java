package kr.framenote.camera;

import java.nio.charset.StandardCharsets;

/** Inspects only JPEG header segments. Compressed image data and auxiliary images stay intact. */
final class JpegSource {
    private final byte[] data;
    private int exif = -1, exifEnd, mpf = -1, mpfEnd;
    boolean auxiliaryImage;
    private boolean gainMap, incompatibleBase;

    JpegSource(byte[] data) {
        this.data = data;
        if (data.length < 4 || u8(0) != 255 || u8(1) != 216) return;
        int p = 2;
        while (p + 4 <= data.length && u8(p) == 255) {
            while (p + 1 < data.length && u8(p + 1) == 255) p++;
            if (p + 4 > data.length) return;
            int type = u8(p + 1);
            if (type == 218 || type == 217) return;
            int length = u8(p+2)*256 + u8(p+3), start=p+4;
            if (length < 2 || length > data.length - p - 2) return;
            int end=p+2+length;
            if (type==225 && begins(start,end,"Exif\0\0") && exif<0) {
                exif=start+6; exifEnd=end;
            } else if (type==226 && begins(start,end,"MPF\0")) {
                mpf=start+4; mpfEnd=end; auxiliaryImage=true;
            } else if (type==226 && begins(start,end,"urn:iso:std:iso:ts:21496:-1")) {
                auxiliaryImage=gainMap=true;
            } else if(type==238 && begins(start,end,"Adobe")){
                // Android's RGB JPEG encoder writes YCbCr. A retained Adobe marker must agree.
                incompatibleBase=end-start<12||u8(start+11)!=1;
            } else if (type==225 && begins(start,end,"http://ns.adobe.com/xap/1.0/")) {
                String xmp=new String(data,start,end-start,StandardCharsets.ISO_8859_1);
                gainMap |= xmp.contains("hdr-gain-map/1.0") || xmp.contains("GainMap");
                auxiliaryImage |= gainMap;
            }
            p=end;
        }
    }

    private int u8(int at) { return data[at]&255; }
    private boolean begins(int at,int end,String text) {
        if (text.length()>end-at) return false;
        for (int i=0;i<text.length();i++) if(u8(at+i)!=text.charAt(i))return false;
        return true;
    }

    private static int read(byte[] b,int at,int size,boolean le) {
        int n=0;
        for(int i=0;i<size;i++) n=(n<<8)|(b[at+(le?size-1-i:i)]&255);
        return n;
    }
    private static void put(byte[] b,int at,int size,boolean le,int n) {
        for(int i=0;i<size;i++){ b[at+(le?i:size-1-i)]=(byte)n; n>>>=8; }
    }
    private int directory(int base,int end) {
        if(base<0 || end-base<8)return -1;
        boolean le=u8(base)=='I';
        if((!le && u8(base)!='M') || u8(base+1)!=u8(base) || read(data,base+2,2,le)!=42)return -1;
        int offset=read(data,base+4,4,le);
        if(offset<8 || offset>end-base-2)return -1;
        int first=base+offset;
        return read(data,first,2,le) <= (end-first-6)/12 && end-first>=6 ? first : -1;
    }

    // A phone JPEG almost always has an inline orientation: only its two original bytes change.
    byte[] oriented(int value) {
        int dir=directory(exif,exifEnd);
        if(exif>=0 && dir<0)return null;
        boolean le=exif>=0 && u8(exif)=='I';
        int count=dir<0?0:read(data,dir,2,le), insertAt=count;
        for(int i=0;i<count;i++) {
            int entry=dir+2+i*12, tag=read(data,entry,2,le);
            if(tag==274){
                byte[] result=data.clone();
                if(read(data,entry+2,2,le)!=3||read(data,entry+4,4,le)!=1){
                    put(result,entry+2,2,le,3); put(result,entry+4,4,le,1);
                    put(result,entry+10,2,le,0);
                }
                put(result,entry+8,2,le,value);
                return result;
            }
            if(tag>274 && insertAt==count)insertAt=i;
        }
        // No orientation tag. Append a new root directory to the existing TIFF, so maker-note
        // and thumbnail offsets keep pointing to their original bytes.
        int insert=exif>=0?exifEnd:2;
        int padding=exif>=0?(exifEnd-exif)&1:0;
        int added=exif>=0?padding+2+(count+1)*12+4:36;
        if(exif>=0 && exifEnd-exif+8+added>65535)return null;
        if(added>Integer.MAX_VALUE-data.length)return null;
        byte[] result=new byte[data.length+added];
        System.arraycopy(data,0,result,0,insert);
        System.arraycopy(data,insert,result,insert+added,data.length-insert);
        int first;
        if(exif>=0){
            first=insert+padding;
            put(result,exif-8,2,false,exifEnd-exif+8+added);
            put(result,exif+4,4,le,first-exif);
            System.arraycopy(data,dir+2,result,first+2,insertAt*12);
            System.arraycopy(data,dir+2+insertAt*12,result,first+2+(insertAt+1)*12,(count-insertAt)*12+4);
        } else {
            result[2]=(byte)255; result[3]=(byte)225; put(result,4,2,false,34);
            System.arraycopy("Exif\0\0MM\0*".getBytes(StandardCharsets.ISO_8859_1),0,result,6,10);
            put(result,16,4,false,8); first=20;
        }
        put(result,first,2,le,count+1);
        int entry=first+2+insertAt*12;
        put(result,entry,2,le,274); put(result,entry+2,2,le,3); put(result,entry+4,4,le,1); put(result,entry+8,2,le,value);
        return updateMpf(result,insert,added)?result:null;
    }

    // Retain the original color profile, EXIF, XMP and all auxiliary bytes. Only the coded
    // pixels of the primary JPEG may change; its dimensions and stored orientation stay fixed.
    byte[] withPrimary(byte[] encoded) {
        int oldStart=codingStart(data),newStart=codingStart(encoded);
        if(incompatibleBase||oldStart<0||newStart<0)return null;
        int oldEnd=primaryEnd(data,oldStart),newEnd=primaryEnd(encoded,newStart);
        if(oldEnd<0||newEnd!=encoded.length)return null;
        if(auxiliaryImage&&!gainMap)return null;
        if(oldEnd<data.length && !validGainMap(oldEnd))return null;
        if(auxiliaryImage&&oldEnd==data.length)return null;
        long length=(long)oldStart+newEnd-newStart;
        if(length+data.length-oldEnd>Integer.MAX_VALUE)return null;
        int primary=(int)length,diff=primary-oldEnd;
        byte[] result=new byte[data.length+diff];
        System.arraycopy(data,0,result,0,oldStart);
        System.arraycopy(encoded,newStart,result,oldStart,newEnd-newStart);
        System.arraycopy(data,oldEnd,result,primary,data.length-oldEnd);
        return updateMpf(result,oldEnd,diff)?result:null;
    }

    private boolean validGainMap(int primaryEnd){
        if(!gainMap || mpf<0)return false;
        int dir=directory(mpf,mpfEnd);
        if(dir<0)return false;
        boolean le=u8(mpf)=='I';
        for(int i=0,count=read(data,dir,2,le);i<count;i++){
            int t=dir+2+i*12;
            if(read(data,t,2,le)!=0xb002 || read(data,t+4,4,le)!=32)continue;
            int offset=read(data,t+8,4,le);
            if(offset<8||offset>mpfEnd-mpf-32)return false;
            int at=mpf+offset;
            int relative=read(data,at+24,4,le),size=read(data,at+20,4,le);
            if(read(data,at+4,4,le)!=primaryEnd||relative<primaryEnd-mpf||relative>data.length-mpf-4)return false;
            int start=mpf+relative;
            return size>=4&&size<=data.length-start&&u8(start)==255&&u8(start+1)==216
                    &&u8(start+size-2)==255&&u8(start+size-1)==217;
        }
        return false;
    }

    private static int codingStart(byte[] jpeg){
        if(jpeg.length<4||(jpeg[0]&255)!=255||(jpeg[1]&255)!=216)return -1;
        for(int p=2;p+3<jpeg.length;){
            if((jpeg[p]&255)!=255)return -1;
            while(p+1<jpeg.length&&(jpeg[p+1]&255)==255)p++;
            if(p+3>=jpeg.length)return -1;
            int m=jpeg[p+1]&255;
            if(m!=254&&(m<224||m>239))return p;
            int len=read(jpeg,p+2,2,false);if(len<2||len>jpeg.length-p-2)return -1;
            p+=2+len;
        }
        return -1;
    }

    // Walk the JPEG structure, respecting entropy byte stuffing and restart markers.
    // A metadata segment interleaved with image tables would be lost in a transplant.
    private static int primaryEnd(byte[] jpeg,int p){
        boolean entropy=false;
        while(p+1<jpeg.length){
            if((jpeg[p++]&255)!=255){if(entropy)continue;return -1;}
            int m; do{if(p>=jpeg.length)return -1;m=jpeg[p++]&255;}while(m==255);
            if(entropy&&(m==0||m>=208&&m<=215))continue;
            if(m==217)return p;
            if(m==216||m==254||m>=224&&m<=239||p+2>jpeg.length)return -1;
            int length=read(jpeg,p,2,false);
            if(length<2||length>jpeg.length-p)return -1;
            p+=length;entropy=m==218;
        }
        return -1;
    }

    // MP image offsets are relative to the MPF TIFF header; the primary size includes new EXIF.
    private boolean updateMpf(byte[] result,int insert,int added) {
        if(mpf<0)return true;
        int dir=directory(mpf,mpfEnd);
        if(dir<0)return false;
        boolean le=u8(mpf)=='I';
        for(int i=0,count=read(data,dir,2,le);i<count;i++){
            int t=dir+2+i*12;
            if(read(data,t,2,le)!=0xb002)continue;
            int bytes=read(data,t+4,4,le),offset=read(data,t+8,4,le);
            if(bytes<16 || bytes%16!=0 || offset<8 || offset>mpfEnd-mpf-bytes)return false;
            int entries=mpf+offset+(mpf>=insert?added:0);
            put(result,entries+4,4,le,read(result,entries+4,4,le)+added);
            if(mpf<insert)for(int j=16;j<bytes;j+=16){
                int rel=read(result,entries+j+8,4,le);
                if(rel>=insert-mpf)put(result,entries+j+8,4,le,rel+added);
            }
            return true;
        }
        return false;
    }
}
