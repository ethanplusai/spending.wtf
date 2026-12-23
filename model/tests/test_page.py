"""The files behind spending.wtf/balance must match what the model says today."""
import json

import pytest

import make_page
from model import OPTIONS


@pytest.fixture(scope="module")
def files():
    return make_page.build()


def test_page_files_are_up_to_date(files):
    for path, content in files.items():
        assert path.read_text() == content, f"{path.name} is stale. Run python make_page.py"


def test_run_files_agree_with_our_rescoring(files):
    """Each run reported its own score. Ours must match it."""
    presets = {p["slug"]: p for p in json.loads(files[make_page.ROOT / "shared/balance-presets.json"])}
    for n in range(1, 6):
        run = make_page.read(f"results/runs/run-{n}.json")["balanced"]
        claimed, ours = run["score_with_d"], presets[f"run-{n}"]
        assert abs(claimed["deficit_2036_billions"] - ours["deficit"]) < 0.11
        assert abs(claimed["tax_share_of_savings"] - ours["taxShare"]) < 0.001
        chance = claimed.get("chance_of_balance", claimed.get("chance_balance"))
        assert abs(chance - ours["chance"]) < 0.0011
        assert abs(run["score_without_d"]["deficit_2036_billions"] - ours["withoutDod"]["deficit"]) < 0.11


def test_wording_covers_every_option_once():
    text = make_page.read("page_text.json")
    assert list(text["names"]) == list(OPTIONS)
    assert len(set(text["names"].values())) == len(OPTIONS)
    numbers = [n for g in text["groups"] for n in g["options"]]
    assert sorted(numbers) == sorted({o["option"] for o in OPTIONS.values()})
