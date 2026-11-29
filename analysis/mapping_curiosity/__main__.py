import argparse
import glob
import json
import sys

from .report import report


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m mapping_curiosity")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("report", help="metrics, model fits and figures for a set of session files")
    r.add_argument("sessions", nargs="+", help="session .json files (globs are fine)")
    r.add_argument("--out", default="report", help="output folder (default: report/)")
    r.add_argument("--no-plots", action="store_true")
    sim = sub.add_parser("simulate", help="write simulated session files, for trying the pipeline")
    sim.add_argument("--stages", nargs="+", required=True, help="stage .json files, in play order")
    sim.add_argument("--model", default="learner", help="learner (strategy improves stage by stage) | random | local | explore | gradient | map")
    sim.add_argument("--weights", default="4,1,2,2", help="comma-separated weights for the model's features")
    sim.add_argument("--n", type=int, default=5, help="number of participants")
    sim.add_argument("--out", default="simulated")
    a = ap.parse_args(argv)
    if a.cmd == "report":
        paths = sorted({p for pat in a.sessions for p in (glob.glob(pat) or [pat])})
        print(json.dumps(report(paths, a.out, plots=not a.no_plots)))
        return 0
    from pathlib import Path

    from .models import MODELS
    from .simulate import LEARNER, simulate_session

    stages = [json.loads(Path(p).read_text()) for p in a.stages]
    if a.model == "learner":
        plan, weights = LEARNER, None
    else:
        plan, weights = a.model, [float(x) for x in a.weights.split(",")][: len(MODELS[a.model][0])]
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for i in range(a.n):
        s = simulate_session(f"sim-{a.model}-{i:02d}", stages, plan, weights, seed=i)
        (out / f"session-{s['participant']}.json").write_text(json.dumps(s))
    print(f"wrote {a.n} sessions to {out}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
