export type Preset = {
  slug: string;
  ids: string[];
  deficit: number;
  deficitPct: number;
  debtPct: number;
  low: number;
  high: number;
  taxShare: number | null;
  withoutDod?: { deficit: number; debtPct: number };
  chance: number;
  chanceStable: number;
};
export const MENU: string;
export const TRIES: { each: number; all: number };
export const HEADLINE: [string, string];
export function money(billions: number): string;
export function exact(billions: number): string;
export function balanceWord(billions: number): "surplus" | "deficit";
export function percent(share: number): string;
export function changes(n: number): string;
export function isFirstTest(slug: string): boolean;
export function presetName(slug: string): string;
export function presetAbout(slug: string): string;
export function presetTitle(preset: Preset): string;
export function presetDescription(preset: Preset, start: number): string;
export type CardWords = {
  head: string;
  foot: string;
  start: number;
  end: number | null;
  endLabel: string;
};
export const CARD_VERSION: number;
export function cardWords(
  kind: "custom" | "default" | "models" | "preset",
  preset: Preset | null,
  start: Preset,
): CardWords;
export function cardKey(words: CardWords): string;
export function balanceCards(presets: Preset[]): Record<string, CardWords>;
