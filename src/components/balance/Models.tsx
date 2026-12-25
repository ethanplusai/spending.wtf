import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { writePlan, type Model } from "../../../shared/balance-model.mjs";
import {
  MENU,
  TRIES,
  balanceWord,
  changes,
  exact,
  percent,
} from "../../../shared/balance-words.mjs";
import {
  agreed,
  findPreset,
  useModelRuns,
  type BalanceData,
  type ModelRuns,
  type Try,
} from "../../balance-data";
import { backed, splits, votes, type Vote } from "../../balance-votes";
import { Section } from "./Story";
import VoteTable from "./VoteTable";

type Kind = "balanced" | "free";
const planLink = (ids: string[]) => "/balance?plan=" + writePlan(ids);
const say = (n: number) => `${exact(n)} ${balanceWord(n)}`;
const range = (values: number[], show: (n: number) => string) =>
  `${show(Math.min(...values))} to ${show(Math.max(...values))}`;
const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[half]
    : (sorted[half - 1] + sorted[half]) / 2;
};
/** Of all the changes in either of two tries, how many are in both, averaged over every pair. */
function sameness(plans: string[][]) {
  let sum = 0;
  let pairs = 0;
  plans.forEach((a, i) =>
    plans.slice(i + 1).forEach((b) => {
      const both = a.filter((id) => b.includes(id)).length;
      sum += both / (a.length + b.length - both);
      pairs++;
    }),
  );
  return pairs ? sum / pairs : 1;
}

export default function Models({
  data,
  model,
}: {
  data: BalanceData;
  model: Model;
}) {
  const { runs, failed } = useModelRuns();
  const { models } = data.story;
  const all = votes(data, model);
  const everyone = all.filter((v) => v.shares.every(backed));
  const picked = all.filter((v) => v.shares.some((s) => s > 0));
  // Backed by one model only, or by every model but one.
  const alone = (at: number) =>
    all.filter((v) => backed(v.shares[at]) && backers(v) === 1);
  const refused = (at: number) =>
    all.filter(
      (v) => !backed(v.shares[at]) && backers(v) === models.length - 1,
    );

  return (
    <div className="bal-page">
      <section className="bal-opening bal-models-opening">
        <h1>
          Four AI models. {TRIES.all} federal budgets. Here’s where they split.
        </h1>
        <p className="bal-lead">
          {models
            .slice(0, -1)
            .map((m) => m.name)
            .join(", ")}{" "}
          and {models.at(-1)!.name} each got the same instructions and the same{" "}
          {MENU}. Each tried {TRIES.each} times to balance the federal budget by
          2036, without seeing the other tries.
        </p>
        <div className="bal-opening-foot">
          <a className="btn dark" href="/balance">
            See what all four agree on{" "}
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </section>
      {runs ? (
        <Tries runs={runs} />
      ) : (
        <Section title="Side by side">
          <p>{failed ? "The tries didn’t load." : "Loading the tries…"}</p>
          {failed && (
            <button className="btn" onClick={() => location.reload()}>
              Try again
            </button>
          )}
        </Section>
      )}

      <Section title="What sets each one apart">
        <p className="bal-lead">
          A model backs a choice when it picks it in more than half of its
          tries. These are the choices where one model stood alone.
        </p>
        <dl className="bal-who" data-testid="apart">
          {models.map((m, at) => (
            <div key={m.key}>
              <dt>{m.name}</dt>
              <dd>
                <Alone label="Backed by this model alone" rows={alone(at)} />
                <Alone
                  label="Backed by the other three, but not this one"
                  rows={refused(at)}
                />
                {!alone(at).length &&
                  !refused(at).length &&
                  "It never stood alone."}
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="The biggest splits">
        <p className="bal-lead">
          All four back {everyone.length} of the same choices, though not always
          the same version. They split on {splits(data, model).length} more.
          These have the widest gap between two models.
        </p>
        <VoteTable
          rows={[...splits(data, model)]
            .sort((a, b) => gap(b) - gap(a))
            .slice(0, 10)}
          models={models}
          label="The biggest splits between the models"
        />
      </Section>

      <Section title="Every choice they made">
        <p className="bal-lead">
          All {picked.length} choices that at least one try picked, most popular
          first. Indented rows show which version they went for.
        </p>
        <VoteTable
          rows={picked.sort((a, b) => total(b) - total(a))}
          models={models}
          label="Every choice and how often each model picked it"
          versions
        />
      </Section>

      {runs && <Free runs={runs} />}

      <Section title="How to read this">
        <ul>
          <li>
            <b>Same test for everyone.</b> Each try started fresh, with web
            search off, the same briefing and the same scoring tool. Each had to
            hand in a plan that reaches zero, and a second one with its own
            goal.
          </li>
          <li>
            <b>
              {TRIES.each} tries aren’t {TRIES.each} opinions.
            </b>{" "}
            They show how steady one model is. They come from the same training,
            so they don’t count as independent people.
          </li>
          <li>
            <b>The apps differ.</b> Each model ran in its maker’s coding app,
            except Gemini 4 Neon, which ran in Grok Build. That can affect how a
            model works.
          </li>
          {runs && (
            <li>
              <b>Which tries count.</b>{" "}
              {runs.some((m) => m.dropped)
                ? `We left out ${runs.reduce((n, m) => n + m.dropped, 0)} finished plans that broke a rule or missed zero.`
                : "Every finished plan followed the rules and reached zero, so we didn’t leave any out."}{" "}
              Some tries stopped early because of an app’s permission settings,
              and some early ones picked up instructions meant for other work.
              We ran those again from the start.
            </li>
          )}
          <li>
            <b>Agreement isn’t proof.</b> These are choices about values. CBO,
            the Congressional Budget Office, doesn’t endorse any option. See{" "}
            <a href="/balance#limits">how the numbers work</a>.
          </li>
        </ul>
        <p>
          <a href="/data/balance-models.json">Download all {TRIES.all} tries</a>{" "}
          or read each one’s reasons in the{" "}
          <a href="https://github.com/ethanplusai/spending.wtf/tree/main/model/results/models">
            open source files
          </a>
          .
        </p>
      </Section>
    </div>
  );
}
const backers = (v: Vote) => v.shares.filter(backed).length;
const total = (v: Vote) => v.shares.reduce((a, b) => a + b, 0);
const gap = (v: Vote) => Math.max(...v.shares) - Math.min(...v.shares);

function Alone({ label, rows }: { label: string; rows: Vote[] }) {
  if (!rows.length) return null;
  return (
    <>
      <b>{label}</b>
      <ul>
        {rows.map((v) => (
          <li key={v.key}>{v.name}</li>
        ))}
      </ul>
    </>
  );
}

function Tries({ runs }: { runs: ModelRuns[] }) {
  return (
    <>
      <Section title="Side by side">
        <div
          className="bal-scroll"
          tabIndex={0}
          role="region"
          aria-label="The four models side by side"
        >
          <table className="bal-compare" data-testid="side-by-side">
            <thead>
              <tr>
                <th scope="col">Plans that reach zero</th>
                {runs.map((m) => (
                  <th scope="col" key={m.key}>
                    {m.name}
                    <small>{m.maker}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row title="Changes, fewest to most" runs={runs}>
                {(plans) =>
                  range(
                    plans.map((p) => p.ids.length),
                    String,
                  )
                }
              </Row>
              <Row title="Middle result in 2036" runs={runs}>
                {(plans) => say(middle(plans.map((p) => p.deficit)))}
              </Row>
              <Row title="Savings from taxes" runs={runs}>
                {(plans) =>
                  range(
                    plans.map((p) => p.tax),
                    percent,
                  )
                }
              </Row>
              <Row
                title="How alike its own tries are"
                note="Share of choices that two of its tries have in common, on average"
                runs={runs}
              >
                {(plans) => percent(sameness(plans.map((p) => p.ids)))}
              </Row>
              <tr>
                <th scope="row">
                  Its most common picks
                  <small>What more than half of its tries chose</small>
                </th>
                {runs.map((m) => {
                  const plan = findPreset(m.key)!;
                  return (
                    <td key={m.key}>
                      <a href={"/balance/" + m.key}>
                        {changes(plan.ids.length)}
                      </a>
                      <small>{say(plan.deficit)}</small>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          For comparison, the plan all four share has{" "}
          <a href="/balance">{changes(agreed.ids.length)}</a> and ends 2036 with
          a {say(agreed.deficit)}.
        </p>
      </Section>
      <Section title="How much should come from taxes?">
        <p className="bal-lead">
          Each dot is one plan that reaches zero. Further right means more of
          the savings come from taxes.
        </p>
        <Dots
          runs={runs}
          kind="balanced"
          value={(t) => t.tax}
          show={percent}
          step={0.1}
          title="Share of savings from taxes"
        />
        <TryList runs={runs} kind="balanced" />
      </Section>
    </>
  );
}

function Free({ runs }: { runs: ModelRuns[] }) {
  return (
    <Section title="And if zero isn’t the goal?">
      <p className="bal-lead">
        Each try also made a plan with a goal it chose itself. These are the
        deficits those plans leave in 2036. With no changes, it would be{" "}
        {exact(findPreset("no-changes")!.deficit)}.
      </p>
      <Dots
        runs={runs}
        kind="free"
        value={(t) => t.deficit}
        show={(n) => (n ? exact(n) : "$0")}
        step={500}
        title="Deficit left in 2036"
      />
      <TryList runs={runs} kind="free" />
    </Section>
  );
}

function Row({
  title,
  note,
  runs,
  children,
}: {
  title: string;
  note?: string;
  runs: ModelRuns[];
  children: (plans: Try[]) => string;
}) {
  return (
    <tr>
      <th scope="row">
        {title}
        {note && <small>{note}</small>}
      </th>
      {runs.map((m) => (
        <td key={m.key}>{children(m.runs.map((r) => r.balanced))}</td>
      ))}
    </tr>
  );
}

/** One row of dots for each model. Close values stack, so every try stays visible. */
function Dots({
  runs,
  kind,
  value,
  show,
  step,
  title,
}: {
  runs: ModelRuns[];
  kind: Kind;
  value: (t: Try) => number;
  show: (n: number) => string;
  step: number;
  title: string;
}) {
  const [active, setActive] = useState<{ m: number; n: number } | null>(null);
  const values = runs.flatMap((m) => m.runs.map((r) => value(r[kind])));
  const low = Math.floor(Math.min(...values) / step + 1e-9) * step;
  const high = Math.ceil(Math.max(...values) / step - 1e-9) * step;
  const at = (n: number) => (100 * (n - low)) / (high - low);
  const ticks = Array.from(
    { length: Math.round((high - low) / step) + 1 },
    (_, i) => low + i * step,
  );
  const shown =
    active && runs[active.m].runs.find((r) => r.n === active.n)?.[kind];
  return (
    <figure className="bal-dots" data-testid={"dots-" + kind}>
      <figcaption>
        {title}
        <span>
          {active && shown
            ? `${runs[active.m].short}, try ${active.n}: ${changes(shown.ids.length)}, ${say(shown.deficit)}, ${percent(shown.tax)} from taxes`
            : "Point at a dot for details, or select it to open the plan"}
        </span>
      </figcaption>
      {runs.map((m, index) => {
        const spots = stack(m.runs.map((r) => at(value(r[kind]))));
        const deep = Math.max(...spots);
        return (
          <div className="bal-dots-row" key={m.key}>
            <b>{m.short}</b>
            <div
              className="bal-dots-plot"
              style={{ height: 34 + deep * 13 + "px" }}
            >
              {ticks.map((t) => (
                <i key={t} style={{ left: at(t) + "%" }} />
              ))}
              {m.runs.map((r, i) => (
                <a
                  key={r.n}
                  href={planLink(r[kind].ids)}
                  tabIndex={-1}
                  aria-hidden="true"
                  style={{
                    left: at(value(r[kind])) + "%",
                    bottom: 5 + spots[i] * 13 + "px",
                  }}
                  onMouseEnter={() => setActive({ m: index, n: r.n })}
                  onMouseLeave={() => setActive(null)}
                />
              ))}
            </div>
          </div>
        );
      })}
      <div className="bal-dots-row" aria-hidden="true">
        <b />
        <div className="bal-dots-axis">
          {ticks.map((t) => (
            <span key={t} style={{ left: at(t) + "%" }}>
              {show(t)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
/** How high each dot sits, so that dots closer than 2.2% of the width don't cover each other. */
function stack(spots: number[]) {
  const levels: number[] = [];
  const result = spots.map(() => 0);
  spots
    .map((x, i) => ({ x, i }))
    .sort((a, b) => a.x - b.x)
    .forEach(({ x, i }) => {
      let level = levels.findIndex((last) => x - last >= 2.2);
      if (level < 0) level = levels.length;
      levels[level] = x;
      result[i] = level;
    });
  return result;
}

/** The same tries as links and numbers, for keyboards, screen readers and small screens. */
function TryList({ runs, kind }: { runs: ModelRuns[]; kind: Kind }) {
  return (
    <details className="bal-tries">
      <summary>See all {TRIES.all} as a list</summary>
      <div
        className="bal-scroll"
        tabIndex={0}
        role="region"
        aria-label="Every try as a list"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Try</th>
              <th scope="col">Changes</th>
              <th scope="col">2036</th>
              <th scope="col">From taxes</th>
            </tr>
          </thead>
          <tbody>
            {runs.flatMap((m) =>
              m.runs.map((r) => (
                <tr key={m.key + r.n}>
                  <th scope="row">
                    <a href={planLink(r[kind].ids)}>
                      {m.short}, try {r.n}
                    </a>
                    {kind === "free" && <small>{r.goal}</small>}
                  </th>
                  <td>{r[kind].ids.length}</td>
                  <td>{say(r[kind].deficit)}</td>
                  <td>{percent(r[kind].tax)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}
