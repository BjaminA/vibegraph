"""The figure of section 5.4: what 120 real fixes repaired, and what can see it.

  python make_fixes_figure.py <out dir>

Counts are h024's (bench/hypotheses/h024-rules-from-fixes.md, Result). The
three small threads are drawings of each kind of mistake, not commits from the
sample; the caption says so. Needs matplotlib.
"""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

BLUE, ORANGE, GRAY = "#257de0", "#f47230", "#b9b9b9"
INK, SOFT, RULE, BAD = "#191919", "#5c5c5c", "#dddddd", "#c62828"
plt.rcParams.update({"font.family": "DejaVu Sans", "svg.fonttype": "path", "text.color": INK})

W, H = 100, 88
fig, ax = plt.subplots(figsize=(7.4, 6.5))
ax.set_xlim(-0.6, W + 0.6)
ax.set_ylim(0, H)
ax.axis("off")


def label(x, y, s, size=8.6, color=INK, weight="normal", ha="left", va="center"):
    ax.text(x, y, s, fontsize=size, color=color, fontweight=weight, ha=ha, va=va, linespacing=1.4)


def step(x, y, s, bad=False, w=12.4):
    ax.add_patch(FancyBboxPatch((x, y - 2.5), w, 5, boxstyle="round,pad=0,rounding_size=0.9", zorder=3,
                                facecolor="white", edgecolor=BAD if bad else SOFT, linewidth=1.5 if bad else 1.1))
    ax.text(x + w / 2, y, s, fontsize=8.2, ha="center", va="center", zorder=4, color=BAD if bad else INK)


def arrow(x0, y0, x1, y1, bad=False):
    ax.annotate("", xy=(x1, y1), xytext=(x0, y0), zorder=2,
                arrowprops=dict(arrowstyle="-|>", color=BAD if bad else SOFT, lw=1.6 if bad else 1.1,
                                shrinkA=0, shrinkB=0, mutation_scale=9))


XS = [0, 17.2, 34.4, 51.6]


def thread(y, names, bad=()):
    for i, (x, n) in enumerate(zip(XS, names)):
        step(x, y, n, bad=i in bad)
        if i:
            arrow(XS[i - 1] + 12.4, y, x, y)


# The bar: 120 fixes, one slice per kind
label(0, 86, "120 real bug fixes, by what was wrong", 9.6, weight="bold")
x = 0
for n, c in ((1, BLUE), (14, ORANGE), (105, GRAY)):
    w = n / 120 * W
    ax.add_patch(Rectangle((x, 77.5), w, 5.2, facecolor=c, edgecolor="white", linewidth=1.2))
    if n > 1:
        ax.text(x + w / 2, 80.1, str(n), fontsize=9.4, ha="center", va="center", fontweight="bold")
    x += w
label(0, 75.2, "1", 9.4, weight="bold")

RIGHT = 70


def row(top, colour, count, title, seen, note):
    ax.plot([0, W], [top + 2.6, top + 2.6], color=RULE, lw=0.9)
    ax.add_patch(Rectangle((0, top - 2.5), 2.2, 3, facecolor=colour, edgecolor="none"))
    label(3.6, top - 1, count, 9.2, weight="bold")
    label(19.5, top - 1, title, 9)
    label(RIGHT, top - 6.6, seen, 8.6, weight="bold", va="top")
    label(RIGHT, top - 10, note, 8, SOFT, va="top")


row(69.5, BLUE, "1 of 120", "The connection was wrong, and a rule could say so.",
    "Checked today", "A rule names who may make\nthe call.")
thread(60, ["Request", "Check", "Database", "Reply"])
step(17.2, 50.6, "Other code", bad=True)
arrow(29.6, 50.6, 39.5, 57.3, bad=True)
label(40, 50.6, "a caller that is not allowed", 8, BAD)

row(43.5, ORANGE, "14 of 120", "The connection was wrong, but no rule on offer could say so.",
    "Proposed: order (2 of the 14)", "Walk the thread step by step;\nname the step that came\ntoo early.")
thread(34, ["Request", "Database", "Check", "Reply"], bad=(1, 2))
label(17.2, 28.6, "the check runs too late", 8, BAD)

row(21, GRAY, "105 of 120", "The connections were right. The fault was a value, text, a version.",
    "Proposed: values (not counted)", "Compare a value with its rule\nwhere it crosses a boundary.\nText and versions stay with\ntests and review.")
thread(10, ["Request", "Check", "Database", "Reply"])
label(32, 14.6, "limit = 0", 8.4, BAD, ha="center")
label(17.2, 4.6, "a wrong number on the right path", 8, BAD)

for ext in ("svg", "pdf"):
    fig.savefig(OUT / f"fixes-explained.{ext}", bbox_inches="tight", pad_inches=0.08)
fig.savefig(OUT / "fixes-explained.png", dpi=130, bbox_inches="tight", pad_inches=0.08) if "--png" in sys.argv else None
