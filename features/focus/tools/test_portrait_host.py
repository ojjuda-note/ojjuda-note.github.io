"""Run Focus's portrait geometry and tone tests without the Android build toolchain.

python3 tools/test_portrait_host.py [--offline]   (JDK 21, curl, Python 3.9+)
First run caches ~500 MiB of pinned JUnit / Robolectric dependencies. No photos,
models or project files are transferred. Re-run the normal Android tests as well:
this is an isolated source subset without app resources, camera or inference.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

TOOLS = Path(__file__).resolve().parent
APP = TOOLS.parent / 'app/src'
PACKAGE = 'kr.framenote.camera'
JAVA = Path(*PACKAGE.split('.'))
MAIN = APP / 'main/java' / JAVA
TESTS = ('GalleryFaceDetectionTest', 'PairPortraitTest', 'ProportionsTest', 'DetailMeshSamplerTest',
         'PortraitFinishGuardTest', 'PortraitToneTest', 'PortraitComplexionTest', 'PortraitCoordinatesTest')
SOURCES = ('PairPortrait', 'Proportions', 'PoseCompletion', 'DetailMeshSampler',
           'PreviewPyramid', 'PortraitTone', 'PortraitFinishGuard', 'AutoToneCurve',
           'AiEditOperation', 'AiQualityRules', 'JpegSource', 'ReviewGeometry',
           'PortraitBackground', 'PortraitComplexion', 'NativePhoto', 'ReviewEdits')


def checksum(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def dependencies(cache, work, offline):
    cache.mkdir(parents=True, exist_ok=True)

    def fetch(entry):
        expected, coordinate = entry.split()
        group, name, version, ext = coordinate.split(':')
        filename = f'{name}-{version}.{ext}'
        target = cache / filename
        if not target.is_file() or checksum(target) != expected:
            if offline:
                raise RuntimeError(f'Missing or corrupt dependency: {filename}')
            repo = ('https://dl.google.com/dl/android/maven2' if group.startswith('androidx.')
                    else 'https://repo.maven.apache.org/maven2')
            url = f"{repo}/{group.replace('.', '/')}/{name}/{version}/{filename}"
            with TemporaryDirectory(dir=cache) as temp:
                part = Path(temp) / filename
                subprocess.run(['curl', '-q', '-fsSL', '--proto', '=https', '--retry', '2',
                                '--max-time', '180', '-o', str(part), url], check=True)
                if checksum(part) != expected:
                    raise RuntimeError(f'Checksum mismatch: {filename}')
                part.replace(target)
        if ext == 'aar':
            jar = work / target.with_suffix('.jar').name
            with ZipFile(target) as archive:
                jar.write_bytes(archive.read('classes.jar'))
            return jar
        # Keep SDK 30 available to the sandbox but use SDK 35 for compilation.
        if name == 'android-all-instrumented' and version.startswith('11-'):
            return None
        return target

    entries = (TOOLS / 'portrait-test.sha256').read_text().splitlines()
    with ThreadPoolExecutor(max_workers=6) as pool:
        return [jar for jar in pool.map(fetch, entries) if jar]


def isolate(work):
    # Include the production declarations needed from Android-heavy classes.
    # Fail if the boundaries change. Never edit or filter the test methods.
    def section(name, start, end):
        source = (MAIN / f'{name}.java').read_text(encoding='utf-8')
        begin = source.index(start)
        return source[begin:source.index(end, begin)]

    def include(name, start, end, suffix=''):
        body = section(name, start, end)
        (work / f'{name}.java').write_text(
            f'package {PACKAGE}; import android.graphics.*; import java.util.List; import java.util.ArrayList; import java.io.*; import android.content.Context; import android.net.Uri; import android.media.ExifInterface; import java.util.Locale; import java.util.concurrent.CancellationException; final class {name} {{\n'
            f'{body}{suffix}\n}}\n', encoding='utf-8')

    include('Guide', 'static float clamp', 'static final class Light')
    # Keep the actual still-photo decision and coordinate transform. The
    # Robolectric shadow supplies region detections, never a model or a photo.
    scan = section('GroupSelfie', 'private static final int W=', 'static final class Frame')
    scan += section('GroupSelfie', 'List<Face> detect(Bitmap', 'private List<Face> detectRegion')
    scan += section('GroupSelfie', 'static float overlap(', 'public void close()')
    (work / 'GroupSelfie.java').write_text(
        f'package {PACKAGE}; import android.graphics.*; import java.util.*; '
        'import android.content.res.AssetManager; final class GroupSelfie {\n'
        'GroupSelfie(AssetManager a,List<?> buffers) {}\n'
        'static class OrtException extends Exception {}\n'
        'private List<Face> detectRegion(Bitmap f,Rect r,float min){throw new AssertionError();}\n'
        + scan + '}\n', encoding='utf-8')
    include('StudioAuto', 'static boolean applyTone(', 'static Bitmap clean(')
    include('StudioEffects', 'static void check()', 'static int luma(',
            section('StudioEffects', 'static final int OUTPUT_EDGE=', 'static byte[] render(')
            + section('StudioEffects', 'static byte[] jpeg(', 'static Bitmap apply('))

    include('Vision', 'static RectF restoreFace', 'private static Bitmap quarterTurn')
    include('Portrait', 'final float x, y, radius, aspect;', 'static float eyeSpan',
            section('Portrait', 'static int luminance', '// Sample cheeks')
            + section('Portrait', 'static Portrait[] stillFills', 'static float[] gainByLuma')
            + section('Portrait', 'static float[] gainByLuma', '\n}'))
    include('ShadowChroma', 'private static final float MAX_STRENGTH', 'static float measure(',
            section('ShadowChroma', 'private static boolean matchesLine', '\n}'))
    # Run the production JPEG encoder and geometry. Never silently simulate optional ML edits.
    # Run the real capture transform and both face passes on supplied landmarks.
    # Keep the optional ML refinement unavailable, as on a device without details.
    finish = 'NaturalFaceFinish'
    (work / 'NaturalFaceFinish.java').write_text(
        f'package {PACKAGE}; import android.graphics.*; import android.os.Looper; import java.util.*; '
        'final class NaturalFaceFinish {\n'
        'static class FaceDetector implements AutoCloseable {public void close(){}} static final Object DETAILS=null;\n'
        'static class FaceDetection {static FaceDetector getClient(Object o){return null;}}\n'
        'static List<Features> readFeatures(FaceDetector d,Bitmap b){throw new AssertionError();}\n'
        + section(finish, 'static final int AUTO=', 'private static final FaceDetectorOptions')
        + section(finish, 'static final class Features', 'private static PointF[] landmark')
        + section(finish, 'static final class Plan', 'static Plan detect(')
        + section(finish, 'interface LiftedScan', 'private static List<Features> readFeatures(')
        + section(finish, 'private static int luma(', '\n}') + '\n}\n', encoding='utf-8')
    (work / 'FaceDependencies.java').write_text(
        f'package {PACKAGE}; import android.graphics.Bitmap;\n'
        'class FaceDetailExtras { static class Swatch { Swatch(int c){throw new AssertionError();} } '
        'static int skinColor(int c,Swatch s,float t,float w,float k){throw new AssertionError();} }\n'
        'class ApprovedDetailModel { DetailedRetouch.Target target; int[] values; }\n'
        'class DetailedRetouch { static class Target {} static Bitmap renderEncoded('
        'Bitmap b,Target t,int[] v,int d,boolean r){throw new AssertionError();} }\n', encoding='utf-8')
    # Exercise byte-preserving private drafts on the host. No MediaStore or tag copying.
    (work / 'EditDraft.java').write_text(
        section('EditDraft', 'package ', '    // A large manual-filter')
        + section('EditDraft', '    void discard()', '    static List<EditDraft> list') + '}\n'
        'class PhotoEdit { static void copyCaptureTags(File a,File b,boolean c)throws IOException'
        '{throw new AssertionError();} }\n', encoding='utf-8')
    include('Photo', 'static Bitmap reviewBitmap', 'private static Bitmap thumbnail',
            section('Photo', 'static class Saved', '        private String captureId;')
            + section('Photo', '        CameraJpeg(byte[] bytes', '        Uri publishOriginal(') + '}\n'
            + section('Photo', 'private static Bitmap thumbnail', 'private static Saved render')
            + section('Photo', 'static Saved saveOriginal', '    // Compare the complete')
            + section('Photo', 'static void drawUpright', 'static Uri publish(')
            + section('Photo', 'private static float[] matrix(', 'private static SubjectStyle.Frame composition')
            + section('Photo', 'static int rotationDegrees', 'private static InputStream openPhoto')
            + section('Photo', 'static final int REVIEW_EDGE', ';') + ';'
            # Allow cache replay, never publish from a host test.
            'static android.net.Uri publish(android.content.Context c, Bitmap b, byte[] j, String s)'
            '{throw new AssertionError();}')
    include('CaptureFinish', 'static void applyFaces(', '\n}')
    include('AiPhotoFiles', 'static Bitmap decodeUpright', 'static Uri publish')
    include('SubjectStyle', 'static final class Frame', 'void composePhoto',
            'static final SubjectStyle SEA=new SubjectStyle(); float focusY;')
    return [*work.glob('*.java'), *(MAIN / f'{name}.java' for name in SOURCES),
            *(APP / 'test/java' / JAVA / f'{name}.java' for name in TESTS)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='require cached dependencies')
    parser.add_argument('--cache', type=Path, default=Path.home() / '.cache/ojjuda-focus/portrait')
    parser.add_argument('--bounded', type=int, choices=(1, 2), nargs='?', const=1, metavar='JOBS',
                        help='split the suite into four JVMs, running 1 (default) or 2 at once, 512 MiB heap each')
    args = parser.parse_args()
    cache = args.cache.resolve()
    with TemporaryDirectory() as temp:
        work = Path(temp)
        files = isolate(work)
        if args.bounded:
            files.append(TOOLS / 'PortraitShard.java')
        jars = dependencies(cache, work, args.offline)
        cp = os.pathsep.join(map(str, [work, *jars]))
        subprocess.run(['java', '-m', 'jdk.compiler/com.sun.tools.javac.Main',
                        '-proc:none', '-encoding', 'UTF-8', '-cp', cp, '-d', work, *files],
                       cwd=work, check=True)
        common = ['-Drobolectric.offline=true', f'-Drobolectric.dependency.dir={cache}', '-cp', cp]
        classes = [f'{PACKAGE}.{name}' for name in TESTS]

        def run_tests(heap, command):
            # Robolectric can leave a full native runtime behind after JVM exit.
            # Scope each extraction to its own invocation, including on failure.
            with TemporaryDirectory(dir=work) as scratch:
                subprocess.run(['java', *heap, f'-Djava.io.tmpdir={scratch}', *common,
                                *command, *classes], cwd=work, check=True)

        if args.bounded:
            shards = 4

            def run_shard(index):
                run_tests(['-Xmx512m', '-XX:+UseSerialGC'], ['PortraitShard', str(index), str(shards)])

            with ThreadPoolExecutor(max_workers=args.bounded) as pool:
                list(pool.map(run_shard, range(shards)))
        else:
            run_tests(['-Xmx1536m'], ['org.junit.runner.JUnitCore'])


if __name__ == '__main__':
    main()
