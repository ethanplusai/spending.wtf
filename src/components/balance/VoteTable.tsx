import { percent } from "../../../shared/balance-words.mjs";
import type { ModelInfo } from "../../balance-data";
import type { Vote } from "../../balance-votes";

/** How often each model picked each choice. Darker means more often; the number says it too. */
export default function VoteTable({
  rows,
  models,
  label,
  versions = false,
}: {
  rows: Vote[];
  models: Pick<ModelInfo, "key" | "short">[];
  label: string;
  versions?: boolean;
}) {
  return (
    <div className="bal-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="bal-votes">
        <thead>
          <tr>
            <th scope="col">Share of tries that picked it</th>
            {models.map((m) => (
              <th scope="col" key={m.key}>
                {m.short}
              </th>
            ))}
          </tr>
        </thead>
        {rows.map((row) => (
          <tbody key={row.key}>
            <tr>
              <th scope="row">{row.name}</th>
              <Cells shares={row.shares} />
            </tr>
            {versions &&
              row.versions.length > 1 &&
              row.versions.map((v) => (
                <tr key={v.id} className="bal-version-row">
                  <th scope="row">{v.name}</th>
                  <Cells shares={v.shares} />
                </tr>
              ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function Cells({ shares }: { shares: number[] }) {
  return shares.map((share, i) => (
    <td key={i} data-step={Math.round(share * 5)}>
      {percent(share)}
    </td>
  ));
}
