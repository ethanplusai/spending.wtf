import { useEffect, useMemo, useState } from "react";
import presetList from "../shared/balance-presets.json";
import {
  createModel,
  type Model,
  type ModelData,
} from "../shared/balance-model.mjs";
import type { Preset } from "../shared/balance-words.mjs";
import { readJSON } from "./data";
import { useSnapshot } from "./environment";

export const presets = presetList as Preset[];
export const findPreset = (slug: string) =>
  presets.find((p) => p.slug === slug);
export const claude = findPreset("claude")!;
export const noChanges = findPreset("no-changes")!;

export type Group = {
  key: string;
  side: "spending" | "tax";
  title: string;
  options: number[];
};
export type Feasible = {
  key: string;
  rule: string;
  reachesZero: boolean;
  ids: string[];
  deficit: number;
  best: number;
  bestLowOverlap: number;
};
export type BalanceData = ModelData & {
  source: string;
  draws: number;
  years: number[];
  groups: Group[];
  titles: Record<string, string>;
  explain: Record<string, string>;
  story: {
    who: { who: string; what: string; ids: string[] }[];
    objections: { left: string; right: string };
    feasibility: Feasible[];
    runs: { goal: string; freeGoal: string; free: Omit<Preset, "slug"> }[];
    revenuePct: number;
    higherRates: {
      claude: number;
      noChanges: number;
      tenYear2027: number;
      tenYear2027February: number;
    };
    tariffTenYear: number;
    sources: Record<string, string>;
  };
};

let request: Promise<BalanceData> | undefined;
const load = () =>
  (request ??= fetch("/data/balance.json")
    .then((r) => readJSON<BalanceData>(r))
    .catch((e) => {
      request = undefined;
      throw e;
    }));

/** The server includes the file on /balance pages; other entrances fetch it once. */
export function useBalance() {
  const included = useSnapshot<BalanceData>("balance");
  const [loaded, setLoaded] = useState<BalanceData>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (included) return;
    let current = true;
    load().then(
      (data) => current && setLoaded(data),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [included]);
  const data = included ?? loaded;
  const model = useMemo<Model | undefined>(
    () => data && createModel(data),
    [data],
  );
  return { data, model, failed };
}
