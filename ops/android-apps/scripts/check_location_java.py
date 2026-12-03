#!/usr/bin/env python3
"""Compile the Agit location sources against an existing Android API jar; no downloads/signing."""
import argparse
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]


def main():
    sdk = os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT')
    default_jar = str(Path(sdk) / 'platforms/android-36/android.jar') if sdk else None
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--android-jar', default=default_jar, help='Existing Android API 36 android.jar')
    options = parser.parse_args()
    if not options.android_jar or not Path(options.android_jar).is_file():
        parser.error('Provide an existing Android API 36 jar; no SDK license is accepted by this script.')
    java_home = os.environ.get('JAVA_HOME')
    javac = str(Path(java_home) / 'bin/javac') if java_home else shutil.which('javac')
    if not javac:
        parser.error('A JDK is required.')
    sources = sorted((PROJECT / 'app/src/agit/java/kr/ojjuda/agit/location').glob('*.java'))
    if not sources:
        parser.error('Native location sources are missing.')
    with tempfile.TemporaryDirectory(prefix='doori-native-java-') as directory:
        temporary = Path(directory)
        stub = temporary / 'R.java'
        stub.write_text('package kr.ojjuda.shell; public final class R { public static final class drawable '
                        '{ public static final int ic_doori_location = 1; } }\n', encoding='utf-8')
        subprocess.run([javac, '--release', '8', '-Xlint:-options', '-cp', options.android_jar,
                        '-d', str(temporary), str(stub)] + [str(source) for source in sources], check=True)
    print('PASS Android API 36 source compilation (temporary R stub; not an AAB or device test).')


if __name__ == '__main__':
    main()
