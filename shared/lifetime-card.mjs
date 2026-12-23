/** The words on a share image. Tests use these to catch images that need a redraw. */
export const CARD_VERSION = 1;
export function cardWords(contract) {
  if (!contract)
    return {
      item: "One what?",
      amount: "",
      detail: "Enter a salary. Get one real government contract.",
    };
  return {
    item: contract.headline + ".",
    amount: "$" + Math.floor(contract.amount).toLocaleString("en-US"),
    detail: `${contract.agencyName}, ${contract.date.slice(0, 4)}`,
  };
}
export const cardKey = (contract) =>
  `${CARD_VERSION} ${Object.values(cardWords(contract)).join(" | ")}`;
