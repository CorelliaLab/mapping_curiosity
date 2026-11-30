#!/usr/bin/env python3
"""Cut the project video from the rendered film scenes, with their own sound.

  node experiments/film.mjs          # experiments/results/film/<scene>.mp4 + .wav (needs the site running)
  python3 experiments/make_video.py  # media/mapping_curiosity.mp4, media/poster.jpg, media/gifs/*.gif

The scenes are rendered frame by frame on the page clock and their sound from
the same clock (see film.mjs), so each scene's picture and sound start together
and stay together; this script only adds cards, changes speed (picture and
sound by the same factor) and joins the parts.

The payoff cards fit the choice models to the two simulated runs recorded by
the "beginner" and "expert" scenes, and show the simulated cohort from
experiments/results/cohort.json. 1280x720, 30 fps, H.264 + AAC.
"""
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analysis"))
from mapping_curiosity.report import analyse  # noqa: E402
from mapping_curiosity.session import load_session  # noqa: E402

FILM = ROOT / "experiments" / "results" / "film"
MEDIA = ROOT / "media"
GIFS = MEDIA / "gifs"
W, H, FPS = 1280, 720, 30
BG, INK, DIM, ACC, PANEL = "#1d2030", "#efece3", "#9a9db3", "#f2c14e", "#262a3d"
MODEL_COLORS = {"random": "#5b5f78", "local": "#8fb5d6", "explore": "#9fc79a", "gradient": "#f2c14e", "map": "#e07a5f"}
LADDER = [
    ("random", "no preference"),
    ("local", "stay close"),
    ("explore", "stay close, try new squares"),
    ("gradient", "... and follow the sound just heard"),
    ("map", "... and use everything heard so far"),
]
tmp = pathlib.Path(tempfile.mkdtemp())
ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", str(FPS),
       "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2"]


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)


def still(name, fig, secs, fade=0.4):
    png = tmp / f"{name}.png"
    fig.savefig(png, dpi=100, facecolor=BG)
    plt.close(fig)
    out = tmp / f"{name}.mp4"
    ff("-loop", 1, "-t", secs, "-i", png, "-f", "lavfi", "-t", secs, "-i", "anullsrc=r=44100:cl=stereo",
       "-vf", f"scale={W}:{H},format=yuv420p,fade=t=in:st=0:d={fade},fade=t=out:st={secs - fade}:d={fade}",
       *ENC, "-shortest", out)
    return out


def blank():
    return plt.figure(figsize=(W / 100, H / 100), dpi=100, facecolor=BG)


def card(name, lines, secs):
    """lines: (text, size, color, y), centred."""
    fig = blank()
    for text, size, color, y in lines:
        fig.text(0.5, y, text, ha="center", va="center", color=color, fontsize=size,
                 fontweight="bold" if size >= 26 else "normal", linespacing=1.5)
    return still(name, fig, secs)


def scene(name, start=0.0, end=None, speed=1.0):
    """A rendered scene (or part of one), at `speed`, with its sound."""
    meta = json.loads((FILM / f"{name}.json").read_text())
    end = meta["seconds"] if end is None else end
    out = tmp / f"{name}-{start:.1f}.mp4"
    tempo = []
    s = speed
    while s > 2.0:
        tempo.append("atempo=2.0")
        s /= 2.0
    tempo.append(f"atempo={s:.4f}")
    vf = f"trim={start}:{end},setpts=(PTS-STARTPTS)/{speed},fps={FPS}"
    af = (f"atrim={start}:{end},asetpts=PTS-STARTPTS,{','.join(tempo)},"
          "volume=9dB,alimiter=limit=0.9,aformat=channel_layouts=stereo")
    ff("-i", FILM / f"{name}.mp4", "-i", FILM / f"{name}.wav", "-filter_complex", f"[0:v]{vf}[v];[1:a]{af}[a]",
       "-map", "[v]", "-map", "[a]", *ENC, out)
    return out


def caption_time(name, title):
    meta = json.loads((FILM / f"{name}.json").read_text())
    return next(c["t"] for c in meta["captions"] if c["title"] == title)


def strategies_card():
    """The model ladder, with BIC weights for the two simulated runs."""
    runs = {}
    for name in ("beginner", "expert"):
        _, _, best = analyse([load_session(FILM / f"{name}.session.json")])
        runs[name] = best[0]
    fig = blank()
    fig.text(0.06, 0.9, "Which strategy explains the clicks?", color=INK, fontsize=28, fontweight="bold", va="center")
    fig.text(0.06, 0.83, "Each model scores every square and picks by softmax. Fitted to each run's clicks; bars are BIC weights.",
             color=DIM, fontsize=14, va="center")
    names = [m for m, _ in LADDER]
    for k, (m, desc) in enumerate(LADDER):
        y = 0.68 - k * 0.105
        fig.text(0.06, y + 0.012, m, color=MODEL_COLORS[m], fontsize=19, fontweight="bold", va="center")
        fig.text(0.06, y - 0.03, desc, color=DIM, fontsize=13, va="center")
    for col, (name, label) in enumerate((("beginner", "Beginner"), ("expert", "After practice"))):
        ax = fig.add_axes([0.42 + col * 0.29, 0.13, 0.24, 0.62])
        ax.set_facecolor(BG)
        w = [runs[name].get(f"w_{m}", 0.0) for m in names]
        ys = list(range(len(names)))[::-1]
        ax.barh(ys, [1] * len(names), color=PANEL, height=0.5)
        ax.barh(ys, w, color=[MODEL_COLORS[m] for m in names], height=0.5)
        for y, v in zip(ys, w):
            inside = v > 0.75
            ax.text(v - 0.03 if inside else v + 0.03, y, f"{v:.0%}", va="center", ha="right" if inside else "left",
                    color=BG if inside else INK, fontsize=13, fontweight="bold" if inside else "normal")
        ax.set_xlim(0, 1)
        ax.set_ylim(-0.6, len(names) - 0.4)
        ax.axis("off")
        win = runs[name]["best_model"]
        fig.text(0.42 + col * 0.29, 0.765, label, color=INK, fontsize=18, fontweight="bold", va="center")
        fig.text(0.42 + col * 0.29, 0.07, f"best: {win}  ({runs[name]['clicks']} clicks)", color=MODEL_COLORS[win], fontsize=15, va="center")
    return still("strategies", fig, 9.0), runs


def cohort_card():
    data = json.loads((ROOT / "experiments" / "results" / "cohort.json").read_text())
    tiers = data["tiers"]
    names = [m for m, _ in LADDER]
    fig = blank()
    fig.text(0.06, 0.9, "Across a simulated cohort", color=INK, fontsize=28, fontweight="bold", va="center")
    fig.text(0.06, 0.83, f"{data['participants']} simulated players, five stages each, getting better as they go. "
             "Which strategy wins, stage by stage:", color=DIM, fontsize=14, va="center")
    ax = fig.add_axes([0.08, 0.2, 0.58, 0.56])
    ax.set_facecolor(BG)
    x = [t["tier"] for t in tiers]
    bottom = [0.0] * len(x)
    for m in names:
        v = [t["best_model"][m] / max(1, sum(t["best_model"].values())) for t in tiers]
        ax.bar(x, v, bottom=bottom, color=MODEL_COLORS[m], width=0.62, label=m)
        bottom = [b + c for b, c in zip(bottom, v)]
    ax.set_xticks(x, [f"stage {i}" for i in x], color=INK, fontsize=13)
    ax.set_yticks([0, 0.5, 1], ["0%", "50%", "100%"], color=DIM, fontsize=12)
    for s in ax.spines.values():
        s.set_visible(False)
    ax.tick_params(length=0)
    ax.legend(frameon=False, ncols=5, loc="upper center", bbox_to_anchor=(0.5, -0.1), labelcolor=INK, fontsize=12)
    fig.text(0.71, 0.66, "Early on, clicks look like", color=DIM, fontsize=16, va="center")
    fig.text(0.71, 0.61, "exploring.", color=MODEL_COLORS["explore"], fontsize=20, fontweight="bold", va="center")
    fig.text(0.71, 0.51, "Later, like following", color=DIM, fontsize=16, va="center")
    fig.text(0.71, 0.46, "the gradient.", color=MODEL_COLORS["gradient"], fontsize=20, fontweight="bold", va="center")
    fig.text(0.71, 0.33, "With real players, this shift\nis what the study measures.", color=INK, fontsize=16, va="center", linespacing=1.5)
    return still("cohort", fig, 9.0)


def duration(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    return float(r.stdout.strip())


def main():
    GIFS.mkdir(parents=True, exist_ok=True)
    climb_fast = caption_time("many-keys", "Listen, climb, remember") + 3.5
    strategies, runs = strategies_card()
    parts = [
        ("title", card("title", [("Mapping Curiosity", 46, INK, 0.57), ("Learning a sphere by ear", 21, DIM, 0.46),
                                 ("sound on", 13, ACC, 0.2)], 3.5)),
        ("intro", card("intro", [("How do people learn a space they cannot see?", 26, INK, 0.58),
                                 ("A game solved only by listening, so we can watch players learn it,\n"
                                  "from not knowing what to do to solving it quickly.", 18, DIM, 0.44)], 5.5)),
        ("tutorial", scene("tutorial")),
        ("many-keys", scene("many-keys", 0, climb_fast)),
        ("many-keys-fast", scene("many-keys", climb_fast, None, speed=1.8)),
        ("beginner", scene("beginner", speed=2.5)),
        ("expert", scene("expert", speed=1.5)),
        ("paths", scene("paths")),
        ("strategies", strategies),
        ("cohort", cohort_card()),
        ("end", card("end", [("Mapping Curiosity", 30, INK, 0.64), ("An open perspective. Players shown are simulated.", 17, DIM, 0.55),
                             ("Von Simmons  ·  Claude Opus 5.5 (Anthropic), AI collaborator", 15, DIM, 0.43),
                             ("corellialab.github.io/mapping_curiosity/perspective", 15, ACC, 0.35)], 5.0)),
    ]
    lst = tmp / "list.txt"
    lst.write_text("".join(f"file '{p}'\n" for _, p in parts))
    video = MEDIA / "mapping_curiosity.mp4"
    ff("-f", "concat", "-safe", 0, "-i", lst, "-c", "copy", "-movflags", "+faststart", video)

    t, times = 0.0, {}
    for name, p in parts:
        d = duration(p)
        times[name] = (round(t, 2), round(t + d, 2))
        t += d
    (MEDIA / "segments.json").write_text(json.dumps(times, indent=1) + "\n")
    fits = {n: {k: v for k, v in r.items() if k.startswith("w_") or k in ("best_model", "clicks")} for n, r in runs.items()}
    (ROOT / "experiments" / "results" / "film_fits.json").write_text(json.dumps(fits, indent=1) + "\n")
    print(f"video {video} {t:.1f}s", times)

    tut = times["tutorial"][0]
    ff("-ss", tut + caption_time("tutorial", "Closer, more of the tune") + 4.0, "-i", video, "-frames:v", 1, "-q:v", 3, MEDIA / "poster.jpg")

    for old in GIFS.glob("*.gif"):
        old.unlink()
    g0 = tut + caption_time("tutorial", "Every square plays part of that tune")
    g1 = tut + caption_time("tutorial", "What the player cannot see") + 2.0
    gif("1-the-sound-gradient", video, g0, g1, speed=1.6)
    gif("2-many-keys-in-order", video, *times["many-keys-fast"])
    gif("3-two-paths", video, *times["paths"], hold=2.0)
    shutil.rmtree(tmp)


def gif(name, video, a, b, speed=1.0, hold=0.0):
    f = f"setpts=PTS/{speed},fps=12,scale=640:-1:flags=lanczos" + (f",tpad=stop_mode=clone:stop_duration={hold}" if hold else "")
    pal = tmp / "pal.png"
    ff("-ss", a, "-to", b, "-i", video, "-vf", f"{f},palettegen=max_colors=128:stats_mode=diff", pal)
    ff("-ss", a, "-to", b, "-i", video, "-i", pal, "-lavfi",
       f"{f} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-loop", 0, GIFS / f"{name}.gif")


if __name__ == "__main__":
    main()
