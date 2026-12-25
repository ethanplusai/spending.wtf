export type FilingStatus = "single" | "married";
export type TaxRules = {
  taxYear: number;
  retrievedAt: string;
  incomeTax: { source: string; note: string } & Record<
    FilingStatus,
    { standardDeduction: number; brackets: { over: number; rate: number }[] }
  >;
  payrollTax: {
    source: string;
    additionalMedicareSource: string;
    socialSecurityRate: number;
    socialSecurityWageBase: number;
    medicareRate: number;
    additionalMedicareRate: number;
    additionalMedicareOver: Record<FilingStatus, number>;
  };
};
export type Contract = {
  slug: string;
  headline: string;
  plain: string;
  company: string;
  agencyName: string;
  amount: number;
  date: string;
  awardId: string;
  generatedId: string;
  recipient: string;
  agency: string;
  department: string;
  description: string;
  url: string;
  retrievedAt: string;
};
export type Match = {
  kind: "times" | "covers" | "part" | "people";
  count: number;
  share: number;
  lead: string;
  item: string;
};
export const MAX_SALARY: number;
export const MAX_YEARS: number;
export const DEFAULTS: { salary: number; status: FilingStatus; years: number };
export function parseSalary(text: unknown): {
  value: number | null;
  problem: "empty" | "unreadable" | "negative" | "too-large" | null;
};
export function parseYears(text: unknown): number | null;
export function incomeTax(
  rules: TaxRules,
  status: FilingStatus,
  wages: number,
): number;
export function payrollTax(
  rules: TaxRules,
  status: FilingStatus,
  wages: number,
): number;
export function lifetimeTax(
  rules: TaxRules,
  input: { salary: number; status: FilingStatus; years: number },
): {
  yearly: number;
  total: number;
  yearlyPayroll: number;
  totalPayroll: number;
};
export function rankContracts(
  contracts: Contract[],
  total: number,
  limit?: number,
): Contract[];
export function describeMatch(
  contract: Contract,
  total: number,
  years: number,
): Match;
