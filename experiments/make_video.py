#!/usr/bin/env python3
"""Cut the project video from the recorded segments, with the game's own sound.

  node experiments/record.mjs        # writes experiments/results/rec/*.webm (needs the site running)
  python3 experiments/make_video.py  # writes media/mapping_curiosity.mp4 and media/gifs/*.gif

1280x720, 30 fps, H.264 + AAC. GIFs are cut from the finished video by time.
"""
import json
import pathlib
import shutil
import subprocess
import tempfile

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = pathlib.Path(__file__).resolve().parent.parent
REC = ROOT / "experiments" / "results" / "rec"
MEDIA = ROOT / "media"
GIFS = MEDIA / "gifs"
GIFS.mkdir(parents=True, exist_ok=True)
W, H, FPS = 1280, 720, 30
BG, INK, DIM, ACC = "#1e2030", "#efece3", "#9a9db3", "#f2c14e"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
tmp = pathlib.Path(tempfile.mkdtemp())
meta = json.loads((REC / "rec.json").read_text())
ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", str(FPS),
       "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2"]


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)


def card(name, lines, secs, center=True):
    """lines: list of (text, size, color, y)."""
    fig = plt.figure(figsize=(W / 100, H / 100), dpi=100, facecolor=BG)
    for text, size, color, y in lines:
        fig.text(0.5 if center else 0.08, y, text, ha="center" if center else "left", va="center",
                 color=color, fontsize=size, fontweight="bold" if size >= 26 else "normal")
    png = tmp / f"{name}.png"
    fig.savefig(png, dpi=100, facecolor=BG)
    plt.close(fig)
    out = tmp / f"{name}.mp4"
    ff("-loop", 1, "-t", secs, "-i", png, "-f", "lavfi", "-t", secs, "-i", "anullsrc=r=44100:cl=stereo",
       "-vf", f"scale={W}:{H},format=yuv420p", *ENC, "-shortest", out)
    return out


def chapter(num, title, sub, secs=2.4):
    return card(f"ch{num}", [(num, 22, ACC, 0.58), (title, 34, INK, 0.49), (sub, 16, DIM, 0.41)], secs, center=False)


def clip(name, caption, speed=1.0, lead=0.3):
    m = meta[name]
    t0 = max(0, (m["start"] - m["videoStart"]) / 1000 - lead)
    t1 = (m["end"] - m["videoStart"]) / 1000
    out = tmp / f"{name}.mp4"
    cap = caption.replace(":", r"\:").replace("'", "")
    vf = (f"trim={t0}:{t1},setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={W}:{H},"
          f"drawtext=fontfile={FONT}:text='{cap}':x=28:y=h-52:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=10")
    audio = REC / f"{name}-audio.webm"
    if m.get("audioStart") and audio.exists():
        delay = max(0, int(m["audioStart"] - m["videoStart"]))
        af = (f"adelay={delay}|{delay},atrim={t0}:{t1},asetpts=PTS-STARTPTS,"
              + (f"atempo={speed}," if speed != 1 else "") + "volume=10dB,alimiter=limit=0.9,aformat=channel_layouts=stereo")
        ff("-i", REC / f"{name}.webm", "-i", audio, "-filter_complex", f"[0:v]{vf}[v];[1:a]{af}[a]",
           "-map", "[v]", "-map", "[a]", *ENC, out)
    else:
        ff("-i", REC / f"{name}.webm", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-filter_complex", f"[0:v]{vf}[v]",
           "-map", "[v]", "-map", "1:a", *ENC, "-shortest", out)
    return out


def duration(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    return float(r.stdout.strip())


parts = [
    card("title", [("Mapping Curiosity", 44, INK, 0.56), ("Learning a sphere by ear", 20, DIM, 0.45),
                   ("sound on", 13, ACC, 0.2)], 3.2),
    chapter("1", "Listen, then search", "A clue plays the key's jingle. Every cell hums its nearest landmark."),
    clip("1-tutorial", "Tutorial: one key. Fragments get longer as the cursor nears it."),
    chapter("2", "Follow the sound uphill", "Three keys in order, signposts in between (2x speed)"),
    clip("2-follow-the-sound", "Tier 4: three keys in order (2x speed)", speed=2.0),
    chapter("3", "Watching people learn", "Every turn and click is recorded and replayed on the unfolded sphere"),
    clip("3-watching-learning", "Session viewer: a simulated participant, then the cohort"),
    card("end", [("Mapping Curiosity", 30, INK, 0.62), ("An open perspective", 18, DIM, 0.54),
                 ("Von Simmons  ·  Claude Opus 5.5 (Anthropic), AI collaborator", 15, DIM, 0.42),
                 ("github.com/CorelliaLab/mapping_curiosity", 15, ACC, 0.34)], 4.0),
]
lst = tmp / "list.txt"
lst.write_text("".join(f"file '{p}'\n" for p in parts))
video = MEDIA / "mapping_curiosity.mp4"
ff("-f", "concat", "-safe", 0, "-i", lst, "-c", "copy", "-movflags", "+faststart", video)

# Segment times in the finished video, for the GIFs (no title or chapter cards).
t, times = 0.0, {}
for p in parts:
    d = duration(p)
    times[p.stem] = (t, t + d)
    t += d
print("video", video, f"{t:.1f}s", {k: (round(a, 1), round(b, 1)) for k, a, b in ((k, *v) for k, v in times.items())})
(MEDIA / "segments.json").write_text(json.dumps({k: [round(a, 2), round(b, 2)] for k, (a, b) in times.items()}, indent=1) + "\n")

ff("-ss", times["1-tutorial"][0] + 1.0, "-i", video, "-frames:v", 1, MEDIA / "poster.jpg")


def gif(name, seg, speed=1.0, hold=0.0):
    a, b = times[seg]
    f = f"setpts=PTS/{speed},fps=15,scale=640:-1:flags=lanczos" + (f",tpad=stop_mode=clone:stop_duration={hold}" if hold else "")
    pal = tmp / "pal.png"
    ff("-ss", a, "-to", b, "-i", video, "-vf", f"{f},palettegen=max_colors=96:stats_mode=diff", pal)
    ff("-ss", a, "-to", b, "-i", video, "-i", pal, "-lavfi",
       f"{f} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-loop", 0, GIFS / f"{name}.gif")


gif("1-listen-then-search", "1-tutorial")
gif("2-follow-the-sound-uphill", "2-follow-the-sound", speed=1.5)
gif("3-watching-people-learn", "3-watching-learning", hold=2.5)
shutil.rmtree(tmp)
