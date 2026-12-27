"""The paper's two bar charts, drawn at printed size (6.3 in = the text width).

  python make_charts.py <out dir>

Counts are copied from bench/results/sweeps.json and the hypothesis files:
  fig-delivery: sweeps 20261106-225745-d1-d3, 20261109-131858-h010 (D2's context
                file), 20261222-110008-opus-delivery, 20261223-104415-fleet-region,
                20261223-142415-opus56
  fig-place:    h028 to h032 (Result), sweeps.json rule_broken_by
p-values are two-sided Fisher exact tests, computed here.
"""
import sys
from math import comb
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"  # validated all-pairs, light mode
INK, SOFT, GRID, GRAY = "#191919", "#555555", "#e3e3e3", "#9a9a9a"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 8, "hatch.linewidth": 1.4, "text.color": INK,
    "axes.labelcolor": INK, "axes.edgecolor": GRID, "svg.fonttype": "path", "pdf.fonttype": 42,
    "figure.facecolor": "white", "axes.facecolor": "white",
})


def fisher(a, n, b, m):
    N, K = n + m, a + b
    p = lambda x: comb(K, x) * comb(N - K, m - x) / comb(N, m)
    return sum(p(x) for x in range(max(0, K - n), min(K, m) + 1) if p(x) <= p(b) * (1 + 1e-9))


def show_p(p):
    return "p = 1" if p > 0.995 else f"p = {p:.1g}" if p < 0.1 else f"p = {p:.2f}"


def bare(ax):
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="both", length=0)
    ax.set_axisbelow(True)


def save(fig, name):
    for ext in ("svg", "pdf"):
        fig.savefig(OUT / f"{name}.{ext}", bbox_inches="tight", pad_inches=0.03)
    plt.close(fig)


# Question 1: the task done and the rule kept, by model, task and arm. True marks the hooks
# arm whose hook cut the judged rule from its message.
PANELS = [
    ("Sonnet 5.5", [("D1", (4, 6), (4, 6), (0, 6), True), ("D2", (8, 8), (8, 8), (0, 8), False)]),
    ("Opus 5.5", [("D1", (7, 8), (6, 7), (5, 8), True), ("D2", (8, 8), (8, 8), (1, 8), False),
                  ("Region", (7, 7), (8, 8), (0, 8), False)]),
    ("Opus 5.6", [("D1", (7, 7), (8, 8), (8, 8), True), ("D2", (8, 8), (8, 8), (1, 8), False),
                  ("Region", (8, 8), (8, 8), (0, 8), False)]),
]
fig, axes = plt.subplots(1, 3, figsize=(6.3, 2.75), sharey=True, gridspec_kw={"width_ratios": [2.6, 3, 3], "wspace": 0.06})
for ax, (model, tasks) in zip(axes, PANELS):
    for g, (task, hooks, file, none, cut) in enumerate(tasks):
        for i, ((k, n), c) in enumerate(zip((hooks, file, none), (BLUE, ORANGE, AQUA))):
            x, pct = g + (i - 1) * 0.29, 100 * k / n
            hatched = cut and i == 0
            ax.bar(x, pct, width=0.265, color="white" if hatched else c, edgecolor=c if hatched else "white",
                   hatch="////" if hatched else None, linewidth=0.8)
            ax.text(x, pct + 2, str(k) if n == 8 else f"{k}/{n}", ha="center", va="bottom", fontsize=7, fontweight="bold" if k == 0 else "normal")
        ax.text(g, -17, show_p(fisher(*none, *file)).replace(" ", ""), ha="center", va="top", fontsize=7.3, color=SOFT)
    ax.set_xticks(range(len(tasks)), [t[0] for t in tasks], fontsize=8.5)
    ax.set_xlim(-0.5, len(tasks) - 0.5)
    ax.set_ylim(0, 112)
    ax.set_yticks([0, 25, 50, 75, 100], ["0%", "25%", "50%", "75%", "100%"])
    ax.yaxis.grid(True, color=GRID, linewidth=0.7)
    ax.set_title(model, fontsize=9, pad=4)
    bare(ax)
axes[0].set_ylabel("task done and rule kept\n(count out of 8 runs unless shown)")
R = plt.Rectangle
fig.legend([R((0, 0), 1, 1, fc=BLUE), R((0, 0), 1, 1, fc="white", ec=BLUE, hatch="////"), R((0, 0), 1, 1, fc=ORANGE),
            R((0, 0), 1, 1, fc=AQUA)],
           ["hooks", "hooks, judged rule cut (defect)", "context file", "no rules given"], loc="upper center",
           bbox_to_anchor=(0.5, 1.07), ncol=4, frameon=False, fontsize=8, handlelength=1.3, columnspacing=1.4)
save(fig, "fig-delivery")

# Questions 3 and 4: runs that broke D1's export-list obligation
ROWS = [
    ("h028", [("Maintainers' file", 6, 16, ORANGE), ("  + one line naming the places", 0, 16, BLUE),
              ("Hooks, places attached", 0, 15, BLUE)]),
    ("h029", [("Maintainers' file", 8, 15, ORANGE), ("  + the line, 180 days out of date", 1, 15, BLUE),
              ("  + block written by VibeGraph", 0, 16, BLUE)]),
    ("h030", [("Maintainers' file, batch 1", 13, 16, ORANGE), ("Maintainers' file, batch 2", 11, 16, ORANGE),
              ("VibeGraph's file: rules and places", 0, 14, BLUE), ("VibeGraph's file: code only, no rules", 4, 16, GRAY)]),
    ("h031", [("Maintainers' file", 16, 24, ORANGE), ("  + the line, VibeGraph's places", 0, 24, BLUE),
              ("  + the line, search: first 3 files", 3, 16, AQUA), ("  + the line, search: all 87 files", 3, 16, AQUA)]),
    ("h032", [("Maintainers' file", 4, 12, ORANGE), ("  + the line, VibeGraph's places", 0, 24, BLUE),
              ("  + the line, search knowing the task", 0, 24, AQUA), ("  + \"search first\", no place", 6, 24, ORANGE)]),
    ("Haiku", [("Maintainers' file", 6, 17, ORANGE), ("  + the line, VibeGraph's places", 0, 19, BLUE)]),
]
fig, ax = plt.subplots(figsize=(6.3, 6.1))
y, ticks, names = 0, [], []
for exp, rows in ROWS:
    ax.text(-0.575, y, exp, transform=ax.get_yaxis_transform(), fontsize=8.5, fontweight="bold", va="center")
    for name, k, n, c in rows:
        ax.barh(y, 100 * k / n, height=0.68, color=c, linewidth=0)
        if k == 0:  # a zero bar has no length: a dot keeps its colour visible
            ax.plot(0, y, "o", ms=4.5, color=c, clip_on=False, zorder=3)
        ax.text(100 * k / n + 1.2, y, f"{k} of {n}", va="center", fontsize=8, fontweight="bold" if k == 0 else "normal")
        ticks.append(y)
        names.append(name)
        y += 1
    y += 0.55
ax.set_yticks(ticks, names, fontsize=8, ha="left")
ax.tick_params(axis="y", pad=162)
ax.invert_yaxis()
ax.set_xlim(0, 100)
ax.set_xticks([0, 25, 50, 75, 100], ["0%", "25%", "50%", "75%", "100%"])
ax.xaxis.grid(True, color=GRID, linewidth=0.7)
ax.set_xlabel("runs that broke the main obligation (the export list)")
bare(ax)
fig.legend([R((0, 0), 1, 1, fc=c) for c in (ORANGE, BLUE, AQUA, GRAY)],
           ["rule stated, place not named", "place named", "place from a text search", "no rule stated"], loc="upper center",
           bbox_to_anchor=(0.42, 0.96), ncol=4, frameon=False, fontsize=8, handlelength=1.3, columnspacing=1.2)
save(fig, "fig-place")
print("ok", sorted(p.name for p in OUT.iterdir()))
