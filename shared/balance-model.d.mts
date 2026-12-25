export type Overlap = "low" | "central" | "high";
export type Side = "spending" | "tax";
export type Baseline = {
  gdp: number[];
  primary: number[];
  interest: number[];
  debt: number[];
  rate: number[];
};
export type Quote = { model: string; run: number; text: string };
export type Option = {
  id: string;
  option: number;
  side: Side;
  name: string;
  affected: string;
  savings: number[];
  url: string;
  caveat: string | null;
  broadTax: boolean;
  benefitCut: boolean;
  dodPlan: boolean;
  /** How many tries by each model picked it, in the order of story.models. */
  votes: number[];
  why: Quote | null;
  whyNot: Quote | null;
};
export type Rule = { ids: string[]; reason: string | null };
export type Pair = [string, string, number, number, number];
export type ModelData = {
  baseline: Baseline;
  options: Option[];
  exclusive: Rule[];
  pairs: Pair[];
};
export type Model = ModelData & { byId: Map<string, Option> };
export type Score = {
  gross: number[];
  loss: number[];
  net: number[];
  interestSaved: number[];
  primary: number[];
  deficit: number[];
  debt: number[];
  debtPct: number[];
  taxShare: number | null;
  targets: Record<
    "balance" | "primary_balance" | "stable_debt" | "deficit_3pct",
    boolean
  >;
};
export const LAST: number;
export function makeBaseline(
  source: unknown,
  params: unknown,
  name?: "cbo" | "updated" | "updated_high_rates",
): Baseline;
export function createModel(data: ModelData): Model;
export function scorePlan(
  model: Model,
  ids: string[],
  overlap?: Overlap,
): Score;
export function countProblems(model: Model, ids: string[]): number;
export function inOrder(model: Model, ids: string[]): string[];
export function addOption(
  model: Model,
  ids: string[],
  id: string,
): { ids: string[]; removed: { id: string; reason: string | null }[] };
export function writePlan(ids: string[]): string;
export function readPlan(
  model: Model,
  text: string | null | undefined,
): { ids: string[]; dropped: number };
export function samePlan(a: string[], b: string[]): boolean;
