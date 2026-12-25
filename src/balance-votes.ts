import type { Model, Option } from "../shared/balance-model.mjs";
import type { BalanceData } from "./balance-data";

/** One choice, with every version of it, and the share of each model's tries that picked it. */
export type Vote = {
  key: string;
  name: string;
  shares: number[];
  /** Each version's own shares, for choices where the models could pick a size. */
  versions: { id: string; name: string; shares: number[] }[];
};

/** Tries pick at most one version of an option, except Option 7, whose four parts can be combined. */
export function votes(
  data: BalanceData,
  model: Model,
  count: (option: Option, at: number) => number = (o, at) => o.votes[at],
): Vote[] {
  const rows = new Map<string, Option[]>();
  for (const o of model.options) {
    const key = o.option === 7 ? o.id : String(o.option);
    rows.set(key, [...(rows.get(key) ?? []), o]);
  }
  const share = (o: Option, at: number) =>
    count(o, at) / data.story.models[at].runs;
  const each = <T>(use: (at: number) => T) =>
    data.story.models.map((_, at) => use(at));
  return [...rows].map(([key, options]) => ({
    key,
    name:
      (options.length > 1 && data.titles[options[0].option]) || options[0].name,
    shares: each((at) => options.reduce((sum, o) => sum + share(o, at), 0)),
    versions:
      options.length > 1
        ? options
            .map((o) => ({
              id: o.id,
              name: o.name,
              shares: each((at) => share(o, at)),
            }))
            .filter((v) => v.shares.some((s) => s > 0))
        : [],
  }));
}

export const backed = (share: number) => share > 0.5;
const total = (v: Vote) => v.shares.reduce((a, b) => a + b, 0);

/** Choices at least one model backs and at least one doesn't, most popular first. */
export const splits = (data: BalanceData, model: Model) =>
  votes(data, model)
    .filter((v) => v.shares.some(backed) && !v.shares.every(backed))
    .sort((a, b) => total(b) - total(a));
