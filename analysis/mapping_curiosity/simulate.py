"""Simulated participants, for checking that the model fits recover known strategies."""

from __future__ import annotations

import numpy as np

from .field import compute_field
from .metrics import view_center
from .models import choice_probs, stage_features
from .world import world_for


def _click_result(file: dict, cell: int, found: set[int]) -> dict:
    slot_of = {file["landmarks"][li]["cell"]: s for s, li in enumerate(file["sequence"])}
    if cell not in slot_of:
        return {"kind": "sound", "cell": cell}
    s = slot_of[cell]
    if s in found:
        return {"kind": "repeat", "cell": cell, "slot": s}
    nxt = next(i for i in range(len(file["sequence"])) if i not in found)
    if file["ordered"] and s != nxt:
        return {"kind": "early", "cell": cell, "slot": s}
    found.add(s)
    return {"kind": "key", "cell": cell, "slot": s, "complete": len(found) == len(file["sequence"])}


#: A made-up participant who starts as a local random walker and ends up using a sound map.
LEARNER = [("local", [4]), ("explore", [4, 1]), ("gradient", [4, 1, 3]), ("map", [3, 1, 1, 3]), ("map", [3, 1, 1, 4])]


def simulate_session(participant: str, stages: list[dict], model, weights=None, seed: int = 0, max_clicks: int = 300) -> dict:
    """A session file as the play page would write it, with clicks chosen by a model.

    `model` is a model name (with `weights`), or a list of (model, weights) per stage.
    """
    plan = model if isinstance(model, list) else [(model, weights)] * len(stages)
    rng = np.random.default_rng(seed)
    t = 0
    samples, events = [], [{"t": 0, "type": "session-start"}]
    for i, f in enumerate(stages):
        world = world_for(f["gridSize"])
        compute_field(world, f)  # validate early
        events.append({"t": t, "type": "stage-start", "stage": i})
        samples.append([t, i, *f["start"], None, None, None, None, None, -1, 0])
        prev = world.cell_at(view_center(f["start"]))
        clicked, found, observed = set(), set(), []
        for _ in range(max_clicks):
            m, w = plan[min(i, len(plan) - 1)]
            p = choice_probs(m, w, stage_features(f, prev, clicked, found, observed))
            cell = int(rng.choice(len(p), p=p))
            t += int(400 + 300 * world.angles[prev, cell])
            samples.append([t, i, *f["start"], 0.5, 0.5, *world.centers[cell].round(4).tolist(), cell, 0])
            res = _click_result(f, cell, found)
            events.append({"t": t, "type": "click", "stage": i, "result": res})
            clicked.add(cell)
            observed.append(cell)
            prev = cell
            if res.get("complete"):
                break
        if len(found) == len(f["sequence"]):
            events.append({"t": t + 900, "type": "stage-end", "stage": i})
        t += 3000
    events.append({"t": t, "type": "session-end"})
    return {
        "format": "mapping-curiosity-session",
        "version": 1,
        "participant": participant,
        "build": "simulated",
        "startedAt": "2026-01-01T00:00:00Z",
        "screen": {"width": 1, "height": 1, "dpr": 1},
        "userAgent": "simulate:" + ",".join(m for m, _ in plan),
        "sampleRate": 0,
        "sampleFields": ["t", "stage", "qx", "qy", "qz", "qw", "sx", "sy", "px", "py", "pz", "cell", "keys"],
        "stages": [f["id"] for f in stages],
        "stageFiles": {f["id"]: f for f in stages},
        "samples": samples,
        "events": events,
        "complete": True,
    }
