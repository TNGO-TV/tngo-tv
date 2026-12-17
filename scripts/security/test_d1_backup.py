"""Offline backup pipeline contract. No cloud commands are executed."""
import importlib.util
import json
import tempfile
from pathlib import Path

spec=importlib.util.spec_from_file_location('backup',Path(__file__).with_name('d1-backup.py'))
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder);sql=root/'database.sql'
    sql.write_text("BEGIN;CREATE TABLE original(id INTEGER PRIMARY KEY,body TEXT);CREATE TABLE history(body TEXT);CREATE TRIGGER copied AFTER INSERT ON original BEGIN INSERT INTO history VALUES(new.body); END;INSERT INTO original VALUES(1,'neutral; text');COMMIT;\n")
    proof=module.verify_restore(sql,root/'restored.sqlite')
    assert proof['integrity']=='ok' and proof['table_rows']=={'history':1,'original':1}
    broken=root/'broken.sql';broken.write_text('BEGIN;CREATE TABLE broken(id);')
    try:module.verify_restore(broken,root/'broken.sqlite')
    except RuntimeError:pass
    else:raise AssertionError('Incomplete transaction accepted')
    env={name:'synthetic' for name in ('TNGO_BACKUP_CLOUDFLARE_API_TOKEN','TNGO_BACKUP_ACCOUNT_ID','TNGO_BACKUP_DATABASE_ID','TNGO_BACKUP_DATABASE_NAME','TNGO_BACKUP_GPG_PUBLIC_KEY','TNGO_BACKUP_S3_ACCESS_KEY_ID','TNGO_BACKUP_S3_SECRET_ACCESS_KEY')}
    env.update(TNGO_BACKUP_GPG_RECIPIENT='A'*40,TNGO_BACKUP_S3_ENDPOINT='https://backup.invalid',TNGO_BACKUP_S3_BUCKET='private-backups')
    calls=[]
    def fake(command,*,env,input_data=None):
        calls.append(command)
        if command[0]=='node':Path(command[command.index('--output')+1]).write_bytes(sql.read_bytes())
        if command[0]=='gpg' and '--encrypt' in command:Path(command[command.index('--output')+1]).write_bytes(b'synthetic ciphertext')
        if command[0]=='aws':
            assert command[3].endswith('.gpg') and Path(command[3]).read_bytes()==b'synthetic ciphertext'
            assert 'CLOUDFLARE_API_TOKEN' not in env
        return b''
    result=module.run_backup(env,fake)
    assert result['uploaded'] and len(calls)==4
    calls.clear()
    def fail_export(command,**kwargs):
        calls.append(command);raise RuntimeError('synthetic failure')
    try:module.run_backup(env,fail_export)
    except RuntimeError:pass
    else:raise AssertionError('Failed export accepted')
    assert len(calls)==1 and calls[0][0]=='node'
    for value in ('http://backup.invalid','https://user:secret@backup.invalid','https://backup.invalid/path'):
        try:module.settings({**env,'TNGO_BACKUP_S3_ENDPOINT':value})
        except RuntimeError:pass
        else:raise AssertionError('Invalid endpoint accepted')
print('Offline backup pipeline passed')
