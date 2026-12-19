"""The second figure of section 5.4: a promise (what a person must end up with)
given to a coding session, by how it was delivered.

  python make_intent_figure.py <out dir>

Counts are the follow-up's own (section 5.4, "A follow-up"): runs in which the
feature worked, gave what the promise owes and broke nothing, out of the runs
scored. The applications and the run records are private; the paper says so.
Needs matplotlib.
"""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

BLUE, GRAY = "#257de0", "#b9b9b9"
INK, SOFT, GRID = "#191919", "#5c5c5c", "#e3e3e3"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "svg.fonttype": "path",
    "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": INK,
    "axes.edgecolor": GRID, "figure.facecolor": "white", "axes.facecolor": "white",
})

# (label, with the promise that applies: (passed, runs), without it: (passed, runs) or None)
FEATURE = [
    ("In the request: the one promise, by hand", (13, 16), None),
    ("In the request: its group, by hand", (10, 16), None),
    ("In the request: its group, chosen by VibeGraph", (6, 16), (1, 16)),
    ("In the request: the whole list", (6, 16), None),
    ("A skill the session may start", (4, 16), (4, 16)),
    ("Hook: first step held back", (4, 16), (1, 16)),
    ("Hook: first write held back", (3, 16), (0, 16)),
    ("Hook: asked at the end of the turn", (2, 13), (2, 15)),
    ("Hook: context beside the prompt", (1, 16), (1, 16)),
    ("In the context file: the whole list", (3, 16), (1, 16)),
    ("Nothing stated", None, (0, 16)),
]
BUG = [
    ("In the request: the one promise, by hand", (7, 10), None),
    ("A skill the session may start", (7, 10), (8, 10)),
    ("One general sentence, no promise", None, (5, 10)),
    ("In the context file: the whole list", (4, 10), (4, 10)),
    ("Nothing stated", None, (2, 10)),
]

fig, (a, b) = plt.subplots(2, 1, figsize=(7.4, 7.2), gridspec_kw={"height_ratios": [len(FEATURE), len(BUG)], "hspace": 0.32})


def panel(ax, rows, title):
    h = 0.36
    for i, (name, w, wo) in enumerate(rows):
        y = len(rows) - 1 - i
        for part, off, colour in ((w, h / 2, BLUE), (wo, -h / 2, GRAY)):
            if part is None:
                continue
            yy = y + (off if (w is not None and wo is not None) else 0)
            pct = 100 * part[0] / part[1]
            ax.barh(yy, pct, height=h, color=colour, edgecolor="white", linewidth=0.6, zorder=3)
            ax.text(pct + 1.2, yy, f"{part[0]} of {part[1]}", va="center", ha="left", fontsize=8, color=INK, zorder=4)
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r[0] for r in reversed(rows)], fontsize=8.6)
    ax.set_xlim(0, 100)
    ax.set_ylim(-0.6, len(rows) - 0.4)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xticklabels(["0", "25%", "50%", "75%", "100%"], fontsize=8)
    ax.xaxis.grid(True, color=GRID, linewidth=0.8, zorder=0)
    ax.set_axisbelow(True)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="both", length=0)
    ax.set_title(title, fontsize=9.6, fontweight="bold", loc="left", pad=8)


panel(a, FEATURE, "Building a feature: 8 tasks, runs that gave what the promise owes")
panel(b, BUG, "Fixing a bug: 5 bugs, runs with a full fix")
a.barh([-9], [0], color=BLUE, label="the promise that applies was among those given")
a.barh([-9], [0], color=GRAY, label="it was removed first, or nothing was given")
a.legend(loc="lower right", frameon=False, fontsize=8.2, handlelength=1.2, borderaxespad=0.2)

for ext in ("svg", "pdf"):
    fig.savefig(OUT / f"intent-delivery.{ext}", bbox_inches="tight", pad_inches=0.08)
if "--png" in sys.argv:
    fig.savefig(OUT / "intent-delivery.png", dpi=130, bbox_inches="tight", pad_inches=0.08)
