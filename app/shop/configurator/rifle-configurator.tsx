"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { shopMoney } from "../../../lib/domain/shop-money";
import {
  DEFAULT_RIFLE_BUILD,
  RIFLE_BIPODS,
  RIFLE_FINISHES,
  RIFLE_MUZZLES,
  RIFLE_OPTICS,
  RIFLE_PLATFORMS,
  RIFLE_PRESETS,
  RIFLE_STOCKS,
  RIFLE_TRIGGERS,
  buildPlayerBridgePayload,
  calibersForPlatform,
  normalizeBuildConfig,
  resolveBuildSummary,
  type PlatformId,
  type RifleBuildConfig,
  type RiflePlayerBridgePayload,
} from "../../../lib/domain/rifle-configurator";
import "./rifle-configurator.css";

declare global {
  interface Window {
    __TNGO_RIFLE_BUILD__?: RiflePlayerBridgePayload;
  }
}

type StepKey =
  "platform" | "caliber" | "optic" | "muzzle" | "trigger" | "bipod" | "stock" | "finish";

const STEPS: readonly { key: StepKey; label: string }[] = [
  { key: "platform", label: "01 Platform" },
  { key: "caliber", label: "02 Caliber" },
  { key: "optic", label: "03 Optic" },
  { key: "muzzle", label: "04 Muzzle" },
  { key: "trigger", label: "05 Trigger" },
  { key: "bipod", label: "06 Bipod" },
  { key: "stock", label: "07 Stock" },
  { key: "finish", label: "08 Cerakote" },
];

function RifleBlueprintSvg({ payload }: { payload: RiflePlayerBridgePayload }) {
  const {
    platformId,
    barrelLengthIn,
    opticStyle,
    muzzleStyle,
    bipodStyle,
    stockStyle,
    cerakoteHex,
    accentHex,
  } = payload;

  // Barrel tip X scales proportionally between 16" (740) and 26" (880)
  const barrelTipX = Math.round(
    740 + ((Math.max(16, Math.min(26, barrelLengthIn)) - 16) / 10) * 140,
  );
  const isGas = platformId === "gas-dmr";
  const isCarbon = platformId === "carbon-hunter";

  return (
    <svg
      viewBox="0 0 1000 360"
      className="rc-svg"
      role="img"
      aria-label={`Interactive blueprint of ${platformId} rifle with ${barrelLengthIn}-inch barrel`}
    >
      {/* Coordinate grid */}
      {[90, 180, 270].map((y) => (
        <line key={`h-${y}`} x1="0" y1={y} x2="1000" y2={y} stroke="rgba(255,255,255,0.045)" />
      ))}
      {[200, 400, 600, 800].map((x) => (
        <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="360" stroke="rgba(255,255,255,0.045)" />
      ))}

      {/* Dimension callout line */}
      <line
        x1="92"
        y1="316"
        x2={barrelTipX + (muzzleStyle === "thread" ? 12 : 42)}
        y2="316"
        stroke="rgba(200,230,0,0.35)"
        strokeDasharray="4 4"
      />
      <text
        x="500"
        y="336"
        textAnchor="middle"
        fill="rgba(200,230,0,0.8)"
        fontSize="11"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontWeight="700"
      >
        OVERALL LENGTH {payload.totalLengthIn}&quot; · BARREL {barrelLengthIn}&quot; · WEIGHT{" "}
        {(payload.totalWeightOz / 16).toFixed(1)} LBS
      </text>

      {/* Barrel */}
      <rect
        x="540"
        y="168"
        width={barrelTipX - 540}
        height={isCarbon ? 15 : 13}
        rx="2"
        fill={isCarbon ? "#2a2f33" : "#3a4046"}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.2"
      />
      {isCarbon ? (
        <line
          x1="550"
          y1="175"
          x2={barrelTipX - 8}
          y2="175"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="3"
          strokeDasharray="6 6"
        />
      ) : null}

      {/* Muzzle device */}
      {muzzleStyle === "brake" ? (
        <g>
          <rect
            x={barrelTipX}
            y="163"
            width="42"
            height="23"
            rx="3"
            fill="#1f2428"
            stroke={accentHex}
            strokeWidth="1.6"
          />
          {[8, 17, 26, 34].map((dx) => (
            <rect
              key={dx}
              x={barrelTipX + dx}
              y="167"
              width="4"
              height="15"
              rx="1"
              fill="#080a0b"
            />
          ))}
        </g>
      ) : muzzleStyle === "qd" ? (
        <g>
          <rect
            x={barrelTipX}
            y="165"
            width="34"
            height="19"
            rx="2"
            fill="#23282c"
            stroke={accentHex}
            strokeWidth="1.4"
          />
          <line
            x1={barrelTipX + 14}
            y1="168"
            x2={barrelTipX + 34}
            y2="168"
            stroke="#080a0b"
            strokeWidth="2"
          />
          <line
            x1={barrelTipX + 14}
            y1="181"
            x2={barrelTipX + 34}
            y2="181"
            stroke="#080a0b"
            strokeWidth="2"
          />
        </g>
      ) : muzzleStyle === "suppressor-mount" ? (
        <rect
          x={barrelTipX}
          y="164"
          width="30"
          height="21"
          rx="4"
          fill="#626970"
          stroke={accentHex}
          strokeWidth="1.4"
        />
      ) : (
        <rect x={barrelTipX} y="167" width="12" height="15" rx="1" fill="#4b5258" />
      )}

      {/* Handguard / Forend */}
      {isGas ? (
        <g>
          <rect
            x="458"
            y="156"
            width="230"
            height="38"
            rx="4"
            fill={cerakoteHex}
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="1.5"
          />
          {[482, 520, 558, 596, 634].map((mx) => (
            <rect
              key={mx}
              x={mx}
              y="170"
              width="24"
              height="8"
              rx="3"
              fill="#0c0f11"
              stroke={accentHex}
              strokeWidth="0.7"
            />
          ))}
        </g>
      ) : (
        <g>
          <path
            d="M 445 178 L 688 178 L 680 202 L 445 204 Z"
            fill={cerakoteHex}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
          />
          <line x1="462" y1="196" x2="670" y2="196" stroke={accentHex} strokeWidth="2.4" />
        </g>
      )}

      {/* Receiver & Action */}
      <rect
        x="325"
        y="155"
        width="136"
        height="48"
        rx="5"
        fill={cerakoteHex}
        stroke="rgba(255,255,255,0.26)"
        strokeWidth="1.6"
      />
      {/* Top Picatinny Rail */}
      <rect
        x="332"
        y="148"
        width="124"
        height="7"
        fill="#171a1c"
        stroke={accentHex}
        strokeWidth="1"
      />
      {/* Bolt handle (bolt action / carbon hunter) or dust cover (gas DMR) */}
      {!isGas ? (
        <g>
          <rect x="366" y="163" width="54" height="14" rx="3" fill="#aeb5bc" />
          <line
            x1="360"
            y1="170"
            x2="344"
            y2="190"
            stroke="#d5dbe0"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="342" cy="193" r="6" fill={accentHex} />
        </g>
      ) : (
        <rect
          x="372"
          y="164"
          width="46"
          height="14"
          rx="2"
          fill="#111416"
          stroke={accentHex}
          strokeWidth="1"
        />
      )}

      {/* Magazine */}
      <path
        d={
          isGas
            ? "M 412 203 L 452 203 L 462 272 L 424 276 Z"
            : "M 404 203 L 446 203 L 448 258 L 408 258 Z"
        }
        fill="#191d20"
        stroke="rgba(255,255,255,0.2)"
        strokeWidth="1.4"
      />

      {/* Pistol Grip & Trigger Guard */}
      <path
        d="M 332 203 L 360 203 L 348 268 L 316 264 Z"
        fill="#1a1d1f"
        stroke={accentHex}
        strokeWidth="1.2"
      />
      <path
        d="M 358 203 L 402 203 L 396 226 L 354 226 Z"
        fill="none"
        stroke="rgba(255,255,255,0.32)"
        strokeWidth="2"
      />
      <line
        x1="378"
        y1="205"
        x2="375"
        y2="220"
        stroke="#c8e600"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Buttstock */}
      {stockStyle === "folding" ? (
        <g>
          <rect x="312" y="162" width="14" height="34" rx="2" fill={accentHex} />
          <path
            d="M 312 166 L 108 164 L 96 238 L 128 242 L 146 204 L 312 194 Z"
            fill={cerakoteHex}
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="1.5"
          />
          <rect
            x="150"
            y="150"
            width="96"
            height="14"
            rx="4"
            fill="#1b1f22"
            stroke={accentHex}
            strokeWidth="1.2"
          />
          <rect x="92" y="162" width="14" height="78" rx="3" fill="#15181a" />
        </g>
      ) : stockStyle === "carbon-fixed" ? (
        <g>
          <path
            d="M 326 168 L 106 164 L 98 232 L 154 222 L 246 200 L 326 196 Z"
            fill={cerakoteHex}
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="1.5"
          />
          <rect x="94" y="164" width="12" height="68" rx="3" fill="#15181a" />
        </g>
      ) : (
        <g>
          <path
            d="M 326 164 L 104 162 L 96 238 L 136 238 L 160 202 L 326 196 Z"
            fill={cerakoteHex}
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="1.5"
          />
          <rect
            x="164"
            y="150"
            width="84"
            height="12"
            rx="4"
            fill="#1e2226"
            stroke={accentHex}
            strokeWidth="1.1"
          />
          <rect x="92" y="160" width="12" height="80" rx="3" fill="#15181a" />
        </g>
      )}

      {/* Bipod */}
      {bipodStyle !== "none" ? (
        <g>
          <rect x="622" y="200" width="38" height="11" rx="2" fill={accentHex} />
          <line
            x1="636"
            y1="211"
            x2="604"
            y2="288"
            stroke="#d1d7dc"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <line
            x1="646"
            y1="211"
            x2="682"
            y2="288"
            stroke="#9aa3ab"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <circle cx="604" cy="290" r="5" fill={accentHex} />
          <circle cx="682" cy="290" r="5" fill={accentHex} />
          {bipodStyle === "arca-weights" ? (
            <g>
              <rect x="478" y="202" width="32" height="8" rx="2" fill={accentHex} />
              <rect x="520" y="202" width="32" height="8" rx="2" fill={accentHex} />
            </g>
          ) : null}
        </g>
      ) : null}

      {/* Optic */}
      {opticStyle === "match-scope" || opticStyle === "elr-scope" ? (
        <g>
          {/* Mount rings */}
          <rect
            x="358"
            y="132"
            width="16"
            height="18"
            fill="#1b1f22"
            stroke={accentHex}
            strokeWidth="1"
          />
          <rect
            x="420"
            y="132"
            width="16"
            height="18"
            fill="#1b1f22"
            stroke={accentHex}
            strokeWidth="1"
          />
          {/* Main tube */}
          <rect
            x="318"
            y="114"
            width="180"
            height="20"
            rx="3"
            fill="#16191c"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1.4"
          />
          {/* Eyepiece */}
          <rect
            x="272"
            y="108"
            width="52"
            height="32"
            rx="5"
            fill="#1a1e22"
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="1.4"
          />
          {/* Objective bell */}
          <path
            d={
              opticStyle === "elr-scope"
                ? "M 494 114 L 584 100 L 584 148 L 494 134 Z"
                : "M 494 114 L 558 103 L 558 145 L 494 134 Z"
            }
            fill="#1a1e22"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1.4"
          />
          {/* Elevation turret */}
          <rect
            x="390"
            y="98"
            width="22"
            height="16"
            rx="2"
            fill="#23282d"
            stroke={accentHex}
            strokeWidth="1.3"
          />
        </g>
      ) : opticStyle === "lpvo" ? (
        <g>
          <rect
            x="366"
            y="132"
            width="54"
            height="18"
            rx="2"
            fill="#1c2024"
            stroke={accentHex}
            strokeWidth="1"
          />
          <rect
            x="308"
            y="114"
            width="194"
            height="22"
            rx="4"
            fill="#181c20"
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="1.4"
          />
          <rect x="394" y="104" width="16" height="10" rx="2" fill={accentHex} />
        </g>
      ) : opticStyle === "red-dot" ? (
        <g>
          <rect
            x="386"
            y="134"
            width="24"
            height="15"
            fill="#1d2226"
            stroke={accentHex}
            strokeWidth="1"
          />
          <rect
            x="378"
            y="114"
            width="42"
            height="22"
            rx="4"
            fill="#171b1f"
            stroke="rgba(255,255,255,0.3)"
            strokeWidth="1.4"
          />
          <circle cx="399" cy="125" r="3" fill="#c8e600" />
        </g>
      ) : null}
    </svg>
  );
}

export function RifleConfigurator({
  initialConfig = DEFAULT_RIFLE_BUILD,
}: {
  initialConfig?: RifleBuildConfig;
}) {
  const [config, setConfig] = useState<RifleBuildConfig>(() => normalizeBuildConfig(initialConfig));
  const [activeStep, setActiveStep] = useState<StepKey>("platform");
  const [toast, setToast] = useState("");

  const summary = useMemo(() => resolveBuildSummary(config), [config]);
  const playerPayload = useMemo(() => buildPlayerBridgePayload(config), [config]);
  const compatibleCalibers = useMemo(
    () => calibersForPlatform(summary.config.platformId),
    [summary.config.platformId],
  );

  // Publish live state to the upcoming 3D/Interactive Rifle Player bridge
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__TNGO_RIFLE_BUILD__ = playerPayload;
    window.dispatchEvent(new CustomEvent("tngo:rifle-config-change", { detail: playerPayload }));
  }, [playerPayload]);

  function updateField<K extends keyof RifleBuildConfig>(key: K, value: RifleBuildConfig[K]) {
    setConfig((prev) => normalizeBuildConfig({ ...prev, [key]: value }));
    setToast("");
  }

  function applyPreset(presetConfig: RifleBuildConfig) {
    setConfig(normalizeBuildConfig(presetConfig));
    setToast("Loaded preset build.");
  }

  async function copyShareLink() {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("build", summary.buildCode);
    try {
      await navigator.clipboard.writeText(url.toString());
      setToast("Shareable build link copied to clipboard.");
    } catch {
      setToast(`Build code ready: ${summary.buildCode}`);
    }
  }

  function downloadSpecSheet() {
    if (typeof window === "undefined") return;
    const spec = {
      brand: "TNGO Store — shop.tngo.tv",
      buildCode: summary.buildCode,
      platform: summary.platform.name,
      caliber: summary.caliber.name,
      optic: summary.optic.name,
      muzzle: summary.muzzle.name,
      trigger: summary.trigger.name,
      bipod: summary.bipod.name,
      stock: summary.stock.name,
      cerakote: `${summary.finish.name} (${summary.finish.code})`,
      weightLbs: summary.totalWeightLbs,
      lengthIn: summary.totalLengthIn,
      effectiveRangeYd: summary.effectiveRangeYd,
      retailTotalUsd: shopMoney(summary.totalPriceMinor, "usd"),
      tngoMemberTotalUsd: shopMoney(summary.memberPriceMinor, "usd"),
      loyaltyPointsEarned: summary.loyaltyPoints,
      playerBridge: playerPayload,
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `tngo-rifle-build-${summary.platform.id}.json`;
    a.click();
    URL.revokeObjectURL(href);
    setToast("Build spec sheet downloaded.");
  }

  return (
    <main id="main-content" className="rc-page">
      <header className="rc-hero">
        <div className="tv-container">
          <div className="rc-heroRow">
            <div>
              <p className="rc-eyebrow">SHOP.TNGO.TV // CUSTOM ARMORY STUDIO</p>
              <h1 className="rc-h1">TNGO Rifle Configurator</h1>
              <p className="rc-lede">
                Spec your chassis, barrel, glass, muzzle device, trigger, and Cerakote finish with
                live weight, length, and TNGO Member pricing — share your build code or jump
                straight to matching gear.
              </p>
            </div>
            <div className="rc-presets" role="group" aria-label="Preset rifle builds">
              {RIFLE_PRESETS.map((preset) => {
                const isMatch = summary.buildCode === resolveBuildSummary(preset.config).buildCode;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="rc-presetBtn"
                    data-active={isMatch ? "true" : "false"}
                    onClick={() => applyPreset(preset.config)}
                  >
                    <span>{preset.label}</span>
                    <span className="rc-presetBadge">{preset.badge}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <section className="rc-workspace" aria-label="Interactive Rifle Builder">
        <div className="tv-container">
          <div className="rc-grid">
            {/* LEFT: STICKY VISUAL BLUEPRINT STAGE & 3D PLAYER MOUNT */}
            <div className="rc-stageCol">
              <div
                className="rc-stageCard"
                data-player-bridge="v1"
                data-build-code={summary.buildCode}
              >
                <div className="rc-stageTop">
                  <p className="rc-stageTitle">
                    {summary.platform.name} · {summary.finish.name} ({summary.finish.code})
                  </p>
                  <span className="rc-playerPill">
                    <span className="rc-playerDot" aria-hidden="true" />
                    Interactive Blueprint · 3D Player Ready
                  </span>
                </div>

                <div className="rc-stageCanvas" id="tngo-rifle-player-stage">
                  <span className="rc-bracket rc-bracketTL" aria-hidden="true" />
                  <span className="rc-bracket rc-bracketTR" aria-hidden="true" />
                  <span className="rc-bracket rc-bracketBL" aria-hidden="true" />
                  <span className="rc-bracket rc-bracketBR" aria-hidden="true" />
                  <RifleBlueprintSvg payload={playerPayload} />
                </div>

                <div className="rc-telemetryBar">
                  <div className="rc-metric">
                    <p className="rc-metricLabel">EST. WEIGHT</p>
                    <p className="rc-metricVal">{summary.totalWeightLbs} lbs</p>
                  </div>
                  <div className="rc-metric">
                    <p className="rc-metricLabel">OVERALL LENGTH</p>
                    <p className="rc-metricVal">{summary.totalLengthIn}&quot;</p>
                  </div>
                  <div className="rc-metric">
                    <p className="rc-metricLabel">CALIBER</p>
                    <p className="rc-metricVal rc-metricValAccent">
                      {summary.caliber.caliberLabel}
                    </p>
                  </div>
                  <div className="rc-metric">
                    <p className="rc-metricLabel">EFFECTIVE RANGE</p>
                    <p className="rc-metricVal">{summary.effectiveRangeYd.toLocaleString()} yds</p>
                  </div>
                </div>
              </div>

              {/* BUILD SUMMARY & PRICING */}
              <div className="rc-summaryCard">
                <div className="rc-summaryHead">
                  <div>
                    <p className="rc-eyebrow">COMPLETE BUILD ESTIMATE</p>
                    <p className="rc-priceMain">{shopMoney(summary.totalPriceMinor, "usd")}</p>
                    <p className="rc-priceMember">
                      TNGO Member Price:{" "}
                      <strong>{shopMoney(summary.memberPriceMinor, "usd")}</strong> (10% off) · Earn{" "}
                      <strong>+{summary.loyaltyPoints.toLocaleString()} Loyalty Points</strong>
                    </p>
                  </div>
                  <Link href="/shop/ffl-guide" className="rc-btnSecondary">
                    Preview State FFL Journey →
                  </Link>
                </div>

                <ul className="rc-manifestList">
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Platform</span>
                    <span className="rc-manifestVal">{summary.platform.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Caliber</span>
                    <span className="rc-manifestVal">{summary.caliber.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Optic</span>
                    <span className="rc-manifestVal">{summary.optic.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Muzzle</span>
                    <span className="rc-manifestVal">{summary.muzzle.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Trigger</span>
                    <span className="rc-manifestVal">{summary.trigger.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Bipod</span>
                    <span className="rc-manifestVal">{summary.bipod.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Stock</span>
                    <span className="rc-manifestVal">{summary.stock.name}</span>
                  </li>
                  <li className="rc-manifestItem">
                    <span className="rc-manifestKey">Cerakote</span>
                    <span className="rc-manifestVal">
                      {summary.finish.name} ({summary.finish.code})
                    </span>
                  </li>
                </ul>

                <div className="rc-actionRow">
                  <button
                    type="button"
                    onClick={() => void copyShareLink()}
                    className="rc-btnPrimary"
                  >
                    Copy Shareable Build Link
                  </button>
                  <button type="button" onClick={downloadSpecSheet} className="rc-btnSecondary">
                    Download Spec Sheet
                  </button>
                  <Link href="/shop/collections/firearms" className="rc-btnSecondary">
                    Browse Firearms
                  </Link>
                  <Link href="/shop/collections/tngo-collabs" className="rc-btnSecondary">
                    TNGO Collabs
                  </Link>
                </div>
                {toast ? (
                  <p className="rc-toast" role="status">
                    {toast}
                  </p>
                ) : null}
              </div>
            </div>

            {/* RIGHT: 8-STEP INTERACTIVE PART DRAWER */}
            <aside className="rc-drawer" aria-label="Rifle component selector">
              <div className="rc-stepTabs" role="tablist" aria-label="Build steps">
                {STEPS.map((step) => (
                  <button
                    key={step.key}
                    type="button"
                    role="tab"
                    aria-selected={activeStep === step.key}
                    data-active={activeStep === step.key ? "true" : "false"}
                    className="rc-stepTab"
                    onClick={() => setActiveStep(step.key)}
                  >
                    {step.label}
                  </button>
                ))}
              </div>

              <div className="rc-optionsWrap">
                {activeStep === "platform" ? (
                  <>
                    <h2 className="rc-optionsHeading">Choose Your Base Platform</h2>
                    {RIFLE_PLATFORMS.map((plat) => (
                      <button
                        key={plat.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.platformId === plat.id ? "true" : "false"}
                        onClick={() => updateField("platformId", plat.id as PlatformId)}
                      >
                        <div>
                          <p className="rc-optionName">{plat.name}</p>
                          <p className="rc-optionSub">{plat.tagline}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {shopMoney(plat.basePriceMinor, "usd")}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "caliber" ? (
                  <>
                    <h2 className="rc-optionsHeading">Select Caliber &amp; Barrel Contour</h2>
                    {compatibleCalibers.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.caliberId === part.id ? "true" : "false"}
                        onClick={() => updateField("caliberId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "optic" ? (
                  <>
                    <h2 className="rc-optionsHeading">Choose Optic &amp; Mount</h2>
                    {RIFLE_OPTICS.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.opticId === part.id ? "true" : "false"}
                        onClick={() => updateField("opticId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "muzzle" ? (
                  <>
                    <h2 className="rc-optionsHeading">Select Muzzle Device</h2>
                    {RIFLE_MUZZLES.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.muzzleId === part.id ? "true" : "false"}
                        onClick={() => updateField("muzzleId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "trigger" ? (
                  <>
                    <h2 className="rc-optionsHeading">Select Trigger Group</h2>
                    {RIFLE_TRIGGERS.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.triggerId === part.id ? "true" : "false"}
                        onClick={() => updateField("triggerId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "bipod" ? (
                  <>
                    <h2 className="rc-optionsHeading">Bipod &amp; Forend Balance</h2>
                    {RIFLE_BIPODS.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.bipodId === part.id ? "true" : "false"}
                        onClick={() => updateField("bipodId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "stock" ? (
                  <>
                    <h2 className="rc-optionsHeading">Select Buttstock &amp; Ergonomics</h2>
                    {RIFLE_STOCKS.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        className="rc-optionBtn"
                        data-selected={summary.config.stockId === part.id ? "true" : "false"}
                        onClick={() => updateField("stockId", part.id)}
                      >
                        <div>
                          <p className="rc-optionName">{part.name}</p>
                          <p className="rc-optionSub">{part.subtitle}</p>
                        </div>
                        <span className="rc-optionPrice">
                          {part.priceMinor === 0
                            ? "Included"
                            : `+${shopMoney(part.priceMinor, "usd")}`}
                        </span>
                      </button>
                    ))}
                  </>
                ) : null}

                {activeStep === "finish" ? (
                  <>
                    <h2 className="rc-optionsHeading">Choose Custom Cerakote Finish</h2>
                    <div className="rc-finishGrid">
                      {RIFLE_FINISHES.map((fin) => (
                        <button
                          key={fin.id}
                          type="button"
                          className="rc-optionBtn"
                          data-selected={summary.config.finishId === fin.id ? "true" : "false"}
                          onClick={() => updateField("finishId", fin.id)}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className="rc-finishSwatch"
                              style={{
                                background: `linear-gradient(135deg, ${fin.bodyHex} 60%, ${fin.accentHex} 60%)`,
                              }}
                              aria-hidden="true"
                            />
                            <div>
                              <p className="rc-optionName">{fin.name}</p>
                              <p className="rc-optionSub">
                                {fin.code} ·{" "}
                                {fin.priceMinor === 0
                                  ? "Included"
                                  : `+${shopMoney(fin.priceMinor, "usd")}`}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
