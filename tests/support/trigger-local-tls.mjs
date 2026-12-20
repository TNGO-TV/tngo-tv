import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { X509Certificate, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function triggerLocalTls(directory) {
  execFileSync(
    "openssl",
    [
      "req",
      "-new",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(directory, "key.pem"),
      "-out",
      join(directory, "cert.pem"),
      "-subj",
      "/CN=tngo.tv",
      "-addext",
      "subjectAltName=DNS:tngo.tv,IP:127.0.0.1",
      "-days",
      "1",
    ],
    { stdio: "ignore", timeout: 15000 },
  );
  const httpsCert = await readFile(join(directory, "cert.pem"), "utf8"),
    httpsKey = await readFile(join(directory, "key.pem"), "utf8");
  const spki = createHash("sha256")
    .update(new X509Certificate(httpsCert).publicKey.export({ type: "spki", format: "der" }))
    .digest("base64");
  return {
    options: { https: true, httpsCert, httpsKey, host: "127.0.0.1", port: 0 },
    browserOptions(local) {
      const url = new URL(local);
      assert.equal(url.hostname, "127.0.0.1");
      assert.equal(url.protocol, "https:");
      return {
        args: [
          "--ignore-certificate-errors-spki-list=" + spki,
          "--no-proxy-server",
          "--host-resolver-rules=MAP tngo.tv 127.0.0.1:" + url.port + ", MAP * ~NOTFOUND",
        ],
      };
    },
  };
}
