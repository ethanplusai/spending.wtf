import type { ReactNode } from "react";
import { writePlan, type Model } from "../../../shared/balance-model.mjs";
import {
  MENU,
  balanceWord,
  exact,
  percent,
  presetName,
} from "../../../shared/balance-words.mjs";
import {
  claude,
  findPreset,
  noChanges,
  presets,
  type BalanceData,
} from "../../balance-data";

const RUNS = [1, 2, 3, 4, 5];
const balancedRuns = RUNS.map((n) => findPreset(`run-${n}`)!);
const say = (n: number) => `${exact(n)} ${balanceWord(n)}`;
const span = (values: number[], show: (n: number) => string) =>
  `${show(Math.min(...values))} to ${show(Math.max(...values))}`;

export default function Story({
  data,
  model,
  choose,
}: {
  data: BalanceData;
  model: Model;
  choose: (ids: string[]) => void;
}) {
  const { story } = data;
  const option = (id: string) => model.byId.get(id)!;
  const free = story.runs.map((r) => r.free);
  const sharedFree = findPreset("claude-free")!;
  const bySavings = claude.ids
    .map(option)
    .sort((a, b) => b.savings[9] - a.savings[9]);
  const votes = (id: string) => balancedRuns.filter((r) => r.ids.includes(id));
  const everyone = model.options.filter((o) => votes(o.id).length === 5);
  const some = model.options.filter(
    (o) => votes(o.id).length > 0 && votes(o.id).length < 5,
  );
  // What changes when zero is no longer the goal.
  const freeOptions = new Map(
    sharedFree.ids.map((i) => [option(i).option, option(i)]),
  );
  const gone = claude.ids
    .map(option)
    .filter(
      (o) =>
        !sharedFree.ids.includes(o.id) &&
        !(data.titles[o.option] && freeOptions.has(o.option)),
    );
  const softened = claude.ids
    .map(option)
    .filter((o) => {
      const other = freeOptions.get(o.option);
      return data.titles[o.option] && other && other !== o;
    })
    .map((o) => ({ from: o, to: freeOptions.get(o.option)! }));

  return (
    <div className="bal-story">
      <Section title="What Claude’s shared plan does">
        <p className="bal-lead">
          Its five biggest choices, by savings in 2036. Most of the money comes
          from a few of them.
        </p>
        <ol className="bal-top" data-testid="top-five">
          {bySavings.slice(0, 5).map((o) => (
            <li key={o.id}>
              <strong>{exact(o.savings[9])}</strong>
              <div>
                <h3>{o.name}</h3>
                <p>
                  Affects {o.affected[0].toLowerCase() + o.affected.slice(1)}.
                </p>
                <p className="bal-quote">
                  Claude, run {o.why!.run}: “{o.why!.text}”
                </p>
              </div>
            </li>
          ))}
        </ol>
        <p>
          The three biggest on the spending side:{" "}
          {bySavings
            .filter((o) => o.side === "spending")
            .slice(0, 3)
            .map(
              (o) =>
                `${o.name[0].toLowerCase() + o.name.slice(1)} (${exact(o.savings[9])})`,
            )
            .join("; ")}
          .
        </p>
      </Section>

      <Section title="Who pays">
        <p className="bal-lead">
          Nearly everyone. Tax changes add about {story.revenuePct}% of the
          economy to federal revenue in 2036.
        </p>
        <dl className="bal-who">
          {story.who.map((row) => (
            <div key={row.who}>
              <dt>{row.who}</dt>
              <dd>{row.what}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Where the five agreed, and where they didn’t">
        <p className="bal-lead">
          All five runs reached zero, with{" "}
          {span(
            balancedRuns.map((r) => r.ids.length),
            String,
          )}{" "}
          changes and{" "}
          {span(
            balancedRuns.map((r) => r.taxShare!),
            percent,
          )}{" "}
          of savings from taxes. They got the same instructions and couldn’t see
          each other’s work.
        </p>
        <h3>{everyone.length} choices were in all five plans</h3>
        <ul className="bal-all" data-testid="all-five">
          {everyone.map((o) => (
            <li key={o.id}>{o.name}</li>
          ))}
        </ul>
        <details className="bal-split-votes">
          <summary>
            {some.length} choices were in some plans but not others
          </summary>
          <div
            className="bal-scroll"
            tabIndex={0}
            role="region"
            aria-label="Choices the five runs split on"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Choice</th>
                  {RUNS.map((n) => (
                    <th scope="col" key={n}>
                      Run {n}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {some.map((o) => (
                  <tr key={o.id}>
                    <th scope="row">{o.name}</th>
                    {balancedRuns.map((r) => (
                      <td
                        key={r.slug}
                        data-yes={r.ids.includes(o.id) || undefined}
                      >
                        {r.ids.includes(o.id) ? "Yes" : "–"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Section>

      <Section title="What if it didn’t have to reach zero?">
        <p className="bal-lead">
          We also let each run pick its own goal. None of the five chose zero.
          They left deficits of{" "}
          {span(
            free.map((f) => f.deficitPct),
            (n) => n.toFixed(1) + "%",
          )}{" "}
          of GDP, small enough for debt to shrink next to the economy.
        </p>
        <div
          className="bal-scroll"
          tabIndex={0}
          role="region"
          aria-label="Each run’s two plans"
        >
          <table data-testid="free-table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Told to reach zero</th>
                <th scope="col">Free to choose</th>
              </tr>
            </thead>
            <tbody>
              {RUNS.map((n, i) => (
                <tr key={n}>
                  <th scope="row">Run&nbsp;{n}</th>
                  <td>
                    <Load
                      ids={balancedRuns[i].ids}
                      choose={choose}
                      label={`Load run ${n}, told to reach zero`}
                    >
                      {say(balancedRuns[i].deficit)}
                    </Load>
                    <small>{balancedRuns[i].ids.length} changes</small>
                  </td>
                  <td>
                    <Load
                      ids={free[i].ids}
                      choose={choose}
                      label={`Load run ${n}, free to choose`}
                    >
                      {say(free[i].deficit)}
                    </Load>
                    <small>{free[i].ids.length} changes</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bal-pair">
          <div>
            <h3>What most runs dropped</h3>
            <ul>
              {gone.map((o) => (
                <li key={o.id}>{o.name}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>What most runs made smaller</h3>
            <ul>
              {softened.map(({ from, to }) => (
                <li key={from.id}>
                  {to.name}
                  <small>instead of: {from.name}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p>
          All five dropped the 5% tax on most purchases.{" "}
          {free.filter((f) => f.ids.includes("60b")).length === 1
            ? "One kept a narrower version that leaves out groceries and health care."
            : ""}
        </p>
      </Section>

      <Section title="The strongest case against it">
        <p className="bal-lead">
          Each run also had to argue against its own plan. These are the main
          objections, in our words.
        </p>
        <div className="bal-pair bal-objections" data-testid="objections">
          <div>
            <h3>From the left</h3>
            <p>{story.objections.left}</p>
          </div>
          <div>
            <h3>From the right</h3>
            <p>{story.objections.right}</p>
          </div>
        </div>
      </Section>

      <Section title="What can’t be done">
        <p className="bal-lead">
          We searched for the best possible result under each rule. This covers
          only the {MENU}. Other policies exist.
        </p>
        <div
          className="bal-scroll"
          tabIndex={0}
          role="region"
          aria-label="Which rules still allow zero"
        >
          <table data-testid="feasibility">
            <thead>
              <tr>
                <th scope="col">If you must…</th>
                <th scope="col">Zero in 2036?</th>
                <th scope="col">Plan</th>
              </tr>
            </thead>
            <tbody>
              {story.feasibility.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.rule}</th>
                  <td>
                    {row.reachesZero ? (
                      <>
                        <b>Yes.</b> It takes at least {row.ids.length} changes.
                      </>
                    ) : (
                      <>
                        <b>No.</b> The closest leaves {exact(row.deficit)}.
                      </>
                    )}
                  </td>
                  <td>
                    <Load
                      ids={row.ids}
                      choose={choose}
                      label={`Load a plan: ${row.rule}`}
                    >
                      Load
                    </Load>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Each “no” holds even with the smallest overlaps we tested. Plans that
          only just reach zero on paper miss it in about half of our simulated
          futures.
        </p>
      </Section>

      <section className="bal-section" id="limits">
        <h2>How we did this, and its limits</h2>
        <div className="bal-limits">
          <p className="bal-lead">
            These are choices about values, not an expert recommendation. Five
            runs of one model agreeing doesn’t make them right, because all five
            share the same training. CBO, the Congressional Budget Office,
            doesn’t endorse any option.
          </p>
          <ul>
            <li>
              <b>The numbers.</b> Savings come from{" "}
              <a href={data.source}>CBO’s options report</a>. The starting point
              is{" "}
              <a href={data.story.sources.cbo_10yr}>
                CBO’s February 2026 forecast
              </a>
              , updated with{" "}
              <a href={data.story.sources.treasury_fy2026}>
                Treasury’s 2026 result
              </a>{" "}
              and{" "}
              <a href={data.story.sources.cbo_tariff_update}>
                CBO’s estimate of tariff changes
              </a>
              . Other laws passed since February aren’t included.
            </li>
            <li>
              <b>Our biggest assumption is overlap.</b> Two options can save
              less together than apart. CBO rarely says how much, so we chose
              low, middle and high sizes. We also decided which options can’t be
              combined.
            </li>
            <li>
              <b>Chances.</b> We ran {data.draws.toLocaleString("en-US")}{" "}
              simulated futures with different interest rates, growth and costs,
              sized mostly from CBO’s own past errors.
            </li>
            <li>
              <b>The wider economy.</b> We don’t count slower growth from tax
              increases or spending cuts, or gains from lower debt.
            </li>
            <li>
              <b>Interest rates have risen since February.</b> CBO’s forecast
              for 10-year Treasury rates in 2027 went from{" "}
              {story.higherRates.tenYear2027February}% to{" "}
              {story.higherRates.tenYear2027}%. In our test with the higher
              rates, Claude’s shared plan ends 2036 with a{" "}
              {say(story.higherRates.claude)} instead of a {say(claude.deficit)}
              .
            </li>
            <li>
              <b>Pentagon savings may not be real savings.</b> CBO measures some
              military cuts against the Defense Department’s own plan, which
              costs more than CBO’s forecast assumes. If Congress would never
              have paid for that plan, those cuts save less, maybe nothing.
            </li>
          </ul>
          <div
            className="bal-scroll"
            tabIndex={0}
            role="region"
            aria-label="Plans with and without the Pentagon savings"
          >
            <table data-testid="pentagon">
              <caption>2036 with and without those Pentagon savings</caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">With</th>
                  <th scope="col">Without</th>
                </tr>
              </thead>
              <tbody>
                {presets
                  .filter((p) => p !== noChanges)
                  .map((p) => (
                    <tr key={p.slug}>
                      <th scope="row">{presetName(p.slug)}</th>
                      <td>{say(p.deficit)}</td>
                      <td>{say(p.withoutDod?.deficit ?? p.deficit)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p>
            The model, the five runs and the tests are{" "}
            <a href="https://github.com/ethanplusai/spending.wtf/tree/main/model">
              open source
            </a>
            . You can also{" "}
            <a href="/data/balance.json">download this page’s data</a>.
          </p>
        </div>
      </section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bal-section">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/** A plan you can open in the builder. It is a real link, so it can be shared too. */
function Load({
  ids,
  choose,
  label,
  children,
}: {
  ids: string[];
  choose: (ids: string[]) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <a
      href={"/balance?plan=" + writePlan(ids)}
      aria-label={
        typeof children === "string" ? `${children}. ${label}` : label
      }
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        choose(ids);
      }}
    >
      {children}
    </a>
  );
}
