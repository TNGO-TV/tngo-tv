#!/usr/bin/env python3
"""Offline device-farm argument validation. No credential reads, uploads or runs."""
import argparse
import json
from pathlib import Path
import re
import sys
import zipfile


def archive(value, suffixes):
    path = Path(value).resolve()
    if path.suffix not in suffixes or not path.is_file() or not zipfile.is_zipfile(path):
        raise ValueError('Expected an existing ZIP-format artifact with a supported extension')
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if not names or len(names) != len(set(names)):
            raise ValueError('Empty or ambiguous artifact archive')
        if path.suffix == '.apk' and 'AndroidManifest.xml' not in names:
            raise ValueError('APK manifest missing')
        if path.suffix == '.aab' and 'base/manifest/AndroidManifest.xml' not in names:
            raise ValueError('AAB manifest missing')
        if path.suffix == '.ipa' and not any(re.fullmatch(r'Payload/[^/]+\.app/Info.plist', n) for n in names):
            raise ValueError('IPA application missing')
    return str(path)


def plan(args):
    catalog = json.loads(Path(args.catalog).read_text())
    selected = []
    if args.provider == 'firebase':
        app = archive(args.app, {'.apk', '.aab'})
        if not re.fullmatch(r'[a-z][a-z0-9-]{4,61}[a-z0-9]', args.project):
            raise ValueError('Explicit Firebase project ID required')
        if args.framework not in ('robo', 'instrumentation'):
            raise ValueError('Firebase accepts Robo or instrumentation here, not Maestro YAML')
        if args.framework == 'instrumentation' and not args.tests:
            raise ValueError('Instrumentation requires a compiled test APK')
        if args.framework == 'robo' and args.tests:
            raise ValueError('Robo does not consume a Maestro/test package')
        if not isinstance(catalog, list):
            raise ValueError('Supply gcloud models list --format=json output')
        command = ['gcloud', 'firebase', 'test', 'android', 'run', '--project', args.project,
                   '--app', app, '--type', args.framework, '--timeout', '5m', '--no-auto-google-login']
        if args.tests:
            command += ['--test', archive(args.tests, {'.apk'})]
        for requested in args.device:
            model, version = requested.rsplit(':', 1)
            if not re.fullmatch(r'[A-Za-z0-9_-]+', model) or version not in ('31', '32', '33', '34', '35', '36'):
                raise ValueError('Use MODEL:API with Android 12–16 (31–36)')
            matches = [d for d in catalog if d.get('id') == model]
            if len(matches) != 1 or matches[0].get('form') != 'PHYSICAL' or version not in matches[0].get('supportedVersionIds', []):
                raise ValueError('Requested physical model/API is not present in supplied catalog')
            selected.append({'model': model, 'api': version, 'manufacturer': matches[0].get('manufacturer', 'unknown')})
            command += ['--device', f'model={model},version={version},locale=en,orientation=portrait']
        output = {'command': command}
    else:
        app = archive(args.app, {'.apk'} if args.platform == 'android' else {'.ipa'})
        if args.framework != 'appium':
            raise ValueError('Prepared AWS plan supports Appium on Android/iOS; no built-in fuzz or physical iOS Maestro')
        tests = archive(args.tests or '', {'.zip'})
        if not re.fullmatch(r'arn:aws:devicefarm:us-west-2:\d{12}:project:[A-Za-z0-9-]+', args.project):
            raise ValueError('Explicit us-west-2 Device Farm project ARN required')
        devices = catalog.get('devices') if isinstance(catalog, dict) else None
        if not isinstance(devices, list):
            raise ValueError('Supply AWS list-devices JSON output')
        for arn in args.device:
            matches = [d for d in devices if d.get('arn') == arn]
            if len(matches) != 1 or matches[0].get('platform') != args.platform.upper() or matches[0].get('availability') != 'AVAILABLE':
                raise ValueError('Device platform or availability not established in supplied catalog')
            selected.append({'arn': arn, 'name': matches[0].get('name'), 'os': matches[0].get('os')})
        output = {'region': 'us-west-2', 'projectArn': args.project,
                  'uploads': [{'path': app, 'type': 'ANDROID_APP' if args.platform == 'android' else 'IOS_APP'},
                              {'path': tests, 'type': 'APPIUM_NODE_TEST_PACKAGE'}],
                  'testType': 'APPIUM_NODE',
                  'remaining': ['Validate signing/provisioning and package dependencies',
                                'After separate authorization: create uploads, PUT files, poll SUCCEEDED',
                                'Create a pool with these exact device ARNs; schedule only after uploads succeed']}
    if len(args.device) != len(set(args.device)) or len(selected) > 20:
        raise ValueError('Choose 1–20 unique devices; no implicit Cartesian expansion')
    return {'mode': 'DRY_RUN_ONLY', 'catalogEvidence': 'Local snapshot only; current availability is unverified',
            'binaryEvidence': 'Archive shape only; signing/compliance not established', 'devices': selected, **output}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('provider', choices=('firebase', 'aws'))
    parser.add_argument('--dry-run', action='store_true', required=True)
    parser.add_argument('--app', required=True)
    parser.add_argument('--project', required=True)
    parser.add_argument('--catalog', required=True)
    parser.add_argument('--device', action='append', required=True)
    parser.add_argument('--framework', required=True)
    parser.add_argument('--platform', choices=('android', 'ios'), default='android')
    parser.add_argument('--tests')
    args = parser.parse_args()
    try:
        if args.provider == 'firebase' and args.platform != 'android':
            raise ValueError('This Firebase runner is Android-only')
        print(json.dumps(plan(args), indent=2))
    except (ValueError, OSError, zipfile.BadZipFile) as error:
        parser.exit(2, f'Invalid device plan: {error}\n')


if __name__ == '__main__':
    main()
