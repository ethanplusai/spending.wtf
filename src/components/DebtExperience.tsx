import { useEffect, useState } from "react";
import { ArrowDown, ArrowUpRight, Pause, Play } from "lucide-react";
import type { Data, Page } from "../data";
import { money } from "../data";
type Reading = { date: string; debt: number };
const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export default function DebtExperience({
  data,
  latest,
  go,
}: {
  data: Data;
  latest?: Reading;
  go: (page: Page) => void;
}) {
  // Year-end figures, then Treasury's newest daily figure as the last stop.
  const yearEnds = data.debtHistory.filter((r) => r.year >= 1971),
    last = yearEnds.at(-1)!,
    current = latest && latest.date > last.date ? latest : undefined,
    rows = current
      ? [...yearEnds, { ...current, year: last.year + 1 }]
      : yearEnds,
    first = rows[0].year,
    end = rows.at(-1)!.year,
    // null follows the end of the timeline, including when a newer figure loads.
    [picked, setPicked] = useState<number | null>(null),
    [playing, setPlaying] = useState(false),
    [seconds, setSeconds] = useState(60),
    year = picked ?? end,
    isNow = (y: number) => !!current && y === end,
    name = (y: number) => (isNow(y) ? "Now" : String(y));
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (year + 1 >= end) {
        setPlaying(false);
        setPicked(null);
      } else setPicked(year + 1);
    }, 180);
    return () => clearTimeout(t);
  }, [playing, year, end]);
  const debt = rows.find((r) => r.year === year)!.debt,
    base = rows[0].debt,
    // OMB's table lags Treasury by months, so the newest years use Treasury's
    // own totals. The current reading uses the last completed fiscal year.
    budget =
      data.historicalBudget.find((r) => r.year === year) ??
      data.annual.find((r) => r.year === year) ??
      data.annual.at(-1)!,
    spending = (budget.spending * seconds) / (365 * 86400),
    revenue = (budget.revenue * seconds) / (365 * 86400),
    deficit = spending - revenue,
    share = (budget.revenue / budget.spending) * 100;
  return (
    <section className="debt-experience">
      <div className="experience-label">
        <span>
          <i /> THE UNITED STATES / AN OPEN FINANCIAL RECORD
        </span>
        <a href="/agents/README.md">
          Built for humans. Open to agents. <ArrowUpRight size={13} />
        </a>
      </div>
      <div className="debt-head">
        <div>
          <h1>America, this is the bill.</h1>
          <p>
            Move through time. Watch the debt grow.
            <br />
            Then follow the money behind it.
          </p>
        </div>
        <button onClick={() => go("contracts")} className="btn dark">
          Investigate the spending <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="debt-readout">
        <div>
          <span className="eyebrow">
            {isNow(year)
              ? `TOTAL NATIONAL DEBT · AS OF ${day(current!.date).toUpperCase()}`
              : `TOTAL NATIONAL DEBT · END OF FISCAL YEAR ${year}`}
          </span>
          <strong aria-live="off">
            {money(debt)}
            <span> USD</span>
          </strong>
        </div>
        <div className="debt-multiplier">
          <b>{(debt / base).toFixed(1)}×</b>
          <span>the nominal debt in 1971</span>
          <button onClick={() => go("history")}>
            Adjust for inflation & GDP <ArrowUpRight size={13} />
          </button>
        </div>
      </div>
      <div
        className="debt-bars"
        role="group"
        aria-label="Select a point in time to inspect national debt"
      >
        {rows.map((r, i) => (
          <button
            key={r.year}
            aria-label={`Debt ${isNow(r.year) ? "now" : `in ${r.year}`}: ${money(r.debt)}`}
            aria-pressed={r.year === year}
            className={r.year <= year ? "illuminated" : ""}
            style={{
              animationDelay: `${280 + i * 9}ms`,
              height: `${Math.max(3, (r.debt / rows.at(-1)!.debt) * 100)}%`,
            }}
            onPointerEnter={(e) => {
              if (e.buttons === 1) {
                setPlaying(false);
                setPicked(r.year);
              }
            }}
            onClick={() => {
              setPlaying(false);
              setPicked(r.year);
            }}
          >
            <span>
              {isNow(r.year) ? day(current!.date) : r.year}
              <b>{money(r.debt)}</b>
            </span>
          </button>
        ))}
      </div>
      <div className="timeline-control">
        <button
          className="play-control"
          aria-label={playing ? "Pause debt timeline" : "Play debt timeline"}
          onClick={() => {
            if (!playing && year === end) setPicked(first);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <span>{first}</span>
        <input
          type="range"
          min={first}
          max={end}
          value={year}
          aria-label="Scrub national debt year"
          aria-valuetext={name(year)}
          onChange={(e) => {
            setPlaying(false);
            setPicked(+e.target.value);
          }}
        />
        <output>{name(year)}</output>
        <span>{current ? current.date.slice(0, 4) : end}</span>
      </div>
      <div className="experience-source">
        <span>
          Drag to explore ↑ · Year-end Treasury figures
          {current && ", then the latest daily one"}. Not a simulated clock.
        </span>
        <a
          href={
            isNow(year)
              ? "https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/"
              : "https://fiscaldata.treasury.gov/datasets/historical-debt-outstanding/"
          }
        >
          View source ↗
        </a>
      </div>
      <div className="spending-experiment">
        <div>
          <span className="eyebrow">MAKE THE SCALE REAL</span>
          <h2>
            What happens in
            <br />
            <em>
              {seconds === 1
                ? "one second"
                : seconds === 60
                  ? "one minute"
                  : seconds === 3600
                    ? "one hour"
                    : seconds === 86400
                      ? "one day"
                      : `${seconds.toLocaleString()} seconds`}
              ?
            </em>
          </h2>
          <div className="time-presets">
            {[
              [1, "Second"],
              [60, "Minute"],
              [3600, "Hour"],
              [86400, "Day"],
            ].map(([n, label]) => (
              <button
                key={n}
                aria-pressed={seconds === n}
                className={seconds === n ? "selected" : ""}
                onClick={() => setSeconds(Number(n))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="spending-equation">
          <div>
            <span>SPENT</span>
            <strong>{money(spending)}</strong>
          </div>
          <span className="equation-sign">−</span>
          <div>
            <span>COLLECTED</span>
            <strong>{money(revenue)}</strong>
          </div>
          <span className="equation-sign">=</span>
          <div className="shortfall">
            <span>{deficit >= 0 ? "THE SHORTFALL" : "THE SURPLUS"}</span>
            <strong>{money(Math.abs(deficit))}</strong>
          </div>
          <div className="funding-meter">
            <span style={{ width: `${Math.min(100, share)}%` }} />
          </div>
          <p>
            FY {budget.year} annual totals, divided into a 365-day illustration.
            Actual spending is uneven.{" "}
            {deficit >= 0
              ? `${(100 - share).toFixed(1)}% of spending exceeded receipts.`
              : "Receipts exceeded spending."}
          </p>
        </div>
      </div>
      <a className="experience-next" href="#national-picture">
        Go deeper into the numbers <ArrowDown size={15} />
      </a>
    </section>
  );
}
