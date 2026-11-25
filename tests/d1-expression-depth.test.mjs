import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';

// D1 caps SQL expression depth at 100 (SQLite's default is 1000, so node:sqlite never sees it).
// Apply every migration at D1's cap and exercise the inserts that run guarded triggers.
const script = String.raw`
import sqlite3, glob, sys
db = sqlite3.connect(':memory:')
db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 100)
for f in sorted(glob.glob('drizzle/*.sql')):
    for stmt in open(f).read().split('--> statement-breakpoint'):
        if stmt.strip(): db.executescript(stmt)
try:
    db.execute("INSERT INTO official_channel_media_editorial_versions(id,media_id,version,curated_title,channel_section,display_order,card_artwork_path,status,created_by) VALUES('e1','m1',1,'A','S',1,'/brands/archon/media/x.webp','draft','a')")
    print('inserted')
except Exception as e:
    print(e)
`;

test('editorial approval triggers compile within D1 expression depth', { skip: spawnSync('python3', ['--version']).status !== 0 && 'python3 unavailable' }, () => {
  const run = spawnSync('python3', ['-I', '-c', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /too large/);
  assert.match(run.stdout, /editorial (?:media must be|artwork must belong)/);
});
