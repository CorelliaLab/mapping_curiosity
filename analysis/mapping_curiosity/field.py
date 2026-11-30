"""Python port of src/audio/field.ts and the motif table in src/audio/motifs.ts."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass

import numpy as np

from .world import CubeSphere

# Preset motif notes (MIDI). Keep in sync with src/audio/motifs.ts.
PRESET_NOTES: dict[str, list[int]] = {
    "rise": [60, 64, 67],
    "fall": [79, 76, 72],
    "arch": [62, 67, 69, 67],
    "valley": [76, 69, 67, 69],
    "call": [67, 67, 74],
    "echo": [72, 72, 69, 69],
    "step": [64, 65, 67, 69],
    "leap": [57, 69, 64],
    "turn": [69, 71, 69, 67],
    "drop": [74, 62],
    "knock": [55, 55, 55, 62],
    "sigh": [71, 69],
}


def motif_notes(stage: dict) -> dict[str, list[int]]:
    notes = dict(PRESET_NOTES)
    for m in stage.get("customMotifs") or []:
        notes[m["id"]] = list(m["notes"])
    return notes


TIE_EPS = 1e-9  # same as src/audio/field.ts


def fragment_length(length: int, hops: int, reach: int) -> int:
    if hops == 0:
        return length
    if hops > reach:
        return 0
    return max(1, math.floor(length * (1 - hops / (reach + 1)) + 0.5))


@dataclass
class Field:
    """Per-cell sound. kind: 0 far, 1 fragment, 2 landmark."""

    kind: np.ndarray
    landmark: np.ndarray  # index into stage landmarks
    hops: np.ndarray  # hops to that landmark
    notes: np.ndarray  # notes of its motif heard
    quiet: np.ndarray  # bool: a dead zone that plays only the far tone
    reach: int  # effective reach in hops ("all" resolved to a number)

    KIND_NAMES = ("far", "fragment", "landmark")


_CACHE: dict[str, Field] = {}


def compute_field(world: CubeSphere, stage: dict) -> Field:
    """Cached per stage content: the field never changes during a stage."""
    key = json.dumps([world.n, stage["landmarks"], stage["field"], stage.get("customMotifs")], sort_keys=True)
    if key not in _CACHE:
        _CACHE[key] = _compute_field(world, stage)
    return _CACHE[key]


def effective_reach(world: CubeSphere, stage: dict) -> int:
    """Port of effectiveReach: "all" is the furthest any non-quiet cell is from its nearest landmark."""
    reach = stage["field"]["reach"]
    if reach != "all":
        return int(reach)
    lms = stage["landmarks"]
    if not lms:
        return 0
    quiet = set(stage["field"].get("quiet") or [])
    near = world.hops[[l["cell"] for l in lms]].min(axis=0)
    rest = [int(near[c]) for c in range(world.count) if c not in quiet]
    return max([1, *rest]) if rest else 0


def _compute_field(world: CubeSphere, stage: dict) -> Field:
    lms = stage["landmarks"]
    reach = effective_reach(world, stage)
    notes = motif_notes(stage)
    n = world.count
    kind = np.zeros(n, int)
    landmark = np.full(n, -1, int)
    hops = np.zeros(n, int)
    count = np.zeros(n, int)
    quiet = np.zeros(n, bool)
    quiet[list(stage["field"].get("quiet") or [])] = True
    if not lms:
        return Field(kind, landmark, hops, count, quiet, reach)
    cells = [l["cell"] for l in lms]
    for c in range(n):
        best = 0
        for k in range(1, len(lms)):
            dh = world.hops[cells[k], c] - world.hops[cells[best], c]
            if dh < 0 or (dh == 0 and world.angles[c, cells[k]] < world.angles[c, cells[best]] - TIE_EPS):
                best = k
        h = int(world.hops[cells[best], c])
        length = len(notes[lms[best]["motif"]])
        landmark[c] = best
        hops[c] = h
        if h == 0:
            kind[c], count[c] = 2, length
        elif h > reach or quiet[c]:
            kind[c], count[c] = 0, 0
        else:
            kind[c], count[c] = 1, fragment_length(length, h, reach)
    return Field(kind, landmark, hops, count, quiet, reach)
