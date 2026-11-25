"""Offline synthetic SQLite/object restore rehearsal; no hosted access or secrets.

Run from any directory: python3 scripts/acceptance/cp5-restore.py
Prints evidence JSON; temporary databases and fixture bytes are removed on exit.
This exercises SQLite backup/restore, not Cloudflare D1 managed recovery or R2.
"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import time
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]


def insert(db, table, values):
    for _, name, kind, required, default, _ in db.execute(f'PRAGMA table_info("{table}")'):
        if required and default is None and name not in values:
            values[name] = 0 if kind.lower() == "integer" else "fixture"
    names = ','.join(f'"{key}"' for key in values)
    db.execute(f'INSERT INTO "{table}" ({names}) VALUES ({",".join("?" for _ in values)})', list(values.values()))


def snapshot(db):
    schema = db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").fetchall()
    tables = [row[1] for row in schema if row[0] == "table"]
    rows = {table: sorted(db.execute(f'SELECT * FROM "{table}"').fetchall(), key=repr) for table in tables}
    return {"schema": schema, "rows": rows}


def main():
    with tempfile.TemporaryDirectory(prefix="tngo-cp5-") as directory:
        root = Path(directory)
        source = sqlite3.connect(root / "source.db")
        source.execute("PRAGMA foreign_keys=ON")
        migrations = sorted(ROOT.glob("drizzle/[0-9]*.sql"))
        assert migrations
        for migration in migrations:
            source.executescript(migration.read_text())
        payload = b"TNGO CP5 synthetic private restore fixture\n" * 1024
        digest = hashlib.sha256(payload).hexdigest()
        original = root / "original.bin"
        original.write_bytes(payload)
        insert(source, "organizations", dict(id="cp5_org", slug="cp5-fixture", name="CP5 fixture", kind="platform"))
        insert(source, "channels", dict(id="cp5_channel", organization_id="cp5_org", slug="cp5-fixture", name="CP5 fixture", channel_type="manufacturer"))
        insert(source, "media_assets", dict(id="cp5_asset", organization_id="cp5_org", kind="video_master", status="ready", archive_provider="r2_owned", storage_key="fixture/original.bin", byte_size=len(payload), sha256=digest))
        insert(source, "official_channel_media", dict(id="cp5_media", organization_id="cp5_org", channel_id="cp5_channel", archive_asset_id="cp5_asset", source_file_id="synthetic", media_kind="video"))
        insert(source, "audit_events", dict(id="cp5_audit", organization_id="cp5_org", action="cp5.fixture", entity_type="media_asset", entity_id="cp5_asset"))
        source.commit()
        before = snapshot(source)
        backup = sqlite3.connect(root / "backup.db")
        start = time.perf_counter()
        source.backup(backup)
        shutil.copyfile(original, root / "backup.bin")
        backup_ms = (time.perf_counter() - start) * 1000
        source.execute("UPDATE media_assets SET sha256='damaged' WHERE id='cp5_asset'")
        source.commit()
        original.unlink()
        assert snapshot(source) != before and not original.exists()
        restored = sqlite3.connect(root / "restored.db")
        start = time.perf_counter()
        backup.backup(restored)
        shutil.copyfile(root / "backup.bin", root / "restored.bin")
        restored.execute("PRAGMA foreign_keys=ON")
        assert restored.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert restored.execute("PRAGMA foreign_key_check").fetchall() == []
        assert snapshot(restored) == before
        assert hashlib.sha256((root / "restored.bin").read_bytes()).hexdigest() == digest
        assert restored.execute("SELECT inclusion_status,release_status,automatic_publish,automatic_syndication FROM official_channel_media").fetchall() == [("included_private", "draft_only", 0, 0)]
        for statement in ["UPDATE audit_events SET action='tampered'", "DELETE FROM audit_events"]:
            try:
                restored.execute(statement)
            except sqlite3.IntegrityError as error:
                assert "append-only" in str(error)
                restored.rollback()
            else:
                raise AssertionError("Restored audit trigger did not reject mutation")
        restore_ms = (time.perf_counter() - start) * 1000
        (root / "restored.bin").write_bytes(b"corrupt")
        assert hashlib.sha256((root / "restored.bin").read_bytes()).hexdigest() != digest
        def reader(_):
            connection = sqlite3.connect(f'file:{root / "restored.db"}?mode=ro', uri=True)
            timings = []
            try:
                for _ in range(25):
                    start = time.perf_counter()
                    assert connection.execute("SELECT sha256 FROM media_assets WHERE id='cp5_asset'").fetchone() == (digest,)
                    timings.append((time.perf_counter() - start) * 1000)
            finally:
                connection.close()
            return timings
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            timings = sorted(t for batch in pool.map(reader, range(4)) for t in batch)
        for db in [restored, backup, source]:
            db.close()
        print(json.dumps({
            "observedAt": datetime.now(timezone.utc).isoformat(),
            "provenance": "offline synthetic SQLite backup API and filesystem object fixture; no D1/R2 recovery claim",
            "migrations": [{"path": str(p.relative_to(ROOT)), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in migrations],
            "tablesCompared": len(before["rows"]), "schemaObjectsCompared": len(before["schema"]),
            "seededRows": 5, "objectBytes": len(payload), "objectSha256": digest,
            "checks": {name: True for name in ["sourceDamageConfirmed", "allRowsAndSchemaRestored", "integrity", "foreignKeys", "privateDefaults", "auditUpdateDenied", "auditDeleteDenied", "objectHashMatches", "objectCorruptionDetected"]},
            "backupMs": round(backup_ms, 3), "restoreAndValidationMs": round(restore_ms, 3),
            "boundedLocalReads": {"concurrency": 4, "queries": len(timings), "errors": 0, "medianMs": round(timings[49], 3), "p95Ms": round(timings[94], 3), "maxMs": round(timings[-1], 3)},
            "limits": "Small local fixture only; no production export, managed restore, object retention, HTTP load, regional/device/video performance, RPO or RTO certification. Temporary fixture files removed on exit."
        }, indent=2))


if __name__ == "__main__":
    main()
