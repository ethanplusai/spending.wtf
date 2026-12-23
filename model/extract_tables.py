"""Turn CBO's options workbook (as pipe-delimited text) into data/cbo_option_tables.json.

Only needed when CBO revises the workbook. The JSON it writes is committed, so everything
else in this folder runs without the source file.

  python extract_tables.py PATH_TO_TEXT

PATH_TO_TEXT is a text conversion of
https://www.cbo.gov/system/files/2026-12/62259-budget-options-data.xlsx
with one line per row, cells joined by "|" and markdown padding removed.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
YEARS = list(range(2027, 2037))


def number(cell):
    """'*' means CBO printed a value too small to show; we carry it as 0."""
    cell = cell.strip()
    if cell in ("*", "-", "-0", "-0.0"):
        return 0.0
    return float(cell.replace(",", ""))


def main(path):
    options, current = [], None
    for line in Path(path).read_text().splitlines():
        cells = [c.strip() for c in line.split("|")]
        start = re.fullmatch(r"Option (\d+)", cells[0])
        if start and "Table of Contents" not in line:
            current = {"option": int(start.group(1)), "title": None, "effective": None, "rows": []}
            current["budget_function"] = cells[-1] if len(cells) > 5 else None
            options.append(current)
            heading = ""
            continue
        if current is None:
            continue
        if line.startswith("## "):
            current = None
            continue
        if current["title"] is None:
            current["title"] = re.sub(r"\s+", " ", cells[0])
            continue
        effect = re.search(r"This option would take effect in (\w+ \d{4})", line)
        if effect:
            current["effective"] = effect.group(1)
        if len(cells) >= 15 and re.fullmatch(r"[-\d.,*]+", cells[3] or "x"):
            if cells[3] == "2027":
                continue
            label = re.sub(r"\s+", " ", " ".join(c for c in cells[:3] if c))
            printed = cells[3:15]
            current["rows"].append(
                {
                    "section": heading,
                    "label": label,
                    "values": [number(c) for c in printed[:10]],
                    "total_2027_2031": number(printed[10]),
                    "total_2027_2036": number(printed[11]),
                    "printed": printed,
                }
            )
        elif not effect and len(line) < 200:
            heading = " ".join(c for c in cells if c)
    out = {
        "source": "https://www.cbo.gov/system/files/2026-12/62259-budget-options-data.xlsx",
        "unit": "billions of nominal dollars, federal fiscal years",
        "years": YEARS,
        "note": "Values exactly as CBO printed them. Signs follow each row label. '*' (too small to print) is 0 in values.",
        "options": options,
    }
    text = json.dumps(out, ensure_ascii=False, indent=1)
    text = re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m.group(1)) + "]", text)
    (HERE / "data/cbo_option_tables.json").write_text(text + "\n")
    print(len(options), "options,", sum(len(o["rows"]) for o in options), "rows")


if __name__ == "__main__":
    main(sys.argv[1])
