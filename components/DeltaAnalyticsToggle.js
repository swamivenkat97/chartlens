"use client";
import DeltaAnalytics from "./DeltaAnalytics";
import { deltaAssetForChart } from "@/lib/delta-symbol";

export default function DeltaAnalyticsToggle({ chartSymbol }) {
  const asset = deltaAssetForChart(chartSymbol);
  return asset
    ? <DeltaAnalytics key={asset} asset={asset} chartSymbol={chartSymbol} />
    : <section className="panel card"><div className="card-top"><h3>Analytics</h3><span className="tag">Unavailable</span></div><p className="note">Select BTC, ETH or XAUUSD for options analytics. CSV uploads do not select an options chain.</p></section>;
}
