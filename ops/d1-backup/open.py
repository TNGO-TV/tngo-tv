#!/usr/bin/env python3
"""Open one backup with the private key. Usage: open.py BACKUP PRIVATE_KEY.pem OUTPUT.sql

Then check it restores: verify_restore in scripts/security/d1-backup.py.
"""
import base64
import gzip
import hashlib
import json
import os
import sys

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def open_backup(data: bytes, private_pem: bytes) -> bytes:
    end = data.index(b'\n') + 1
    header = json.loads(data[:end])
    if header['format'] != 'tngo-d1-backup-v3':
        raise SystemExit('Not a TNGO TV backup')
    private = serialization.load_pem_private_key(private_pem, None)
    oaep = padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None)
    key = private.decrypt(base64.b64decode(header['key']), oaep)
    sql = gzip.decompress(AESGCM(key).decrypt(base64.b64decode(header['iv']), data[end:], data[:end]))
    if hashlib.sha256(sql).hexdigest() != header['sql_sha256']:
        raise SystemExit('The backup is damaged')
    return sql


if __name__ == '__main__':
    source, pem, target = sys.argv[1:]
    with open(source, 'rb') as backup, open(pem, 'rb') as key:
        sql = open_backup(backup.read(), key.read())
    with os.fdopen(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as out:
        out.write(sql)
