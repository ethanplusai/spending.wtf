import type { Page } from "./data";
export const routes: Record<Exclude<Page, "missing">, string> = {
  overview: "/",
  budget: "/budget",
  balance: "/balance",
  contracts: "/awards",
  atlas: "/funding",
  history: "/debt",
  places: "/states",
  methodology: "/sources",
  organizations: "/nonprofits",
  saved: "/notebook",
  taxes: "/taxes",
  lifetime: "/lifetime",
};
export function pageFromURL(url: string): Page {
  const u = new URL(url, "https://spending.wtf");
  if (u.pathname.startsWith("/balance/")) return "balance";
  const legacy = u.searchParams.get("view");
  if (legacy && legacy in routes) return legacy as Page;
  return (
    (Object.entries(routes).find(
      ([, path]) => path === u.pathname,
    )?.[0] as Page) ||
    (u.pathname.startsWith("/taxes/")
      ? "taxes"
      : u.pathname.startsWith("/lifetime/")
        ? "lifetime"
        : "missing")
  );
}
export function pageURL(page: Page, extra: Record<string, string> = {}) {
  const q = new URLSearchParams(extra);
  return (page === "missing" ? "/" : routes[page]) + (q.size ? "?" + q : "");
}
