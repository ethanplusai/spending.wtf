import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowDown, Check, Link2, RotateCcw } from "lucide-react";
import {
  LAST,
  addOption,
  readPlan,
  samePlan,
  scorePlan,
  writePlan,
  type Model,
} from "../../shared/balance-model.mjs";
import {
  MENU,
  balanceWord,
  changes,
  exact,
  money,
  percent,
  presetAbout,
  presetName,
  presetTitle,
  type Preset,
} from "../../shared/balance-words.mjs";
import {
  claude,
  findPreset,
  noChanges,
  presets,
  useBalance,
  type BalanceData,
} from "../balance-data";
import {
  brokenRule,
  ruleKeys,
  rules,
  searchedLimit,
  type RuleKey,
} from "../balance-rules";
import OptionList, { type Notice } from "../components/balance/OptionList";
import {
  DebtLine,
  DeficitChart,
  LiveAmount,
  SplitBar,
  YearTable,
} from "../components/balance/Result";
import Story from "../components/balance/Story";
import { EnvironmentContext } from "../environment";

export type BalanceProps = { notify: (message: string) => void };
type View = { preset: Preset | null; ids: string[]; dropped: number };
type Loaded = { data: BalanceData; model: Model };

const matchPreset = (ids: string[]) =>
  presets.find((p) => samePlan(p.ids, ids)) ?? null;
const presetPath = (p: Preset) => "/balance/" + p.slug;
const planPath = (ids: string[]) => {
  const preset = matchPreset(ids);
  return preset ? presetPath(preset) : "/balance?plan=" + writePlan(ids);
};
const list = (names: string[]) =>
  names.length < 2
    ? names.join("")
    : names.slice(0, -1).join(", ") + " and " + names.at(-1);

function readView(url: string, model: Model): View {
  const u = new URL(url, "https://spending.wtf");
  if (u.pathname === "/balance" && u.searchParams.has("plan")) {
    const { ids, dropped } = readPlan(model, u.searchParams.get("plan"));
    return { preset: matchPreset(ids), ids, dropped };
  }
  const preset = findPreset(u.pathname.replace("/balance/", "")) ?? claude;
  return { preset, ids: preset.ids, dropped: 0 };
}

export default function Balance({ notify }: BalanceProps) {
  const { data, model, failed } = useBalance();
  if (failed)
    return (
      <div className="empty">
        <h1>The budget options didn’t load.</h1>
        <button className="btn" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  if (!data || !model)
    return (
      <div className="loading">
        <p>Opening the budget…</p>
      </div>
    );
  return <Page data={data} model={model} notify={notify} />;
}

function Page({ data, model, notify }: Loaded & BalanceProps) {
  const environment = useContext(EnvironmentContext);
  const [view, setView] = useState(() =>
    readView(
      typeof location === "undefined" ? environment.url : location.href,
      model,
    ),
  );
  const [ids, setIds] = useState(view.ids);
  const [activeRules, setRules] = useState<RuleKey[]>([]);
  const [notice, setNotice] = useState<Notice | null>(() => leftOut(view));
  const current = useRef(ids);
  useEffect(() => {
    current.current = ids;
  }, [ids]);

  useEffect(() => {
    // Back, forward and menu links. Our own address changes already match the plan.
    const follow = () => {
      if (!location.pathname.startsWith("/balance")) return;
      const next = readView(location.href, model);
      if (samePlan(next.ids, current.current)) {
        if (location.pathname === "/balance" && !location.search) setView(next);
        return;
      }
      setView(next);
      setIds(next.ids);
      setRules([]);
      setNotice(leftOut(next));
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [model]);

  function show(next: string[], address: "push" | "replace") {
    current.current = next;
    setIds(next);
    try {
      history[address === "push" ? "pushState" : "replaceState"](
        {},
        "",
        planPath(next),
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    } catch {
      /* Some browsers limit how often the address can change. The plan still works. */
    }
  }
  function choosePreset(preset: Preset) {
    setView({ preset, ids: preset.ids, dropped: 0 });
    setRules([]);
    setNotice(null);
    show(preset.ids, "push");
  }
  function change(row: string, id: string | null, versions: string[]) {
    if (id === null) {
      setNotice(null);
      return show(
        ids.filter((i) => !versions.includes(i)),
        "replace",
      );
    }
    const next = addOption(model, ids, id);
    const clashes = next.removed.filter((r) => r.reason);
    setNotice(
      clashes.length
        ? {
            at: row,
            undo: { ids, rules: activeRules },
            text: `We turned off ${list(clashes.map((r) => `“${model.byId.get(r.id)!.name}”`))}, because it can’t be combined with this. ${[...new Set(clashes.map((r) => r.reason))].join(" ")}`,
          }
        : null,
    );
    show(next.ids, "replace");
  }
  function toggleRule(key: RuleKey) {
    let next = activeRules.includes(key)
      ? activeRules.filter((k) => k !== key)
      : [...activeRules, key];
    // Together these two would rule out every option.
    if (key === "taxes") next = next.filter((k) => k !== "spending");
    if (key === "spending") next = next.filter((k) => k !== "taxes");
    setRules(next);
    const kept = ids.filter((i) => !brokenRule(model.byId.get(i)!, next));
    const off = ids.length - kept.length;
    setNotice(
      off
        ? {
            at: null,
            undo: { ids, rules: activeRules },
            text: `We turned off ${off} ${off === 1 ? "option" : "options"} that broke your rule.`,
          }
        : null,
    );
    if (off) show(kept, "replace");
  }
  function undo() {
    if (!notice?.undo) return;
    setRules(notice.undo.rules);
    show(notice.undo.ids, "replace");
    setNotice(null);
  }

  const score = useMemo(() => scorePlan(model, ids), [model, ids]);
  const ends = useMemo(
    () => ({
      low: scorePlan(model, ids, "low").deficit[LAST],
      high: scorePlan(model, ids, "high").deficit[LAST],
      withoutDod: ids.some((i) => model.byId.get(i)!.dodPlan)
        ? scorePlan(
            model,
            ids.filter((i) => !model.byId.get(i)!.dodPlan),
          ).deficit[LAST]
        : null,
    }),
    [model, ids],
  );
  const preset = matchPreset(ids);
  const deficit = score.deficit[LAST];
  const spoken = `${notice ? notice.text + " " : ""}2036: ${exact(deficit)} ${balanceWord(deficit)}. ${changes(ids.length)}.`;
  // Tests and the browser wait for this before trusting a click.
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const panel = useId();

  return (
    <div className="bal-page" data-ready={ready || undefined}>
      <Opening view={view} model={model} />
      <section className="bal-builder" id="build" aria-labelledby={panel}>
        <div className="bal-builder-head">
          <h2 id={panel}>Your turn. Beat it.</h2>
          <p>
            Turn anything on or off and watch 2036 change. Can you get to zero
            with fewer than {claude.ids.length} changes, or by your own rules?
          </p>
        </div>
        <nav className="bal-presets" aria-label="Ready-made plans">
          {presets.map((p) => (
            <a
              key={p.slug}
              href={presetPath(p)}
              aria-current={preset === p ? "true" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                choosePreset(p);
              }}
            >
              {preset === p && <Check size={15} aria-hidden="true" />}
              {presetName(p.slug)}
            </a>
          ))}
        </nav>
        <p className="bal-about">
          {preset
            ? presetAbout(preset.slug)
            : `Your own plan, with ${changes(ids.length)}.`}
        </p>
        <div className="bal-bar-top" aria-hidden="true">
          <b>
            2036 {balanceWord(deficit)}
            <strong>
              <LiveAmount billions={deficit} />
            </strong>
          </b>
          <span>{changes(ids.length)}</span>
        </div>
        <div className="bal-columns">
          <div className="bal-result">
            <h3>
              Federal {balanceWord(deficit)} in 2036
              <strong
                data-testid="result"
                data-surplus={deficit <= 0 || undefined}
              >
                <LiveAmount billions={deficit} />
              </strong>
            </h3>
            <Verdict
              ids={ids}
              custom={!preset}
              deficit={deficit}
              activeRules={activeRules}
              data={data}
            />
            <DeficitChart
              score={score}
              baseline={model.baseline}
              years={data.years}
            />
            <DebtLine score={score} baseline={model.baseline} />
            <SplitBar share={score.taxShare} />
            <Odds preset={preset} ids={ids} draws={data.draws} ends={ends} />
            <Sharing
              ids={ids}
              preset={preset}
              deficit={deficit}
              notify={notify}
              reset={() => choosePreset(noChanges)}
            />
            <YearTable
              score={score}
              baseline={model.baseline}
              years={data.years}
            />
          </div>
          <div className="bal-choices">
            <fieldset className="bal-rules">
              <legend>Set your own rules</legend>
              {ruleKeys.map((key) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={activeRules.includes(key)}
                    onChange={() => toggleRule(key)}
                  />
                  <span>{rules[key].label}</span>
                </label>
              ))}
            </fieldset>
            <OptionList
              data={data}
              model={model}
              ids={ids}
              activeRules={activeRules}
              notice={notice}
              change={change}
              undo={undo}
            />
          </div>
        </div>
        <Announce text={spoken} />
      </section>
      <Story
        data={data}
        model={model}
        choose={(plan) => {
          const known = matchPreset(plan);
          setView({ preset: known, ids: plan, dropped: 0 });
          setRules([]);
          setNotice(null);
          show(plan, "push");
          document.getElementById("build")?.scrollIntoView({ block: "start" });
        }}
      />
    </div>
  );
}
const noSubscription = () => () => {};
const leftOut = (view: View): Notice | null =>
  view.dropped
    ? {
        at: null,
        text: `This link had ${view.dropped} ${view.dropped === 1 ? "choice" : "choices"} we couldn’t use, because ${view.dropped === 1 ? "it isn’t" : "they aren’t"} on the list or can’t be combined with the others. We left ${view.dropped === 1 ? "it" : "them"} out.`,
      }
    : null;

function Opening({ view, model }: { view: View; model: Model }) {
  const { preset, ids } = view;
  const isClaude = preset === claude;
  const end = scorePlan(model, ids);
  const deficit = end.deficit[LAST];
  const biggest = ids
    .map((i) => model.byId.get(i)!)
    .sort((a, b) => b.savings[9] - a.savings[9])
    .slice(0, 3);
  const width = (n: number) =>
    Math.max(0.6, (100 * Math.abs(n)) / noChanges.deficit) + "%";
  return (
    <section className="bal-opening">
      <h1>
        {isClaude ? (
          <>
            We asked Claude to balance the federal budget. <em>Five times.</em>
          </>
        ) : !ids.length ? (
          "The federal budget, if nothing changes."
        ) : preset ? (
          presetName(preset.slug) + "."
        ) : (
          <>
            Here’s a plan for the federal budget. <em>Beat it.</em>
          </>
        )}
      </h1>
      <div className="bal-versus">
        <p>
          <span>2036, if nothing changes</span>
          <strong className="is-deficit">
            {money(noChanges.deficit)} <small>deficit</small>
          </strong>
          <i aria-hidden="true" className="is-deficit" />
        </p>
        {ids.length > 0 && (
          <p>
            <span>
              2036, with{" "}
              {preset ? lowerThe(presetName(preset.slug)) : "this plan"}
            </span>
            <strong className={deficit > 0 ? "is-deficit" : undefined}>
              {money(deficit)} <small>{balanceWord(deficit)}</small>
            </strong>
            <i
              aria-hidden="true"
              className={deficit > 0 ? "is-deficit" : undefined}
              style={{ width: width(deficit) }}
            />
          </p>
        )}
      </div>
      <div className="bal-price">
        {ids.length ? (
          <>
            <p className="bal-price-lead">
              It takes {changes(ids.length)}, and {percent(end.taxShare!)} of
              the savings come from taxes.
            </p>
            <div>
              <p>
                The{" "}
                {biggest.length > 1
                  ? `${["", "", "two", "three"][biggest.length]} biggest`
                  : "only one"}
                , by savings in 2036:
              </p>
              <ol>
                {biggest.map((o) => (
                  <li key={o.id}>
                    {o.name} <b>{money(o.savings[9])}</b>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : (
          <p className="bal-price-lead">
            A deficit is what the government borrows in a year because it spends
            more than it takes in.
          </p>
        )}
      </div>
      <p className="bal-opening-foot">
        <a className="btn dark" href="#build">
          {isClaude ? "Change the plan" : "Change it yourself"}{" "}
          <ArrowDown size={17} aria-hidden="true" />
        </a>
        <span>
          {isClaude
            ? `Claude Opus 5.6 chose from the ${MENU}. This plan holds what at least 3 of its 5 tries picked. These are choices about values, not expert advice.`
            : `All options come from the ${MENU}.`}
        </span>
      </p>
    </section>
  );
}
const lowerThe = (name: string) =>
  name.startsWith("Claude") ? name : name[0].toLowerCase() + name.slice(1);

/** Did it work, and how does it compare? No praise, just the score. */
function Verdict({
  ids,
  custom,
  deficit,
  activeRules,
  data,
}: {
  ids: string[];
  custom: boolean;
  deficit: number;
  activeRules: RuleKey[];
  data: BalanceData;
}) {
  const fewest = findPreset("fewest")!.ids.length;
  const limit = data.story.feasibility.find(
    (f) => f.key === searchedLimit(activeRules),
  );
  const balanced = deficit <= 0;
  return (
    <p className="bal-verdict" data-testid="verdict">
      <b>
        {balanced ? "Reaches zero" : "Doesn’t reach zero"} with{" "}
        {changes(ids.length)}.
      </b>{" "}
      {limit && !limit.reachesZero
        ? `Under your rules, no plan can, with the ${MENU}. The closest leaves ${exact(limit.best)}.`
        : custom && balanced
          ? ids.length < claude.ids.length
            ? `Claude’s shared plan took ${claude.ids.length}. The fewest that can do it is ${fewest}.`
            : `Claude’s shared plan took ${claude.ids.length}.`
          : null}
    </p>
  );
}

function Odds({
  preset,
  ids,
  draws,
  ends,
}: {
  preset: Preset | null;
  ids: string[];
  draws: number;
  ends: { low: number; high: number; withoutDod: number | null };
}) {
  const say = (n: number) => `${exact(n)} ${balanceWord(n)}`;
  return (
    <div className="bal-odds" data-testid="odds">
      {preset && (
        <p>
          <b>
            {preset.chance < 0.01 ? "Under 1%" : percent(preset.chance)} chance
            of reaching zero.
          </b>{" "}
          That’s how often it did in {draws.toLocaleString("en-US")} simulated
          futures.
        </p>
      )}
      {ids.length > 1 && (
        <p>
          <b>
            {balanceWord(ends.low) === balanceWord(ends.high)
              ? `${exact(ends.low).replace(" billion", "")} to ${say(ends.high)}`
              : `${say(ends.low)} to ${say(ends.high)}`}
          </b>
          , depending on how much the options overlap.
          {!preset &&
            " The big number is our middle case. We only simulate chances for the ready-made plans."}
        </p>
      )}
      {ends.withoutDod !== null && (
        <p>
          <b>{say(ends.withoutDod)}</b> if the Pentagon savings never arrive.{" "}
          <a href="#limits">Why they might not</a>
        </p>
      )}
    </div>
  );
}

function Sharing({
  ids,
  preset,
  deficit,
  notify,
  reset,
}: {
  ids: string[];
  preset: Preset | null;
  deficit: number;
  notify: (message: string) => void;
  reset: () => void;
}) {
  const path = planPath(ids);
  const text = preset
    ? `${presetTitle(preset)}. What would you do?`
    : `My plan ${deficit <= 0 ? "balances the federal budget" : `gets the 2036 federal deficit to ${money(deficit)}`} with ${changes(ids.length)}. Beat it.`;
  async function copy() {
    const link = location.origin + path;
    try {
      await navigator.clipboard.writeText(link);
      notify("Link copied.");
    } catch {
      notify(`Couldn’t copy. The link is ${link}`);
    }
  }
  return (
    <div className="bal-actions">
      <button type="button" className="btn dark" onClick={copy}>
        <Link2 size={16} aria-hidden="true" /> Copy link
      </button>
      <a
        className="btn"
        href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent("https://spending.wtf" + path)}`}
        target="_blank"
        rel="noreferrer"
      >
        Post on X
      </a>
      <button
        type="button"
        className="btn"
        disabled={!ids.length}
        onClick={reset}
      >
        <RotateCcw size={16} aria-hidden="true" /> Start empty
      </button>
    </div>
  );
}

/** Speaks the result once changes pause, instead of on every click. */
function Announce({ text }: { text: string }) {
  const [spoken, setSpoken] = useState("");
  const first = useRef(text);
  useEffect(() => {
    if (text === first.current) return;
    first.current = "";
    const timer = setTimeout(() => setSpoken(text), 600);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <p className="bal-sr" aria-live="polite" data-testid="spoken">
      {spoken}
    </p>
  );
}
