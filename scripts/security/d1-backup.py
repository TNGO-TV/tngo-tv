#!/usr/bin/env python3
"""Export, restore-check and encrypt D1 before uploading. Never print data or credentials."""
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import tarfile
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


def verify_restore(sql_path, db_path):
    # Stream statements into SQLite; retain only the current SQL statement in memory.
    # complete_statement handles quoted semicolons and multi-line trigger bodies.
    if db_path.exists():
        raise RuntimeError('Restore target must be new')
    with sqlite3.connect(db_path, isolation_level=None) as db:
        pending = ''
        with sql_path.open(encoding='utf-8') as source:
            while block := source.read(65536):
                pieces = block.split(';')
                for piece in pieces[:-1]:
                    pending += piece + ';'
                    if sqlite3.complete_statement(pending):
                        db.execute(pending)
                        pending = ''
                pending += pieces[-1]
        if pending.strip():
            db.execute(pending)
        if db.in_transaction:
            raise RuntimeError('Backup SQL transaction is incomplete')
        if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or db.execute('PRAGMA foreign_key_check').fetchall():
            raise RuntimeError('Backup integrity check failed')
        tables = db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
        rows = {name: db.execute('SELECT COUNT(*) FROM "' + name.replace('"','""') + '"').fetchone()[0] for (name,) in tables}
    with sql_path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    return {'format':'tngo-d1-backup-v1', 'sha256':digest, 'bytes':sql_path.stat().st_size,
            'integrity':'ok', 'foreign_keys':'ok', 'table_rows':rows}


def settings(env):
    names = ('TNGO_BACKUP_CLOUDFLARE_API_TOKEN', 'TNGO_BACKUP_ACCOUNT_ID', 'TNGO_BACKUP_DATABASE_ID',
             'TNGO_BACKUP_DATABASE_NAME', 'TNGO_BACKUP_GPG_PUBLIC_KEY', 'TNGO_BACKUP_GPG_RECIPIENT',
             'TNGO_BACKUP_S3_ENDPOINT', 'TNGO_BACKUP_S3_BUCKET', 'TNGO_BACKUP_S3_ACCESS_KEY_ID',
             'TNGO_BACKUP_S3_SECRET_ACCESS_KEY')
    if any(not env.get(name) for name in names):
        raise RuntimeError('Required backup settings are missing')
    url = urlsplit(env['TNGO_BACKUP_S3_ENDPOINT'])
    if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment or url.path not in ('','/'):
        raise RuntimeError('Backup endpoint must be an HTTPS S3 origin')
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]',env['TNGO_BACKUP_S3_BUCKET']):
        raise RuntimeError('Invalid backup bucket')
    if not re.fullmatch(r'[A-Fa-f0-9]{40,64}',env['TNGO_BACKUP_GPG_RECIPIENT']):
        raise RuntimeError('Use the exact backup encryption-key fingerprint')
    return {name:env[name] for name in names}


def run_backup(env=os.environ, runner=checked):
    config = settings(env)
    base_env = {name:env[name] for name in ('PATH','HOME','TMPDIR') if name in env}
    with tempfile.TemporaryDirectory(prefix='tngo-encrypted-backup-') as folder:
        root = Path(folder)
        root.chmod(0o700)
        sql, restored = root/'database.sql', root/'restore.sqlite'
        wrangler = root/'wrangler.json'
        wrangler.write_text(json.dumps({'name':'tngo-backup-export','compatibility_date':'2026-12-01',
            'd1_databases':[{'binding':'DB','database_name':config['TNGO_BACKUP_DATABASE_NAME'],
                             'database_id':config['TNGO_BACKUP_DATABASE_ID']}]}))
        runner(['node','node_modules/wrangler/bin/wrangler.js','d1','export',config['TNGO_BACKUP_DATABASE_NAME'],
                '--remote','--config',str(wrangler),'--output',str(sql)],
               env={**base_env,'CLOUDFLARE_API_TOKEN':config['TNGO_BACKUP_CLOUDFLARE_API_TOKEN'],
                    'CLOUDFLARE_ACCOUNT_ID':config['TNGO_BACKUP_ACCOUNT_ID'],'WRANGLER_SEND_METRICS':'false',
                    'WRANGLER_LOG_PATH':str(root/'wrangler.log')})
        verification = verify_restore(sql, restored)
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
        runner(['aws','s3','cp',str(encrypted),target,'--endpoint-url',config['TNGO_BACKUP_S3_ENDPOINT'],
                '--only-show-errors','--metadata','sha256='+checksum],
               env={**base_env,'AWS_ACCESS_KEY_ID':config['TNGO_BACKUP_S3_ACCESS_KEY_ID'],
                    'AWS_SECRET_ACCESS_KEY':config['TNGO_BACKUP_S3_SECRET_ACCESS_KEY'],
                    'AWS_DEFAULT_REGION':'auto','AWS_EC2_METADATA_DISABLED':'true'})
        return {'encrypted_sha256':checksum,'restore_integrity':'ok','uploaded':True}


if __name__ == '__main__':
    try:
        print(json.dumps(run_backup()))
    except Exception:
        # Child errors may contain provider URLs or SQL rows. Do not emit them.
        raise SystemExit('Encrypted D1 backup failed; inspect settings and retry through the backup workflow.') from None
