#!/usr/bin/env python3
"""Paper figures from experiments/results/*.json (and the screenshots for the teaser).

  python3 experiments/plot.py   # writes paper/figures/*.png
"""
import json
import pathlib

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle

ROOT = pathlib.Path(__file__).resolve().parent.parent
RES = ROOT / "experiments" / "results"
FIG = ROOT / "paper" / "figures"
FIG.mkdir(parents=True, exist_ok=True)
INK, DIM, GRID, ACC, KEY, SIGN = "#23262f", "#6b6f86", "#e3e0d8", "#2f6fb0", "#c8553d", "#3d8fb8"
HUES = ["#d08c4a", "#4a8fd0", "#5fae6a", "#b26ab8", "#d06060", "#4ab0a8", "#c9b44a", "#7d6ad0"]
plt.rcParams.update({"font.family": ["DejaVu Sans"], "font.size": 9, "axes.edgecolor": DIM, "axes.labelcolor": INK,
                     "xtick.color": DIM, "ytick.color": DIM, "axes.spines.top": False, "axes.spines.right": False})
N = 5
ORIGIN = [(2, 1), (0, 1), (1, 0), (1, 2), (1, 1), (3, 1)]  # +X -X +Y -Y +Z -Z, as in src/viewer/net.ts


def cell_xy(c):
    face, rest = divmod(c, N * N)
    j, i = divmod(rest, N)
    ox, oy = ORIGIN[face]
    return ox + i / N, oy + 1 - (j + 1) / N


def save(fig, name):
    fig.savefig(FIG / name, dpi=220, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print("wrote", name)


# ---- the sound field of one stage on the unfolded sphere ----
field = json.loads((RES / "field.json").read_text())
sid = "t3-a"
f = field[sid]
fig = plt.figure(figsize=(7.2, 2.9))
ax = fig.add_axes([0, 0, 0.68, 1])
ax.set_xlim(-0.02, 4.02); ax.set_ylim(3.02, -0.02); ax.set_aspect("equal"); ax.axis("off")
maxn = max(f["notes"])
for c in range(6 * N * N):
    x, y = cell_xy(c)
    q = c in f["quiet_cells"]
    col = "#f4f2ec" if q or f["kind"][c] == 0 else HUES[f["landmark"][c] % len(HUES)]
    a = 1 if q or f["kind"][c] == 0 else 0.18 + 0.75 * f["notes"][c] / maxn
    ax.add_patch(Rectangle((x, y), 1 / N, 1 / N, facecolor=col, alpha=a, edgecolor="white", linewidth=0.6))
    if q:
        ax.add_patch(Rectangle((x, y), 1 / N, 1 / N, facecolor="none", edgecolor=DIM, hatch="////", linewidth=0))
for c in f["landmark_cells"]:
    x, y = cell_xy(c)
    key = c in f["key_cells"]
    ax.add_patch(Rectangle((x + 0.015, y + 0.015), 1 / N - 0.03, 1 / N - 0.03, facecolor="none", edgecolor=KEY if key else SIGN, linewidth=2))
    if key:
        ax.text(x + 0.1, y + 0.1, str(f["key_cells"].index(c) + 1), ha="center", va="center", color=KEY, fontsize=8, fontweight="bold")
for ox, oy in ORIGIN:
    ax.add_patch(Rectangle((ox, oy), 1, 1, facecolor="none", edgecolor=DIM, linewidth=0.8))
ax2 = fig.add_axes([0.75, 0.2, 0.24, 0.62])
reach = 6
for L, col in zip(("2", "3", "4"), ("#9fb7cf", "#5f8fbf", ACC)):
    ys = field["fragment_table"][L]
    ax2.plot(range(len(ys)), ys, marker="o", ms=3.5, lw=1.6, color=col, label=f"{L}-note motif")
ax2.set_xlabel("hops from nearest landmark"); ax2.set_ylabel("notes heard")
ax2.set_yticks([0, 1, 2, 3, 4]); ax2.grid(axis="y", color=GRID, lw=0.6)
ax2.set_title(f"fragment length (example: reach {reach})", fontsize=9, color=INK)
ax2.legend(frameon=False, fontsize=7.5, loc="upper right")
save(fig, "fig_field.png")

# ---- model recovery ----
rec = json.loads((RES / "recovery.json").read_text())
names, counts = rec["models"], rec["counts"]
fig, ax = plt.subplots(figsize=(3.6, 3.1))
tot = [sum(r) for r in counts]
for i, row in enumerate(counts):
    for j, v in enumerate(row):
        share = v / tot[i]
        ax.add_patch(Rectangle((j, i), 1, 1, facecolor=ACC, alpha=0.08 + 0.9 * share, edgecolor="white", lw=1.5))
        ax.text(j + 0.5, i + 0.5, str(v), ha="center", va="center", fontsize=8.5, color="white" if share > 0.5 else INK)
ax.set_xlim(0, len(names)); ax.set_ylim(len(names), 0)
ax.set_xticks([k + 0.5 for k in range(len(names))], names, rotation=30)
ax.set_yticks([k + 0.5 for k in range(len(names))], names)
ax.set_xlabel("best model by BIC"); ax.set_ylabel("true strategy")
ax.spines[:].set_visible(False); ax.tick_params(length=0)
save(fig, "fig_recovery.png")

# ---- the sample cohort ----
co = json.loads((RES / "cohort.json").read_text())
tiers = [t["tier"] for t in co["tiers"]]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(7.2, 2.6), gridspec_kw={"width_ratios": [1, 1.1]})
for t in co["tiers"]:
    a1.plot([t["tier"]] * 2, [t["efficiency_min"], t["efficiency_max"]], color="#b9b6ad", lw=2)
    a1.plot(t["tier"], t["efficiency_mean"], "o", color=ACC, ms=6)
    a1.text(t["tier"] + 0.12, t["efficiency_mean"], f"{t['efficiency_mean']:.2f}", va="center", fontsize=8, color=INK)
a1.set_xticks(tiers, [f"tier {t}" for t in tiers]); a1.set_xlim(0.6, 5.7); a1.set_ylim(0, 0.5); a1.set_ylabel("path efficiency")
a1.grid(axis="y", color=GRID, lw=0.6)
order = ["random", "local", "explore", "gradient", "map"]
shades = {"random": "#e6e3dc", "local": "#c9c6bd", "explore": "#9fb7cf", "gradient": ACC, "map": "#1d4470"}
bottom = [0] * len(tiers)
for m in order:
    vals = [t["best_model"][m] for t in co["tiers"]]
    if not any(vals):
        continue
    a2.bar(tiers, vals, bottom=bottom, color=shades[m], width=0.62, label=m, edgecolor="white", lw=0.8)
    bottom = [b + v for b, v in zip(bottom, vals)]
a2.set_xticks(tiers, [f"tier {t}" for t in tiers]); a2.set_ylabel("participants")
a2.legend(frameon=False, fontsize=7.5, loc="upper left", bbox_to_anchor=(1.0, 1.0), title="best model", title_fontsize=7.5)
fig.subplots_adjust(wspace=0.38)
save(fig, "fig_cohort.png")

# ---- teaser: the game and the researcher's view, from screenshots ----
shots = [RES / "shot_sphere.png", RES / "shot_viewer.png"]
if all(p.exists() for p in shots):
    imgs = [plt.imread(p) for p in shots]
    ratio = [im.shape[1] / im.shape[0] for im in imgs]
    fig = plt.figure(figsize=(7.2, 7.2 / sum(ratio) + 0.05))
    x = 0
    for im, r in zip(imgs, ratio):
        w = r / sum(ratio)
        a = fig.add_axes([x, 0, w - 0.008, 1]); a.imshow(im); a.axis("off")
        x += w
    save(fig, "fig_teaser.png")
else:
    print("teaser skipped: run node experiments/screenshots.mjs first")
