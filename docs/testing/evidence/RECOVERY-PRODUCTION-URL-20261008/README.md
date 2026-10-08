# Approved recovery URL repair

Only the hardcoded host in the two existing installed recovery scripts changed from tngotv.com to tngo.tv. Authentication was verified with a read-only GET before either edit. Credentials, permissions, services, five-minute timers and request bounds were unchanged. No manual POST, restart, DNS change, remote-control activation or next15 deployment occurred.

The first scheduled15:47UTC recovery succeeded; simultaneous health read the previous stale heartbeat and exited2. A subsequent authorized GET reported HTTP200/recent. Both natural15:52UTC services exited0; health was healthy=true. Both recovery runs checked0 eligible jobs. Read-only before/after D1 counts and latest update timestamps were identical for observed media jobs (39ready,1blocked_rights) and Academy uploads (3failed,1quarantined). This is not a claim that every moderation/rate-limit record was unchanged.

Verified byte-exact rollback scripts and receipt: /home/ammosync/.tngo-odoo/backups/recovery-production-url-20261008T154142Z

|Installed path|Before SHA256|After SHA256|
|---|---|---|
|/home/ammosync/.local/share/tngo-tv/recovery/media-recovery.mjs|08890506389ec754308fd3025c7b8be099cc84764a010a81596a500f4d9a1401|28fb51982fdcd341bd0c3fea93bd7e68b7217a844ff6f3eebf714c0b450c108d|
|/home/ammosync/.local/share/tngo-tv/recovery/media-recovery-health.mjs|88c26db4762bfdd741170b1f419da8effa1dd3351975d5aa358e3a591e2c6838|c2dfac411376ee9e9034b4bd4342b65a13075133608e3237485c032e3786de83|

Rollback restores each original script byte-for-byte from that directory and its original0644 mode. It does not undo completed database recovery effects. Existing source scripts are tracked separately for matching cleanup; this receipt describes the installed live correction only.
