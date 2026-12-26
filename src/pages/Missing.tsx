import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Page } from "../data";
import { pageURL } from "../routes";
import "../missing.css";

/** The Pentagon's full-scope audits through fiscal 2026. None has passed. */
const PENTAGON_AUDITS = 9;
const GAO = "https://www.gao.gov/products/gao-26-108073";
const PENTAGON =
  "https://www.dodig.mil/In-the-Spotlight/Article/4649309/press-release-independent-auditors-reports-on-the-dow-fy-2026-and-fy-2025-finan/";

/** What each audit of this page turned up. The first one ran before you got here. */
const findings = [
  "We checked. It isn’t here.",
  "Checked again. Still isn’t here.",
  "Looked under the couch cushions. Found a $2 trillion deficit. No page.",
  "Asked another department. They told us to ask us.",
  "Found a receipt. It’s for a different page.",
  "Formed a committee to find the page. The committee is now also missing.",
  "Published a 259-page report. This page isn’t one of them.",
  "Asked for a bigger budget to keep looking. Approved.",
  "Nine in a row. You’ve tied the Pentagon.",
  "Ten. You’ve now failed more audits than the Pentagon.",
];

const links: [Page, string][] = [
  ["budget", "Where the money goes"],
  ["taxes", "Who pays for it"],
  ["contracts", "Who gets paid"],
  ["balance", "Try to balance it"],
];

function Marks({ count, slots }: { count: number; slots: number }) {
  return (
    <span className="missing-marks" aria-hidden="true">
      {Array.from({ length: slots }, (_, i) => (
        <i key={i} className={i < count ? "is-failed" : ""}>
          {i < count && <X strokeWidth={3} />}
        </i>
      ))}
    </span>
  );
}

export default function Missing({
  path,
  go,
}: {
  path: string;
  go: (page: Page) => void;
}) {
  const [audits, setAudits] = useState(1);
  useEffect(() => {
    document.title = "Page not found | spending.wtf";
  }, []);
  const link = (page: Page) => ({
    href: pageURL(page),
    onClick: (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(page);
    },
  });
  const shown = path.length > 48 ? path.slice(0, 47) + "…" : path;
  const slots = PENTAGON_AUDITS + 1;
  return (
    <div className="missing-page">
      <h1>
        We can’t find this page. <br />
        Now we know how the auditors feel.
      </h1>
      <p className="missing-lead">
        The government’s own auditors have checked its books every year since
        1997. They have <a href={GAO}>never been able to sign off on them</a>.
        In our defense, we only lost one page.
      </p>
      <div className="missing-audits">
        <div className="missing-row">
          <h2>
            <a href={PENTAGON}>The Pentagon</a>
          </h2>
          <Marks count={PENTAGON_AUDITS} slots={slots} />
          <p>{PENTAGON_AUDITS} audits, 0 passed</p>
        </div>
        <div className="missing-row">
          <h2>{shown}</h2>
          <Marks count={Math.min(audits, slots)} slots={slots} />
          <p>
            {audits} {audits === 1 ? "audit" : "audits"}, 0 passed
          </p>
        </div>
        <div className="missing-again">
          <button className="btn dark" onClick={() => setAudits(audits + 1)}>
            Audit this page again
          </button>
          <p role="status">
            {findings[audits - 1] ?? "Still nothing. We admire the commitment."}
          </p>
        </div>
      </div>
      <nav className="missing-links" aria-label="Pages that exist">
        <h2>Pages we can find</h2>
        <ul>
          {links.map(([page, label]) => (
            <li key={page}>
              <a {...link(page)}>{label}</a>
            </li>
          ))}
          <li>
            <a {...link("overview")}>Home</a>
          </li>
        </ul>
      </nav>
    </div>
  );
}
