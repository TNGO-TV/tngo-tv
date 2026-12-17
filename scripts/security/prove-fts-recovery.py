#!/usr/bin/env python3
"""LOCAL TEST ONLY: frozen synthetic D1 recovery, never a hosted snapshot exporter."""
import collections
import hashlib
import importlib.util
import json
import shutil
import sqlite3
import subprocess
import sys
from pathlib import Path


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def command(args):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if result.returncode:
        raise RuntimeError('Local recovery proof command failed (output withheld)')
    return result.stdout


def main(root, source_path):
    spec = importlib.util.spec_from_file_location('recovery', Path(__file__).resolve().parents[1] / 'capture-owner-recovery.py')
    recovery = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(recovery)
    plaintext = root / 'database.json'
    plaintext_hash = sha(plaintext)
    # Keep all GnuPG Unix socket names below sockaddr_un's length limit,
    # including when cloud-verify supplies a longer workspace TMPDIR.
    keyhome = root / 'gpg'
    keyhome.mkdir(mode=0o700)
    # This identity and private key exist only in the disposable synthetic proof.
    gpg = ['gpg', '--batch', '--homedir', str(keyhome)]
    command(gpg + ['--pinentry-mode', 'loopback', '--passphrase', '', '--quick-generate-key',
                   'Local synthetic recovery proof', 'rsa2048', 'encr', '1d'])
    keys = command(gpg + ['--with-colons', '--list-keys']).decode()
    fingerprint = next(line.split(':')[9] for line in keys.splitlines() if line.startswith('fpr:'))
    encrypted = root / 'database.json.gpg'
    command(gpg + ['--trust-model', 'always', '--recipient', fingerprint, '--output', str(encrypted), '--encrypt', str(plaintext)])
    encrypted_hash = sha(encrypted)
    assert b'Neutral lighthouse' not in encrypted.read_bytes()
    # Independent local artifact/readback boundary, not an object-store proof.
    artifact_dir = root / 'local-artifact-store'
    artifact_dir.mkdir(mode=0o700)
    stored = artifact_dir / encrypted.name
    shutil.copyfile(encrypted, stored)
    encrypted.unlink()
    plaintext.unlink()
    assert sha(stored) == encrypted_hash
    readback = root / 'readback.gpg'
    shutil.copyfile(stored, readback)
    assert sha(readback) == encrypted_hash
    corrupt = root / 'corrupt.gpg'
    content = bytearray(readback.read_bytes())
    content[len(content) // 2] ^= 1
    corrupt.write_bytes(content)
    assert sha(corrupt) != encrypted_hash  # Reject before decryption or restore.
    wrong_home = root / 'no-private-key'
    wrong_home.mkdir(mode=0o700)
    wrong = subprocess.run(['gpg', '--batch', '--homedir', str(wrong_home), '--decrypt', str(readback)],
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    assert wrong.returncode != 0 and not wrong.stdout
    decrypted = root / 'decrypted.json'
    command(gpg + ['--output', str(decrypted), '--decrypt', str(readback)])
    assert sha(decrypted) == plaintext_hash
    command(['gpgconf', '--homedir', str(keyhome), '--kill', 'gpg-agent'])
    snapshot = json.loads(decrypted.read_text())
    assert snapshot['complete'] and snapshot['next_cursor'] is None
    assert [len(t['rows']) for t in snapshot['tables']] == snapshot['expected_rows']
    target = root / 'restored.sqlite'
    verification = recovery.restore_database(snapshot, target)
    with sqlite3.connect(source_path.resolve().as_uri() + '?mode=ro', uri=True) as source, sqlite3.connect(target) as restored:
        schema = source.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').fetchall()
        schema = [row for row in schema if not row[1].lower().startswith('_cf_') and not row[2].lower().startswith('_cf_')]
        assert schema == restored.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').fetchall()
        row_counts = {}
        for table in snapshot['tables']:
            names = ([table['rowid']] if table['rowid'] else []) + [c['name'] for c in table['columns']]
            query = 'SELECT ' + ','.join(recovery.identifier(n) for n in names) + ' FROM ' + recovery.identifier(table['name'])
            expected = collections.Counter(source.execute(query))
            assert expected == collections.Counter(restored.execute(query))
            classes = 'SELECT ' + ','.join('typeof(' + recovery.identifier(n) + ')' for n in names) + ' FROM ' + recovery.identifier(table['name'])
            assert collections.Counter(source.execute(classes)) == collections.Counter(restored.execute(classes))
            row_counts[table['name']] = sum(expected.values())
        search = "SELECT d.id FROM tngo_search_fts JOIN tngo_search_documents d ON d.rowid=tngo_search_fts.rowid WHERE tngo_search_fts MATCH 'lighthouse AND precision' ORDER BY d.id"
        hits = source.execute(search).fetchall()
        assert len(hits) == 300 and restored.execute(search).fetchall() == hits
        restored.execute("INSERT INTO tngo_search_fts(tngo_search_fts,rank) VALUES('integrity-check',1)")
        # Verify restored triggers still maintain the rebuilt index.
        restored.execute("UPDATE news_articles SET headline='Replacement beacon' WHERE slug='recovery-000'")
        assert len(restored.execute(search).fetchall()) == 299
        assert restored.execute("SELECT count(*) FROM tngo_search_fts WHERE tngo_search_fts MATCH 'beacon'").fetchone()[0] == 1
        restored.execute("DELETE FROM news_articles WHERE slug='recovery-000'")
        assert restored.execute("SELECT count(*) FROM tngo_search_fts WHERE tngo_search_fts MATCH 'beacon'").fetchone()[0] == 0
    print(json.dumps({**verification, 'table_rows': row_counts, 'source_schema_and_cells_match': True,
                      'plaintext_sha256': plaintext_hash, 'encrypted_sha256': encrypted_hash,
                      'encrypted_local_readback': True, 'decryption_bytes_match': True,
                      'tamper_checksum_rejected': True, 'missing_private_key_rejected': True,
                      'rebuilt_search_hits': len(hits), 'restored_search_update_delete': True,
                      'provider_storage_verified': False}))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
