import test from "node:test";
import assert from "node:assert/strict";
import {summarizeRegionalPlayback} from "../scripts/lib/regional-playback-evidence.mjs";
// Synthetic declarations exercise offline accounting only; these are not regional observations.
const plan=()=>({locations:[{id:"us_east",city:"New York"}],devices:[{id:"desktop_chromium"}],networkProfiles:[{id:"observed_connection"}],fixtures:[{id:"landscape_short"}],repetitions:4,samplesPerActivatedProvider:4,providerRequirements:{cloudflare_stream:{}}});
const sample=(repetition=1,startupMs=20)=>({sampleId:"sample-"+repetition,provider:"cloudflare_stream",providerRegion:"automatic",locationId:"us_east",probeCity:"New York",probeMethod:"declared fixture runner",deviceId:"desktop_chromium",deviceEvidence:"actual",deviceOS:"Linux",browserName:"chromium",browserVersion:"fixture-version",fixtureId:"landscape_short",fixtureOriginalId:"fixture-original",fixtureManifestSHA256:"a".repeat(64),attemptId:"fixture-attempt",networkProfile:"observed_connection",networkEvidence:"observed",accessType:"fixture-ethernet",repetition,recordedAt:"2026-10-08T00:00:00.000Z",captureKind:"actual_provider",runnerId:"fixture-runner",probeEvidenceSha256:"b".repeat(64),deviceEvidenceSha256:"c".repeat(64),networkEvidenceSha256:"d".repeat(64),observedRTTms:10,observedThroughputMbps:20,startupMs,rebufferSeconds:1,watchSeconds:10,startupError:null,seekResumeResult:"pass",renditionResult:"pass",captionAudioResult:"pass",tokenRefusalResult:"pass",observedProviderInputUsage:{unit:"seconds",value:10},observedProviderDeliveryBytes:100});
const report=(rows,p=plan())=>summarizeRegionalPlayback(p,["cloudflare_stream"],rows);
test("missing measurements remain incomplete with null metrics rather than invented zero latency",()=>{
 const r=report([]),p=r.providers[0];assert.equal(r.acceptanceDecision,"requires_review");assert.equal(r.provenanceIndependentlyVerified,false);assert.equal(p.coverageComplete,false);assert.equal(p.missingCells.length,4);assert.equal(p.startupMedianMs,null);assert.equal(p.startFailureRate,null);assert.equal(p.rebufferRatio,null);
});
test("coverage and startup percentiles use exact cells while measured usage units stay separate",()=>{
 const rows=[sample(1,20),sample(2,40),sample(3,10),sample(4,30)];rows[3].observedProviderInputUsage={unit:"bytes",value:500};
 const r=report(rows),p=r.providers[0];assert.equal(p.coverageComplete,true);assert.equal(p.fixtureCoverageComplete,true);assert.equal(p.startupMedianMs,25);assert.equal(p.startupP95Ms,40);assert.equal(p.rebufferRatio,.1);assert.deepEqual(p.inputUsageByUnit,{bytes:500,seconds:30,minutes:0});assert.equal(r.acceptanceDecision,"requires_review");assert.equal(r.performanceThresholdApplied,false);
});
test("startup failures stay in failure rates and correctness failures are not averaged away",()=>{
 const failed={...sample(4),startupError:"START_FAILED",startupMs:null,watchSeconds:0,rebufferSeconds:0,seekResumeResult:"not_run",renditionResult:"not_run",captionAudioResult:"not_run",tokenRefusalResult:"fail"};
 const p=report([sample(1,10),sample(2,20),sample(3,40),failed]).providers[0];assert.equal(p.coverageComplete,true);assert.equal(p.successfulStarts,3);assert.equal(p.startFailures,1);assert.equal(p.startFailureRate,.25);assert.equal(p.startupMedianMs,20);assert.equal(p.correctnessFailures,1);assert.equal(p.correctnessNotRun,1);
 assert.throws(()=>report([{...failed,startupMs:0}]),/REGIONAL_STARTUP_INCONSISTENT/);
});
test("local fixtures and simulated mobile clients do not fill actual regional device cells",()=>{
 const p=plan();p.devices=[{id:"mobile_safari"}];
 const r=report([{...sample(),captureKind:"local_fixture",deviceId:"mobile_safari",deviceEvidence:"simulated",browserName:"webkit"}],p);
 assert.equal(r.eligibleSamples,0);assert.deepEqual(r.excludedSamples[0].reasons,["local_fixture","simulated_device"]);assert.equal(r.providers[0].missingCells.length,4);
 assert.throws(()=>report([{...sample(),deviceId:"mobile_safari",browserName:"safari",deviceOS:"macOS"}],p),/REGIONAL_DEVICE_MISLABELLED/);
});
test("duplicate cells, missing provenance, mislabeled networks and unexpected private URL fields are rejected",()=>{
 assert.throws(()=>report([sample(),{...sample(),sampleId:"second"}]),/REGIONAL_CELL_DUPLICATE/);
 assert.throws(()=>report([sample(),sample()]),/REGIONAL_SAMPLE_DUPLICATE/);
 for(const patch of [{probeEvidenceSha256:""},{recordedAt:"2026-02-31T00:00:00.000Z"},{probeCity:"Tokyo"},{networkEvidence:"shaped"},{signedPlaybackUrl:"https://private.invalid/token"},{repetition:5},{tokenRefusalResult:"assumed"},{observedProviderDeliveryBytes:-1}])assert.throws(()=>report([{...sample(),...patch}]),/REGIONAL_/);
});
test("fixture coverage and declared sample counts are checked separately from matrix coverage",()=>{
 const p=plan();p.fixtures.push({id:"portrait_short"});const r=report([1,2,3,4].map(i=>sample(i)),p).providers[0];assert.equal(r.coverageComplete,true);assert.equal(r.fixtureCoverageComplete,false);assert.deepEqual(r.missingFixtures,["portrait_short"]);
 assert.throws(()=>report([],{...plan(),samplesPerActivatedProvider:80}),/REGIONAL_PLAN_COUNT_MISMATCH/);
 assert.throws(()=>summarizeRegionalPlayback(plan(),["unselected"],[]),/REGIONAL_INPUT_INVALID/);
});
