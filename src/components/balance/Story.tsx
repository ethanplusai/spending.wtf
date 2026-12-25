import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { writePlan, type Model } from "../../../shared/balance-model.mjs";
import {
  MENU,
  TRIES,
  balanceWord,
  exact,
  isFirstTest,
  percent,
  presetName,
} from "../../../shared/balance-words.mjs";
import {
  agreed,
  noChanges,
  presets,
  type BalanceData,
} from "../../balance-data";
import VoteTable from "./VoteTable";
import { splits } from "../../balance-votes";

const say = (n: number) => `${exact(n)} ${balanceWord(n)}`;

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
  const modelName = (key: string) =>
    story.models.find((m) => m.key === key)!.name;
  const bySavings = agreed.ids
    .map(option)
    .sort((a, b) => b.savings[9] - a.savings[9]);
  // Popular choices that at least one model didn't back.
  const near = splits(data, model).slice(0, 8);
  const short = agreed.deficit > 0;

  return (
    <div className="bal-story">
      <Section title="What all four agree on">
        <p className="bal-lead">
          The five biggest choices they share, by savings in 2036. Most of the
          money comes from a few of them.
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
                  {modelName(o.why!.model)}: “{o.why!.text}”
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

      <Section
        title={
          short
            ? "Alone, each gets to zero. Together, they stop short."
            : "Where they split"
        }
      >
        <p className="bal-lead">
          All {TRIES.all} tries reached zero, with {story.spread.changes[0]} to{" "}
          {story.spread.changes[1]} changes and {percent(story.spread.tax[0])}{" "}
          to {percent(story.spread.tax[1])} of savings from taxes. They got the
          same instructions and couldn’t see each other’s work. These are the
          most popular choices that at least one model didn’t back.
        </p>
        <VoteTable
          rows={near}
          models={story.models}
          label="Popular choices the models split on"
        />
        <p>
          <a className="btn dark" href="/balance/models">
            Compare all four models <ArrowRight size={17} aria-hidden="true" />
          </a>
        </p>
      </Section>

      <Section title="The strongest case against it">
        <p className="bal-lead">
          Every try also had to argue against its own plan. These are the main
          objections to the shared one, in our words.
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
            These are choices about values, not an expert recommendation. Four
            models agreeing doesn’t make them right. They learned from much of
            the same writing, so they can share the same blind spots. CBO, the
            Congressional Budget Office, doesn’t endorse any option.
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
              rates, the shared plan ends 2036 with a{" "}
              {say(story.higherRates.agreed)} instead of a {say(agreed.deficit)}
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
                  .filter((p) => p !== noChanges && !isFirstTest(p.slug))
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
            The calculation, all {TRIES.all} tries and the tests are{" "}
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

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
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
