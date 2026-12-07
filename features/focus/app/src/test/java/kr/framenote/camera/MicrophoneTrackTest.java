package kr.framenote.camera;

import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import static org.junit.Assert.*;

public class MicrophoneTrackTest {
    @Test public void durationChecksCountRealPcmAndAllowSmallClockDifferences(){
        assertFalse(MicrophoneInput.lostSamples(44_100L,44_100L,44_100));
        assertFalse(MicrophoneInput.lostSamples(240_000L,237_600L,48_000));
        assertTrue(MicrophoneInput.lostSamples(240_000L,9600L,48_000));
    }
    @Test public void nativeAndSilentMoviesNeedNoSecondMux() throws Exception {
        File directory=Files.createTempDirectory("native-movie").toFile();
        File video=new File(directory,"FocusV_12.part");
        byte[] bytes=new byte[]{1,2,3};
        Files.write(video.toPath(),bytes);
        assertTrue(MovieAudioFiles.combine(video));
        assertArrayEquals(bytes,Files.readAllBytes(video.toPath()));
        assertTrue(video.delete());assertTrue(directory.delete());
    }
    @Test public void audioStatusFollowsTheMovieThroughItsFinalRename() throws Exception {
        File dir=Files.createTempDirectory("movie-audio-status").toFile();
        File part=new File(dir,"FocusA_13.part"),finalized=new File(dir,"FocusA_13.mp4");
        assertTrue(part.createNewFile());
        MovieAudioFiles.storeOffset(part,52_000L);MovieAudioFiles.markGap(part);
        assertTrue(MovieAudioFiles.workingAudio(part).createNewFile());
        assertTrue(part.renameTo(finalized));
        assertTrue(MovieAudioFiles.hasGap(finalized));
        MovieAudioFiles.cleanup(finalized);
        assertFalse(MovieAudioFiles.hasGap(part));
        assertTrue(finalized.exists());assertEquals(1,dir.list().length);
        assertTrue(finalized.delete());assertTrue(dir.delete());
    }
}
