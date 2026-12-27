#!/usr/bin/env python3
"""Read-only release archive checks. Never builds, signs, uploads, or prints secrets."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ANDROID = '{http://schemas.android.com/apk/res/android}'
# Unified final permission policy matching all 11 blockedPermissions in mobile/app.json.
FORBIDDEN = {
    'READ_EXTERNAL_STORAGE',
    'WRITE_EXTERNAL_STORAGE',
    'VIBRATE',
    'READ_MEDIA_IMAGES',
    'READ_MEDIA_VIDEO',
    'ACCESS_FINE_LOCATION',
    'ACCESS_COARSE_LOCATION',
    'READ_CONTACTS',
    'WRITE_CONTACTS',
    'SYSTEM_ALERT_WINDOW',
    'RECEIVE_BOOT_COMPLETED',
}
SECRET = re.compile(rb'(?:(?<![A-Za-z0-9_-])sk_(?:live|test)_[A-Za-z0-9]{12,}|(?<![A-Za-z0-9_-])sk-(?:proj-)?[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s+[A-Za-z0-9+/=\r\n]{32,}|(?<![A-Za-z0-9_])(?:CLERK_SECRET_KEY|API_SECRET|API_KEY)\s*[=:]\s*[\"\x27]?[A-Za-z0-9_/-]{16,})', re.I)


class CheckFailure(ValueError):
    """Controlled diagnostic, never includes archive content."""


def require(condition, message):
    if not condition:
        raise CheckFailure(message)


def run(*args):
    # Tool diagnostics may contain strings from the archive; never echo them.
    try:
        result = subprocess.run(args, capture_output=True, timeout=120, check=True)
        return result.stdout.decode('utf-8', errors='strict')
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise CheckFailure(f'{Path(args[0]).name} unavailable or failed') from None


def validate_policy(target, permissions, application, minimum):
    require(str(target).isdigit() and int(target) >= minimum, f'targetSdkVersion must be >= {minimum}')
    require(not FORBIDDEN.intersection(p.rsplit('.', 1)[-1] for p in permissions), 'Forbidden permission in manifest')
    # Explicit false is a project release rule, stricter than platform defaults.
    for key in ('debuggable', 'usesCleartextTraffic'):
        require(application.get(key) == 'false', f'Application {key} must be explicitly false')


def xml_manifest(text, minimum, base=True):
    root = ET.fromstring(text)
    permissions = [e.get(ANDROID + 'name', '') for e in root if e.tag.startswith('uses-permission')]
    require(not FORBIDDEN.intersection(p.rsplit('.', 1)[-1] for p in permissions), 'Forbidden permission in module')
    app = root.find('application')
    if base:
        sdk = root.find('uses-sdk')
        validate_policy(sdk.get(ANDROID + 'targetSdkVersion') if sdk is not None else None, permissions,
                        {k: app.get(ANDROID + k) for k in ('debuggable', 'usesCleartextTraffic')} if app is not None else {}, minimum)
    elif app is not None:
        for key in ('debuggable', 'usesCleartextTraffic'):
            require(app.get(ANDROID + key) in (None, 'false'), f'Unsafe {key} override in module')


def apk_manifest(text, minimum):
    # aapt2 xmltree has indented E: elements and A: attributes. Only direct
    # application attributes count; an activity cannot override this evidence.
    stack, app, permissions, target = [], {}, [], None
    seen_app = 0
    for line in text.splitlines():
        indent = len(line) - len(line.lstrip())
        element = re.match(r'\s*E: ([\w-]+)', line)
        if element:
            while stack and stack[-1][0] >= indent:
                stack.pop()
            stack.append((indent, element[1]))
            if element[1] == 'application':
                seen_app += 1
            continue
        attr = re.match(r'\s*A: (?:http://schemas\.android\.com/apk/res/)?android:([\w]+)(?:\([^)]*\))?=(.*)', line)
        if not attr or not stack:
            continue
        key, value = attr.groups()
        owner = stack[-1][1]
        if owner == 'uses-sdk' and key == 'targetSdkVersion':
            number = re.fullmatch(r'(?:\(type 0x10\))?(0x[0-9a-fA-F]+)', value.strip())
            target = str(int(number[1], 16)) if number else value.strip('"')
        if owner.startswith('uses-permission') and key == 'name':
            name = re.match(r'"([^"]+)"', value)
            require(name is not None, 'Unreadable permission')
            permissions.append(name[1])
        if owner == 'application' and key in ('debuggable', 'usesCleartextTraffic'):
            app[key] = 'false' if re.fullmatch(r'(?:\(type 0x12\))?(?:0x0|false|"false")', value.strip()) else 'unknown'
    require(seen_app == 1, 'Expected exactly one application manifest element')
    validate_policy(target, permissions, app, minimum)


def elf_alignment(text):
    loads = [line.split() for line in text.splitlines() if line.strip().startswith('LOAD ')]
    require(loads, 'Native library has no readable LOAD segments')
    for fields in loads:
        require(len(fields) >= 8, 'Unreadable LOAD segment')
        alignment = int(fields[-1], 16)
        require(alignment >= 0x4000 and alignment & (alignment - 1) == 0, 'Native LOAD alignment below 16 KB or invalid')
        require(int(fields[1], 16) % 0x4000 == int(fields[2], 16) % 0x4000, 'Native LOAD offset/address not 16 KB congruent')


def inspect(path, minimum):
    require(path.is_file() and path.suffix in ('.apk', '.aab'), 'Supply an existing .apk or .aab')
    libraries = 0
    with zipfile.ZipFile(path) as archive, tempfile.TemporaryDirectory(prefix='tngo-binary-') as temp:
        entries = archive.infolist()
        names = [e.filename for e in entries]
        require(len(names) == len(set(names)), 'Duplicate archive entries')
        require(sum(e.file_size for e in entries) <= 2 * 1024**3, 'Archive exceeds 2 GiB inspection limit')
        for entry in entries:
            name = PurePosixPath(entry.filename)
            require(not name.is_absolute() and '..' not in name.parts and '\\' not in entry.filename, 'Unsafe archive path')
            require(entry.file_size <= 256 * 1024**2, 'Archive member exceeds inspection limit')
            data = archive.read(entry)
            # Inspect every decompressed member, including DEX and Hermes/JS assets.
            # UTF-16 strings are normalized separately; values are never logged.
            require(not SECRET.search(data) and not SECRET.search(data.replace(b'\x00', b'')), 'Potential embedded secret; value redacted')
            if entry.filename.endswith('.so'):
                libraries += 1
                native = Path(temp) / 'library.so'
                native.write_bytes(data)
                elf_alignment(run(os.environ.get('READELF', 'readelf'), '-lW', str(native)))
        if path.suffix == '.apk':
            require('AndroidManifest.xml' in names and any(re.fullmatch(r'classes\d*\.dex', n) for n in names), 'APK manifest or DEX missing')
            apk_manifest(run(os.environ.get('AAPT2', 'aapt2'), 'dump', 'xmltree', str(path), '--file', 'AndroidManifest.xml'), minimum)
            run(os.environ.get('ZIPALIGN', 'zipalign'), '-c', '-P', '16', '4', str(path))
        else:
            jar = os.environ.get('BUNDLETOOL_JAR', '')
            require(jar and Path(jar).is_file(), 'AAB requires a locally verified BUNDLETOOL_JAR; aapt2 cannot decode its protobuf manifest')
            require('base/manifest/AndroidManifest.xml' in names and 'BundleConfig.pb' in names, 'AAB base manifest/config missing')
            modules = sorted({n.split('/')[0] for n in names if re.fullmatch(r'[^/]+/manifest/AndroidManifest.xml', n)})
            for module in modules:
                xml_manifest(run('java', '-jar', jar, 'dump', 'manifest', f'--bundle={path}', f'--module={module}'), minimum, module == 'base')
            config = run('java', '-jar', jar, 'dump', 'config', f'--bundle={path}')
            config = json.loads(config)
            require(config.get('optimizations', {}).get('uncompressNativeLibraries', {}).get('alignment') == 'PAGE_ALIGNMENT_16K', 'AAB packaging does not request 16 KB alignment')
    print(f'Static checks passed: sha256={hashlib.sha256(path.read_bytes()).hexdigest()} native_libraries={libraries} target_minimum={minimum}')
    print('Not a signing, installability, runtime, complete secret-absence or store certification.')
    if path.suffix == '.aab':
        print('Delivery APK ZIP alignment remains unverified: check every generated delivery APK separately.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--min-target-sdk', type=int, default=36, choices=range(35, 101), metavar='35..100')
    args = parser.parse_args()
    try:
        inspect(args.archive.resolve(), args.min_target_sdk)
    except CheckFailure as error:
        print(f'FAIL: {error}. No compliance evidence produced.', file=sys.stderr)
        return 1
    except (ValueError, OSError, RuntimeError, zipfile.BadZipFile, ET.ParseError):
        # Only our controlled errors are safe to show; XML/zip errors may contain archive content.
        print('FAIL: archive invalid, policy check failed, or required tool unavailable. No compliance evidence produced.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
