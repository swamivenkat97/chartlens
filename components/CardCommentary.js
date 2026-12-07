import { cardCommentary } from "@/lib/card-commentary";
import styles from "./CardCommentary.module.css";

export default function CardCommentary({ card, metrics, fmt, timeframe, levels }) {
  const text = cardCommentary(card.h, metrics, { fmt, timeframe, levels });
  return <div className={styles.root}>
    <h4>Current reading</h4>
    <p>{text.reading}</p>
    {text.levels.length > 0 && <>
      <h4>{card.h === "Momentum" || card.h === "Order flow" ? "Indicator references" : "Relevant levels"}</h4>
      <div className={styles.scroll}><table className={styles.table} aria-label={`${card.h} reference levels`}><tbody>
        {text.levels.map((row,i) => <tr key={`${row.label}-${i}`}><th scope="row">{row.label}</th><td>{row.detail}</td><td className={styles.value}>{row.value}</td></tr>)}
      </tbody></table></div>
    </>}
    <h4>{text.unavailable ? "What is needed" : card.h === "Risk" ? "Checks before a setup" : "Scenarios to watch"}</h4>
    {[["Upside",text.upside],["Downside",text.downside]].map(([label,s]) => <div className={styles.scenario} key={label}>
      <strong>{label}{s.invalidation ? " confirmation" : " check"}</strong>
      <p>{s.confirmation}</p>
      {s.invalidation && <p className={styles.cancel}>Cancelled if: {s.invalidation}</p>}
    </div>)}
    {!text.unavailable && <p className={styles.footnote}>Conditions to watch, not confirmed trade signals. Readings update with the selected chart.</p>}
  </div>;
}
