#!/usr/bin/env python3
"""Numbers behind the paper: model recovery and the sample cohort.

  python3 experiments/analyze.py   # writes experiments/results/recovery.json, cohort.json, field.json

Uses the analysis package in analysis/ (pip install -e analysis). Seeded, so the
same code gives the same numbers.
"""
import json
import pathlib
import sys
from collections import Counter

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analysis"))
from mapping_curiosity.field import compute_field, fragment_length  # noqa: E402
from mapping_curiosity.models import MODELS  # noqa: E402
from mapping_curiosity.report import analyse  # noqa: E402
from mapping_curiosity.session import parse_session  # noqa: E402
from mapping_curiosity.simulate import simulate_session  # noqa: E402
from mapping_curiosity.world import world_for  # noqa: E402

RES = ROOT / "experiments" / "results"
RES.mkdir(parents=True, exist_ok=True)
STAGE_IDS = ("t1", "t2-a", "t3-a", "t4-a", "t5-a")
STAGES = [json.loads((ROOT / "stages" / f"{s}.json").read_text()) for s in STAGE_IDS]

# 1. Model recovery: simulate players with a known strategy, fit every model to each
#    stage they played, and count which model wins by BIC.
TRUE = {"random": [], "local": [5], "explore": [4, 1], "gradient": [4, 1, 3], "map": [3, 1, 1, 3]}
N_PER_MODEL = 8
names = list(MODELS)
confusion = {m: Counter() for m in names}
for m, w in TRUE.items():
    sessions = [parse_session(simulate_session(f"{m}-{i}", STAGES, m, w, seed=1000 + 37 * i)) for i in range(N_PER_MODEL)]
    _, _, best = analyse(sessions)
    for b in best:
        confusion[m][b["best_model"]] += 1
recovery = {
    "models": names,
    "true_weights": TRUE,
    "participants_per_model": N_PER_MODEL,
    "stages": list(STAGE_IDS),
    "counts": [[confusion[t][f] for f in names] for t in names],
}
(RES / "recovery.json").write_text(json.dumps(recovery, indent=1) + "\n")
print("recovery", recovery["counts"])

# 2. The sample cohort in public/sample/ (recorded by the real game's auto-player).
paths = sorted((ROOT / "public" / "sample").glob("S*.json"))
sessions = [parse_session(json.loads(p.read_text())) for p in paths]
metrics, _, best = analyse(sessions)
tiers = sorted({m["tier"] for m in metrics})
cohort = {"participants": len(sessions), "tiers": []}
for t in tiers:
    eff = [m["efficiency"] for m in metrics if m["tier"] == t and m["efficiency"] is not None]
    clicks = [m["clicks"] for m in metrics if m["tier"] == t]
    dur = [m["duration_s"] for m in metrics if m["tier"] == t and m["duration_s"] is not None]
    wins = Counter(b["best_model"] for b in best if b["tier"] == t)
    cohort["tiers"].append({
        "tier": t,
        "efficiency_mean": round(float(np.mean(eff)), 3),
        "efficiency_min": round(float(np.min(eff)), 3),
        "efficiency_max": round(float(np.max(eff)), 3),
        "clicks_median": float(np.median(clicks)),
        "duration_median_s": round(float(np.median(dur)), 1),
        "best_model": {m: wins.get(m, 0) for m in names},
    })
(RES / "cohort.json").write_text(json.dumps(cohort, indent=1) + "\n")
print("cohort", [(t["tier"], t["efficiency_mean"]) for t in cohort["tiers"]])

# 3. The sound field of one stage, for the figure and the text: notes heard by hop
#    distance, and how many cells are far or quiet.
world = world_for(5)
field = {}
for sid, f in zip(STAGE_IDS, STAGES):
    fl = compute_field(world, f)
    field[sid] = {
        "reach": int(fl.reach),
        "quiet": int(fl.quiet.sum()),
        "far_not_quiet": int(((fl.kind == 0) & ~fl.quiet).sum()),
        "landmarks": len(f["landmarks"]),
        "keys": len(f["sequence"]),
        "max_hops": int(fl.hops.max()),
        "kind": fl.kind.tolist(),
        "landmark": fl.landmark.tolist(),
        "notes": fl.notes.tolist(),
        "quiet_cells": [int(c) for c in np.flatnonzero(fl.quiet)],
        "landmark_cells": [l["cell"] for l in f["landmarks"]],
        "key_cells": [f["landmarks"][i]["cell"] for i in f["sequence"]],
    }
field["fragment_table"] = {str(L): [fragment_length(L, h, 6) for h in range(8)] for L in (2, 3, 4)}
(RES / "field.json").write_text(json.dumps(field) + "\n")
print("field", {k: (v["reach"], v["quiet"], v["far_not_quiet"]) for k, v in field.items() if k != "fragment_table"})
