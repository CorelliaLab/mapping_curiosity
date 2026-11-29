"""Load session files written by the play page (src/record/session.ts)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

FIELDS = ["t", "stage", "qx", "qy", "qz", "qw", "sx", "sy", "px", "py", "pz", "cell", "keys"]


@dataclass
class Click:
    t: int
    cell: int
    kind: str  # sound | key | early | repeat
    slot: int | None


@dataclass
class StageData:
    index: int
    id: str
    file: dict
    start_t: int | None
    end_t: int | None
    clicks: list[Click]
    clue_replays: int
    samples: np.ndarray  # rows of FIELDS (NaN for null)

    @property
    def finished(self) -> bool:
        return self.end_t is not None

    @property
    def tier(self) -> int:
        return int(self.file["tier"])


@dataclass
class Session:
    participant: str
    path: str
    raw: dict
    stages: list[StageData] = field(default_factory=list)


def _rows(samples: list) -> np.ndarray:
    if not samples:
        return np.zeros((0, len(FIELDS)))
    return np.array([[np.nan if v is None else v for v in r] for r in samples], float)


def parse_session(raw: dict, path: str = "") -> Session:
    if raw.get("format") != "mapping-curiosity-session":
        raise ValueError(f"{path or 'data'} is not a mapping-curiosity session file")
    rows = _rows(raw.get("samples", []))
    s = Session(participant=str(raw["participant"]), path=path, raw=raw)
    for i, sid in enumerate(raw["stages"]):
        ev = [e for e in raw["events"] if e.get("stage") == i]
        start = next((e["t"] for e in ev if e["type"] == "stage-start"), None)
        end = next((e["t"] for e in ev if e["type"] == "stage-end"), None)
        clicks = [
            Click(e["t"], e["result"]["cell"], e["result"]["kind"], e["result"].get("slot"))
            for e in ev
            if e["type"] == "click"
        ]
        replays = sum(1 for e in ev if e["type"] == "clue" and e.get("replay"))
        st = rows[rows[:, 1] == i] if len(rows) else rows
        s.stages.append(StageData(i, sid, raw["stageFiles"][sid], start, end, clicks, replays, st))
    return s


def load_session(path: str | Path) -> Session:
    p = Path(path)
    return parse_session(json.loads(p.read_text()), str(p))
