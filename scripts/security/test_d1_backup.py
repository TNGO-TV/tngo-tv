"""Small offline SQL verifier regression. HTTP/GPG coverage lives in test_d1_native_export.py."""
import importlib.util
import tempfile
from pathlib import Path

spec = importlib.util.spec_from_file_location('backup', Path(__file__).with_name('d1-backup.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    sql = root/'database.sql'
    # Triggers are restored after data; replay must not duplicate derived rows.
    sql.write_text("BEGIN;CREATE TABLE original(id INTEGER PRIMARY KEY,body TEXT);CREATE TABLE history(body TEXT);CREATE TRIGGER copied AFTER INSERT ON original BEGIN INSERT INTO history VALUES(new.body); END;INSERT INTO original VALUES(1,'neutral; text');INSERT INTO history VALUES('neutral; text');COMMIT;\n")
    proof = module.verify_restore(sql, root/'restored.sqlite')
    assert proof['integrity'] == 'ok' and proof['table_rows'] == {'history':1,'original':1}
    broken = root/'broken.sql'
    broken.write_text('BEGIN;CREATE TABLE broken(id);')
    try:
        module.verify_restore(broken, root/'broken.sqlite')
    except RuntimeError:
        pass
    else:
        raise AssertionError('Incomplete transaction accepted')
    try:
        module.run_backup({})
    except RuntimeError as error:
        assert str(error) == 'Hosted backups are disabled'
    else:
        raise AssertionError('Default-off bypassed')
print('Offline backup verifier passed')
