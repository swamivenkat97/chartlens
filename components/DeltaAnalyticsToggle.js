"use client";
import { useState } from "react";
import DeltaAnalytics from "./DeltaAnalytics";
import { deltaAssetForChart } from "@/lib/delta-symbol";

export default function DeltaAnalyticsToggle({ chartSymbol }) {
  const [open, setOpen] = useState(false);
  const asset = deltaAssetForChart(chartSymbol);
  return <>
    <div style={{ padding: "8px 14px" }}>
      <button className="chip" type="button" aria-pressed={open} onClick={() => setOpen(value => !value)}>Analytics · {open ? "On" : "Off"}</button>
    </div>
    {open && (asset
      ? <DeltaAnalytics key={asset} asset={asset} chartSymbol={chartSymbol} />
      : <p className="hint" style={{ padding: "8px 14px" }}>Options analytics is available for BTC, ETH and XAUUSD (using Delta XAUT gold options). Select a supported live symbol.</p>)}
  </>;
}
