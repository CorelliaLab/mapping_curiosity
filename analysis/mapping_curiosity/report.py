"""Turn a folder of session files into tables and figures.

    python -m mapping_curiosity report sessions/*.json --out report/

Writes:
  metrics.csv        one row per participant x stage
  model_fits.csv     one row per participant x stage x model (weights, NLL, BIC)
  best_models.csv    the winning model per participant x stage, with BIC weights
  learning_curves.png   efficiency and time by stage position, per participant
  model_shift.png       share of participants best fit by each model, by stage position
"""

from __future__ import annotations

import csv
import math
from pathlib import Path

import numpy as np

from .metrics import stage_metrics
from .models import MODELS, decisions_for_stage, fit_stage
from .session import Session, load_session


def analyse(sessions: list[Session]) -> tuple[list[dict], list[dict], list[dict]]:
    metrics, fits, best = [], [], []
    for s in sessions:
        for st in s.stages:
            m = stage_metrics(st)
            metrics.append({"participant": s.participant, **m})
            rows = fit_stage(decisions_for_stage(st))
            for r in rows:
                fits.append({"participant": s.participant, "stage_index": st.index, "stage": st.id, "tier": st.tier, **r})
            ok = [r for r in rows if not math.isnan(r["bic"])]
            if ok:
                b = np.array([r["bic"] for r in ok])
                w = np.exp(-(b - b.min()) / 2)
                w /= w.sum()
                win = ok[int(np.argmin(b))]
                best.append(
                    {
                        "participant": s.participant,
                        "stage_index": st.index,
                        "stage": st.id,
                        "tier": st.tier,
                        "clicks": win["n"],
                        "best_model": win["model"],
                        **{f"w_{r['model']}": float(x) for r, x in zip(ok, w)},
                    }
                )
    return metrics, fits, best


def _write_csv(path: Path, rows: list[dict]) -> None:
    if not rows:
        path.write_text("")
        return
    keys = list(dict.fromkeys(k for r in rows for k in r))
    with path.open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)


def _plots(out: Path, metrics: list[dict], best: list[dict]) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    people = sorted({m["participant"] for m in metrics})
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(10, 4), constrained_layout=True)
    for p in people:
        rows = sorted((m for m in metrics if m["participant"] == p), key=lambda m: m["stage_index"])
        x = [m["stage_index"] + 1 for m in rows]
        a1.plot(x, [m["efficiency"] for m in rows], marker="o", alpha=0.5, lw=1)
        a2.plot(x, [m["duration_s"] for m in rows], marker="o", alpha=0.5, lw=1)
    for ax, title in ((a1, "Path efficiency (1 = ideal)"), (a2, "Time to finish (s)")):
        ax.set_title(title, loc="left", fontsize=11)
        ax.set_xlabel("Stage position")
        ax.grid(alpha=0.3)
    a1.set_ylim(0, 1.05)
    for ax in (a1, a2):
        ax.xaxis.get_major_locator().set_params(integer=True)
    fig.savefig(out / "learning_curves.png", dpi=150)
    plt.close(fig)

    names = list(MODELS)
    positions = sorted({b["stage_index"] for b in best})
    shares = np.array([[sum(b["best_model"] == n for b in best if b["stage_index"] == i) for n in names] for i in positions], float)
    shares /= np.maximum(shares.sum(axis=1, keepdims=True), 1)
    fig, ax = plt.subplots(figsize=(7, 4), constrained_layout=True)
    bottom = np.zeros(len(positions))
    for k, n in enumerate(names):
        ax.bar([p + 1 for p in positions], shares[:, k], bottom=bottom, label=n)
        bottom += shares[:, k]
    ax.set_title("Which strategy best explains each stage's clicks", loc="left", fontsize=11)
    ax.set_xlabel("Stage position")
    ax.set_ylabel("Share of participants")
    ax.legend(frameon=False, ncols=len(names), loc="upper center", bbox_to_anchor=(0.5, -0.18))
    fig.savefig(out / "model_shift.png", dpi=150)
    plt.close(fig)


def report(paths: list[str], out: str | Path, plots: bool = True) -> dict:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    sessions = [load_session(p) for p in paths]
    metrics, fits, best = analyse(sessions)
    _write_csv(out / "metrics.csv", metrics)
    _write_csv(out / "model_fits.csv", fits)
    _write_csv(out / "best_models.csv", best)
    if plots and metrics:
        _plots(out, metrics, best)
    return {"sessions": len(sessions), "stages": len(metrics), "out": str(out)}
