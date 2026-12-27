"""The results figure of section 5.4: 8 features, by how a promise reached the session.

  python make_promise_figure.py <out dir>

A run counts when the feature works, gives what the promise owes and breaks
nothing. Counts were recomputed from the private run records on 2026-12-27; 16
runs a bar (8 tasks, 2 runs each). Needs matplotlib.
"""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

BLUE, ORANGE, GRAY = "#257de0", "#f47230", "#b9b9b9"
INK, SOFT, GRID = "#191919", "#5c5c5c", "#e3e3e3"
plt.rcParams.update({"font.family": "DejaVu Sans", "svg.fonttype": "path", "pdf.fonttype": 42, "text.color": INK})
N = 16

# group, [(label, with the promise that applies, without it or None)]
GROUPS = [
    ("Written in the request", [
        ("The one promise that applies", 13, None),
        ("Its group, chosen by hand", 10, None),
        ("Its group, chosen by VibeGraph", 6, 1),
        ("The whole list", 6, None),
    ]),
    ("In the context file", [("The whole list", 3, 1)]),
    ("A skill the session may start", [("The session chooses", 4, 4)]),
    ("Sent by a hook", [
        ("Beside the prompt", 1, 1),
        ("At the first step", 4, 1),
        ("At the first write", 3, 0),
        ("At the end of the turn", 4, 2),
    ]),
    ("No promise", [("A general sentence, in the file", "g2", None), ("Nothing stated", "n0", None)]),
]

fig, ax = plt.subplots(figsize=(7.2, 6.3))
y, h = 0.0, 0.42
for title, rows in GROUPS:
    ax.text(-0.25, y, title, fontsize=8.8, fontweight="bold", ha="right", va="center")
    y -= 0.86
    for name, w, wo in rows:
        colour = BLUE
        if isinstance(w, str):
            colour, w = (ORANGE if w[0] == "g" else GRAY), int(w[1:])
        ax.text(-0.25, y, name, fontsize=8.6, ha="right", va="center")
        off = h / 2 if wo is not None else 0
        ax.barh(y + off, w, height=h, color=colour, zorder=3)
        ax.text(w + 0.2, y + off, str(w), fontsize=7.8, va="center", fontweight="bold")
        if wo is not None:
            ax.barh(y - off, wo, height=h, color=GRAY, zorder=3)
            ax.text(wo + 0.2, y - off, str(wo), fontsize=7.8, va="center", color=SOFT)
        y -= 1.08
    y -= 0.16
ax.set_xlim(0, N)
ax.set_ylim(y + 0.55, 0.5)
ax.set_yticks([])
ax.set_xticks([0, 4, 8, 12, 16])
ax.tick_params(axis="x", length=0, labelsize=8.4, labelcolor=SOFT)
ax.xaxis.grid(True, color=GRID, linewidth=0.8, zorder=0)
ax.set_axisbelow(True)
for s in ("top", "right", "left", "bottom"):
    ax.spines[s].set_visible(False)
ax.set_xlabel("Runs, of 16, that built the feature and kept the promise", fontsize=8.8, color=SOFT)
for c, t in ((BLUE, "the promise that applies was on the list"), (GRAY, "it was removed first, or nothing was given"),
             (ORANGE, "a general sentence instead")):
    ax.barh([99], [0], color=c, label=t)
ax.legend(loc="lower right", frameon=False, fontsize=8.2, handlelength=1.1, bbox_to_anchor=(1.0, 0.13))

for ext in ("svg", "pdf"):
    fig.savefig(OUT / f"fig-promise.{ext}", bbox_inches="tight", pad_inches=0.06)
fig.savefig(OUT / "fig-promise.png", dpi=130, bbox_inches="tight", pad_inches=0.06)
