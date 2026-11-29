"""Python port of src/world/cubesphere.ts (checked against it in tests)."""

from __future__ import annotations

from collections import deque
from functools import cached_property

import numpy as np

FACES = [
    # (normal, u, v)
    ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
    ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ((0, 1, 0), (1, 0, 0), (0, 0, -1)),
    ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
    ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
]
_FACES = [tuple(np.array(a, float) for a in f) for f in FACES]


def _warp(s: float) -> float:
    return float(np.tan(s * np.pi / 4))


def _unwarp(a: float) -> float:
    return float(np.arctan(a) / (np.pi / 4))


class CubeSphere:
    """6 * n * n near-equal cells on the unit sphere. Cell id = face*n*n + j*n + i."""

    def __init__(self, n: int = 5):
        self.n = n
        cells = []
        for f in range(6):
            for j in range(n):
                for i in range(n):
                    cells.append(self.point_on_face(f, self.cell_param(i), self.cell_param(j)))
        self.centers = np.array(cells)
        half = 1 / n
        eps = half * 0.5
        nbrs = []
        for cid in range(self.count):
            f, i, j = self.coords(cid)
            su, sv = self.cell_param(i), self.cell_param(j)
            nbrs.append(
                [
                    self.cell_at(self.point_on_face(f, su - half - eps, sv)),
                    self.cell_at(self.point_on_face(f, su + half + eps, sv)),
                    self.cell_at(self.point_on_face(f, su, sv - half - eps)),
                    self.cell_at(self.point_on_face(f, su, sv + half + eps)),
                ]
            )
        self.neighbors = np.array(nbrs, dtype=int)

    @property
    def count(self) -> int:
        return 6 * self.n * self.n

    def coords(self, cid: int) -> tuple[int, int, int]:
        nn = self.n * self.n
        return cid // nn, (cid % nn) % self.n, (cid % nn) // self.n

    def cell_param(self, k: int) -> float:
        return -1 + (2 * k + 1) / self.n

    def point_on_face(self, face: int, s: float, t: float) -> np.ndarray:
        nrm, u, v = _FACES[face]
        p = nrm + u * _warp(s) + v * _warp(t)
        return p / np.linalg.norm(p)

    def cell_at(self, d) -> int:
        d = np.asarray(d, float)
        ax, ay, az = np.abs(d)
        if ax >= ay and ax >= az:
            face = 0 if d[0] >= 0 else 1
        elif ay >= az:
            face = 2 if d[1] >= 0 else 3
        else:
            face = 4 if d[2] >= 0 else 5
        nrm, u, v = _FACES[face]
        dn = d @ nrm
        s, t = _unwarp(d @ u / dn), _unwarp(d @ v / dn)
        clamp = lambda x: min(self.n - 1, max(0, int(np.floor((x + 1) / 2 * self.n))))
        return face * self.n * self.n + clamp(t) * self.n + clamp(s)

    @cached_property
    def hops(self) -> np.ndarray:
        """hops[a, b] = fewest neighbour steps from cell a to cell b."""
        out = np.full((self.count, self.count), -1, dtype=int)
        for start in range(self.count):
            out[start, start] = 0
            q = deque([start])
            while q:
                c = q.popleft()
                for nb in self.neighbors[c]:
                    if out[start, nb] < 0:
                        out[start, nb] = out[start, c] + 1
                        q.append(nb)
        return out

    @cached_property
    def angles(self) -> np.ndarray:
        """angles[a, b] = great-circle distance in radians between cell centres."""
        return np.arccos(np.clip(self.centers @ self.centers.T, -1, 1))


_WORLDS: dict[int, CubeSphere] = {}


def world_for(n: int) -> CubeSphere:
    if n not in _WORLDS:
        _WORLDS[n] = CubeSphere(n)
    return _WORLDS[n]
