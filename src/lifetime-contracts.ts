import { useEffect, useState } from "react";
import type { Contract } from "../shared/lifetime-tax.mjs";
import { readJSON, type Snapshot } from "./data";
import { useSnapshot } from "./environment";

let request: Promise<Contract[]> | undefined;
const load = () =>
  (request ??= fetch("/data/lifetime-contracts.json")
    .then((r) => readJSON<Snapshot<Contract[]>>(r))
    .then((s) => s.data)
    .catch((e) => {
      request = undefined;
      throw e;
    }));

/** The server includes the list on /lifetime pages; other entrances fetch it once. */
export function useContracts(wanted = true) {
  const included = useSnapshot<Snapshot<Contract[]>>("lifetime-contracts");
  const [loaded, setLoaded] = useState<Contract[]>();
  const [failed, setFailed] = useState(false);
  const needed = wanted && !included;
  useEffect(() => {
    if (!needed) return;
    let current = true;
    load().then(
      (list) => current && setLoaded(list),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [needed]);
  return { contracts: included?.data ?? loaded, failed };
}
