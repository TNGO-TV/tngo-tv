/** Offline evidence validation only. No network, browser, provider or account access. */
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const label = (v) =>
  typeof v === "string" &&
  v.trim() === v &&
  v.length > 0 &&
  v.length <= 160 &&
  !/[\x00-\x1f\x7f]/.test(v);
const id = (v) => label(v) && /^[A-Za-z0-9_.:-]+$/.test(v);
const hash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const nonnegative = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
const outcome = (v) => ["pass", "fail", "not_run"].includes(v);
const fail = (code, index) => {
  throw Error(code + (index === undefined ? "" : ":" + index));
};
const keys = [
  "sampleId",
  "provider",
  "providerRegion",
  "locationId",
  "probeCity",
  "probeMethod",
  "deviceId",
  "deviceEvidence",
  "deviceOS",
  "browserName",
  "browserVersion",
  "fixtureId",
  "fixtureOriginalId",
  "fixtureManifestSHA256",
  "attemptId",
  "networkProfile",
  "networkEvidence",
  "accessType",
  "repetition",
  "recordedAt",
  "captureKind",
  "runnerId",
  "probeEvidenceSha256",
  "deviceEvidenceSha256",
  "networkEvidenceSha256",
  "observedRTTms",
  "observedThroughputMbps",
  "startupMs",
  "rebufferSeconds",
  "watchSeconds",
  "startupError",
  "seekResumeResult",
  "renditionResult",
  "captionAudioResult",
  "tokenRefusalResult",
  "observedProviderInputUsage",
  "observedProviderDeliveryBytes",
];
const correctness = [
  "seekResumeResult",
  "renditionResult",
  "captionAudioResult",
  "tokenRefusalResult",
];
function uniqueRows(rows) {
  return (
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.length <= 100 &&
    rows.every((r) => object(r) && id(r.id)) &&
    new Set(rows.map((r) => r.id)).size === rows.length
  );
}
function median(values) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b),
    middle = Math.floor(v.length / 2);
  return v.length % 2 ? v[middle] : (v[middle - 1] + v[middle]) / 2;
}
function metrics(rows) {
  const starts = rows
    .filter((r) => r.startupError === null)
    .map((r) => r.startupMs)
    .sort((a, b) => a - b);
  const watch = rows.reduce((n, r) => n + r.watchSeconds, 0),
    rebuffer = rows.reduce((n, r) => n + r.rebufferSeconds, 0);
  return {
    samples: rows.length,
    successfulStarts: starts.length,
    startFailures: rows.length - starts.length,
    startFailureRate: rows.length ? (rows.length - starts.length) / rows.length : null,
    startupMedianMs: median(starts),
    startupP95Ms: starts.length ? starts[Math.ceil(starts.length * 0.95) - 1] : null,
    watchSeconds: watch,
    rebufferSeconds: rebuffer,
    rebufferRatio: watch > 0 ? rebuffer / watch : null,
    deliveryBytes: rows.reduce((n, r) => n + r.observedProviderDeliveryBytes, 0),
    correctnessFailures: rows.filter((r) => correctness.some((k) => r[k] === "fail")).length,
    correctnessNotRun: rows.filter((r) => correctness.some((k) => r[k] === "not_run")).length,
  };
}
export function summarizeRegionalPlayback(plan, selectedProviders, samples) {
  if (
    !object(plan) ||
    !uniqueRows(plan.locations) ||
    !plan.locations.every((l) => label(l.city)) ||
    !uniqueRows(plan.devices) ||
    !uniqueRows(plan.networkProfiles) ||
    !uniqueRows(plan.fixtures) ||
    !Number.isSafeInteger(plan.repetitions) ||
    plan.repetitions < 1 ||
    plan.repetitions > 100 ||
    !object(plan.providerRequirements) ||
    !Array.isArray(selectedProviders) ||
    !selectedProviders.length ||
    selectedProviders.length > 4 ||
    new Set(selectedProviders).size !== selectedProviders.length ||
    selectedProviders.some((p) => !id(p) || !Object.hasOwn(plan.providerRequirements, p)) ||
    !Array.isArray(samples) ||
    samples.length > 10000
  )
    fail("REGIONAL_INPUT_INVALID");
  const expected =
    plan.locations.length * plan.devices.length * plan.networkProfiles.length * plan.repetitions;
  if (expected > 10000 || plan.samplesPerActivatedProvider !== expected)
    fail("REGIONAL_PLAN_COUNT_MISMATCH");
  const sampleIds = new Set(),
    cells = new Set(),
    eligible = [],
    excluded = [];
  for (const [index, r] of samples.entries()) {
    const location = plan.locations.find((l) => l.id === r?.locationId);
    if (
      !object(r) ||
      Object.keys(r).some((k) => !keys.includes(k)) ||
      keys.some((k) => !Object.hasOwn(r, k)) ||
      ![r.sampleId, r.fixtureOriginalId, r.attemptId, r.runnerId].every(id) ||
      !selectedProviders.includes(r.provider) ||
      !location ||
      r.probeCity !== location.city ||
      !plan.devices.some((d) => d.id === r.deviceId) ||
      !plan.networkProfiles.some((n) => n.id === r.networkProfile) ||
      !plan.fixtures.some((f) => f.id === r.fixtureId) ||
      ![r.providerRegion, r.probeMethod, r.deviceOS, r.browserVersion, r.accessType].every(label) ||
      ![
        r.fixtureManifestSHA256,
        r.probeEvidenceSha256,
        r.deviceEvidenceSha256,
        r.networkEvidenceSha256,
      ].every(hash) ||
      !["actual", "simulated"].includes(r.deviceEvidence) ||
      !["observed", "shaped"].includes(r.networkEvidence) ||
      !["actual_provider", "local_fixture"].includes(r.captureKind) ||
      !["chromium", "safari", "webkit"].includes(r.browserName) ||
      !Number.isSafeInteger(r.repetition) ||
      r.repetition < 1 ||
      r.repetition > plan.repetitions ||
      typeof r.recordedAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT/.test(r.recordedAt) ||
      !Number.isFinite(Date.parse(r.recordedAt)) ||
      new Date(r.recordedAt).toISOString() !== r.recordedAt ||
      ![r.observedRTTms, r.observedThroughputMbps, r.rebufferSeconds, r.watchSeconds].every(
        nonnegative,
      ) ||
      r.rebufferSeconds > r.watchSeconds ||
      !Number.isSafeInteger(r.observedProviderDeliveryBytes) ||
      r.observedProviderDeliveryBytes < 0 ||
      !object(r.observedProviderInputUsage) ||
      Object.keys(r.observedProviderInputUsage).sort().join(",") !== "unit,value" ||
      !["bytes", "seconds", "minutes"].includes(r.observedProviderInputUsage.unit) ||
      !nonnegative(r.observedProviderInputUsage.value) ||
      !correctness.every((k) => outcome(r[k])) ||
      !(r.startupError === null || id(r.startupError))
    )
      fail("REGIONAL_SAMPLE_INVALID", index);
    if (
      r.startupError === null
        ? !nonnegative(r.startupMs) || r.watchSeconds <= 0
        : r.startupMs !== null || r.watchSeconds !== 0 || r.rebufferSeconds !== 0
    )
      fail("REGIONAL_STARTUP_INCONSISTENT", index);
    if (
      (r.networkProfile === "observed_connection" && r.networkEvidence !== "observed") ||
      (r.networkProfile === "controlled_mobile_shape" && r.networkEvidence !== "shaped")
    )
      fail("REGIONAL_NETWORK_MISLABELLED", index);
    if (
      (r.deviceId === "desktop_chromium" && r.browserName !== "chromium") ||
      (r.deviceId === "mobile_safari" &&
        (r.deviceEvidence === "actual"
          ? r.browserName !== "safari" || !/^iOS /i.test(r.deviceOS)
          : r.browserName !== "webkit"))
    )
      fail("REGIONAL_DEVICE_MISLABELLED", index);
    if (sampleIds.has(r.sampleId)) fail("REGIONAL_SAMPLE_DUPLICATE", index);
    sampleIds.add(r.sampleId);
    const reasons = [];
    if (r.captureKind !== "actual_provider") reasons.push("local_fixture");
    if (r.deviceEvidence !== "actual") reasons.push("simulated_device");
    if (reasons.length) {
      excluded.push({ sampleId: r.sampleId, reasons });
      continue;
    }
    const cell = JSON.stringify([
      r.provider,
      r.locationId,
      r.deviceId,
      r.networkProfile,
      r.repetition,
    ]);
    if (cells.has(cell)) fail("REGIONAL_CELL_DUPLICATE", index);
    cells.add(cell);
    eligible.push(r);
  }
  const providers = selectedProviders.map((provider) => {
    const rows = eligible.filter((r) => r.provider === provider),
      missing = [],
      groups = [];
    for (const location of plan.locations)
      for (const device of plan.devices)
        for (const network of plan.networkProfiles) {
          const selected = rows.filter(
            (r) =>
              r.locationId === location.id &&
              r.deviceId === device.id &&
              r.networkProfile === network.id,
          );
          groups.push({
            locationId: location.id,
            deviceId: device.id,
            networkProfile: network.id,
            ...metrics(selected),
          });
          for (let repetition = 1; repetition <= plan.repetitions; repetition++)
            if (
              !cells.has(JSON.stringify([provider, location.id, device.id, network.id, repetition]))
            )
              missing.push({
                locationId: location.id,
                deviceId: device.id,
                networkProfile: network.id,
                repetition,
              });
        }
    const missingFixtures = plan.fixtures
      .filter((f) => !rows.some((r) => r.fixtureId === f.id))
      .map((f) => f.id);
    const inputUsageByUnit = Object.fromEntries(
      ["bytes", "seconds", "minutes"].map((unit) => [
        unit,
        rows
          .filter((r) => r.observedProviderInputUsage.unit === unit)
          .reduce((n, r) => n + r.observedProviderInputUsage.value, 0),
      ]),
    );
    return {
      provider,
      expectedSamples: expected,
      coverageComplete: missing.length === 0,
      missingCells: missing,
      missingFixtures,
      fixtureCoverageComplete: missingFixtures.length === 0,
      ...metrics(rows),
      inputUsageByUnit,
      groups,
    };
  });
  return {
    schemaVersion: 1,
    evidenceScope: "submitted_measurements_only",
    provenanceIndependentlyVerified: false,
    acceptanceDecision: "requires_review",
    performanceThresholdApplied: false,
    metricDefinitions: {
      startupP95: "nearest rank among successful starts",
      rebufferRatio:
        "total rebuffer seconds / total observation-window seconds; watchSeconds includes buffering",
      usage: "per-sample measured deltas only; input units are not converted or priced",
    },
    receivedSamples: samples.length,
    eligibleSamples: eligible.length,
    excludedSamples: excluded,
    providers,
  };
}
