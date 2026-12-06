// The options underlying is explicit; XAUT is a proxy for spot gold.
export function deltaAssetForChart(value) {
  const symbol = String(value || "").toUpperCase().split(":").at(-1).replace(/[\/\s_-]/g, "");
  if (/^BTC(?:USD(?:T|C)?M?)?$/.test(symbol)) return "BTC";
  if (/^(?:XAUUSD|XAUTUSD|XAUT|GOLD)M?$/.test(symbol)) return "XAUT";
  if (/^ETH(?:USD(?:T|C)?M?)?$/.test(symbol)) return "ETH";
  return null;
}
