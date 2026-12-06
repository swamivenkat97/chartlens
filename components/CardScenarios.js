import styles from "./CardScenarios.module.css";

export default function CardScenarios({ levels = [], fmt, timeframe }) {
  const valid = levels.filter(level => Number.isFinite(level.price) && level.touches > 0);
  const supports = valid.filter(level => level.type === "support").sort((a,b) => b.price-a.price);
  const resistances = valid.filter(level => level.type === "resistance").sort((a,b) => a.price-b.price);
  const support = supports[0], resistance = resistances[0];
  return <div className={styles.root}>
    <h4>Key levels</h4>
    {valid.length ? <div className={styles.scroll}><table className={styles.table} aria-label="Support and resistance key levels"><tbody>
      {[...supports,...resistances].map(level => <tr key={`${level.type}-${level.price}`}>
        <th scope="row">{level.type === "support" ? "Support" : "Resistance"}</th>
        <td>Swing cluster with {level.touches} touch(es).</td>
        <td className={styles.price}>{fmt(level.price)}</td>
      </tr>)}
    </tbody></table></div> : <p className="note">Not enough confirmed swing clusters to identify key levels.</p>}

    <h4>Scenarios to watch</h4>
    <div className={styles.scenario}>
      <strong>Upside confirmation</strong>
      <p>{resistance ? `A ${timeframe} candle close above ${fmt(resistance.price)} followed by a holding retest.` : "Waiting for a confirmed resistance cluster before defining an upside trigger."}</p>
      {resistance && <p className={styles.cancel}>Cancelled if: Price rejects resistance{support ? ` or falls through ${fmt(support.price)}` : " and closes back below it"}.</p>}
    </div>
    <div className={styles.scenario}>
      <strong>Downside confirmation</strong>
      <p>{support ? `A ${timeframe} candle close below ${fmt(support.price)} followed by a failed recovery.` : "Waiting for a confirmed support cluster before defining a downside trigger."}</p>
      {support && <p className={styles.cancel}>Cancelled if: Price reclaims support{resistance ? ` or breaks above ${fmt(resistance.price)}` : " and closes back above it"}.</p>}
    </div>
    <p className={styles.footnote}>Shared chart levels from confirmed swings. Scenarios are conditions to watch, not confirmed signals.</p>
  </div>;
}
