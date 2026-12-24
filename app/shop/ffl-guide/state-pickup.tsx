"use client";

import React, { useState } from "react";
import { US_STATE_JOURNEYS, getStateJourney } from "../../../lib/domain/shop-state-journey";

/** Pickup rules for the state the buyer chooses. */
export function StatePickup() {
  const [code, setCode] = useState("TX");
  const state = getStateJourney(code);
  return (
    <div className="odPickup">
      <label>
        Your state
        <select value={code} onChange={(event) => setCode(event.target.value)}>
          {US_STATE_JOURNEYS.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div aria-live="polite">
        <p>{state.pickupDetail}</p>
        <h3>What to bring</h3>
        <ul>
          {state.fflChecklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <p>State rules change, so call your dealer before you go. They have the final word.</p>
    </div>
  );
}
