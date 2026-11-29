"""Per-stage metrics (a Python port of the core of src/metrics/metrics.ts)."""

from __future__ import annotations

from itertools import permutations

import numpy as np

from .session import StageData
from .world import world_for


def rotate_by_inverse(q, v):
    """Rotate vector v by the inverse of unit quaternion q = (x, y, z, w)."""
    x, y, z, w = q
    qv = np.array([-x, -y, -z])
    v = np.asarray(v, float)
    t = 2 * np.cross(qv, v)
    return v + w * t + np.cross(qv, t)


def view_center(q) -> np.ndarray:
    return rotate_by_inverse(q, [0.0, 0.0, 1.0])


def attention_points(samples: np.ndarray) -> np.ndarray:
    pts = []
    for r in samples:
        if not np.isnan(r[8]):
            pts.append(r[8:11])
        else:
            pts.append(view_center(r[2:6]))
    return np.array(pts).reshape(-1, 3)


def arc_length(points: np.ndarray) -> float:
    if len(points) < 2:
        return 0.0
    a = points[:-1] / np.linalg.norm(points[:-1], axis=1, keepdims=True)
    b = points[1:] / np.linalg.norm(points[1:], axis=1, keepdims=True)
    return float(np.arccos(np.clip(np.sum(a * b, axis=1), -1, 1)).sum())


def ideal_path(start, targets, ordered: bool) -> float:
    if not len(targets):
        return 0.0
    orders = [range(len(targets))] if ordered else permutations(range(len(targets)))
    return min(arc_length(np.array([start, *[targets[i] for i in o]])) for o in orders)


def start_cell(stage: StageData) -> int:
    world = world_for(stage.file["gridSize"])
    return world.cell_at(view_center(stage.file["start"]))


def stage_metrics(stage: StageData) -> dict:
    f = stage.file
    world = world_for(f["gridSize"])
    keys = [f["landmarks"][i]["cell"] for i in f["sequence"]]
    pts = attention_points(stage.samples)
    path = arc_length(pts)
    start = view_center(stage.samples[0, 2:6]) if len(stage.samples) else view_center(f["start"])
    ideal = ideal_path(start, world.centers[keys], f["ordered"])
    cells = [c.cell for c in stage.clicks]
    return {
        "stage_index": stage.index,
        "stage": stage.id,
        "tier": stage.tier,
        "finished": stage.finished,
        "duration_s": (stage.end_t - stage.start_t) / 1000 if stage.finished and stage.start_t is not None else np.nan,
        "keys_total": len(keys),
        "keys_found": sum(c.kind == "key" for c in stage.clicks),
        "clicks": len(cells),
        "miss_clicks": sum(c.kind == "sound" for c in stage.clicks),
        "early_clicks": sum(c.kind == "early" for c in stage.clicks),
        "clue_replays": stage.clue_replays,
        "cells_clicked": len(set(cells)),
        "revisits": len(cells) - len(set(cells)),
        "path_length": path,
        "ideal_path": ideal,
        "efficiency": min(1.0, ideal / path) if stage.finished and path > 0 else np.nan,
    }
