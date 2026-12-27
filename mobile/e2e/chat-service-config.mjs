const RFC1918_RE =
  /^(?:10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})$/;

function validIpv4Octets(ip) {
  return ip.split(".").every((part) => {
    const n = Number(part);
    return Number.isInteger(n) && n >= 0 && n <= 255;
  });
}

/**
 * Pure inert configuration validator for mobile/e2e/chat-service.mjs:
 * - Defaults strictly to loopback (127.0.0.1)
 * - Rejects broad bind interfaces (0.0.0.0, ::, *) and any public/non-private IP
 * - Allows RFC1918 runner IP ONLY when explicit documented emulatorRunner mode is enabled
 * - Rejects non-synthetic / production identities or external destinations
 */
export function resolveChatServiceConfig({
  port,
  bindHost = "127.0.0.1",
  emulatorRunner = false,
  identity = "user_fixturesocial",
  destinationOrigin = "https://tngo.tv",
  maxLogLines = 500,
} = {}) {
  const numericPort = Number(port);
  if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
    throw new Error("INVALID_PORT: synthetic chat service requires a valid TCP port");
  }
  const host = String(bindHost || "127.0.0.1").trim();
  const isLoopback = host === "127.0.0.1" || host === "::1";
  const isEmulatorPrivateIp =
    emulatorRunner === true && RFC1918_RE.test(host) && validIpv4Octets(host);
  if (!isLoopback && !isEmulatorPrivateIp) {
    throw new Error(
      `CONFINEMENT_REJECTED: bind host '${host}' is not loopback or an authorized emulator-only runner address`,
    );
  }
  if (!/^user_fixture[a-z0-9_-]*$/i.test(String(identity ?? ""))) {
    throw new Error("PRODUCTION_IDENTITY_REJECTED: only synthetic fixture identities are allowed");
  }
  if (destinationOrigin !== "https://tngo.tv") {
    throw new Error("DESTINATION_REJECTED: synthetic service only emulates local tngo.tv fixture");
  }
  const boundedLogs =
    Number.isInteger(maxLogLines) && maxLogLines >= 10 && maxLogLines <= 5000 ? maxLogLines : 500;
  return { host, port: numericPort, maxLogLines: boundedLogs };
}
