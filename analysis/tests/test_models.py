"""Model recovery: simulated players with a known strategy should be identified."""

import json
from pathlib import Path

import numpy as np

from mapping_curiosity.models import MODELS, decisions_for_stage, fit
from mapping_curiosity.report import analyse, report
from mapping_curiosity.session import parse_session
from mapping_curiosity.simulate import simulate_session

ROOT = Path(__file__).resolve().parents[2]
STAGES = [json.loads((ROOT / "stages" / f"{s}.json").read_text()) for s in ("t1", "t2-a", "t3-a", "t4-a", "t5-a")]


def pooled_bic(sessions, model):
    decisions = [d for s in sessions for st in s.stages for d in decisions_for_stage(st)]
    return fit(decisions, model)


def simulate(model, weights, n=4):
    return [parse_session(simulate_session(f"p{i}", STAGES, model, weights, seed=100 + i)) for i in range(n)]


def test_simulated_sessions_finish_and_parse():
    s = simulate("gradient", [4, 1, 3], n=1)[0]
    assert len(s.stages) == 5
    assert all(st.finished for st in s.stages)
    assert all(st.clicks[-1].kind == "key" for st in s.stages)


def test_recovers_a_gradient_follower():
    sessions = simulate("gradient", [4, 1, 3])
    bics = {m: pooled_bic(sessions, m)["bic"] for m in MODELS}
    assert min(bics, key=bics.get) in ("gradient", "map")
    assert bics["gradient"] < bics["explore"] - 10
    w = pooled_bic(sessions, "gradient")
    assert 1.5 < w["progress"] < 6


def test_recovers_a_local_random_walker():
    sessions = simulate("local", [5])
    bics = {m: pooled_bic(sessions, m)["bic"] for m in MODELS}
    # Extra parameters should not buy a better BIC when the walker ignores sound.
    assert bics["local"] <= bics["gradient"]
    assert bics["local"] < bics["random"] - 10


def test_recovers_a_mapper():
    sessions = simulate("map", [3, 1, 1, 3])
    bics = {m: pooled_bic(sessions, m)["bic"] for m in MODELS}
    assert min(bics, key=bics.get) == "map"


def test_report_writes_tables_and_figures(tmp_path):
    paths = []
    for i, s in enumerate(simulate("gradient", [4, 1, 3], n=2)):
        p = tmp_path / f"s{i}.json"
        p.write_text(json.dumps(s.raw))
        paths.append(str(p))
    info = report(paths, tmp_path / "out")
    assert info == {"sessions": 2, "stages": 10, "out": str(tmp_path / "out")}
    for f in ("metrics.csv", "model_fits.csv", "best_models.csv", "learning_curves.png", "model_shift.png"):
        assert (tmp_path / "out" / f).stat().st_size > 0
    metrics, _, best = analyse([parse_session(json.loads(Path(p).read_text())) for p in paths])
    assert all(0 < m["efficiency"] <= 1 for m in metrics)
    assert len(best) == 10
