package kr.framenote.camera;
import org.junit.Test;
import static org.junit.Assert.*;
public class AiQualityRulesTest {
    @Test public void backgroundReplacementRequiresASecondPhoto(){
        assertTrue(AiQualityRules.needsReference("background"));
        assertFalse(AiQualityRules.needsReference("cutout"));
    }
    @Test public void rejectTinyCorruptOrOversizedImages(){
        assertFalse(AiQualityRules.output(AiQualityRules.MAX_OUTPUT_BYTES+1L,1024,1024));
        assertFalse(AiQualityRules.output(1500,640,480));
        assertTrue(AiQualityRules.output(100000,1024,1536));
        assertFalse(AiQualityRules.safeImageHeader(new byte[]{0,0,0}));
        assertTrue(AiQualityRules.safeImageHeader(new byte[]{(byte)255,(byte)216,0,0,0,0,0,0,0,0,0,0}));
        assertFalse(AiQualityRules.preservesOrientation(4000,3000,1024,1536));
    }
    @org.junit.Test public void requireReasonablyPreservedAspect(){
        org.junit.Assert.assertTrue(AiQualityRules.preservesAspect(1536,1024,2048,1365));
        org.junit.Assert.assertFalse(AiQualityRules.preservesAspect(1536,1024,1024,1536));
        org.junit.Assert.assertFalse(AiQualityRules.preservesAspect(1536,1024,1024,1024));
    }
    @org.junit.Test public void rejectUnsupportedOutputMime(){
        byte[] webp={ 'R','I','F','F',1,0,0,0,'W','E','B','P',0 };
        org.junit.Assert.assertFalse(AiQualityRules.safeImageHeader(webp));
    }
}
