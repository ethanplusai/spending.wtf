#!/bin/sh
# Rebuild the data, search, simulate and test. Needs Python 3.11+ and Node.
set -eu
cd "$(dirname "$0")"
# Kept in your own cache folder, not /tmp, where another user could plant one first.
VENV="${MODEL_VENV:-${XDG_CACHE_HOME:-$HOME/.cache}/spending-model-venv}"
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/python" -c "import numpy, scipy, pytest, xdist" 2>/dev/null || "$VENV/bin/pip" install -q -r requirements.txt
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1
PY="$VENV/bin/python"
"$PY" build_options.py
"$PY" calibrate.py
"$PY" make_golden.py
"$PY" make_briefing.py
"$PY" optimize.py
"$PY" make_page.py
"$PY" -m pytest -q -p no:cacheprovider -n auto tests
node --test tests/port.mjs
