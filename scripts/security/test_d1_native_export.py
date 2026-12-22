"""Mock HTTP contract + real GPG/SQLite rehearsal. No network or provider calls."""
import collections
import hashlib
import importlib.util
import io
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(sys.argv.pop(1))
spec = importlib.util.spec_from_file_location('backup', Path(__file__).with_name('d1-backup.py'))
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)
SIGNED = 'https://native-export.example.r2.cloudflarestorage.com/database.sql?synthetic-signature=one'


def envelope(status='complete', **fields):
    return json.dumps({'success': True, 'result': {'success': True, 'status': status,
        'result': {'signed_url': SIGNED}, **fields}}).encode()


class Response(io.BytesIO):
    def __init__(self, body, status=200, headers=None):
        super().__init__(body)
        self.status = status
        self.headers = {'Content-Length': str(len(body)), **(headers or {})}


class HTTP:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def open(self, request, timeout):
        self.calls.append(request)
        assert 0 < timeout <= 30
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def config():
    env = {name: 'synthetic' for name in ('TNGO_BACKUP_CLOUDFLARE_API_TOKEN',
        'TNGO_BACKUP_DATABASE_NAME', 'TNGO_BACKUP_GPG_PUBLIC_KEY',
        'TNGO_BACKUP_S3_ACCESS_KEY_ID', 'TNGO_BACKUP_S3_SECRET_ACCESS_KEY')}
    env.update(TNGO_BACKUP_SCHEDULE_ENABLED='true', TNGO_BACKUP_ACCOUNT_ID='a'*32,
        TNGO_BACKUP_DATABASE_ID='00000000-0000-0000-0000-000000000001',
        TNGO_BACKUP_GPG_RECIPIENT='A'*40, TNGO_BACKUP_S3_ENDPOINT='https://backup.invalid',
        TNGO_BACKUP_S3_BUCKET='private-backups', PATH=os.environ['PATH'])
    return env


class NativeExport(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=ROOT)
        self.root = Path(self.temp.name)
        with sqlite3.connect(ROOT/'source.sqlite') as source:
            dumped = '\n'.join(source.iterdump())
        # Documented sqlite3_cli_only format, including literal catalog entries.
        extras = "INSERT INTO tngo_search_fts_data(id,block) VALUES(987654,X'00');CREATE TABLE tngo_search_fts_content(id INTEGER,c0 TEXT);INSERT INTO tngo_search_fts_content VALUES(1,'derived');"
        self.sql = dumped.replace('COMMIT;', extras + '\nCOMMIT;').encode()
        self.addCleanup(self.temp.cleanup)

    def export(self, http, **kwargs):
        return backup.export_native(config(), self.root/'download.sql', opener=http, sleep=lambda _: None, **kwargs)

    def test_polling_and_no_token_on_signed_download(self):
        http = HTTP([Response(envelope('active', at_bookmark='cursor-one'), status=202), Response(envelope()), Response(self.sql)])
        proof = self.export(http)
        self.assertEqual(proof['polls'], 2)
        self.assertEqual(proof['sha256'], hashlib.sha256(self.sql).hexdigest())
        self.assertEqual(http.calls[0].full_url, 'https://api.cloudflare.com/client/v4/accounts/'+'a'*32+'/d1/database/00000000-0000-0000-0000-000000000001/export')
        self.assertEqual(json.loads(http.calls[0].data), {'output_format':'polling', 'dump_options':{'no_schema':False,'no_data':False,'tables':[],'compatibility':'sqlite3_cli_only'}})
        self.assertEqual(json.loads(http.calls[1].data)['current_bookmark'], 'cursor-one')
        self.assertEqual(http.calls[2].full_url, SIGNED)
        self.assertIsNone(http.calls[2].get_header('Authorization'))
        self.assertNotIn('synthetic-signature', json.dumps(proof))

    def test_errors_never_fallback_or_upload(self):
        cases = [Response(b'private provider error', status=503), TimeoutError('private timeout'),
            Response(b'not JSON'), Response(json.dumps({'success':False,'errors':[{'message':'virtual tables unsupported'}]}).encode()),
            Response(envelope('error', error='virtual tables unsupported')),
            Response(envelope('active')), Response(envelope('unknown'))]
        for result in cases:
            with self.subTest(result=type(result).__name__):
                calls = []
                with self.assertRaises(Exception):
                    backup.run_backup(config(), lambda *args, **kwargs: calls.append(args), opener=HTTP([result]), sleep=lambda _: None)
                self.assertEqual(calls, [])

    def test_deadline_and_poll_limit(self):
        with self.assertRaisesRegex(RuntimeError, 'timed out'):
            self.export(HTTP([]), deadline_seconds=0)
        http = HTTP([Response(envelope('active', at_bookmark='same')) for _ in range(180)])
        with self.assertRaisesRegex(RuntimeError, 'exhausted'):
            self.export(http)
        self.assertEqual(len(http.calls), 180)

    def test_download_failures(self):
        for response in (Response(b'error', status=403), Response(self.sql, status=206), Response(self.sql, headers={'Content-Range':'bytes 0-9/100'}), TimeoutError(), Response(self.sql[:-1], headers={'Content-Length':str(len(self.sql))}), Response(self.sql, headers={'Content-Length':'0'}), Response(self.sql, headers={'Content-Encoding':'gzip'})):
            with self.subTest(kind=type(response).__name__):
                (self.root/'download.sql').unlink(missing_ok=True)
                with self.assertRaises(Exception):
                    self.export(HTTP([Response(envelope()), response]))

    def test_download_origin_and_redirects(self):
        for url in ('http://native-export.example.r2.cloudflarestorage.com/a', 'https://127.0.0.1/a', 'https://r2.cloudflarestorage.com.attacker.invalid/a', 'https://user:pass@native-export.example.r2.cloudflarestorage.com/a'):
            http = HTTP([Response(envelope(result={'signed_url':url}))])
            with self.assertRaisesRegex(RuntimeError, 'origin rejected'):
                self.export(http)
            self.assertEqual(len(http.calls), 1)
        with self.assertRaisesRegex(RuntimeError, 'redirects'):
            backup.NoRedirect().redirect_request(None, None, 302, '', {}, 'https://attacker.invalid')

    def test_default_off_and_missing_settings(self):
        for change in ({'TNGO_BACKUP_SCHEDULE_ENABLED':''}, {'TNGO_BACKUP_SCHEDULE_ENABLED':'1'}, {'TNGO_BACKUP_CLOUDFLARE_API_TOKEN':''}, {'TNGO_BACKUP_ACCOUNT_ID':'../bad'}):
            http = HTTP([])
            with self.assertRaises(RuntimeError):
                backup.run_backup({**config(), **change}, opener=http)
            self.assertEqual(http.calls, [])

    def test_check_names_what_is_missing_and_never_a_value(self):
        script = Path(backup.__file__)
        ready = subprocess.run([sys.executable, '-I', str(script), '--check'], env=config(), capture_output=True, text=True)
        self.assertEqual(ready.returncode, 0, ready.stderr)
        env = {**config(), 'TNGO_BACKUP_SCHEDULE_ENABLED': '', 'TNGO_BACKUP_S3_BUCKET': ''}
        result = subprocess.run([sys.executable, '-I', str(script), '--check'], env=env, capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Missing settings: TNGO_BACKUP_SCHEDULE_ENABLED (must be true), TNGO_BACKUP_S3_BUCKET', result.stderr)
        self.assertNotIn('synthetic', result.stdout + result.stderr)

    def test_legacy_and_tampered_provenance_rejected(self):
        sql = self.root/'capture.sql'; sql.write_bytes(self.sql)
        for acquisition in ({'format':'sqlite-typed-cells-v3-pages','complete':True}, {}, {'format':'cloudflare-d1-native-sql-export-v1','complete':True,'sha256':'bad','bytes':len(self.sql)}):
            with self.assertRaisesRegex(RuntimeError, 'paginated dumps are refused'):
                backup.verify_hosted_restore(sql, self.root/'restore.sqlite', acquisition)
        sql.write_text('{"format":"sqlite-typed-cells-v3-pages","complete":true}')
        with self.assertRaises(RuntimeError):
            backup.verify_restore(sql, self.root/'legacy.sqlite')

    def test_unsupported_virtual_and_incomplete_sql(self):
        for i, content in enumerate(("CREATE VIRTUAL TABLE notes USING fts5(body);", "BEGIN;CREATE TABLE x(id);", "PRAGMA writable_schema=ON;", "CREATE VIRTUAL TABLE notes USING fts5(body,content='missing');")):
            sql = self.root/f'bad-{i}.sql'; sql.write_text(content)
            with self.assertRaises(RuntimeError):
                backup.verify_restore(sql, self.root/f'bad-{i}.sqlite')

    def test_catalog_injection_rejected(self):
        cases = ["PRAGMA writable_schema=ON;INSERT INTO sqlite_master(type,name,tbl_name,rootpage,sql)VALUES('table','x','x',0,'CREATE TABLE x(id)');PRAGMA writable_schema=OFF;",
                 "INSERT INTO sqlite_master VALUES('table','x','x',0,'CREATE VIRTUAL TABLE x USING fts5(body)');"]
        for i, content in enumerate(cases):
            sql = self.root/f'catalog-{i}.sql'; sql.write_text(content)
            with self.assertRaises(RuntimeError):
                backup.verify_restore(sql, self.root/f'catalog-{i}.sqlite')

    def test_shadow_suffix_does_not_delete_ordinary_data(self):
        sql = self.root/'ordinary.sql'
        sql.write_text("CREATE TABLE notes_fts_data(id INTEGER);INSERT INTO notes_fts_data VALUES(9);")
        proof = backup.verify_restore(sql, self.root/'ordinary.sqlite')
        self.assertEqual(proof['table_rows'], {'notes_fts_data':1})

    def test_full_restore_encrypted_bundle_readback_and_decryption(self):
        home = self.root/'key'; home.mkdir(mode=0o700)
        env = config()
        gpg = ['gpg','--batch','--homedir',str(home)]
        backup.checked(gpg+['--pinentry-mode','loopback','--passphrase','','--quick-generate-key','Synthetic native export proof','rsa2048','encr','1d'],env=env)
        self.addCleanup(lambda: backup.checked(['gpgconf','--homedir',str(home),'--kill','gpg-agent'],env=env))
        listing = backup.checked(gpg+['--with-colons','--list-keys'],env=env).decode()
        fingerprint = next(line.split(':')[9] for line in listing.splitlines() if line.startswith('fpr:'))
        env['TNGO_BACKUP_GPG_RECIPIENT'] = fingerprint
        env['TNGO_BACKUP_GPG_PUBLIC_KEY'] = backup.checked(gpg+['--armor','--export',fingerprint],env=env).decode()
        store = self.root/'stored.gpg'; calls = []
        def runner(command, *, env, input_data=None):
            calls.append(command[0])
            if command[0] == 'aws':
                self.assertNotIn('CLOUDFLARE_API_TOKEN', env)
                if command[3].startswith('s3://'):
                    shutil.copyfile(store,command[4])
                else:
                    shutil.copyfile(command[3],store)
                return b''
            return backup.checked(command,env=env,input_data=input_data)
        result = backup.run_backup(env, runner, opener=HTTP([Response(envelope()),Response(self.sql)]))
        self.assertTrue(result['readback_verified'])
        self.assertEqual(calls, ['gpg','gpg','aws','aws'])
        archive = self.root/'readback.tar'
        backup.checked(gpg+['--output',str(archive),'--decrypt',str(store)],env=env)
        with tarfile.open(archive) as bundle:
            self.assertEqual(set(bundle.getnames()), {'database.sql','verification.json','SHA256SUMS'})
            bundle.extractall(self.root/'decrypted', filter='data')
        sql = self.root/'decrypted/database.sql'
        self.assertEqual(sql.read_bytes(), self.sql)
        metadata = json.loads((self.root/'decrypted/verification.json').read_text())
        self.assertNotIn('synthetic-signature', json.dumps(metadata))
        target = self.root/'recovered.sqlite'
        proof = backup.verify_hosted_restore(sql, target, metadata['acquisition'])
        self.assertEqual(proof['integrity'], 'ok')
        self.assertEqual(proof['rebuilt_fts'], ['tngo_search_fts'])
        with sqlite3.connect(ROOT/'source.sqlite') as source, sqlite3.connect(target) as recovered:
            for name in proof['table_rows']:
                query = 'SELECT * FROM '+backup.identifier(name)
                self.assertEqual(collections.Counter(source.execute(query)),collections.Counter(recovered.execute(query)), name)
            self.assertEqual(source.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').fetchall(), recovered.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').fetchall())
            query = "SELECT d.id FROM tngo_search_fts JOIN tngo_search_documents d ON d.rowid=tngo_search_fts.rowid WHERE tngo_search_fts MATCH ? ORDER BY d.id"
            for phrase in ('lighthouse', 'precision', 'Buschman', 'PROOF', 'Berger'):
                self.assertEqual(source.execute(query,(phrase,)).fetchall(), recovered.execute(query,(phrase,)).fetchall())
            self.assertEqual(recovered.execute(query,('lighthouse',)).fetchall(), [('news:native-recovery',)])
            self.assertEqual(recovered.execute('PRAGMA integrity_check').fetchall(), [('ok',)])
            self.assertEqual(recovered.execute('PRAGMA foreign_key_check').fetchall(), [])
        # Failed readback must never return a success receipt.
        def corrupt_runner(command, **kwargs):
            result = runner(command, **kwargs)
            if command[0]=='aws' and command[3].startswith('s3://'):
                Path(command[4]).write_bytes(b'corrupt')
            return result
        with self.assertRaisesRegex(RuntimeError, 'readback mismatch'):
            backup.run_backup(env, corrupt_runner, opener=HTTP([Response(envelope()),Response(self.sql)]))


if __name__ == '__main__':
    unittest.main()
