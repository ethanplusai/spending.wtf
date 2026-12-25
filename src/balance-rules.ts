import type { Option } from "../shared/balance-model.mjs";

/** Limits a visitor can set on their own plan. */
export const rules = {
  broadTax: {
    label: "No broad tax on people under about $100,000",
    breaks: (o: Option) => o.broadTax,
  },
  benefits: {
    label: "No cuts to Social Security or Medicare benefits",
    breaks: (o: Option) => o.benefitCut,
  },
  taxes: {
    label: "No tax increases",
    breaks: (o: Option) => o.side === "tax",
  },
  spending: {
    label: "No spending cuts",
    breaks: (o: Option) => o.side === "spending",
  },
} as const;
export type RuleKey = keyof typeof rules;
export const ruleKeys = Object.keys(rules) as RuleKey[];

export const brokenRule = (option: Option, active: RuleKey[]) =>
  active.find((key) => rules[key].breaks(option));

/** The searched limit that means the same as the visitor's rules, if we searched it. */
export function searchedLimit(active: RuleKey[]): string | null {
  // "No tax increases" already covers broad taxes, and "no spending cuts" covers benefits.
  const needed = active.filter(
    (key) =>
      !(key === "broadTax" && active.includes("taxes")) &&
      !(key === "benefits" && active.includes("spending")),
  );
  return (
    {
      taxes: "spending_only",
      spending: "taxes_only",
      broadTax: "no_broad_tax",
      benefits: "no_benefit_cuts",
      "broadTax benefits": "no_benefit_cuts_no_broad_tax",
    }[ruleKeys.filter((k) => needed.includes(k)).join(" ")] ?? null
  );
}
