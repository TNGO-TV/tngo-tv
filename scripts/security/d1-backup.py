#!/usr/bin/env python3
"""Export, restore-check and encrypt D1 before uploading. Never print data or credentials."""
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile
import time
import urllib.request
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit


def checked(command, *, env, input_data=None):
    result = subprocess.run(command, input=input_data, env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=1800, check=False)
    if result.returncode:
        raise RuntimeError('Backup stage failed; no unencrypted upload was attempted')
    return result.stdout


# Native export is the same provider operation used by Wrangler. It does not
# bypass the default D1-format restriction: sqlite3_cli_only must be requested.
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError('Backup redirects are forbidden')


def export_native(config, target, *, opener=None, clock=time.monotonic, sleep=time.sleep,
                  deadline_seconds=900):
    opener = opener or urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    deadline = clock() + deadline_seconds
    endpoint = ('https://api.cloudflare.com/client/v4/accounts/' + config['TNGO_BACKUP_ACCOUNT_ID']
                + '/d1/database/' + config['TNGO_BACKUP_DATABASE_ID'] + '/export')

    def remaining():
        value = deadline - clock()
        if value <= 0:
            raise RuntimeError('Native export timed out')
        return min(30, value)

    def open_request(request):
        response = opener.open(request, timeout=remaining())
        if response.status not in (200, 202):
            response.close()
            raise RuntimeError('Native export HTTP failure')
        return response

    bookmark = None
    for attempt in range(180):
        body = {'output_format': 'polling', 'dump_options': {'no_schema': False, 'no_data': False, 'tables': [], 'compatibility': 'sqlite3_cli_only'}}
        if bookmark is not None:
            body['current_bookmark'] = bookmark
        request = urllib.request.Request(endpoint, data=json.dumps(body).encode(), method='POST', headers={
            'Authorization': 'Bearer ' + config['TNGO_BACKUP_CLOUDFLARE_API_TOKEN'], 'Content-Type': 'application/json'})
        with open_request(request) as response:
            payload = response.read(1048577)
        if len(payload) > 1048576:
            raise RuntimeError('Native export response exceeds bound')
        envelope = json.loads(payload)
        result = envelope.get('result')
        if envelope.get('success') is not True or not isinstance(result, dict) or result.get('success') is not True:
            raise RuntimeError('Native export rejected; no fallback is permitted')
        if result.get('status') == 'complete':
            download = result.get('result', {}).get('signed_url', '')
            url = urlsplit(download)
            if (url.scheme != 'https' or not re.fullmatch(r'[a-z0-9.-]+\.r2\.cloudflarestorage\.com', url.hostname or '')
                    or url.username or url.password or url.port not in (None, 443) or url.fragment):
                raise RuntimeError('Native export download origin rejected')
            # Never send the API token to the signed download or follow redirects.
            with open_request(urllib.request.Request(download, headers={'Accept-Encoding': 'identity'})) as response:
                if response.status != 200 or response.headers.get('Content-Range') is not None:
                    raise RuntimeError('Partial native export downloads are forbidden')
                length = response.headers.get('Content-Length', '')
                if not length.isdecimal() or not 0 < int(length) <= 10 * 1024**3 or response.headers.get('Content-Encoding') not in (None, 'identity'):
                    raise RuntimeError('Native export download length is unverified')
                count = 0
                with target.open('xb') as output:
                    while True:
                        remaining()
                        block = response.read(1048576)
                        if not block:
                            break
                        count += len(block)
                        if count > int(length):
                            raise RuntimeError('Native export download length mismatch')
                        output.write(block)
                if count != int(length):
                    raise RuntimeError('Native export download is incomplete')
            with target.open('rb') as stream:
                checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
            return {'format': 'cloudflare-d1-native-sql-export-v1', 'complete': True, 'compatibility': 'sqlite3_cli_only',
                    'sha256': checksum, 'bytes': count, 'polls': attempt + 1}
        if result.get('status') != 'active':
            raise RuntimeError('Native export failed; no fallback is permitted')
        bookmark = result.get('at_bookmark')
        if not isinstance(bookmark, str) or not 0 < len(bookmark) <= 4096:
            raise RuntimeError('Native export bookmark missing')
        sleep(min(2, remaining()))
    raise RuntimeError('Native export polling exhausted')


def statements(sql_path):
    pending = ''
    with sql_path.open(encoding='utf-8') as source:
        for line in iter(lambda: source.readline(65536), ''):
            if not pending.strip() and line.lstrip().startswith('--'):
                continue
            for part in re.split('(;)', line):
                pending += part
                if len(pending.encode()) > 16 * 1024**2:
                    raise RuntimeError('Backup SQL statement exceeds bound')
                if part == ';' and sqlite3.complete_statement(pending):
                    yield pending.strip()
                    pending = ''
    if pending.strip():
        raise RuntimeError('Backup SQL statement is incomplete')


IDENT = r'(?:"(?:[^"]|"")+"|\'(?:[^\']|\'\')+\'|`[^`]+`|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_]*)'


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def name_of(value):
    return value[1:-1].replace(value[0] * 2, value[0]) if value[0] in ('"', "'", '`', '[') else value


SQL_STRING = r"'(?:[^']|'')*'"


def normalize_schema_statement(sql):
    # sqlite3 .dump represents virtual schemas as catalog INSERTs. Decode only
    # this exact literal form; never execute writable_schema or catalog writes.
    if re.match(r'INSERT\s+INTO\s+["`\[]?sqlite_(?:master|schema)', sql, re.I):
        pattern = (r'INSERT\s+INTO\s+(?:sqlite_master|sqlite_schema)\s*'
                   r'\(type,name,tbl_name,rootpage,sql\)\s*VALUES\s*\(\s*('
                   + SQL_STRING + r')\s*,\s*(' + SQL_STRING + r')\s*,\s*('
                   + SQL_STRING + r')\s*,\s*0\s*,\s*(' + SQL_STRING + r')\s*\)\s*;')
        match = re.fullmatch(pattern, sql, re.I)
        if not match:
            raise RuntimeError('Unsafe catalog entry in backup')
        kind, name, table, definition = [value[1:-1].replace("''", "'") for value in match.groups()]
        virtual = re.match(r'CREATE\s+VIRTUAL\s+TABLE\s+(' + IDENT + r')\s+USING\s+fts5\s*\(', definition, re.I)
        if kind != 'table' or name != table or not virtual or name_of(virtual[1]) != name:
            raise RuntimeError('Unsupported virtual catalog entry')
        return definition.rstrip(';') + ';'
    return sql


def verify_restore(sql_path, db_path):
    if db_path.exists():
        raise RuntimeError('Restore target must be new')
    derived, shadows, deferred, tables = {}, set(), [], set()
    writable_marker = False
    writable_seen = False
    # Discover explicit virtual-table ownership before skipping any shadow rows.
    # A suffix alone is never enough: ordinary tables with similar names survive.
    for sql in statements(sql_path):
        marker = re.fullmatch(r'PRAGMA\s+writable_schema\s*=\s*(ON|OFF|0|1)\s*;', sql, re.I)
        if marker:
            writable_seen = True
            writable_marker = marker[1].upper() in ('ON', '1')
            continue
        sql = normalize_schema_statement(sql)
        match = re.match(r'CREATE\s+VIRTUAL\s+TABLE\s+(' + IDENT + r')\s+USING\s+fts5\s*\(', sql, re.I)
        if match:
            name = name_of(match[1])
            content = re.search(r"\bcontent\s*=\s*'([A-Za-z_][A-Za-z0-9_]*)'", sql, re.I)
            if not content or name.lower() in derived:
                raise RuntimeError('Only rebuildable external-content FTS5 is supported')
            derived[name.lower()] = (name, content[1], sql)
            shadows.update((name + suffix).lower() for suffix in ('_data', '_idx', '_docsize', '_config', '_content'))
        elif re.match(r'CREATE\s+VIRTUAL', sql, re.I):
            raise RuntimeError('Unsupported virtual table')
        match = re.match(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(' + IDENT + ')', sql, re.I)
        if match:
            tables.add(name_of(match[1]).lower())
    if any(content.lower() not in tables or content.lower() in shadows for _, content, _ in derived.values()):
        raise RuntimeError('FTS content table missing')
    if writable_seen and (writable_marker or not derived):
        raise RuntimeError('Incomplete or unsupported virtual schema dump')
    transaction = False
    with sqlite3.connect(db_path) as db:
        db.execute('PRAGMA foreign_keys=OFF')
        for sql in statements(sql_path):
            if re.fullmatch(r'PRAGMA\s+writable_schema\s*=\s*(?:ON|OFF|0|1)\s*;', sql, re.I):
                continue  # Recognized serialization markers only; NEVER executed.
            sql = normalize_schema_statement(sql)
            if re.match(r'BEGIN(?:\s+TRANSACTION)?\s*;', sql, re.I):
                if transaction:
                    raise RuntimeError('Nested export transaction')
                transaction = True
                continue
            if re.match(r'(?:COMMIT|END)(?:\s+TRANSACTION)?\s*;', sql, re.I):
                if not transaction:
                    raise RuntimeError('Unmatched export transaction')
                transaction = False
                continue
            if re.fullmatch(r'PRAGMA\s+(?:foreign_keys|defer_foreign_keys)\s*=\s*(?:ON|OFF|0|1)\s*;', sql, re.I):
                continue
            if re.match(r'CREATE\s+VIRTUAL', sql, re.I):
                continue
            match = re.match(r'(?:CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?|INSERT\s+INTO\s+)(' + IDENT + ')', sql, re.I)
            if match:
                name = name_of(match[1]).lower()
                if name in shadows or name in derived:
                    continue
                if re.match(r'CREATE\s+TABLE\s+["`\[]?sqlite_sequence', sql, re.I):
                    continue  # SQLite creates its own AUTOINCREMENT sequence table.
                db.execute(sql)
            elif re.match(r'CREATE\s+(?:(?:UNIQUE\s+)?INDEX|TRIGGER|VIEW)\s+', sql, re.I):
                deferred.append(sql)
                if sum(map(len, deferred)) > 16 * 1024**2:
                    raise RuntimeError('Backup schema exceeds bound')
            elif re.fullmatch(r'DELETE\s+FROM\s+["`\[]?sqlite_sequence["`\]]?\s*;', sql, re.I):
                db.execute(sql)
            else:
                raise RuntimeError('Unsupported backup SQL; no legacy dump fallback')
        if transaction:
            raise RuntimeError('Backup SQL transaction is incomplete')
        for _, _, sql in derived.values():
            db.execute(sql)
        for sql in deferred:
            db.execute(sql)
        for name, _, _ in derived.values():
            quoted = identifier(name)
            db.execute(f"INSERT INTO {quoted}({quoted}) VALUES('rebuild')")
            db.execute(f"INSERT INTO {quoted}({quoted},rank) VALUES('integrity-check',1)")
        db.commit()
        if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or db.execute('PRAGMA foreign_key_check').fetchall():
            raise RuntimeError('Backup integrity check failed')
        rows = {name: db.execute('SELECT COUNT(*) FROM ' + identifier(name)).fetchone()[0]
                for (name,) in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
                if name.lower() not in derived and name.lower() not in shadows}
    with sql_path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    return {'format': 'tngo-d1-backup-v2', 'sha256': digest, 'bytes': sql_path.stat().st_size,
            'integrity': 'ok', 'foreign_keys': 'ok', 'table_rows': rows,
            'rebuilt_fts': [value[0] for value in derived.values()]}


def verify_hosted_restore(sql, restored, acquisition):
    with sql.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    if (acquisition.get('format') != 'cloudflare-d1-native-sql-export-v1' or acquisition.get('complete') is not True
            or acquisition.get('compatibility') != 'sqlite3_cli_only' or acquisition.get('sha256') != digest or acquisition.get('bytes') != sql.stat().st_size):
        raise RuntimeError('Hosted mode requires a completed native SQL export; paginated dumps are refused')
    return verify_restore(sql, restored)


NAMES = ('TNGO_BACKUP_CLOUDFLARE_API_TOKEN', 'TNGO_BACKUP_ACCOUNT_ID', 'TNGO_BACKUP_DATABASE_ID',
         'TNGO_BACKUP_DATABASE_NAME', 'TNGO_BACKUP_GPG_PUBLIC_KEY', 'TNGO_BACKUP_GPG_RECIPIENT',
         'TNGO_BACKUP_S3_ENDPOINT', 'TNGO_BACKUP_S3_BUCKET', 'TNGO_BACKUP_S3_ACCESS_KEY_ID',
         'TNGO_BACKUP_S3_SECRET_ACCESS_KEY')


def not_ready(env):
    """The names, never the values, of the settings that stop a backup."""
    off = [] if env.get('TNGO_BACKUP_SCHEDULE_ENABLED') == 'true' else ['TNGO_BACKUP_SCHEDULE_ENABLED (must be true)']
    return off + [name for name in NAMES if not env.get(name)]


def settings(env):
    if env.get('TNGO_BACKUP_SCHEDULE_ENABLED') != 'true':
        raise RuntimeError('Hosted backups are disabled')
    if any(not env.get(name) for name in NAMES):
        raise RuntimeError('Required backup settings are missing')
    if not re.fullmatch(r'[a-fA-F0-9]{32}', env['TNGO_BACKUP_ACCOUNT_ID']) or not re.fullmatch(r'[a-fA-F0-9-]{36}', env['TNGO_BACKUP_DATABASE_ID']):
        raise RuntimeError('Invalid backup source identity')
    url = urlsplit(env['TNGO_BACKUP_S3_ENDPOINT'])
    if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment or url.path not in ('','/'):
        raise RuntimeError('Backup endpoint must be an HTTPS S3 origin')
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]',env['TNGO_BACKUP_S3_BUCKET']):
        raise RuntimeError('Invalid backup bucket')
    if not re.fullmatch(r'[A-Fa-f0-9]{40,64}',env['TNGO_BACKUP_GPG_RECIPIENT']):
        raise RuntimeError('Use the exact backup encryption-key fingerprint')
    return {name:env[name] for name in NAMES}


def run_backup(env=os.environ, runner=checked, *, opener=None, clock=time.monotonic, sleep=time.sleep):
    config = settings(env)
    base_env = {name:env[name] for name in ('PATH','HOME','TMPDIR') if name in env}
    with tempfile.TemporaryDirectory(prefix='tngo-encrypted-backup-') as folder:
        root = Path(folder)
        root.chmod(0o700)
        sql, restored = root/'database.sql', root/'restore.sqlite'
        acquisition = export_native(config, sql, opener=opener, clock=clock, sleep=sleep)
        verification = verify_hosted_restore(sql, restored, acquisition)
        verification['acquisition'] = acquisition
        (root/'verification.json').write_text(json.dumps(verification,sort_keys=True)+'\n')
        (root/'SHA256SUMS').write_text(verification['sha256']+'  database.sql\n')
        archive = root/'database.tar'
        with tarfile.open(archive,'w') as tar:
            for name in ('database.sql','verification.json','SHA256SUMS'):
                tar.add(root/name,arcname=name)
        gnupg = root/'gnupg';gnupg.mkdir(mode=0o700)
        runner(['gpg','--batch','--homedir',str(gnupg),'--import'],env=base_env,
               input_data=config['TNGO_BACKUP_GPG_PUBLIC_KEY'].encode())
        encrypted = root/'database.tar.gpg'
        runner(['gpg','--batch','--homedir',str(gnupg),'--trust-model','always','--recipient',
                config['TNGO_BACKUP_GPG_RECIPIENT'],'--output',str(encrypted),'--encrypt',str(archive)],env=base_env)
        if not encrypted.is_file() or encrypted.stat().st_size == 0:
            raise RuntimeError('Encrypted backup is missing')
        with encrypted.open('rb') as source:
            checksum = hashlib.file_digest(source,'sha256').hexdigest()
        name = datetime.now(timezone.utc).strftime('%Y/%m/%d/%H%M%S')+'-'+checksum[:16]+'.tar.gpg'
        target = 's3://'+config['TNGO_BACKUP_S3_BUCKET']+'/tngo/d1/'+name
        storage_env = {**base_env,'AWS_ACCESS_KEY_ID':config['TNGO_BACKUP_S3_ACCESS_KEY_ID'],
                       'AWS_SECRET_ACCESS_KEY':config['TNGO_BACKUP_S3_SECRET_ACCESS_KEY'],
                       'AWS_DEFAULT_REGION':'auto','AWS_EC2_METADATA_DISABLED':'true'}
        runner(['aws','s3','cp',str(encrypted),target,'--endpoint-url',config['TNGO_BACKUP_S3_ENDPOINT'],
                '--only-show-errors','--metadata','sha256='+checksum], env=storage_env)
        readback = root/'readback.tar.gpg'
        runner(['aws','s3','cp',target,str(readback),'--endpoint-url',config['TNGO_BACKUP_S3_ENDPOINT'],
                '--only-show-errors'], env=storage_env)
        with readback.open('rb') as source:
            if hashlib.file_digest(source,'sha256').hexdigest() != checksum:
                raise RuntimeError('Encrypted artifact readback mismatch')
        return {'encrypted_sha256':checksum,'restore_integrity':'ok','uploaded':True,'readback_verified':True}


if __name__ == '__main__':
    if sys.argv[1:] == ['--check']:
        missing = not_ready(os.environ)
        if missing:
            raise SystemExit('::error title=No backup was made::Missing settings: ' + ', '.join(missing))
        print('Every backup setting is present.')
        raise SystemExit(0)
    try:
        print(json.dumps(run_backup()))
    except Exception:
        # Child errors may contain provider URLs or SQL rows. Do not emit them.
        raise SystemExit('Encrypted D1 backup failed; inspect settings and retry through the backup workflow.') from None
