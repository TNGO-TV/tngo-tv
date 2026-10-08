#!/usr/bin/env python3
"""Capture TNGO's read-only backup API; verify SQLite and every R2 byte offline."""
import argparse,collections,hashlib,json,os,sqlite3,subprocess,time,urllib.request,urllib.error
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
 for entry in snapshot['schema']:
  if entry['type']=='table' and entry['name'] not in ('sqlite_sequence','sqlite_stat1') and entry['sql']:db.execute(entry['sql'])
 if any(e['name']=='sqlite_stat1' for e in snapshot['schema']):db.execute('ANALYZE sqlite_schema')
 for table in snapshot['tables']:
  columns=([{'name':table['rowid'],'hidden':0}] if table['rowid'] else [])+table['columns']
  writable=[i for i,c in enumerate(columns) if not c['hidden']]
  if table['name']=='sqlite_sequence':db.execute('DELETE FROM sqlite_sequence')
  statement='INSERT INTO '+identifier(table['name'])+'('+','.join(identifier(columns[i]['name']) for i in writable)+') VALUES('+','.join('?' for _ in writable)+')'
  db.executemany(statement,([decode(row[i]) for i in writable] for row in table['rows']))
 for entry in snapshot['schema']:
  if entry['type']!='table' and entry['sql']:db.execute(entry['sql'])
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
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):raise RuntimeError('Redirect not permitted')
def seal(source,archive,key):
 gh=archive.parent/'gpg';gh.mkdir(mode=0o700,exist_ok=True)
 hashes={str(f.relative_to(source)):digest(f) for f in source.rglob('*') if f.is_file()}
 (source/'FILE-HASHES.json').write_text(json.dumps(hashes,indent=2))
 tar=subprocess.Popen(['tar','-cf','-','-C',str(source),'.'],stdout=subprocess.PIPE)
 encrypted=subprocess.run(['gpg','--homedir',str(gh),'--batch','--no-symkey-cache','--pinentry-mode','loopback','--passphrase-file',str(key),'--symmetric','--cipher-algo','AES256','--output',str(archive)],stdin=tar.stdout,stderr=subprocess.PIPE);tar.stdout.close()
 if tar.wait()!=0 or encrypted.returncode:raise RuntimeError('Encryption failed')
 extraction=archive.parent/(archive.stem+'-verified');extraction.mkdir(mode=0o700)
 decrypt=subprocess.Popen(['gpg','--homedir',str(gh),'--batch','--no-symkey-cache','--pinentry-mode','loopback','--passphrase-file',str(key),'--decrypt',str(archive)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
 unpack=subprocess.run(['tar','-xf','-','-C',str(extraction)],stdin=decrypt.stdout,stderr=subprocess.PIPE);decrypt.stdout.close()
 if unpack.returncode or decrypt.wait()!=0:raise RuntimeError('Archive restore failed')
 if any(digest(extraction/f)!=h for f,h in hashes.items()):raise RuntimeError('Decrypted hash mismatch')
 return {'archive':archive.name,'bytes':archive.stat().st_size,'sha256':digest(archive),'decrypted_files_match':True,'files':len(hashes)}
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
     if response.headers.get('x-backup-version')!=obj['version'] or int(response.headers.get('x-backup-offset','-1'))!=offset:raise RuntimeError('Object version or range changed')
     for block in iter(lambda:response.read(1048576),b''):output.write(block);received+=len(block)
    if received!=length:raise RuntimeError('Incomplete object byte range')
  if file.stat().st_size!=obj['size']:raise RuntimeError('Object size mismatch')
  manifest.append({'metadata':obj,'file':str(file.relative_to(source)),'sha256':digest(file)})
  print('Captured object',index+1,'of',len(objects),flush=True)
 save('objects.json',manifest)
 snapshot=read('database');save('database.json',snapshot);print('Database snapshot captured',flush=True)
 if inventory()!=objects:raise RuntimeError('Inventory changed during capture')
 verification=restore_database(snapshot,source/'restored.sqlite')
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
