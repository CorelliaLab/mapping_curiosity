"""The Python world and sound field must match the TypeScript ones exactly."""

import json
from pathlib import Path

import numpy as np

from mapping_curiosity.field import compute_field
from mapping_curiosity.world import CubeSphere

ROOT = Path(__file__).resolve().parents[2]
FIX = json.loads((Path(__file__).parent / "fixtures" / "world.json").read_text())


def stage(sid):
    return json.loads((ROOT / "stages" / f"{sid}.json").read_text())


def test_centres_and_neighbours_match():
    w = CubeSphere(FIX["n"])
    assert np.allclose(w.centers, np.array(FIX["centers"]), atol=1e-12)
    assert (w.neighbors == np.array(FIX["neighbors"])).all()


def test_cell_lookup_round_trips():
    w = CubeSphere(5)
    assert all(w.cell_at(c) == i for i, c in enumerate(w.centers))


def test_fields_match():
    w = CubeSphere(5)
    kinds = {"far": 0, "fragment": 1, "landmark": 2}
    for sid, cells in FIX["fields"].items():
        f = compute_field(w, stage(sid))
        for c, (kind, lm, hops, notes) in enumerate(cells):
            assert f.kind[c] == kinds[kind], (sid, c)
            assert f.landmark[c] == lm, (sid, c)
            assert f.hops[c] == hops, (sid, c)
            assert f.notes[c] == notes, (sid, c)
