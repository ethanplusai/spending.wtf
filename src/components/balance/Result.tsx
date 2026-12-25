import { useEffect, useId, useRef, useState } from "react";
import {
  LAST,
  type Baseline,
  type Score,
} from "../../../shared/balance-model.mjs";
import { balanceWord, exact, percent } from "../../../shared/balance-words.mjs";

/** Counts to its new value. The real value is always there for screen readers and tests. */
export function LiveAmount({ billions }: { billions: number }) {
  const shown = useRef(billions);
  const element = useRef<HTMLSpanElement>(null);
  const [first] = useState(billions);
  useEffect(() => {
    const from = shown.current;
    const paint = (value: number) => {
      shown.current = value;
      if (element.current) element.current.textContent = exact(value);
    };
    if (
      from === billions ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return paint(billions);
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - began) / 380);
      paint(from + (billions - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [billions]);
  return (
    <>
      <span aria-hidden="true" ref={element}>
        {exact(first)}
      </span>
      <span className="bal-sr">{exact(billions)}</span>
    </>
  );
}

const TOP = 3400;
/** Yearly deficits as bars above a zero line. A surplus hangs below it. */
export function DeficitChart({
  score,
  baseline,
  years,
}: {
  score: Score;
  baseline: Baseline;
  years: number[];
}) {
  const start = baseline.primary.map((p, t) => p + baseline.interest[t]);
  const below = Math.max(420, -Math.min(...score.deficit) * 1.12);
  const height = (value: number) =>
    (100 * Math.abs(value)) / (TOP + below) + "%";
  const zero = (100 * TOP) / (TOP + below);
  return (
    <figure className="bal-chart">
      <figcaption>
        <span>Deficit each year</span>
        <span className="bal-key">
          <i aria-hidden="true" /> if nothing changes
        </span>
      </figcaption>
      <div
        className="bal-bars"
        role="img"
        aria-label={`Yearly result from a ${exact(score.deficit[0])} deficit in 2026 to a ${exact(score.deficit[LAST])} ${balanceWord(score.deficit[LAST])} in 2036. With no changes, 2036 would be a ${exact(start[LAST])} deficit.`}
      >
        <div className="bal-zero" style={{ top: zero + "%" }}>
          <span>zero</span>
        </div>
        {years.map((year, t) => {
          const value = score.deficit[t];
          return (
            <div className="bal-year" key={year}>
              <div
                className="bal-ghost"
                style={{ bottom: 100 - zero + "%", height: height(start[t]) }}
              />
              <div
                className="bal-bar"
                data-surplus={value <= 0 || undefined}
                style={
                  value > 0
                    ? {
                        top: `calc(${zero}% - ${height(value)})`,
                        height: height(value),
                      }
                    : { top: zero + "%", height: height(value) }
                }
              />
              <small>{t % 5 === 0 ? year : ""}</small>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** Debt in 2036 on one line, next to today and to doing nothing. */
export function DebtLine({
  score,
  baseline,
}: {
  score: Score;
  baseline: Baseline;
}) {
  const today = (100 * baseline.debt[0]) / baseline.gdp[0];
  const nothing = (100 * baseline.debt[LAST]) / baseline.gdp[LAST];
  const plan = score.debtPct[LAST];
  const at = (value: number) => Math.min(100, (value / 135) * 100) + "%";
  return (
    <div className="bal-debt">
      <p>
        <span>Debt in 2036</span>
        <b data-testid="debt">{plan.toFixed(1)}% of GDP</b>
      </p>
      <div className="bal-track" aria-hidden="true">
        <i className="bal-track-fill" style={{ width: at(plan) }} />
        <i className="bal-tick is-today" style={{ left: at(today) }} />
        <i className="bal-tick" style={{ left: at(nothing) }} />
      </div>
      <p className="bal-debt-key">
        <span>
          <i className="is-today" aria-hidden="true" /> {today.toFixed(1)}% now
        </span>
        <span>
          <i aria-hidden="true" /> {nothing.toFixed(1)}% with no changes
        </span>
      </p>
      <p className="bal-gdp">
        GDP is the value of everything the country produces in a year. Debt at
        100% means owing a full year of it.
      </p>
    </div>
  );
}

export function SplitBar({ share }: { share: number | null }) {
  if (share === null)
    return <p className="bal-split-empty">No savings chosen yet.</p>;
  const tax = Math.round(share * 100);
  return (
    <div className="bal-split" data-testid="split">
      <p>
        <span>
          <i className="is-spending" aria-hidden="true" /> Spending{" "}
          <b>{100 - tax}%</b>
        </span>
        <span>
          <i className="is-tax" aria-hidden="true" /> Taxes{" "}
          <b>{percent(tax / 100)}</b>
        </span>
      </p>
      <div aria-hidden="true">
        <i className="is-spending" style={{ width: 100 - tax + "%" }} />
        <i className="is-tax" style={{ width: tax + "%" }} />
      </div>
    </div>
  );
}

export function YearTable({
  score,
  baseline,
  years,
}: {
  score: Score;
  baseline: Baseline;
  years: number[];
}) {
  const id = useId();
  const signed = (v: number) =>
    v <= 0 ? `${exact(v)} surplus` : exact(v).replace(" billion", "");
  return (
    <details className="bal-table">
      <summary>Every year in numbers</summary>
      <table aria-describedby={id}>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Deficit</th>
            <th scope="col">No changes</th>
            <th scope="col">Debt, % of GDP</th>
          </tr>
        </thead>
        <tbody>
          {years.map((year, t) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              <td>{signed(score.deficit[t])}</td>
              <td>{signed(baseline.primary[t] + baseline.interest[t])}</td>
              <td>{score.debtPct[t].toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p id={id}>Billions of dollars, unless marked.</p>
      <dl>
        <div>
          <dt>Savings in 2036, added up</dt>
          <dd>{exact(score.gross[LAST])}</dd>
        </div>
        <div>
          <dt>Taken off because options overlap</dt>
          <dd>{exact(score.loss[LAST])}</dd>
        </div>
        <div>
          <dt>Interest avoided by borrowing less</dt>
          <dd>{exact(score.interestSaved[LAST])}</dd>
        </div>
      </dl>
    </details>
  );
}
