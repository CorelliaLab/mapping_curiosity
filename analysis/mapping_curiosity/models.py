"""Choice models of where a participant clicks next.

Every click is treated as a choice among all cells. Each model scores every
candidate cell with a weighted sum of features and picks by softmax:

    P(next = c) = exp(score(c)) / sum over cells of exp(score)

Features, computed from what the participant could know at that moment:

  dist      great-circle distance (radians) from the previous click
  novel     1 if the cell has not been clicked yet in this stage
  progress  hops closer to the key whose sound was just heard, if it is a
            key worth heading for now (in ordered stages only the next key);
            0 when the last cell gave no such sound
  belief    how strongly the sounds heard so far pin a key to this cell:
            for every key heard at least once, the cells at exactly the heard
            distance from every place it was heard (an ideal observer's
            candidate set), each sharing that key's weight; log-scaled

The models are nested, each adding one idea to the last:

  random    no preference at all
  local     stay close (a random walk)
  explore   stay close, prefer new cells
  gradient  ... and follow the sound you just heard
  map       ... and use everything heard so far (a cognitive map)

Comparing them by BIC stage by stage shows which strategy best explains a
participant's choices as they learn.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import minimize

from .field import compute_field
from .metrics import start_cell
from .session import StageData
from .world import world_for

FEATURES = ("dist", "novel", "progress", "belief")

#: model name -> (feature names used, bounds per weight). Weight on dist is negated (higher = more local).
MODELS: dict[str, tuple[tuple[str, ...], tuple[tuple[float, float], ...]]] = {
    "random": ((), ()),
    "local": (("dist",), ((0, 30),)),
    "explore": (("dist", "novel"), ((0, 30), (-10, 10))),
    "gradient": (("dist", "novel", "progress"), ((0, 30), (-10, 10), (-10, 10))),
    "map": (("dist", "novel", "progress", "belief"), ((0, 30), (-10, 10), (-10, 10), (-10, 10))),
}
SIGN = {"dist": -1.0, "novel": 1.0, "progress": 1.0, "belief": 1.0}
BELIEF_FLOOR = 0.01


@dataclass
class Decision:
    prev: int
    chosen: int
    features: dict[str, np.ndarray]  # each shape (cells,)


def stage_features(file: dict, prev: int, clicked: set[int], found: set[int], observed: list[int]) -> dict[str, np.ndarray]:
    """Features for every cell, given the state of a stage before a click."""
    world = world_for(file["gridSize"])
    field = compute_field(world, file)
    lms = file["landmarks"]
    reach = field.reach
    slot_of = {li: s for s, li in enumerate(file["sequence"])}
    unfound = [li for li, s in slot_of.items() if s not in found]
    # The keys worth heading for now: in ordered stages only the next one (the HUD
    # shows which slot is next), otherwise any key not yet collected.
    if file["ordered"] and unfound:
        nxt = min(slot_of[li] for li in unfound)
        targets = [li for li in unfound if slot_of[li] == nxt]
    else:
        targets = unfound

    novel = np.ones(world.count)
    novel[list(clicked)] = 0

    progress = np.zeros(world.count)
    li = field.landmark[prev]
    if field.kind[prev] != 0 and li in targets:
        cell = lms[li]["cell"]
        progress = (world.hops[prev, cell] - world.hops[:, cell]).astype(float)

    belief = np.zeros(world.count)
    excluded = np.zeros(world.count, bool)
    for o in observed:
        if field.quiet[o]:  # a dead zone says only that o itself is not a landmark
            excluded[o] = True
        elif field.kind[o] == 0:  # far tone: no landmark within reach of o
            excluded |= world.hops[o] <= reach
        elif field.kind[o] == 1:  # a fragment: the landmark itself is not here
            excluded[o] = True
    for key in targets:
        heard = [o for o in observed if field.kind[o] != 0 and field.landmark[o] == key]
        if not heard:
            continue
        ok = ~excluded
        for o in heard:
            ok = ok & (world.hops[o] == field.hops[o])
        if ok.any():
            belief += ok / ok.sum()
    belief = np.log(belief + BELIEF_FLOOR) - np.log(BELIEF_FLOOR)

    return {"dist": world.angles[prev], "novel": novel, "progress": progress, "belief": belief}


def decisions_for_stage(stage: StageData) -> list[Decision]:
    """Replay a stage's clicks and record the features at each choice."""
    f = stage.file
    prev = start_cell(stage)
    clicked: set[int] = set()
    found: set[int] = set()
    observed: list[int] = []
    out = []
    for c in stage.clicks:
        out.append(Decision(prev, c.cell, stage_features(f, prev, clicked, found, observed)))
        clicked.add(c.cell)
        observed.append(c.cell)
        if c.kind == "key" and c.slot is not None:
            found.add(c.slot)
        prev = c.cell
    return out


def _stack(decisions: list[Decision], names: tuple[str, ...]) -> tuple[np.ndarray, np.ndarray]:
    """X: (decisions, features, cells) with signs applied; y: chosen cell per decision."""
    if not names:
        n = len(decisions[0].features["dist"]) if decisions else 0
        return np.zeros((len(decisions), 0, n)), np.array([d.chosen for d in decisions])
    X = np.stack([np.stack([SIGN[k] * d.features[k] for k in names]) for d in decisions])
    return X, np.array([d.chosen for d in decisions])


def nll(weights: np.ndarray, X: np.ndarray, y: np.ndarray) -> float:
    if X.shape[1] == 0:
        return float(len(y) * np.log(X.shape[2]))
    logits = np.einsum("f,dfc->dc", weights, X)
    logits -= logits.max(axis=1, keepdims=True)
    logz = np.log(np.exp(logits).sum(axis=1))
    return float(-(logits[np.arange(len(y)), y] - logz).sum())


def choice_probs(model: str, weights, features: dict[str, np.ndarray]) -> np.ndarray:
    names, _ = MODELS[model]
    logits = sum((w * SIGN[k] * features[k] for w, k in zip(weights, names)), np.zeros_like(features["dist"]))
    p = np.exp(logits - logits.max())
    return p / p.sum()


def fit(decisions: list[Decision], model: str) -> dict:
    """Maximum-likelihood fit of one model. Returns weights, nll, bic, n."""
    names, bounds = MODELS[model]
    n = len(decisions)
    if n == 0:
        return {"model": model, "n": 0, "nll": np.nan, "bic": np.nan, **{k: np.nan for k in names}}
    X, y = _stack(decisions, names)
    if not names:
        val, w = nll(np.zeros(0), X, y), np.zeros(0)
    else:
        best = None
        for start in ([1.0] + [0.0] * (len(names) - 1), [5.0] + [1.0] * (len(names) - 1)):
            r = minimize(nll, np.array(start), args=(X, y), method="L-BFGS-B", bounds=bounds)
            if best is None or r.fun < best.fun:
                best = r
        val, w = float(best.fun), best.x
    return {
        "model": model,
        "n": n,
        "nll": val,
        "bic": 2 * val + len(names) * np.log(n),
        **{k: float(v) for k, v in zip(names, w)},
    }


def fit_stage(decisions: list[Decision]) -> list[dict]:
    """Fit every model to the same decisions."""
    return [fit(decisions, m) for m in MODELS]
