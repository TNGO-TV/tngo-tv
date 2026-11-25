# TNGO on the Boston VPS

Boston (`ammosync-us-boston`) is TNGO's **work and test server**. The live site
`tngo.tv` stays on Cloudflare; nothing here deploys to it.

Boston also runs AmmoSync, Shot Bonus and Tervory. TNGO lives beside them
without touching them:

| TNGO piece | Where |
| --- | --- |
| Unix user | `tngo` (no sudo) |
| Code | `/srv/tngo/app` |
| Backups | `/srv/tngo/backups` |
| Private preview | `127.0.0.1:3390` (loopback only, user service `tngo-preview`) |

The shared Caddy (`ammosync-caddy`, port 443) is **not** changed. The preview is
not on the internet; open it through an SSH tunnel.

## How deploys work

1. Code is pushed to `codex/tngo-next15-integration-20261008`
   (or the workflow is run by hand from the Actions tab once it is on `main`).
2. `.github/workflows/deploy-boston.yml` copies the source to `/srv/tngo/app`
   over SSH as `tngo`.
3. `deploy/boston/remote-deploy.sh` installs dependencies (only if the lockfile
   changed), builds, restarts the preview and checks it answers on loopback only.

Until the `BOSTON_SSH_KEY` secret exists, the workflow skips without doing anything.
Boston's address and public SSH host keys are written in the workflow itself.

## One-time setup (owner)

1. On Boston, as root (`ssh …` then `su -`), save `setup-boston.sh` and run
   `bash setup-boston.sh <boston-hostname-or-ip>`. It only adds TNGO pieces.
2. In GitHub → `tngo-tv` → Settings → Secrets and variables → Actions, add one
   secret, `BOSTON_SSH_KEY`: the private key shown on the server with
   `cat /root/tngo-boston-deploy-key`. Copy it straight from the terminal into
   GitHub, never into a chat.
3. Delete the server copy of the private key: `shred -u /root/tngo-boston-deploy-key`.

## Viewing the preview

From your laptop (PowerShell), with your normal Boston login:

```
ssh -L 3390:127.0.0.1:3390 <your-usual-boston-login>
```

Then open `http://127.0.0.1:3390` in your browser while that window stays open.

## Undo

As root: `loginctl disable-linger tngo`, then remove the `tngo` user and
`/srv/tngo` if TNGO should leave Boston. Nothing else needs reverting.
