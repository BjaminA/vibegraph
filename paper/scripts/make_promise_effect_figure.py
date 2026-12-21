"""The first figure of the promise follow-up in section 5.4: did a promise help,
given in the best place we found (written in the request itself)?

  python make_promise_effect_figure.py <out dir>

Counts are the follow-up's own (section 5.4, "A follow-up"): for the bars, runs
in which the work did what was asked, gave what the promise owes and broke
nothing, out of the runs scored. The applications and the run records are
private; the paper says so. Needs matplotlib.
"""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

BLUE, LIGHT, ORANGE, GRAY = "#257de0", "#9cc4f2", "#f47230", "#b9b9b9"
INK, SOFT, GRID = "#191919", "#5c5c5c", "#e3e3e3"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "svg.fonttype": "path",
    "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": INK,
    "axes.edgecolor": GRID, "figure.facecolor": "white", "axes.facecolor": "white",
})

# (label, passed, runs, colour): colour says what the session was given
BUG = [
    ("Nothing stated", 2, 10, GRAY),
    ("One general sentence, no promise", 5, 10, ORANGE),
    ("Every promise, in the context file", 4, 10, LIGHT),
    ("The promise that applies, in the request", 7, 10, BLUE),
]
FEATURE = [
    ("Nothing stated", 0, 16, GRAY),
    ("One general sentence, no promise", 2, 16, ORANGE),
    ("Every promise, in the context file", 3, 16, LIGHT),
    ("The promise that applies, in the request", 13, 16, BLUE),
]

fig = plt.figure(figsize=(7.4, 7.0))
gs = fig.add_gridspec(3, 1, height_ratios=[1.05, 2.1, 2.1], hspace=0.55)

# A. How many bugs a promise could speak to at all
a = fig.add_subplot(gs[0])
a.set_xlim(0, 45)
a.set_ylim(0, 1)
a.axis("off")
x = 0
for n, c, word in ((5, BLUE, "a promise\ncalls it wrong"), (21, LIGHT, "one comes near"), (19, GRAY, "none speaks to it")):
    a.add_patch(Rectangle((x, 0.22), n, 0.42, facecolor=c, edgecolor="white", linewidth=1.2))
    a.text(x + n / 2, 0.43, str(n), ha="center", va="center", fontsize=9.4, fontweight="bold",
           color="white" if c == BLUE else INK)
    a.text(x + n / 2, 0.02, word, ha="center", va="top", fontsize=8.2, color=SOFT, linespacing=1.2)
    x += n
a.set_title("A. Bugs: 45 made-up bugs, written without sight of the promises", fontsize=9.6,
            fontweight="bold", loc="left", pad=4)


def panel(ax, rows, title, note=None):
    h = 0.58
    for i, (name, k, n, c) in enumerate(rows):
        pct = 100 * k / n
        ax.barh(i, pct, height=h, color=c, edgecolor="white", linewidth=0.6, zorder=3)
        ax.text(pct + 1.2, i, f"{k} of {n}", va="center", ha="left", fontsize=8.4, zorder=4)
    ax.set_yticks(range(len(rows)))
    ax.set_yticklabels([r[0] for r in rows], fontsize=8.6)
    ax.set_xlim(0, 100)
    ax.set_ylim(-0.55, len(rows) - 0.45)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xticklabels(["0", "25%", "50%", "75%", "100%"], fontsize=8)
    ax.xaxis.grid(True, color=GRID, linewidth=0.8, zorder=0)
    ax.set_axisbelow(True)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="both", length=0)
    ax.set_title(title, fontsize=9.6, fontweight="bold", loc="left", pad=6)
    if note:
        ax.text(0, -0.3, note, transform=ax.transAxes, fontsize=8, color=SOFT, va="top", linespacing=1.35)


b = fig.add_subplot(gs[1])
panel(b, BUG, "B. Fixing the 5 bugs a promise speaks to: runs with a full fix")
c = fig.add_subplot(gs[2])
panel(c, FEATURE, "C. Building 8 features: runs that also gave what the promise owes")

for ext in ("svg", "pdf"):
    fig.savefig(OUT / f"promise-effect.{ext}", bbox_inches="tight", pad_inches=0.08)
if "--png" in sys.argv:
    fig.savefig(OUT / "promise-effect.png", dpi=130, bbox_inches="tight", pad_inches=0.08)
