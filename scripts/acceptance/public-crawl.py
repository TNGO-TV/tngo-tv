import concurrent.futures, json, urllib.request, urllib.parse, pathlib, sys, datetime
from html.parser import HTMLParser
class Links(HTMLParser):
 def __init__(self): super().__init__(); self.links=[]; self.ids=set()
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if 'id' in a:self.ids.add(a['id'])
  if tag=='a' and a.get('href'):self.links.append(a['href'])
origin=sys.argv[1] if len(sys.argv)>1 else 'https://tngotv.com'
assert origin == 'https://tngotv.com' or urllib.parse.urlsplit(origin).hostname in ('127.0.0.1','localhost')
output=sys.argv[2] if len(sys.argv)>2 else '/tmp/tngo-public-crawl.json'
paths=['/','/watch','/tv','/manufacturers','/academy','/academy/firearms-101','/creators','/shooting-sports','/robots.txt','/sitemap.xml','/cp2-missing-page','/manufacturers/cp2-missing','/academy/courses/cp2-missing','/academy/upcoming/cp2-missing']
seen={}; excluded=('/api/','/studio','/account','/sign-','/activate','/brand-access','/channel-access','/brand-studio','/channel-studio','/course-studio','/academy/learn','/academy/library','/academy/checkout','/academy/course-preview')
def get(path):
 try:
  try:r=urllib.request.urlopen(urllib.request.Request(origin+path,headers={'User-Agent':'TNGO-CP2-read-only-audit'}),timeout=40)
  except urllib.error.HTTPError as e:r=e
  body=r.read().decode('utf8','replace');p=Links();p.feed(body)
  return path,{'status':r.status,'finalPath':urllib.parse.urlsplit(r.url).path,'contentType':r.headers.get('Content-Type'),'robots':r.headers.get('X-Robots-Tag'),'links':p.links,'ids':sorted(p.ids),'text':body if path.endswith(('.txt','.xml')) else None}
 except Exception as e:return path,{'error':str(e)}
for depth in range(3):
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
  for path,result in pool.map(get,[p for p in paths if p not in seen]):seen[path]=result
 paths=[]
 for path,result in list(seen.items()):
  for link in result.get('links',[]):
   u=urllib.parse.urlsplit(urllib.parse.urljoin(origin+path,link))
   if u.netloc==urllib.parse.urlsplit(origin).netloc and not u.path.startswith(excluded):
    target=u.path+('?' + u.query if u.query else '')
    if target not in seen and target not in paths:paths.append(target)
 if not paths:break
broken=[]
missing=[]
for path,result in seen.items():
 for link in result.get('links',[]):
  u=urllib.parse.urlsplit(urllib.parse.urljoin(origin+path,link));key=u.path+('?' + u.query if u.query else '')
  if u.netloc==urllib.parse.urlsplit(origin).netloc and key in seen and (seen[key].get('error') or seen[key].get('status',0)>=400):broken.append({'from':path,'href':link})
  if u.netloc==urllib.parse.urlsplit(origin).netloc and u.fragment and key in seen and urllib.parse.unquote(u.fragment) not in seen[key].get('ids',[]):missing.append({'from':path,'href':link})
out={'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'provenance':'Anonymous HTTP GET; no browser interaction or mutations','origin':origin,'routes':seen,'brokenInternalLinks':broken,'missingAnchorsInServerHtml':missing}
pathlib.Path(output).write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps({'routes':{p:{k:v for k,v in r.items() if k in ('status','error')} for p,r in seen.items()},'missingAnchors':missing},indent=2))

if broken:sys.exit(1)
