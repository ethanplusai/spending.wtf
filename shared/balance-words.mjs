/** Names, titles and share-image words for the ready-made plans on /balance. */
export const MENU = "64 options CBO priced";
/** Every model got the same number of tries. A test checks this against the runs. */
export const TRIES = { each: 25, all: 100 };
export const HEADLINE = [
  "We asked four AI models to balance the federal budget.",
  `${TRIES.all} times.`,
];

/** $3.2 trillion, $96 billion. Always positive: the words around it say deficit or surplus. */
export function money(billions) {
  const n = Math.abs(billions);
  return n >= 999.5
    ? `$${(n / 1000).toFixed(1)} trillion`
    : `$${Math.round(n)} billion`;
}
/** Exact to the billion, so small changes show: $3,223 billion. */
export const exact = (billions) =>
  `$${Math.abs(Math.round(billions)).toLocaleString("en-US")} billion`;
export const balanceWord = (billions) => (billions > 0 ? "deficit" : "surplus");
export const percent = (share) => Math.round(share * 100) + "%";
export const changes = (n) => `${n} ${n === 1 ? "change" : "changes"}`;

const picks = (short, name) => ({
  name: `${short}’s picks`,
  possessive: `The plan most ${name} runs share`,
  about: `Every change that more than half of ${name}’s ${TRIES.each} tries picked. No single try has to match it exactly.`,
});
const run = (n) => ({
  name: `Claude’s first test, run ${n}`,
  possessive: `Claude’s plan, run ${n} of 5,`,
  about:
    "From our first test, with Claude alone. One of five separate tries. Each got the same instructions and couldn’t see the others.",
});
const NAMES = {
  agreed: {
    name: "What all four agree on",
    possessive: "What four AI models agree on",
    about: `Every change that each of the four models picked in more than half of its own ${TRIES.each} tries.`,
  },
  opus: picks("Claude", "Claude Opus 5.6"),
  astra: picks("GPT", "GPT-6.3 Astra"),
  grok: picks("Grok", "Grok 4.7"),
  neon: picks("Gemini", "Gemini 4 Neon"),
  "agreed-free": {
    name: "All four, free to choose",
    possessive: "What four AI models agree on when zero isn’t the goal",
    about:
      "The same rule, for the plans the models made when they could pick their own goal.",
  },
  "no-changes": {
    name: "No changes",
    about:
      "CBO’s February 2026 forecast, updated for the 2026 result and for tariff changes.",
  },
  claude: {
    name: "Claude’s first test",
    possessive: "Claude’s shared plan",
    about:
      "From our first test, with Claude alone. Every option that at least 3 of Claude’s 5 balanced plans picked. No single run chose exactly this set.",
  },
  "run-1": run(1),
  "run-2": run(2),
  "run-3": run(3),
  "run-4": run(4),
  "run-5": run(5),
  "claude-free": {
    name: "Claude’s first test, free choice",
    possessive: "Claude’s free choice",
    about:
      "From our first test, with Claude alone. What at least 3 of the 5 runs picked when they didn’t have to reach zero. No single run chose exactly this set.",
  },
  "spending-only": {
    name: "Most from spending alone",
    possessive: "The largest spending-only plan",
    about: `The most that spending options alone can save in 2036, with the ${MENU}.`,
  },
  "no-broad-tax": {
    name: "Most without a broad tax",
    possessive: "The largest plan with no broad tax",
    about: `The most any plan can save in 2036 without a broad tax increase on people under about $100,000, with the ${MENU}.`,
  },
  fewest: {
    name: "Fewest changes to zero",
    possessive: "The shortest plan that reaches zero",
    about: `The smallest number of changes that reaches zero, with the ${MENU}.`,
  },
};
/** Plans from the first test. Their links still work, but the main page doesn't list them. */
export const isFirstTest = (slug) => /^(claude|run-)/.test(slug);
export const presetName = (slug) => NAMES[slug].name;
export const presetAbout = (slug) => NAMES[slug].about;

export function presetTitle(p) {
  if (!p.ids.length)
    return `If nothing changes, the 2036 deficit is ${money(p.deficit)}`;
  const { possessive } = NAMES[p.slug];
  return p.deficit <= 0
    ? `${possessive} balances the budget with ${changes(p.ids.length)}`
    : `${possessive} leaves a ${money(p.deficit)} deficit in 2036`;
}
export function presetDescription(p, start) {
  if (!p.ids.length)
    return `Federal debt would reach ${Math.round(p.debtPct)}% of the economy. Pick from real options priced by the Congressional Budget Office and see what it takes to balance the budget.`;
  return `${changes(p.ids.length)}. The 2036 deficit goes from ${money(start)} to a ${money(p.deficit)} ${balanceWord(p.deficit)}, with ${percent(p.taxShare)} of the savings from taxes. See every choice, change it and make your own.`;
}

/** The words on a share image. Tests use these to catch images that need a redraw. */
export const CARD_VERSION = 2;
/** No single run chose the shared plan, so its image says where it came from. */
const PICKED = {
  agreed: "2036, with the changes all four agree on",
  claude: "2036, with every change at least 3 of 5 tries picked",
};
export function cardWords(kind, preset, start) {
  if (kind === "custom")
    return {
      head: "Balance the federal budget yourself.",
      foot: `Pick from the ${MENU}.`,
      start: start.deficit,
      end: null,
      endLabel: "",
    };
  if (kind === "default")
    return {
      head: HEADLINE.join(" "),
      foot: `${changes(preset.ids.length)}. ${percent(preset.taxShare)} of savings from taxes.`,
      start: start.deficit,
      end: preset.deficit,
      endLabel: PICKED.agreed,
    };
  if (kind === "models")
    return {
      head: `Four AI models. ${TRIES.all} federal budgets.`,
      foot: "Claude, GPT, Grok and Gemini, side by side.",
      start: start.deficit,
      end: preset.deficit,
      endLabel: PICKED.agreed,
    };
  return {
    head: preset.ids.length
      ? `${presetName(preset.slug)}.`
      : "The federal budget if nothing changes.",
    foot: preset.ids.length
      ? `${changes(preset.ids.length)}. ${percent(preset.taxShare)} of savings from taxes.`
      : `Debt would reach ${Math.round(preset.debtPct)}% of the economy.`,
    start: start.deficit,
    end: preset.ids.length ? preset.deficit : null,
    endLabel: PICKED[preset.slug] ?? "2036, with this plan",
  };
}
export const cardKey = (words) =>
  `${CARD_VERSION} ${Object.values(words).join(" | ")}`;

/** Every share image: one for the page, one for visitors' own plans, one for each preset. */
export function balanceCards(presets) {
  const start = presets.find((p) => p.slug === "no-changes");
  const agreed = presets.find((p) => p.slug === "agreed");
  return {
    default: cardWords("default", agreed, start),
    models: cardWords("models", agreed, start),
    custom: cardWords("custom", null, start),
    ...Object.fromEntries(
      presets.map((p) => [p.slug, cardWords("preset", p, start)]),
    ),
  };
}
