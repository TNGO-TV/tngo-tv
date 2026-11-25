#!/usr/bin/env python3
"""Capture TNGO's read-only backup API; verify SQLite and every R2 byte offline."""
import argparse,collections,datetime,hashlib,importlib.util,json,os,re,sqlite3,subprocess,tempfile,time,urllib.request,urllib.error
from pathlib import Path

def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as stream:
  for block in iter(lambda:stream.read(1048576),b''):h.update(block)
 return h.hexdigest()
def identifier(text):return '"'+text.replace('"','""')+'"'
def decode(pair):
 kind,value=pair
 return {'integer':lambda:int(value),'real':lambda:float(value),'blob':lambda:bytes.fromhex(value),'null':lambda:None,'text':lambda:value}[kind]()
def restore_database(snapshot,target):
 if target.exists():raise RuntimeError('Restore destination exists')
 db=sqlite3.connect(target);db.execute('PRAGMA foreign_keys=OFF')
 derived=snapshot.get('derived_indexes',[])
 derived_shadows={index['name']+suffix for index in derived for suffix in ('_data','_idx','_docsize','_config')}
 for entry in snapshot['schema']:
  if entry['type']=='table' and entry['name'] not in ('sqlite_sequence','sqlite_stat1') and entry['name'] not in derived_shadows and entry['sql']:db.execute(entry['sql'])
 if any(e['name']=='sqlite_stat1' for e in snapshot['schema']):db.execute('ANALYZE sqlite_schema')
 for table in snapshot['tables']:
  columns=([{'name':table['rowid'],'hidden':0}] if table['rowid'] else [])+table['columns']
  writable=[i for i,c in enumerate(columns) if not c['hidden']]
  if table['name']=='sqlite_sequence':db.execute('DELETE FROM sqlite_sequence')
  statement='INSERT INTO '+identifier(table['name'])+'('+','.join(identifier(columns[i]['name']) for i in writable)+') VALUES('+','.join('?' for _ in writable)+')'
  db.executemany(statement,([decode(row[i]) for i in writable] for row in table['rows']))
 for entry in snapshot['schema']:
  if entry['type']!='table' and entry['sql']:db.execute(entry['sql'])
 # External-content FTS5 indexes are exported as schema only and rebuilt from their content table.
 for index in derived:db.execute('INSERT INTO '+identifier(index['name'])+'('+identifier(index['name'])+") VALUES('rebuild')")
 db.commit()
 schema=[dict(zip(('type','name','tbl_name','sql'),row)) for row in db.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name')]
 if schema!=snapshot['schema']:raise RuntimeError('Schema mismatch')
 for table in snapshot['tables']:
  names=([table['rowid']] if table['rowid'] else [])+[c['name'] for c in table['columns']]
  actual=collections.Counter(db.execute('SELECT '+','.join(identifier(n) for n in names)+' FROM '+identifier(table['name'])))
  expected=collections.Counter(tuple(decode(cell) for cell in row) for row in table['rows'])
  if actual!=expected:raise RuntimeError('Cell mismatch')
  classes=collections.Counter(db.execute('SELECT '+','.join('typeof('+identifier(n)+')' for n in names)+' FROM '+identifier(table['name'])))
  if classes!=collections.Counter(tuple(c[0] for c in row) for row in table['rows']):raise RuntimeError('Storage class mismatch')
 integrity=db.execute('PRAGMA integrity_check').fetchall();foreign_keys=db.execute('PRAGMA foreign_key_check').fetchall();db.close()
 if integrity!=[('ok',)] or foreign_keys:raise RuntimeError('Restored database integrity failed')
 return {'tables':len(snapshot['tables']),'rows':sum(len(t['rows']) for t in snapshot['tables']),'schema_match':True,'cells_match':True,'storage_classes_match':True,'integrity':'ok','foreign_keys':'ok'}

class OriginalCustodyError(RuntimeError):
 """A captured recovery artifact cannot prove an independently retained original."""
 def __init__(self,code):self.code=code;super().__init__(code)

def snapshot_records(snapshot):
 tables={}
 for table in snapshot['tables']:
  names=([table['rowid']] if table['rowid'] else [])+[c['name'] for c in table['columns']]
  tables[table['name']]=[dict(zip(names,map(decode,row))) for row in table['rows']]
 return tables


def verify_legacy_originals(tables,objects,source):
 """Verify legacy owner-controlled archive bytes using their existing upload evidence.

 This never promotes a Stream export or claims a source that has no recorded
 provenance. Incomplete historical records remain gaps; contradictory verified
 records fail recovery instead of yielding an authoritative success receipt.
 """
 def fail(code):raise OriginalCustodyError('LEGACY_'+code)
 def sha(value):return isinstance(value,str) and re.fullmatch('[a-f0-9]{64}',value) is not None
 checked=[];gaps=[]
 for asset in tables.get('media_assets',[]):
  if asset.get('archive_provider') not in ('r2_owned','r2_private_test') or asset.get('kind') not in ('video','video_master','stream_source'):continue
  rows=[u for u in tables.get('media_uploads',[]) if u.get('asset_id')==asset['id']]
  if len(rows)>1:fail('UPLOAD_IDENTITY_AMBIGUOUS')
  upload=rows[0] if rows else None
  if not upload or upload.get('status')!='archive_validated' or upload.get('archive_verification_status')!='verified':
   gaps.append({'asset_id':asset['id'],'organization_id':asset['organization_id'],'reason':'legacy_archive_evidence_incomplete'});continue
  identity=('organization_id','storage_key','byte_size','filename','mime_type')
  if (any(upload.get(k)!=asset.get(k) for k in identity)
      or not upload.get('initiated_by') or not upload.get('archive_verified_at') or not upload.get('archive_etag')
      or not isinstance(asset.get('byte_size'),int) or isinstance(asset['byte_size'],bool) or not 1<=asset['byte_size']<=21474836480
      or not asset.get('storage_key')
      or not any(c.get('id')==upload.get('channel_id') and c.get('organization_id')==asset['organization_id'] for c in tables.get('channels',[]))):
   fail('UPLOAD_IDENTITY_MISMATCH')
  media=next((m for m in tables.get('official_channel_media',[]) if m.get('id')==upload.get('target_media_id')),None)
  if (not media or media.get('organization_id')!=asset['organization_id'] or media.get('channel_id')!=upload['channel_id']
      or media.get('archive_asset_id')!=asset['id'] or media.get('media_kind')!='video'):
   fail('TARGET_IDENTITY_MISMATCH')
  provenance=upload.get('intake_source')
  if provenance not in ('owner_assisted','legacy_exact_attachment','tngo_portal','drive_cloud_migration'):fail('PROVENANCE_INVALID')
  captured=objects.get(asset['storage_key'])
  if not captured:fail('CAPTURE_MISSING')
  metadata=captured['metadata'];custom=metadata.get('customMetadata',{})
  if (metadata.get('etag')!=upload['archive_etag'] or metadata.get('size')!=asset['byte_size']
      or not isinstance(metadata.get('version'),str) or not metadata['version'] or not isinstance(custom,dict)
      or custom.get('organization')!=asset['organization_id'] or custom.get('channel')!=upload['channel_id'] or custom.get('asset')!=asset['id']
      or (custom.get('targetMedia')!=upload['target_media_id'] and not (provenance=='legacy_exact_attachment' and not custom.get('targetMedia')))):
   fail('CAPTURE_IDENTITY_MISMATCH')
  relative=captured.get('file')
  if not isinstance(relative,str):fail('CAPTURE_FILE_INVALID')
  relative=Path(relative)
  if relative.is_absolute() or not relative.parts or any(p in ('..','.') for p in relative.parts):fail('CAPTURE_FILE_INVALID')
  file=source
  for component in relative.parts:
   file=file/component
   if file.is_symlink():fail('CAPTURE_FILE_INVALID')
  try:
   if not file.resolve(strict=True).is_relative_to(source) or not file.is_file():fail('CAPTURE_FILE_INVALID')
  except OSError:fail('CAPTURE_MISSING')
  if file.stat().st_size!=asset['byte_size']:fail('CAPTURE_SIZE_MISMATCH')
  full_sha=digest(file)
  if full_sha!=captured.get('sha256'):fail('CAPTURE_FILE_DIGEST_MISMATCH')
  full_evidence=[value for value in (asset.get('sha256'),upload.get('client_sha256')) if value is not None]
  if any(not sha(value) or value!=full_sha for value in full_evidence):fail('CAPTURE_CHECKSUM_MISMATCH')
  manifest_sha=upload.get('integrity_manifest_sha256')
  parts=[p for p in tables.get('media_upload_parts',[]) if p.get('upload_id')==upload['id']]
  if manifest_sha is not None or parts:
   size=upload.get('part_size')
   if not sha(manifest_sha) or type(size)!=int or not 1<=size<=8388608:fail('PART_EVIDENCE_INVALID')
   total=(asset['byte_size']+size-1)//size
   if any(type(p.get('part_number'))!=int for p in parts):fail('PART_EVIDENCE_INVALID')
   parts.sort(key=lambda p:p['part_number'])
   if (upload.get('total_parts')!=total or len(parts)!=total
       or any(p['part_number']!=i+1 or p.get('byte_size')!=min(size,asset['byte_size']-i*size)
        or not sha(p.get('sha256')) or not p.get('archive_verified_at') for i,p in enumerate(parts))):fail('PART_EVIDENCE_INVALID')
   rebuilt=[]
   with file.open('rb') as stream:
    for part in parts:
     data=stream.read(part['byte_size']);part_sha=hashlib.sha256(data).hexdigest()
     if len(data)!=part['byte_size'] or part_sha!=part['sha256']:fail('CAPTURE_PART_CHECKSUM_MISMATCH')
     # Match the existing complete route's ordered JSON representation exactly.
     rebuilt.append({'partNumber':part['part_number'],'sha256':part_sha,'byteSize':part['byte_size']})
    if stream.read(1):fail('CAPTURE_SIZE_MISMATCH')
   if hashlib.sha256(json.dumps(rebuilt,separators=(',',':')).encode()).hexdigest()!=manifest_sha:fail('CAPTURE_MANIFEST_MISMATCH')
  elif not full_evidence:fail('INTEGRITY_EVIDENCE_MISSING')
  drive=None
  if provenance=='drive_cloud_migration':
   candidates=[d for d in tables.get('drive_transfer_items',[]) if d.get('upload_id')==upload['id']]
   if len(candidates)!=1:fail('DRIVE_PROVENANCE_INVALID')
   drive=candidates[0]
   if (drive.get('organization_id')!=asset['organization_id'] or drive.get('channel_id')!=upload['channel_id'] or drive.get('media_id')!=media['id']
       or media.get('source_provider')!='google_drive' or drive.get('source_file_id')!=media.get('source_file_id') or not drive.get('source_file_id')
       or drive.get('source_path')!=media.get('source_path') or not isinstance(drive.get('source_filename'),str) or not drive['source_filename']
       or not isinstance(drive.get('source_path'),str) or not (drive['source_path']==drive['source_filename'] or drive['source_path'].endswith('/'+drive['source_filename']))
       or not sha(manifest_sha) or not parts
       or not isinstance(drive.get('source_revision_id'),str) or not drive['source_revision_id']
       or not sha(drive.get('source_snapshot_sha256')) or drive.get('source_content_sha256')!=full_sha or drive.get('sha256')!=full_sha
       or drive.get('archive_object_version')!=metadata['version'] or drive.get('archive_manifest_sha256')!=manifest_sha
       or drive.get('byte_size')!=asset['byte_size'] or drive.get('mime_type')!=asset['mime_type']
       or drive.get('hashed_bytes')!=asset['byte_size'] or drive.get('transferred_bytes')!=asset['byte_size'] or drive.get('hashed_parts')!=len(parts)
       or drive.get('status') not in ('archived_private','rights_hold')):
    fail('DRIVE_PROVENANCE_INVALID')
   path='/'+str(drive['source_path']).replace('\\','/').lower()+'/'
   if ('/01. strategy/' in path or 'letter of demand edco services (pty) ltd' in str(drive['source_filename']).lower()
       or drive['source_file_id'] in ('1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg','1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z')):
    fail('DRIVE_SOURCE_EXCLUDED')
  checked.append({'asset_id':asset['id'],'upload_id':upload['id'],'organization_id':asset['organization_id'],
   'channel_id':upload['channel_id'],'target_media_id':media['id'],'actor':upload['initiated_by'],'storage_key':asset['storage_key'],
   'source_object_etag':upload['archive_etag'],'captured_object_version':metadata['version'],'file':str(relative),'byte_size':asset['byte_size'],
   'checksum_algorithm':'legacy_part_sha256_manifest_v1' if manifest_sha else 'sha256','checksum':manifest_sha or full_sha,
   'restored_file_sha256':full_sha,'verified_parts':len(parts),'source_provenance':provenance,'source_verified_at':upload['archive_verified_at'],
   **({'drive_source_revision':drive['source_revision_id'],'drive_source_snapshot_sha256':drive['source_snapshot_sha256']} if drive else {})})
 return checked,gaps

def verify_original_custody(snapshot,manifest,source):
 """Rehash owner-captured bytes against immutable original receipts, not provider exports.

 ETags and object versions identify the captured object. They are never treated as
 a content checksum. The saved SHA256 part manifest is separate from whole-file SHA256.
 No network request, provider allocation or source object mutation occurs here.
 """
 def fail(code):raise OriginalCustodyError(code)
 tables=snapshot_records(snapshot)
 objects={}
 for item in manifest:
  key=item.get('metadata',{}).get('key')
  if not isinstance(key,str) or key in objects:fail('ORIGINAL_CAPTURE_OBJECT_DUPLICATE')
  objects[key]=item
 originals=tables.get('media_original_uploads',[])
 receipts=tables.get('media_original_receipts',[])
 parts=tables.get('media_original_parts',[])
 deliveries=tables.get('media_original_deliveries',[])
 uploads={row['id']:row for row in originals}
 if len(uploads)!=len(originals):fail('ORIGINAL_UPLOAD_ID_DUPLICATE')
 receipt_ids={row['original_id'] for row in receipts}
 if len(receipt_ids)!=len(receipts):fail('ORIGINAL_RECEIPT_DUPLICATE')
 if any(row['status']=='verified' and row['id'] not in receipt_ids for row in originals):
  fail('ORIGINAL_RECEIPT_MISSING')
 checked=[]
 source=source.resolve(strict=True)
 for receipt in receipts:
  original=uploads.get(receipt['original_id'])
  identity=['organization_id','scope_kind','scope_id','actor','storage_key','object_etag','byte_size','filename','mime_type','verified_at']
  if not original or original['status']!='verified' or any(original.get(k)!=receipt.get(k) for k in identity):
   fail('ORIGINAL_RECEIPT_IDENTITY_MISMATCH')
  if (receipt.get('checksum_algorithm')!='sha256_part_manifest_v1'
      or receipt.get('provenance')!='authenticated_browser_original'
      or not isinstance(receipt.get('checksum'),str) or not re.fullmatch('[a-f0-9]{64}',receipt['checksum'])
      or receipt['checksum']!=original.get('manifest_sha256')
      or original.get('part_size')!=8388608
      or not isinstance(receipt['byte_size'],int) or isinstance(receipt['byte_size'],bool)
      or not 1<=receipt['byte_size']<=21474836480):
   fail('ORIGINAL_RECEIPT_INTEGRITY_INVALID')
  captured=objects.get(receipt['storage_key'])
  if not captured:fail('ORIGINAL_CAPTURE_MISSING')
  metadata=captured['metadata'];custom=metadata.get('customMetadata',{})
  expected={'organization':receipt['organization_id'],'original':receipt['original_id'],'scopeKind':receipt['scope_kind'],'scopeId':receipt['scope_id']}
  if (metadata.get('etag')!=receipt['object_etag'] or metadata.get('size')!=receipt['byte_size']
      or not isinstance(metadata.get('version'),str) or not metadata['version']
      or not isinstance(custom,dict) or any(custom.get(k)!=v for k,v in expected.items())):
   fail('ORIGINAL_CAPTURE_IDENTITY_MISMATCH')
  relative=captured.get('file')
  if not isinstance(relative,str):fail('ORIGINAL_CAPTURE_FILE_INVALID')
  relative=Path(relative)
  if relative.is_absolute() or not relative.parts or any(p in ('..','.') for p in relative.parts):
   fail('ORIGINAL_CAPTURE_FILE_INVALID')
  file=source
  for component in relative.parts:
   file=file/component
   if file.is_symlink():fail('ORIGINAL_CAPTURE_FILE_INVALID')
  try:
   if not file.resolve(strict=True).is_relative_to(source) or not file.is_file():fail('ORIGINAL_CAPTURE_FILE_INVALID')
  except OSError:fail('ORIGINAL_CAPTURE_MISSING')
  expected_parts=sorted((p for p in parts if p['original_id']==receipt['original_id']),key=lambda p:p['part_number'])
  total=(receipt['byte_size']+original['part_size']-1)//original['part_size']
  if (original.get('total_parts')!=total or len(expected_parts)!=total
      or any(p['part_number']!=i+1 or p['byte_size']!=min(original['part_size'],receipt['byte_size']-i*original['part_size'])
             or not p.get('verified_at') or not isinstance(p.get('sha256'),str) or not re.fullmatch('[a-f0-9]{64}',p['sha256'])
             for i,p in enumerate(expected_parts))):
   fail('ORIGINAL_PART_EVIDENCE_INVALID')
  full=hashlib.sha256();verified_parts=[]
  with file.open('rb') as stream:
   for part in expected_parts:
    data=stream.read(part['byte_size'])
    part_sha=hashlib.sha256(data).hexdigest()
    if len(data)!=part['byte_size'] or part_sha!=part['sha256']:fail('ORIGINAL_CAPTURE_CHECKSUM_MISMATCH')
    full.update(data)
    verified_parts.append({'partNumber':part['part_number'],'byteSize':part['byte_size'],'sha256':part_sha})
   if stream.read(1):fail('ORIGINAL_CAPTURE_SIZE_MISMATCH')
  whole_sha=full.hexdigest()
  if whole_sha!=captured.get('sha256'):fail('ORIGINAL_CAPTURE_FILE_DIGEST_MISMATCH')
  rebuilt={'algorithm':'sha256_part_manifest_v1','byteSize':receipt['byte_size'],'partSize':original['part_size'],'parts':verified_parts}
  manifest_sha=hashlib.sha256(json.dumps(rebuilt,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
  if manifest_sha!=receipt['checksum']:fail('ORIGINAL_CAPTURE_MANIFEST_MISMATCH')
  checked.append({'original_id':receipt['original_id'],'organization_id':receipt['organization_id'],
   'scope_kind':receipt['scope_kind'],'scope_id':receipt['scope_id'],'actor':receipt['actor'],
   'storage_key':receipt['storage_key'],'source_object_etag':receipt['object_etag'],'captured_object_version':metadata['version'],
   'file':str(relative),'byte_size':receipt['byte_size'],'checksum_algorithm':receipt['checksum_algorithm'],
   'checksum':manifest_sha,'restored_file_sha256':whole_sha,'verified_parts':len(verified_parts),
   'source_provenance':receipt['provenance'],'source_verified_at':receipt['verified_at']})
 assets=tables.get('media_assets',[])
 asset_index={(a['organization_id'],a['id']):a for a in assets}
 receipt_index={r['original_id']:r for r in receipts}
 matched=set();associated=set()
 for delivery in deliveries:
  key=(delivery['organization_id'],delivery['asset_id']);associated.add(key)
  asset=asset_index.get(key);receipt=receipt_index.get(delivery['original_id'])
  if not asset or not receipt or receipt['organization_id']!=delivery['organization_id']:continue
  if (delivery.get('provider')!='cloudflare_stream' or delivery.get('status')!='accepted'
      or not asset.get('provider_asset_id') or delivery.get('provider_asset_id')!=asset['provider_asset_id']):continue
  if any(asset.get(k)!=receipt[k] for k in ('filename','mime_type','byte_size')):continue
  if receipt['scope_kind']=='channel':
   linked=any(u.get('asset_id')==asset['id'] and u.get('organization_id')==receipt['organization_id']
    and u.get('channel_id')==receipt['scope_id'] and u.get('initiated_by')==receipt['actor'] for u in tables.get('media_uploads',[]))
  elif receipt['scope_kind']=='course':
   linked=any(u.get('asset_id')==asset['id'] and u.get('organization_id')==receipt['organization_id']
    and u.get('course_id')==receipt['scope_id'] and u.get('created_by')==receipt['actor'] for u in tables.get('academy_media_uploads',[]))
  else:linked=False
  if linked:matched.add(key)
 gaps=[{'asset_id':a['id'],'organization_id':a['organization_id'],
        'reason':'retained_original_binding_unverified' if (a['organization_id'],a['id']) in associated else 'provider_only_original_missing'}
       for a in assets if a.get('archive_provider')=='cloudflare_stream' and (a['organization_id'],a['id']) not in matched]
 legacy,legacy_gaps=verify_legacy_originals(tables,objects,source)
 gaps.extend(legacy_gaps)
 spec=importlib.util.spec_from_file_location('broadcast_custody',Path(__file__).with_name('broadcast-backup-custody.py'))
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
 try:broadcast_receipts,broadcasts=module.verify_broadcast_custody(tables,objects,source)
 except module.BroadcastCustodyError as error:raise OriginalCustodyError(str(error)) from None
 return {'format':'tngo-original-custody-v1','checked_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
  'broadcast_verified_sessions':len(broadcast_receipts),'broadcast_verified_bytes':sum(r['byte_size'] for r in broadcast_receipts),'broadcast_receipts':broadcast_receipts,
  'verified_originals':len(checked),'verified_bytes':sum(r['byte_size'] for r in checked),'receipts':checked,
  'legacy_verified_originals':len(legacy),'legacy_verified_bytes':sum(r['byte_size'] for r in legacy),'legacy_receipts':legacy,
  'pending_originals':sum(r['status']!='verified' for r in originals),
  'historical_gaps':gaps,'live_capture_gaps':broadcasts,
  'full_original_coverage':not gaps and not broadcasts and bool(checked or legacy) and all(r['status']=='verified' for r in originals),
  'second_cloud_replication_verified':False,
  'scope':'Offline owner-captured objects verified against the same captured database; not live provider or regional acceptance.'}

class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):raise RuntimeError('Redirect not permitted')
def seal(source,archive,key):
 # Keep the homedir on a short disk-backed path (AF_UNIX ~108).
 # Shared /tmp can exhaust its per-user tmpfs quota even with free disk space.
 # cloud-verify sets TMPDIR to a deep .sites-runtime path that breaks gpg-agent.
 gh=Path(tempfile.mkdtemp(prefix='tngo-gpg-', dir='/var/tmp'));os.chmod(gh,0o700)
 try:
  hashes={str(f.relative_to(source)):digest(f) for f in source.rglob('*') if f.is_file()}
  (source/'FILE-HASHES.json').write_text(json.dumps(hashes,indent=2))
  tar=subprocess.Popen(['tar','-cf','-','-C',str(source),'.'],stdout=subprocess.PIPE)
  gpg_env={**os.environ,'GPG_AGENT_INFO':'','GNUPGHOME':str(gh)}
  encrypted=subprocess.run(['gpg','--homedir',str(gh),'--batch','--no-tty','--no-symkey-cache','--pinentry-mode','loopback','--passphrase-file',str(key),'--symmetric','--cipher-algo','AES256','--output',str(archive)],stdin=tar.stdout,stderr=subprocess.PIPE,env=gpg_env);tar.stdout.close()
  tar_rc=tar.wait()
  # tar may exit 141 (SIGPIPE) once gpg closes stdin after a successful seal — that is fine.
  if encrypted.returncode or not archive.is_file() or archive.stat().st_size<=0:
   detail=(encrypted.stderr or b'').decode('utf-8','replace')[:600]
   raise RuntimeError(f'Encryption failed (gpg={encrypted.returncode} tar={tar_rc}): {detail}')
  if tar_rc not in (0,141):
   raise RuntimeError(f'Archive packing failed (tar={tar_rc})')
  extraction=archive.parent/(archive.stem+'-verified');extraction.mkdir(mode=0o700)
  decrypt=subprocess.Popen(['gpg','--homedir',str(gh),'--batch','--no-tty','--no-symkey-cache','--pinentry-mode','loopback','--passphrase-file',str(key),'--decrypt',str(archive)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,env=gpg_env)
  unpack=subprocess.run(['tar','-xf','-','-C',str(extraction)],stdin=decrypt.stdout,stderr=subprocess.PIPE);decrypt.stdout.close()
  if unpack.returncode or decrypt.wait()!=0:raise RuntimeError('Archive restore failed')
  if any(digest(extraction/f)!=h for f,h in hashes.items()):raise RuntimeError('Decrypted hash mismatch')
  custody=verify_original_custody(json.loads((extraction/'database.json').read_text()),json.loads((extraction/'objects.json').read_text()),extraction)
  return {'archive':archive.name,'bytes':archive.stat().st_size,'sha256':digest(archive),'decrypted_files_match':True,'files':len(hashes),'restored_original_receipts_verified':custody['verified_originals'],'restored_original_bytes_verified':custody['verified_bytes'],'restored_legacy_originals_verified':custody['legacy_verified_originals'],'restored_legacy_original_bytes_verified':custody['legacy_verified_bytes']}
 finally:
  subprocess.run(['rm','-rf',str(gh)],check=False)


def capture(args):
 os.umask(0o077);args.output.mkdir(mode=0o700);source=args.output/'isolated-restore';source.mkdir(mode=0o700)
 control=json.loads(args.control.read_text());opener=urllib.request.build_opener(NoRedirect())
 def call(action,**fields):
  for attempt in range(3):
   try:return opener.open(urllib.request.Request(args.url,data=json.dumps({'action':action,**fields}).encode(),headers={'User-Agent':'TNGO-Owner-Recovery/1.0','Content-Type':'application/json','x-owner-backup-token':control['token']}),timeout=60)
   except urllib.error.HTTPError as error:
    (source/f'{action}-error-{attempt}.txt').write_bytes(error.read())
    print(action,'HTTP',error.code,'attempt',attempt+1,flush=True)
    if error.code not in (500,502,503,504) or attempt==2:raise
   except TimeoutError:
    if attempt==2:raise
   time.sleep(1)
 def read(action,**fields):
  with call(action,**fields) as response:
   if 'no-store' not in response.headers.get('Cache-Control',''):raise RuntimeError('Response is not private')
   return json.load(response)
 def save(name,value):(source/name).write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')))
 def inventory():
  result=[];cursor=None;seen=set()
  while True:
   page=read('objects',**({'cursor':cursor} if cursor else {}));result.extend(page['objects'])
   if not page['truncated']:break
   cursor=page.get('cursor')
   if not cursor or cursor in seen:raise RuntimeError('Invalid pagination')
   seen.add(cursor)
  if len(result)!=len({o['key'] for o in result}):raise RuntimeError('Duplicate object keys')
  return sorted(result,key=lambda o:o['key'])
 read('health');runtime=read('runtime');save('runtime.json',runtime)
 if set(runtime['values'])!=set(control['configuration_keys']):raise RuntimeError('Configuration coverage mismatch')
 print('Runtime configuration captured',flush=True)
 objects=inventory();save('inventory-before.json',objects);print('Inventory:',len(objects),'objects,',sum(o['size'] for o in objects),'bytes',flush=True)
 (source/'objects').mkdir();manifest=[]
 for index,obj in enumerate(objects):
  file=source/'objects'/f'{index:08d}.bin'
  with file.open('xb') as output:
   for offset in range(0,obj['size'],16777216):
    length=min(16777216,obj['size']-offset);received=0
    with call('object',key=obj['key'],etag=obj['etag'],version=obj['version'],offset=offset,length=length) as response:
     if (response.headers.get('x-backup-version')!=obj['version'] or response.headers.get('x-backup-etag')!=obj['etag']
         or int(response.headers.get('x-backup-offset','-1'))!=offset
         or int(response.headers.get('Content-Length','-1'))!=length
         or 'no-store' not in response.headers.get('Cache-Control','')):
      raise RuntimeError('Object identity or range changed')
     for block in iter(lambda:response.read(1048576),b''):
      if received+len(block)>length:raise RuntimeError('Object byte range exceeded bound')
      output.write(block);received+=len(block)
    if received!=length:raise RuntimeError('Incomplete object byte range')
  if file.stat().st_size!=obj['size']:raise RuntimeError('Object size mismatch')
  manifest.append({'metadata':obj,'file':str(file.relative_to(source)),'sha256':digest(file)})
  print('Captured object',index+1,'of',len(objects),flush=True)
 save('objects.json',manifest)
 snapshot=read('database');save('database.json',snapshot);print('Database snapshot captured',flush=True)
 if inventory()!=objects:raise RuntimeError('Inventory changed during capture')
 verification=restore_database(snapshot,source/'restored.sqlite')
 custody=verify_original_custody(snapshot,manifest,source)
 save('ORIGINAL-CUSTODY-VERIFICATION.json',custody)
 verification.update(broadcast_sessions_verified=custody['broadcast_verified_sessions'],broadcast_bytes_verified=custody['broadcast_verified_bytes'],legacy_originals_verified=custody['legacy_verified_originals'],legacy_original_bytes_verified=custody['legacy_verified_bytes'],original_receipts_verified=custody['verified_originals'],original_bytes_verified=custody['verified_bytes'],historical_original_gaps=len(custody['historical_gaps']),live_capture_gaps=len(custody['live_capture_gaps']),full_original_coverage=custody['full_original_coverage'],second_cloud_replication_verified=False)
 by_key={o['metadata']['key']:o for o in manifest};references=[];missing=[];hash_mismatches=[]
 for table in snapshot['tables']:
  if table['name']!='media_assets':continue
  columns=([table['rowid']] if table['rowid'] else [])+[c['name'] for c in table['columns']]
  for cells in table['rows']:
   row=dict(zip(columns,map(decode,cells)));key=row.get('storage_key')
   if not key:continue
   record={'id':row.get('id'),'storage_key':key,'status':row.get('status'),'archive_provider':row.get('archive_provider'),'captured':key in by_key};references.append(record)
   if row.get('status')=='ready' and row.get('archive_provider') in ('r2_owned','r2_private_test'):
    if key not in by_key:missing.append(record)
    elif row.get('sha256') and row['sha256'].lower()!=by_key[key]['sha256']:hash_mismatches.append(record)
 save('database-file-references.json',references)
 verification.update(objects=len(objects),object_bytes=sum(o['size'] for o in objects),missing_ready_objects=len(missing),media_hash_mismatches=len(hash_mismatches),runtime_keys=sorted(runtime['values']),excluded_provider_internal=snapshot.get('excluded_provider_internal',[]))
 save('APPLICATION-VERIFICATION.json',verification)
 if missing or hash_mismatches:raise RuntimeError('Application media references failed verification')
 verification['encrypted_archive']=seal(source,args.output/'TNGO-Application-Recovery.tar.gpg',args.key)
 verification['application_recovery_verified']=True;verification['full_production_recovery_complete']=False
 (args.output/'VERIFICATION.json').write_text(json.dumps(verification,indent=2));print(json.dumps(verification),flush=True)
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--url',required=True);parser.add_argument('--control',type=Path,required=True);parser.add_argument('--key',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
 try:capture(parser.parse_args())
 except Exception as error:print('Capture failed:',type(error).__name__,str(error)[:120],flush=True);raise SystemExit(1)
