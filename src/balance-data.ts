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
export const agreed = findPreset("agreed")!;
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
export type ModelInfo = {
  key: string;
  name: string;
  short: string;
  maker: string;
  runs: number;
};
/** One try by one model, scored. */
export type Try = {
  ids: string[];
  deficit: number;
  pct: number;
  debtPct: number;
  tax: number;
};
export type ModelRuns = Omit<ModelInfo, "runs"> & {
  id: string;
  dropped: number;
  runs: { n: number; balanced: Try; free: Try; goal: string }[];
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
    /** In the same order as each option's votes. */
    models: ModelInfo[];
    spread: Record<"changes" | "deficit" | "tax", [number, number]>;
    revenuePct: number;
    higherRates: {
      agreed: number;
      noChanges: number;
      tenYear2027: number;
      tenYear2027February: number;
    };
    tariffTenYear: number;
    sources: Record<string, string>;
  };
};

/** Every try, for /balance/models. The server includes the file; a menu visit fetches it. */
export function useModelRuns() {
  const included = useSnapshot<{ models: ModelRuns[] }>("balance-models");
  const [loaded, setLoaded] = useState<{ models: ModelRuns[] }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (included) return;
    let current = true;
    fetch("/data/balance-models.json")
      .then((r) => readJSON<{ models: ModelRuns[] }>(r))
      .then(
        (d) => current && setLoaded(d),
        () => current && setFailed(true),
      );
    return () => {
      current = false;
    };
  }, [included]);
  return { runs: (included ?? loaded)?.models, failed };
}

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
