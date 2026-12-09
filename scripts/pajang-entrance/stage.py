"""Verify the source-keyed film cache before publishing the generated assets."""
import hashlib
import json
from pathlib import Path
import shutil
import sys


def stage(source, destination):
    source, destination = Path(source), Path(destination)
    manifest = json.loads((source / 'render.json').read_text(encoding='utf-8'))
    expected_source = hashlib.sha256(Path(__file__).with_name('render.py').read_bytes()).hexdigest()
    if manifest.get('source_sha256') != expected_source:
        raise ValueError('Entrance film was built from a different source')
    if any(manifest.get(key) != value for key, value in
           {'duration': 8, 'fps': 24, 'width': 1080, 'height': 1080}.items()):
        raise ValueError('Unexpected entrance film dimensions or duration')
    names = ('entrance-ripple.mp4', 'entrance-ripple.webm', 'entrance-ripple-poster.webp')
    if set(manifest.get('files', {})) != set(names):
        raise ValueError('Incomplete entrance film cache')
    for name in names:
        path = source / name
        if path.is_symlink() or not path.is_file():
            raise ValueError('Missing entrance film asset')
        data = path.read_bytes()
        record = manifest['files'][name]
        limit = 500_000 if name.endswith('.webp') else 8_000_000
        if not 1000 < len(data) <= limit or len(data) != record.get('bytes'):
            raise ValueError('Unexpected entrance film asset size')
        if hashlib.sha256(data).hexdigest() != record.get('sha256'):
            raise ValueError('Entrance film cache checksum mismatch')
        if name.endswith('.mp4') and data[4:8] != b'ftyp':
            raise ValueError('Entrance film is not an MP4 container')
        if name.endswith('.webm') and data[:4] != b'\x1a\x45\xdf\xa3':
            raise ValueError('Entrance film is not a WebM container')
        if name.endswith('.webp') and (data[:4] != b'RIFF' or data[8:12] != b'WEBP'):
            raise ValueError('Entrance still is not a WebP image')
    destination.mkdir(parents=True, exist_ok=True)
    for name in names:
        shutil.copyfile(source / name, destination / name)
    print(json.dumps({'status': 'verified_and_staged', 'files': manifest['files']}))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: stage.py SOURCE_DIRECTORY DESTINATION_DIRECTORY')
    stage(sys.argv[1], sys.argv[2])
