import { useId, useState } from "react";
import { ChevronDown, Search, Undo2 } from "lucide-react";
import type { Model, Option } from "../../../shared/balance-model.mjs";
import { exact } from "../../../shared/balance-words.mjs";
import type { BalanceData, ModelInfo } from "../../balance-data";
import { brokenRule, rules, type RuleKey } from "../../balance-rules";

/** One line in the list: a single option, or several versions of one option. */
type Row = { key: string; title: string; versions: Option[] };
export type Notice = {
  /** The row it belongs under, or null for the top of the list. */
  at: string | null;
  text: string;
  /** What to go back to, when there is something to undo. */
  undo?: { ids: string[]; rules: RuleKey[] };
};
const FILTERS = [
  ["all", "All"],
  ["on", "Turned on"],
  ["spending", "Spending"],
  ["tax", "Taxes"],
] as const;

const in2036 = (o: Option) => o.savings[9];
const amount = (billions: number) =>
  billions < 0.5 ? "Under $1 billion" : exact(billions);
function range(versions: Option[]) {
  const all = versions.map(in2036);
  const [low, high] = [Math.min(...all), Math.max(...all)].map(Math.round);
  return low === high ? exact(high) : `$${low} to ${exact(high)}`;
}

export default function OptionList({
  data,
  model,
  ids,
  activeRules,
  notice,
  change,
  undo,
}: {
  data: BalanceData;
  model: Model;
  ids: string[];
  activeRules: RuleKey[];
  notice: Notice | null;
  /** Turns one version on, or turns the whole row off when `id` is null. */
  change: (row: string, id: string | null, versions: string[]) => void;
  undo: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [open, setOpen] = useState<string[]>(["medicare", "purchase-tax"]);
  const searchId = useId();

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = data.groups
    .filter((g) => filter === "all" || filter === "on" || g.side === filter)
    .map((group) => {
      const rows: Row[] = group.options.flatMap((n) => {
        const versions = model.options.filter((o) => o.option === n);
        const title = data.titles[n];
        return title
          ? [{ key: String(n), title, versions }]
          : versions.map((o) => ({ key: o.id, title: o.name, versions: [o] }));
      });
      const visible = rows.filter((row) => {
        if (filter === "on" && !row.versions.some((o) => ids.includes(o.id)))
          return false;
        const text = [
          group.title,
          row.title,
          data.explain[row.versions[0].option] ?? "",
          ...row.versions.flatMap((o) => [o.name, o.affected]),
        ]
          .join(" ")
          .toLowerCase();
        return words.every((w) => text.includes(w));
      });
      const on = rows.filter((r) => r.versions.some((o) => ids.includes(o.id)));
      return { ...group, rows, visible, on: on.length };
    })
    .filter((g) => g.visible.length);
  const searching = words.length > 0 || filter === "on";
  const allOpen = groups.every((g) => open.includes(g.key));

  return (
    <div className="bal-list">
      <div className="bal-find">
        <label className="bal-search" htmlFor={searchId}>
          <Search size={18} aria-hidden="true" />
          <span className="bal-sr">Search the options</span>
          <input
            id={searchId}
            type="search"
            placeholder="Search the options"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="bal-filters" role="group" aria-label="Show">
          {FILTERS.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
              {key === "on" && ` (${ids.length})`}
            </button>
          ))}
        </div>
      </div>
      <p className="bal-list-note">
        <span>
          Amounts are savings in 2036, before overlaps. Listed in the budget
          office’s order.
        </span>
        {!searching && (
          <button
            type="button"
            onClick={() =>
              setOpen(allOpen ? [] : data.groups.map((g) => g.key))
            }
          >
            {allOpen ? "Close all" : "Open all"}
          </button>
        )}
      </p>
      {notice?.at === null && <NoticeBox notice={notice} undo={undo} />}
      {!groups.length && (
        <p className="bal-none">
          {words.length
            ? `No options match “${query.trim()}”.`
            : "Nothing is turned on yet."}
        </p>
      )}
      {groups.map((group) => {
        const isOpen = searching || open.includes(group.key);
        return (
          <section className="bal-group" key={group.key}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-disabled={searching || undefined}
                onClick={() =>
                  !searching &&
                  setOpen(
                    open.includes(group.key)
                      ? open.filter((k) => k !== group.key)
                      : [...open, group.key],
                  )
                }
              >
                <span>
                  <small>{group.side === "tax" ? "Taxes" : "Spending"}</small>
                  {group.title}
                </span>
                <em>
                  {group.on} of {group.rows.length} on
                </em>
                <ChevronDown size={20} aria-hidden="true" />
              </button>
            </h3>
            {isOpen && (
              <ul>
                {group.visible.map((row) => (
                  <OptionRow
                    key={row.key}
                    row={row}
                    explain={data.explain[row.versions[0].option]}
                    models={data.story.models}
                    ids={ids}
                    activeRules={activeRules}
                    notice={notice?.at === row.key ? notice : null}
                    change={change}
                    undo={undo}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function OptionRow({
  row,
  explain,
  models,
  ids,
  activeRules,
  notice,
  change,
  undo,
}: {
  row: Row;
  explain?: string;
  models: ModelInfo[];
  ids: string[];
  activeRules: RuleKey[];
  notice: Notice | null;
  change: (row: string, id: string | null, versions: string[]) => void;
  undo: () => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { versions } = row;
  const chosen = versions.find((o) => ids.includes(o.id));
  const allowed = versions.filter((o) => !brokenRule(o, activeRules));
  const locked = !allowed.length;
  const several = versions.length > 1;
  const about = chosen ?? versions[0];
  const modelName = (key: string) => models.find((m) => m.key === key)!.name;
  const everyId = versions.map((o) => o.id);
  return (
    <li className="bal-option" data-on={chosen ? "" : undefined}>
      <div className="bal-option-main">
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={Boolean(chosen)}
            disabled={locked}
            aria-describedby={`${id}amount ${id}note`}
            onChange={() =>
              change(row.key, chosen ? null : allowed[0].id, everyId)
            }
          />
          <span className="bal-option-name">{row.title}</span>
        </label>
        <span className="bal-option-amount" id={id + "amount"}>
          {chosen
            ? amount(in2036(chosen))
            : several
              ? range(versions)
              : amount(in2036(about))}
        </span>
      </div>
      <p className="bal-option-note" id={id + "note"}>
        {locked ? (
          <b>
            Off, because of your rule:{" "}
            {rules[brokenRule(about, activeRules)!].label.toLowerCase()}.
          </b>
        ) : (
          <>Affects {lower(about.affected)}.</>
        )}{" "}
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${several && !chosen ? `${versions.length} versions and details` : "Details"}: ${row.title}`}
          onClick={() => setOpen(!open)}
        >
          {several && !chosen ? `${versions.length} versions` : "Details"}
        </button>
      </p>
      {notice && <NoticeBox notice={notice} undo={undo} />}
      {several && (chosen || open) && (
        <fieldset className="bal-versions">
          <legend>Pick one version</legend>
          {versions.map((o) => (
            <label key={o.id}>
              <input
                type="radio"
                name={id}
                checked={chosen === o}
                disabled={Boolean(brokenRule(o, activeRules))}
                onChange={() => change(row.key, o.id, everyId)}
              />
              <span>{o.name}</span>
              <span>{amount(in2036(o))}</span>
            </label>
          ))}
        </fieldset>
      )}
      {open && (
        <div className="bal-details">
          {explain && <p>{explain}</p>}
          {about.caveat && <p>{about.caveat}</p>}
          <p>
            <b>{several ? "This version was picked by" : "Picked by"}</b>{" "}
            {models
              .map((m, i) => `${m.short} ${about.votes[i]} of ${m.runs}`)
              .join(", ")}
            .
          </p>
          {about.why && (
            <p>
              <b>Why {modelName(about.why.model)} picked it</b> (try{" "}
              {about.why.run}): “{about.why.text}”
            </p>
          )}
          {about.whyNot && (
            <p>
              <b>Why {modelName(about.whyNot.model)} left it out</b> (try{" "}
              {about.whyNot.run}): “{about.whyNot.text}”
            </p>
          )}
          <a href={about.url} target="_blank" rel="noreferrer">
            Read CBO’s estimate ↗
          </a>
        </div>
      )}
    </li>
  );
}

function NoticeBox({ notice, undo }: { notice: Notice; undo: () => void }) {
  return (
    <div className="bal-notice">
      <p>{notice.text}</p>
      {notice.undo && (
        <button type="button" onClick={undo}>
          <Undo2 size={16} aria-hidden="true" /> Undo
        </button>
      )}
    </div>
  );
}

/** Lowercases a first word unless it is a name such as VA, U.S. or Medicare. */
function lower(text: string) {
  return /^(Medicare|Medicaid|Social|TRICARE|Congress|AmeriCorps|U\.S\.|[A-Z]{2})/.test(
    text,
  )
    ? text
    : text[0].toLowerCase() + text.slice(1);
}
