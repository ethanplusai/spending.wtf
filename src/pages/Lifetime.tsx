import {
  useContext,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowUpRight, Link2, RefreshCw, Share } from "lucide-react";
import rules from "../../shared/federal-tax-2026.json";
import {
  DEFAULTS,
  MAX_YEARS,
  describeMatch,
  lifetimeTax,
  parseSalary,
  parseYears,
  rankContracts,
  type Contract,
  type FilingStatus,
  type Match,
} from "../../shared/lifetime-tax.mjs";
import { EnvironmentContext } from "../environment";
import { useContracts } from "../lifetime-contracts";
import { dollars, findContract, shareLine } from "../seo";
import "../lifetime.css";

const salaryProblems = {
  empty: "Enter a yearly salary to see your match.",
  unreadable: "That doesn’t look like a salary. Try 75,000 or 75k.",
  negative: "Enter a salary of $0 or more.",
  "too-large": "Enter a salary of $1 billion or less.",
};
const longDate = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
const noSubscription = () => () => {};

/** Everything typed here stays in component state: no storage, URL or request. */
export default function Lifetime({
  notify,
}: {
  notify: (message: string) => void;
}) {
  const environment = useContext(EnvironmentContext);
  const { contracts, failed } = useContracts();
  const path = new URL(
    typeof location === "undefined" ? environment.url : location.href,
    "https://spending.wtf",
  ).pathname;
  const shared = findContract(contracts, path);
  // A shared link starts blank so the visitor's own salary never looks like the sender's.
  const [salaryText, setSalaryText] = useState(() =>
    path.startsWith("/lifetime/")
      ? ""
      : DEFAULTS.salary.toLocaleString("en-US"),
  );
  const [status, setStatus] = useState<FilingStatus>(DEFAULTS.status);
  const [yearsText, setYearsText] = useState(String(DEFAULTS.years));
  const [pick, setPick] = useState<string | null>(null);
  const canShare = useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );
  const ids = useId();

  const salary = parseSalary(salaryText);
  const years = parseYears(yearsText);
  const ready = salary.value !== null && years !== null;
  const tax = ready
    ? lifetimeTax(rules, { salary: salary.value!, status, years })
    : null;
  const ranked = tax ? rankContracts(contracts ?? [], tax.total) : [];
  const contract = ranked.find((c) => c.slug === pick) ?? ranked[0];
  const showShared = !ready && salary.problem === "empty" && shared;
  const shown = showShared ? shared : contract;
  const match =
    tax && contract ? describeMatch(contract, tax.total, years!) : null;

  function change(set: () => void) {
    set();
    setPick(null);
  }
  function another() {
    const at = ranked.indexOf(contract);
    setPick(ranked[(at + 1) % ranked.length].slug);
  }

  const headline = showShared
    ? { lead: "A lifetime of taxes.", item: shared.headline + "." }
    : match
      ? match
      : tax && tax.total === 0
        ? {
            lead: `${years} ${years === 1 ? "year" : "years"} of work.`,
            item: "No federal income tax.",
          }
        : { lead: "Your whole life’s taxes.", item: "One what?" };
  const salaryProblem =
    salary.problem && !(salary.problem === "empty" && shared)
      ? salaryProblems[salary.problem]
      : "";
  const yearsProblem =
    years === null ? `Enter whole years, from 1 to ${MAX_YEARS}.` : "";

  return (
    <div className="life-page">
      <section className="life-hero">
        <div
          className="life-form"
          role="group"
          aria-label="Your working life"
          data-shared={showShared ? "" : undefined}
        >
          {showShared && <p className="life-try">What could yours pay for?</p>}
          <div className="life-fields">
            <div className="life-field life-salary">
              <label htmlFor={ids + "salary"}>I make</label>
              <span className="life-money">
                <span aria-hidden="true">$</span>
                <input
                  id={ids + "salary"}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={20}
                  placeholder="75,000"
                  value={salaryText}
                  aria-invalid={Boolean(salaryProblem)}
                  aria-describedby={ids + "salary-help"}
                  onChange={(e) => {
                    const value = e.target.value;
                    change(() => setSalaryText(value));
                  }}
                  onBlur={() => {
                    if (salary.value !== null)
                      setSalaryText(salary.value.toLocaleString("en-US"));
                  }}
                />
              </span>
              <span className="life-unit">a year</span>
            </div>
            <div className="life-field">
              <label htmlFor={ids + "status"}>filing</label>
              <select
                id={ids + "status"}
                value={status}
                onChange={(e) => {
                  const value = e.target.value as FilingStatus;
                  change(() => setStatus(value));
                }}
              >
                <option value="single">single</option>
                <option value="married">married, jointly</option>
              </select>
            </div>
            <div className="life-field">
              <label htmlFor={ids + "years"}>for</label>
              <input
                id={ids + "years"}
                className="life-years"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                value={yearsText}
                aria-label="Years worked"
                aria-invalid={Boolean(yearsProblem)}
                aria-describedby={ids + "years-help"}
                onChange={(e) => {
                  const value = e.target.value;
                  change(() => setYearsText(value));
                }}
              />
              <span className="life-unit">
                {years === 1 ? "year" : "years"}
              </span>
            </div>
          </div>
          <p className="life-privacy">
            Your salary stays in this browser. We never see it.
          </p>
          <p className="life-problem" id={ids + "salary-help"} role="status">
            {salaryProblem}
          </p>
          <p className="life-problem" id={ids + "years-help"} role="status">
            {yearsProblem}
          </p>
        </div>

        <h1
          className={
            "life-result" + (headline.item.length > 36 ? " is-long" : "")
          }
        >
          <span>{headline.lead}</span> <em>{headline.item}</em>
        </h1>
        <Announce text={`${headline.lead} ${headline.item}`} />

        {failed ? (
          <p className="life-note">
            The list of contracts didn’t load. Reload the page to try again.
          </p>
        ) : shown ? (
          <>
            <Receipt
              contract={shown}
              match={showShared ? null : match}
              total={showShared ? null : (tax?.total ?? null)}
            />
            <Actions
              contract={shown}
              canShare={canShare}
              notify={notify}
              another={showShared ? null : another}
            />
          </>
        ) : (
          tax &&
          tax.total === 0 && (
            <p className="life-note">
              The standard deduction covers this whole salary, so our estimate
              is $0. Payroll taxes would still come to{" "}
              <b>{dollars(tax.totalPayroll)}</b>.
            </p>
          )
        )}
      </section>

      {tax && (
        <section className="life-math" aria-labelledby={ids + "math"}>
          <h2 id={ids + "math"}>The math</h2>
          <dl>
            <div>
              <dt>Federal income tax, one year</dt>
              <dd>{dollars(tax.yearly)}</dd>
            </div>
            <div className="is-total">
              <dt>
                Times {years} {years === 1 ? "year" : "years"}
              </dt>
              <dd>{dollars(tax.total)}</dd>
            </div>
            <div className="is-aside">
              <dt>
                Social Security and Medicare tax
                <small>
                  Taken from your pay too. Not counted in the match.
                </small>
              </dt>
              <dd>{dollars(tax.totalPayroll)}</dd>
            </div>
          </dl>
          <p>
            This is an estimate, not your tax return. It uses {rules.taxYear}{" "}
            federal rules for every year, in today’s dollars: the same salary
            throughout, wages only, the standard deduction, and no credits or
            children. Payroll tax is the employee’s share, with one person
            earning the whole salary. State taxes aren’t included.
          </p>
          <p className="life-sources">
            <a href={rules.incomeTax.source}>IRS {rules.taxYear} brackets ↗</a>
            <a href={rules.payrollTax.source}>IRS payroll tax rates ↗</a>
            <a href="/data/lifetime-contracts.json">All the contracts</a>
          </p>
        </section>
      )}

      {tax && ranked.length > 1 && (
        <section className="life-nearby" aria-labelledby={ids + "nearby"}>
          <h2 id={ids + "nearby"}>About the same money</h2>
          <ul>
            {ranked
              .filter((c) => c !== contract)
              .slice(0, 6)
              .map((c) => (
                <li key={c.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      setPick(c.slug);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <span>{c.headline}</span>
                    <b>{dollars(c.amount)}</b>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Receipt({
  contract,
  match,
  total,
}: {
  contract: Contract;
  match: Match | null;
  total: number | null;
}) {
  return (
    <div className="life-receipt">
      <div className="life-amounts">
        <p>
          <span>The contract</span>
          <strong>{dollars(contract.amount)}</strong>
        </p>
        {total !== null && (
          <p>
            <span>Your lifetime income tax</span>
            <strong>{dollars(total)}</strong>
          </p>
        )}
      </div>
      <div className="life-facts">
        <p className="life-plain">{contract.plain}</p>
        <p className="life-truth">
          {match === null
            ? "Some people pay about this much federal income tax over a career. That’s enough to pay for it."
            : match.kind === "times"
              ? "Your estimated tax would be enough to pay for all of them."
              : match.kind === "covers"
                ? "Your estimated tax would be enough to pay for it."
                : match.kind === "part"
                  ? "Your estimated tax would pay for most of it, not all."
                  : `It would take ${match.count.toLocaleString("en-US")} of you to have enough to pay for it.`}{" "}
          Nobody tracks which taxes go to which purchase.
        </p>
        <p className="life-source">
          {contract.agencyName} to {contract.company}, signed{" "}
          {longDate(contract.date)}. Amount committed so far.{" "}
          <a href={contract.url} target="_blank" rel="noreferrer">
            See the official record{" "}
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </p>
      </div>
    </div>
  );
}

function Actions({
  contract,
  canShare,
  notify,
  another,
}: {
  contract: Contract;
  canShare: boolean;
  notify: (message: string) => void;
  another: (() => void) | null;
}) {
  const text = `${shareLine(contract)} What could yours pay for?`;
  const link = () => `${location.origin}/lifetime/${contract.slug}`;
  const xURL = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent("https://spending.wtf/lifetime/" + contract.slug)}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      notify("Link copied.");
    } catch {
      notify(`Couldn’t copy. The link is ${link()}`);
    }
  }
  async function share() {
    try {
      await navigator.share({ text, url: link() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") void copy();
    }
  }
  return (
    <div className="life-actions">
      {another && (
        <button type="button" className="btn life-another" onClick={another}>
          <RefreshCw size={16} aria-hidden="true" /> Show me another
        </button>
      )}
      {canShare && (
        <button type="button" className="btn dark" onClick={share}>
          <Share size={16} aria-hidden="true" /> Share
        </button>
      )}
      <button
        type="button"
        className={"btn" + (canShare ? "" : " dark")}
        onClick={copy}
      >
        <Link2 size={16} aria-hidden="true" /> Copy link
      </button>
      <a className="btn" href={xURL} target="_blank" rel="noreferrer">
        Post on X
      </a>
      <p>
        The link shows the contract, not your salary. Friends could still guess
        your rough range from it.
      </p>
    </div>
  );
}

/** Speaks the result once typing pauses, instead of on every keystroke. */
function Announce({ text }: { text: string }) {
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(text), 700);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <p className="sr-only" aria-live="polite">
      {spoken}
    </p>
  );
}
