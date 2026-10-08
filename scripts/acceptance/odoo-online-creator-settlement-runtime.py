"""Disposable native bridge acceptance only. No real tenant access, no host ports."""
from pathlib import Path
import json, subprocess, time
ROOT=Path(__file__).resolve().parents[2]
PREFIX="tngo-settlement-online20-20261008-"
IMAGE="docker.io/library/odoo@sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e"
DB="tngo_creator_online20_acceptance"
LOG=ROOT/".sites-runtime/creator-native20/settlement-bridge"
LOG.mkdir(parents=True,exist_ok=True)
def run(args,**kw):
    return subprocess.run(args,check=True,**kw)
existing=subprocess.check_output(["docker","ps","-a","--format","{{.Names}}"],text=True).splitlines()
if any(n.startswith(PREFIX) for n in existing):raise RuntimeError("Existing disposable resources must be inspected first")
run(["docker","network","create","--internal",PREFIX+"net"],stdout=subprocess.DEVNULL)
for name in ["dbdata","data"]:run(["docker","volume","create",PREFIX+name],stdout=subprocess.DEVNULL)
run(["docker","run","-d","--name",PREFIX+"db","--network",PREFIX+"net","--network-alias","db","--cpus","0.5","--memory","512m",
 "-e","POSTGRES_USER=odoo","-e","POSTGRES_PASSWORD=synthetic_creator_acceptance","-e","POSTGRES_DB=postgres",
 "-v",PREFIX+"dbdata:/var/lib/postgresql/data","postgres:16-alpine"],stdout=subprocess.DEVNULL)
for _ in range(30):
    if subprocess.run(["docker","exec",PREFIX+"db","pg_isready","-h","127.0.0.1","-U","odoo"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:break
    time.sleep(1)
else:raise RuntimeError("Disposable Postgres not ready")
base=["docker","run","-e","HOST=db","-e","USER=odoo","-e","PASSWORD=synthetic_creator_acceptance","--network",PREFIX+"net","--cpus","2","--memory","2g","-v",PREFIX+"data:/var/lib/odoo",
 "-v",str(ROOT/"integrations/odoo/online")+":/tngo-source:ro","-v",str(ROOT/"scripts/acceptance")+":/tngo-tests:ro",IMAGE]
odoo=["--db_host=db","--db_user=odoo","--db_password=synthetic_creator_acceptance","--database="+DB,"--no-database-list","--max-cron-threads=0","--without-demo=all"]
with (LOG/"init.log").open("w") as output:
    run(base[:2]+["--name",PREFIX+"init"]+base[2:]+["odoo",*odoo,"--init=base,account,website_sale,base_import_module","--stop-after-init","--http-interface=127.0.0.1"],stdout=output,stderr=subprocess.STDOUT)
with (LOG/"http-fixture.log").open("w") as output:
    run(base[:2]+["-i","--name",PREFIX+"http-fixture"]+base[2:]+["odoo","shell",*odoo,"--no-http"],input='exec(compile(open("/tngo-tests/odoo-online-creator-settlement-http-fixture.py").read(),"fixture","exec"))',text=True,stdout=output,stderr=subprocess.STDOUT)
run(base[:2]+["-d","--name",PREFIX+"runtime"]+base[2:]+["odoo",*odoo,"--http-interface=127.0.0.1","--http-port=8069"],stdout=subprocess.DEVNULL)
print("Creator native bridge runtime ready; synthetic private credential stays in disposable volume.")
