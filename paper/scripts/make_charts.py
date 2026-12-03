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


def hbars(ax, groups, series, colors, title):
    """groups: [(label, [(k, n) per series])]. Horizontal grouped bars, % of runs, labelled k of n."""
    h = 0.8 / len(series)
    ys = []
    for gi, (glabel, vals) in enumerate(groups):
        base = gi
        ys.append(base)
        for si, (k, n) in enumerate(vals):
            y = base - 0.4 + h * (si + 0.5)
            pct = 100 * k / n
            # a zero bar still shows a sliver so the label has an anchor
            col, hatch = colors[si] if isinstance(colors[si], tuple) else (colors[si], None)
            ax.barh(y, max(pct, 0.6), height=h - 0.06, color=col, edgecolor="white", linewidth=1, hatch=hatch)
            ax.text(min(pct, 100) + 1.2, y, f"{k} of {n}", va="center", fontsize=9, color=INK)
    ax.set_yticks(ys)
    ax.set_yticklabels([g for g, _ in groups])
    ax.invert_yaxis()
    ax.set_title(title, loc="left", fontsize=10.5, color=INK, pad=8)
    tidy(ax, 112)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xticklabels(["0%", "25%", "50%", "75%", "100%"])


def legend(fig, labels, colors, y=0.995):
    handles = [plt.Rectangle((0, 0), 1, 1, facecolor=c[0], hatch=c[1], edgecolor="white") if isinstance(c, tuple)
               else plt.Rectangle((0, 0), 1, 1, color=c) for c in colors]
    fig.legend(handles, labels, loc="upper left", bbox_to_anchor=(0.01, y), ncol=len(labels),
               frameon=False, fontsize=9.5, handlelength=1.2, columnspacing=1.6)


def save(fig, name):
    for ext in ("svg", "png"):
        fig.savefig(OUT / f"{name}.{ext}", dpi=200, bbox_inches="tight", pad_inches=0.12)
    plt.close(fig)


# Figure 2: rules kept, by how they reached the session (sec 4.1)
fig, (a, b) = plt.subplots(2, 1, figsize=(7.2, 4.6), gridspec_kw={"height_ratios": [2, 3], "hspace": 0.55})
hbars(a, [("D1", [(4, 6), (4, 6), (0, 6)]), ("D2", [(8, 8), (8, 8), (0, 8)])],
      ["hooks", "context file", "not given"], [BLUE, ORANGE, AQUA],
      "(a) Given the rule, or not: runs that did the task and kept the rule")
hbars(b, [("D1", [(10, 16), (11, 16)]), ("D2", [(8, 8), (8, 8)]), ("D3", [(11, 12), (12, 12)])],
      ["hooks", "context file"], [BLUE, ORANGE],
      "(b) VibeGraph's hooks against a context file holding the same rules")
b.set_xlabel("share of runs (Sonnet 5.5)")
legend(fig, ["VibeGraph hooks", "context file (CLAUDE.md)", "rule not given (plain)"], [BLUE, ORANGE, AQUA], y=1.04)
save(fig, "fig2-delivery")

# Figure 3: what a structural rule could reach, 120 fix commits (sec 4.5)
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

# Figure 4: h028, three arms on D1 (sec 4.7)
fig, ax = plt.subplots(figsize=(7.2, 3.3))
hbars(ax, [
    ("broke the obligation\nthe pointer names", [(6, 16), (0, 16), (0, 15)]),
    ("read the list before\nthe first edit", [(5, 16), (16, 16), (14, 15)]),
    ("kept the rule\nas a whole", [(10, 16), (15, 16), (14, 15)]),
], ["context file", "+ one line naming the place", "hooks with the anchor"], [ORANGE, (ORANGE, "///"), BLUE],
    "h028 on D1, Sonnet 5.5: share of scored runs")
ax.set_xlabel("share of runs")
legend(fig, ["context file", "context file + one line naming the place", "VibeGraph hooks with the anchor"],
       [ORANGE, (ORANGE, "///"), BLUE], y=1.06)
save(fig, "fig4-pointer")
print("ok", sorted(p.name for p in OUT.iterdir()))
