package kr.framenote.camera;

import java.util.LinkedHashSet;
import java.util.Set;
import org.junit.Test;
import static org.junit.Assert.*;

public class GalleryImportTest {
    private Set<String> photos(int count) {
        Set<String> result = new LinkedHashSet<>();
        for (int i=0; i<count; ++i) result.add("photo-" + i);
        return result;
    }

    @Test public void atCapacityExistingPhotosCanStillBeSelected() {
        GalleryImport batch = new GalleryImport(photos(300), photos(1));
        assertEquals(photos(1), batch.accepted);
        assertNull(batch.message);
    }

    @Test public void fullImportReportsSkippedPhotosWithoutReplacingOthers() {
        Set<String> saved = photos(299), request = new LinkedHashSet<>();
        request.add("a"); request.add("b"); request.add("photo-2");
        GalleryImport batch = new GalleryImport(saved, request);
        assertArrayEquals(new String[]{"a", "photo-2"}, batch.accepted.toArray());
        assertTrue(batch.message.contains("300"));
        assertEquals(299, saved.size());
    }

    @Test public void documentPickerReportsOverflowInSelectionOrder() {
        GalleryImport batch = new GalleryImport(photos(0), photos(25));
        assertArrayEquals(photos(25).toArray(), batch.accepted.toArray());
        assertArrayEquals(photos(24).toArray(), batch.selection.toArray());
        assertTrue(batch.message.contains("24"));
    }

    @Test public void emptyResultIsRecoverable() {
        GalleryImport batch = new GalleryImport(photos(1), photos(0));
        assertTrue(batch.accepted.isEmpty());
        assertNotNull(batch.message);
    }
}
