"""The paper's bar charts, from numbers the paper already cites.

  python make_charts.py <out dir>

Every number below is copied from paper/paper.md and its sources:
  fig2: sec 4.1 (h006, h012, LOG:10, LOG:14, sweeps.json)
  fig3: sec 4.5 (h024, Result)
  fig4: sec 4.7 (h028, Result)
"""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

# Reference palette, light mode, first three slots (validated all-pairs).
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
INK, SOFT, GRID = "#191919", "#666666", "#e3e3e3"
GRAY = "#b9b9b9"  # a neutral, not a series: "not structural"

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "hatch.linewidth": 1.6,
    "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": INK,
    "axes.edgecolor": GRID, "svg.fonttype": "path",
    "figure.facecolor": "white", "axes.facecolor": "white",
})


def tidy(ax, xmax=100):
    ax.set_xlim(0, xmax)
    ax.xaxis.grid(True, color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.tick_params(axis="x", length=0)


def vbars(ax, groups, colors, title):
    """groups: [(label, [(k, n) per series])]. Vertical grouped columns, % of runs, each labelled k of n.

    A zero is drawn as a short stub on the baseline in its series colour, so a
    0-of-n result stays visible and identifiable rather than vanishing.
    """
    nser = len(groups[0][1])
    w = 0.78 / nser
    for gi, (glabel, vals) in enumerate(groups):
        for si, (k, n) in enumerate(vals):
            x = gi - 0.39 + w * (si + 0.5)
            pct = 100 * k / n
            col, hatch = colors[si] if isinstance(colors[si], tuple) else (colors[si], None)
            ax.bar(x, max(pct, 2.2), width=w - 0.05, color=col, edgecolor="white", linewidth=1, hatch=hatch)
            # two lines ("4" over "of 6") so a label never runs into its neighbour's
            ax.text(x, max(pct, 2.2) + 2.5, f"{k}\nof {n}", ha="center", va="bottom", fontsize=9,
                    linespacing=1.05, color=INK, fontweight="bold" if k == 0 else "normal")
    ax.set_xticks(range(len(groups)))
    ax.set_xticklabels([g for g, _ in groups], fontsize=10)
    ax.set_title(title, loc="left", fontsize=10.5, color=INK, pad=10)
    ax.set_xlim(-0.5, len(groups) - 0.5)
    ax.set_ylim(0, 124)
    ax.yaxis.grid(True, color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="both", length=0)
    ax.set_yticks([0, 25, 50, 75, 100])
    ax.set_yticklabels(["0%", "25%", "50%", "75%", "100%"], color=SOFT)


def legend(fig, labels, colors, y=0.995):
    handles = [plt.Rectangle((0, 0), 1, 1, facecolor=c[0], hatch=c[1], edgecolor="white") if isinstance(c, tuple)
               else plt.Rectangle((0, 0), 1, 1, color=c) for c in colors]
    fig.legend(handles, labels, loc="upper left", bbox_to_anchor=(0.01, y), ncol=len(labels),
               frameon=False, fontsize=9.5, handlelength=1.2, columnspacing=1.6)


def save(fig, name):
    for ext in ("svg", "pdf"):
        fig.savefig(OUT / f"{name}.{ext}", dpi=200, bbox_inches="tight", pad_inches=0.12)
    plt.close(fig)


# Figure 3: rules kept, by how they reached the session (sec 4.1)
fig, (a, b) = plt.subplots(1, 2, figsize=(7.2, 3.4), gridspec_kw={"width_ratios": [2, 3], "wspace": 0.12},
                            sharey=True)
vbars(a, [("D1", [(4, 6), (4, 6), (0, 6)]), ("D2", [(8, 8), (8, 8), (0, 8)])],
      [BLUE, ORANGE, AQUA], "(a) Given the rule, or not")
vbars(b, [("D1", [(10, 16), (11, 16)]), ("D2", [(8, 8), (8, 8)]), ("D3", [(11, 12), (12, 12)])],
      [BLUE, ORANGE], "(b) Hooks against a context file, same rules")
a.set_ylabel("runs that did the task and kept the rule\n(share of runs, Sonnet 5.5)")
b.tick_params(axis="y", labelleft=False)
legend(fig, ["VibeGraph hooks", "context file (CLAUDE.md)", "rule not given (plain)"], [BLUE, ORANGE, AQUA], y=1.08)
save(fig, "fig2-delivery")

# Figure 4: what a structural rule could reach, 120 fix commits (sec 4.5)
fig, ax = plt.subplots(figsize=(7.2, 1.7))
parts = [("expressible by the verbs", 1, BLUE), ("structural, no verb states it", 14, "#8a8a8a"), ("not structural", 105, "#d4d4d4")]
left = 0
for label, n, c in parts:
    ax.barh(0, n, left=left, height=0.5, color=c, edgecolor="white", linewidth=2)
    left += n
ax.annotate("1 expressible by the verbs", xy=(0.5, 0.25), xytext=(0.5, 0.62), fontsize=9, ha="left", va="center",
            arrowprops=dict(arrowstyle="-", color=SOFT, lw=0.8))
ax.annotate("14 structural, but no verb states them", xy=(8, 0.25), xytext=(42, 0.62), fontsize=9, ha="left", va="center",
            arrowprops=dict(arrowstyle="-", color=SOFT, lw=0.8))
ax.text(15 + 105 / 2, 0, "105 not structural (88%)", ha="center", va="center", fontsize=9.5, color=INK)
ax.set_yticks([])
tidy(ax, 120)
ax.set_xticks([0, 30, 60, 90, 120])
ax.set_xlabel("fix commits from mealie and rallly, classified from their diffs (h024)")
ax.set_ylim(-0.35, 0.8)
save(fig, "fig3-fixes")

# Figure 5: h028, three arms on D1 (sec 4.7)
fig, ax = plt.subplots(figsize=(7.2, 3.4))
vbars(ax, [
    ("broke the obligation\nthe pointer names", [(6, 16), (0, 16), (0, 15)]),
    ("read the list before\nthe first edit", [(5, 16), (16, 16), (14, 15)]),
    ("kept the rule\nas a whole", [(10, 16), (15, 16), (14, 15)]),
], [ORANGE, (ORANGE, "///"), BLUE], "h028 on D1, Sonnet 5.5: share of scored runs")
legend(fig, ["context file", "context file + one line naming the place", "VibeGraph hooks with the anchor"],
       [ORANGE, (ORANGE, "///"), BLUE], y=1.08)
save(fig, "fig4-pointer")
print("ok", sorted(p.name for p in OUT.iterdir()))
