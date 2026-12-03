"""Figure 2 of the paper: VibeGraph's vocabulary on one real thread.

  python3 paper/scripts/make_vocab_figure.py paper/figures/vocabulary.svg

Every name, path and verdict below comes from examples/fleet-telemetry, read
on 2026-12-03 with the built CLI (`brief telemetry/app.py:ingest_route
--contract`, `check`) and parse_cst.py (the node id). Standard library only.
"""
import sys
from html import escape

W, H = 1160, 784
INK, SOFT, RULE, PANEL = "#191919", "#5c6670", "#d5dde0", "#f4f7f7"
TEAL, TEAL_BG = "#0b7d69", "#e6f4f1"      # derived: the thread
BLUE, BLUE_BG = "#1f6fd1", "#e8f1fc"      # data boundary
AMBER, AMBER_BG = "#9a6200", "#fdf3e1"    # stated: rules
SLATE, SLATE_BG = "#4b5563", "#eef0f3"    # delivered
DYN = "#8a6d00"
SANS = "Inter, 'Helvetica Neue', Arial, sans-serif"
MONO = "'JetBrains Mono', 'DejaVu Sans Mono', monospace"

out = []
add = out.append


def text(x, y, s, size=12, color=INK, weight=400, family=SANS, anchor="start", italic=False):
    st = ' font-style="italic"' if italic else ""
    add(f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" fill="{color}" '
        f'font-weight="{weight}" text-anchor="{anchor}"{st}>{escape(s)}</text>')


def box(x, y, w, h, kind, title, sub, stroke, fill, dashed=False, mono_title=False):
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.6"{dash}/>')
    text(x + 12, y - 7, kind.upper(), 9.5, stroke, 700, MONO)
    text(x + 12, y + 24, title, 13, INK, 600, MONO if mono_title else SANS)
    for i, line in enumerate(sub):
        text(x + 12, y + 42 + 15 * i, line, 10.5, SOFT)


def arrow(x1, y1, x2, y2, color=TEAL, dashed=False):
    dash = ' stroke-dasharray="4 4"' if dashed else ""
    add(f'<path d="M{x1},{y1} L{x2},{y2}" stroke="{color}" stroke-width="1.6" fill="none" marker-end="url(#a-{color[1:]})"{dash}/>')


def elbow(x1, y1, x2, y2, color=TEAL):
    add(f'<path d="M{x1},{y1} L{x1},{y2} L{x2},{y2}" stroke="{color}" stroke-width="1.6" fill="none" marker-end="url(#a-{color[1:]})"/>')


def band(y, h, label, sub, color):
    add(f'<rect x="8" y="{y}" width="{W - 16}" height="{h}" rx="14" fill="none" stroke="{RULE}" stroke-width="1"/>')
    text(24, y + 26, label, 14, color, 700)
    text(24 + 9 * len(label) + 14, y + 26, sub, 12, SOFT)


add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
add("<defs>")
for c in (TEAL, BLUE, AMBER, SLATE, DYN):
    add(f'<marker id="a-{c[1:]}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path d="M0,0 L10,5 L0,10 z" fill="{c}"/></marker>')
add("</defs>")
add(f'<rect width="{W}" height="{H}" fill="white"/>')

# ---------- Derived ----------
band(8, 420, "DERIVED", "what the code is: parsed into an IR, traced with no model call", TEAL)
# the thread outline
add(f'<rect x="20" y="52" width="{W - 40}" height="302" rx="12" fill="{PANEL}" stroke="{TEAL}" stroke-width="1.2" stroke-dasharray="6 5"/>')
text(34, 74, "THREAD  telemetry/app.py:ingest_route", 10, TEAL, 700, MONO)
text(330, 74, "everything one entry point reaches, followed across files", 11, SOFT, italic=True)

bw, bh = 200, 74
r1, r2 = 106, 236
xs = [36, 286, 536, 786]
box(xs[0], r1, bw, bh, "entry point (seed)", "POST /ingest", ["flask route", "telemetry/app.py"], TEAL, "white")
box(xs[1], r1, bw, bh, "step", "ingest_batch", ["a project function", "telemetry/ingest.py"], TEAL, "white")
box(xs[2], r1, bw, bh, "step in a funnel", "insert_readings", ["funnel telemetry.storage", "(a module wrapping sqlite3)"], TEAL, "white")
box(xs[3], r1, 330, bh, "data boundary", "conn.executemany(…)", ["leaves the project: db write", "tool: sqlite3, via telemetry.storage"], BLUE, BLUE_BG, mono_title=True)
for a, b in ((0, 1), (1, 2), (2, 3)):
    arrow(xs[a] + bw, r1 + bh / 2, xs[b] - 4, r1 + bh / 2)

box(xs[1], r2, bw, bh, "step", "alerts.evaluate", ["then notify, past the", "should_notify dedup"], TEAL, "white")
box(xs[2], r2, bw, bh, "step in a funnel", "post_json", ["funnel telemetry.http_client", "(a module wrapping requests)"], TEAL, "white")
box(xs[3], r2, 160, bh, "data boundary", "….post(url, …)", ["leaves: http", "inside the requests funnel"], BLUE, BLUE_BG, mono_title=True)
box(xs[3] + 176, r2, 154, bh, "dynamic", "response.json()", ["decided at run time:", "said, never guessed"], DYN, AMBER_BG, dashed=True, mono_title=True)
arrow(xs[1] + bw / 2, r1 + bh, xs[1] + bw / 2, r2 - 4)
arrow(xs[1] + bw, r2 + bh / 2, xs[2] - 4, r2 + bh / 2)
arrow(xs[2] + bw, r2 + bh / 2, xs[3] - 4, r2 + bh / 2)
# IR node id under the db boundary
text(xs[0], 340, "IR NODE", 9.5, TEAL, 700, MONO)
text(xs[0] + 60, 340, "the call is a node with a structural-path id, never a line number:", 11, SOFT)
text(xs[0] + 452, 340, "module/insert_readings.fn/conn_executemany.call", 11, INK, 600, MONO)

# contract card
add(f'<rect x="20" y="364" width="{W - 40}" height="54" rx="10" fill="white" stroke="{TEAL}" stroke-width="1.2"/>')
text(34, 384, "CONTRACT", 9.5, TEAL, 700, MONO)
text(110, 384, "the thread summarised for a reader: data in and out; every boundary with its effect and tool; where static knowledge ends (excerpt, abridged)", 11, SOFT)
text(34, 405, "[db write] conn.executemany(...) → sqlite3 [db, stdlib] via telemetry.storage   ·   Untraceable: response.json [dynamic]   ·   16 runtime dispatch", 10.5, INK, 400, MONO)

# ---------- Stated ----------
band(440, 220, "STATED", "what the code must do: written by a person", AMBER)
add(f'<rect x="20" y="508" width="420" height="140" rx="10" fill="{AMBER_BG}" stroke="{AMBER}" stroke-width="1.4"/>')
text(34, 501, "RULE  c1", 9.5, AMBER, 700, MONO)
text(34, 532, "Every outbound HTTP call from the Python", 13, INK, 600)
text(34, 550, "service leaves through telemetry/http_client.py", 13, INK, 600)
text(34, 572, "It routes via the egress proxy. Prose is what", 11, SOFT)
text(34, 587, "a reader (or Claude) is given; the check below", 11, SOFT)
text(34, 602, "is the part the IR can decide.", 11, SOFT)
text(34, 628, "ANCHOR", 9.5, AMBER, 700, MONO)
text(92, 628, "the place it governs: telemetry/http_client.py:10", 11, INK, 400, MONO)

add(f'<rect x="466" y="508" width="300" height="140" rx="10" fill="white" stroke="{AMBER}" stroke-width="1.4"/>')
text(480, 501, "CHECK (a verb over IR facts)", 9.5, AMBER, 700, MONO)
for i, line in enumerate(["rule:  import-only", "tool:  requests", "files: telemetry/http_client.py"]):
    text(480, 536 + 20 * i, line, 12, INK, 400, MONO)
text(480, 614, "other verbs: callers-only, calls-through,", 10.5, SOFT)
text(480, 629, "layer, not-in-loop, handles-failure, …", 10.5, SOFT)
arrow(440, 578, 462, 578, AMBER)

add(f'<rect x="792" y="508" width="348" height="140" rx="10" fill="white" stroke="{AMBER}" stroke-width="1.4"/>')
text(806, 501, "VERDICT", 9.5, AMBER, 700, MONO)
add(f'<rect x="806" y="520" width="56" height="24" rx="12" fill="{TEAL_BG}" stroke="{TEAL}"/>')
text(834, 537, "pass", 12, TEAL, 700, SANS, "middle")
text(872, 537, "requests imported only in http_client.py", 11, INK)
text(806, 566, "says what it did not follow: imports with a", 10.5, SOFT)
text(806, 581, "name computed at run time", 10.5, SOFT)
text(806, 606, "the other two:  violated  (names the file and call)", 10.5, INK)
text(806, 622, "unverifiable  (never counted as a pass)", 10.5, INK)
arrow(766, 578, 788, 578, AMBER)

# ---------- Delivered ----------
band(672, 104, "DELIVERED", "how rules and contracts reach a Claude Code session", SLATE)
hooks = [("session start", "orientation + rules"), ("prompt", "routes by thread"), ("post-edit", "re-checks; may block"), ("stop", "checks once more")]
x = 24
for name, what in hooks:
    add(f'<rect x="{x}" y="714" width="200" height="48" rx="24" fill="{SLATE_BG}" stroke="{SLATE}" stroke-width="1.2"/>')
    text(x + 100, 734, f"hook: {name}", 12, INK, 600, SANS, "middle")
    text(x + 100, 751, what, 10.5, SOFT, 400, SANS, "middle")
    x += 214
text(x + 6, 734, "or the same text in", 12, SOFT)
text(x + 6, 752, "CLAUDE.md (the tie in 4.1)", 12, INK, 600)

add("</svg>")
open(sys.argv[1], "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
print("ok", sys.argv[1])
