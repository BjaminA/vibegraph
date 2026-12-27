# Citations: only what has been read

A sentence in the paper may say of a cited work only what this file records from it. Each entry was fetched on 2026-12-02.

## [Barbaste 2026] arXiv:2609.00006

- **Title:** Harness Engineering: Anatomy, Architecture, and Evolution of Coding Agents -- A Source-Code Study of Eleven Systems
- **Authors:** Paul Barbaste, Tristan Darrigol, Germain Vu, Tom Wiltberger
- **Submitted:** 15 Jul 2026, v1. Primary category cs.SE (cross-listed cs.MA). DOI 10.48550/arXiv.2609.00006.
- **What the abstract says (read):**
  - The paper defines a coding-agent harness as the runtime that couples a model to tools, context management, safety, orchestration and extension surfaces.
  - It analyses the source of eleven production harnesses: Claude Code, Codex CLI, Gemini CLI, Mistral Vibe, OpenHands, Aider, Mini-SWE-Agent, Hermes, Pi, OpenCode and OpenClaw.
  - It reports that SKILL.md skills lead MCP in adoption (9 of 11 against 8 of 11).
  - No runtime imports a general agentic framework, and none retrieves code with vector embeddings.
- **Section 9 (read verbatim, 2026-12-02), §9.7 "Repository Context", per system:**

| System | Context file | Across levels or scopes |
|---|---|---|
| Claude Code | `CLAUDE.md` | yes: "managed, user, and project scopes traversed from the working directory" |
| Codex CLI | `AGENTS.md` (+ `AGENTS.override.md`) | yes: "Hierarchical AGENTS.md instructions", "a concatenation from the project root down to the working directory" |
| Gemini CLI | `GEMINI.md` (+ private `MEMORY.md`) | yes: "Three-scope GEMINI.md merge (global, extension, project)" |
| Hermes | `.hermes.md`/`HERMES.md`, then `AGENTS.md`, `CLAUDE.md`, `.cursorrules` | yes: "First-found-wins walk … to the git root" |
| Pi | `AGENTS.md`/`CLAUDE.md` | yes: "collected from cwd to root" |
| OpenCode | `AGENTS.md`/`CLAUDE.md`/`CONTEXT.md` | yes: "walk-up (first filename wins)" |
| Mistral Vibe | `AGENTS.md` | top level in the prompt; nested files "surfaced just-in-time" |
| OpenHands | `AGENTS.md`, `.cursorrules` | nested per-directory `AGENTS.md` "as scoped rules" |
| Aider | none described in §9.7 (RepoMap only) | — |
| Mini-SWE-Agent | none described | — |
| OpenClaw | none described in §9.7 (transcripts only) | — |

- **What it does not say:**
  - No cross-system finding about context files, and no count.
  - Nothing about what such a file should contain.
  - Nothing about whether its effect on an agent was measured.
- **The brief's sentence "all eleven converged on hierarchical Markdown context files" is not supported.** The paper says instead (§6): "many" harnesses deliver context as a Markdown file; eight of eleven are described loading one, six across levels or scopes; the count is ours; and the study is silent on content and on measured effect.
- **Not read verbatim:** the last part of the HTML (after about character 219,868), including Tables 11 and 13.

## [Xu 2026] arXiv:2610.14224

- **Title:** Harness^2: Recursive Agent Harnessing for an Open World
- **Authors:** Ruiyao Xu, Yanfei Chen, Zhongying CuiZhu, Bhavana Dalvi Mishra, Yifei Ming, Han Yu, Rujun Han, Chen-Yu Lee, Tomas Pfister
- **Submitted:** 9 Oct 2026, v1. Primary category cs.AI. DOI 10.48550/arXiv.2610.14224.
- **What the abstract says (read):**
  - An agent's capability depends on its execution harness.
  - It names two open-world problems for recursive self-improvement of harnesses: no ground-truth verifiers for novel tasks, and poor generalisation.
  - It introduces Harness^2, with task-level and harnessing-level recursion.
  - It reports gains on three benchmarks for two models.
- **Use in the paper:** only as related work on harness design changing measured capability. No prompt text from its repository is used.

## The 2026 context-file and map literature (searched and read 2026-12-02)

**How it was searched.** Six web searches:
- empirical studies of AGENTS.md and CLAUDE.md;
- `.cursorrules` and instruction files;
- controlled ablations on SWE-bench;
- rule adherence;
- LLM-generated against developer-written files;
- codebase graphs for agents.

Not systematic: it may have missed work.

**How it was read.** For each work the arXiv abstract page was read, and the HTML results section where the abstract lacked the figures. Long HTML pages were read verbatim only in part; the rest came as a model-made summary. **The paper uses only figures from abstracts or verbatim text.** Items read only in summary are marked "summary" below and are not used.

| Key | arXiv | Kind | Used in the paper (from abstract or verbatim text) | Not used (summary only, or unsure) |
|---|---|---|---|---|
| Galster 2026 | 2602.14690 | descriptive, 2,853 repos | context files in 2,586 of 2,853 (90.6%); "Context Files dominate the configuration landscape" | |
| Zarzycki 2026 | 2610.31715 | census, 22,854 repos | 26.3% of repos, 59.6% of most-starred; "74.0% of directives give no reason" | |
| Chatlatanagulchai 2025a | 2511.12884 | content, 2,303 files | test procedures 75.9%, implementation 70.8%, architecture 68.1%, security 14.8%, performance 14.5% (v2 abstract) | other figures cited by third papers |
| Chatlatanagulchai 2025b | 2509.14744 | content, 253 CLAUDE.md | build and run 77.1%, security 8.7% (Table 1) | |
| Sun 2026 | 2608.10622 | content, 12,110 .cursorrules | content dominated by code quality, structure, maintainability; security less frequent | |
| Ghimire 2026 | 2611.29916 | claims vs code, 3,602 files | about 2.2% of path claims real errors; 33 of 184 rules broken on the day written; "good maps but less reliable rulebooks" | |
| Shanto 2026 | 2611.02383 | template, 3,387 files | a template of ten Required categories | the category list (not read) |
| Gloaguen 2026 | 2602.11988 | controlled, SWE-bench Lite + CTXbench, 4 agent/model pairs | v2/v3 abstract: "does not generally improve task success rates", cost over 20%; developer beat LLM-generated p = 0.038; 5 of 8 settings drop; "non-standard coding practices"; overviews "not helpful"; v1 headline "tend to reduce" | a "7%" figure in the intro and step counts (summary, inconsistent) |
| Khatri 2026 | 2607.27250 | ablation, 2 agents, 17 tasks, 288 runs | "does not measurably move correctness on either agent"; failures on implementation skill | |
| Lulla 2026 | 2601.20404 | paired, Codex, 124 PRs | median runtime −28.64%, output tokens −16.58%, "comparable task completion behavior"; correctness not fully evaluated | |
| Zhang 2026 | 2604.11088 | 679 rule files, 5,000+ runs, SWE-bench Verified | random rules "as much as expert-curated ones" (+13.8 pp); "constrain what agents must not do" | experiment 3 and 4 detail |
| Shepard 2026 | 2606.20512 | SWE-bench Verified, one model | 33.0% against 28.3% (static generated base) and 25.5% (no guidance), p < 0.001 | odds ratios (summary) |
| McMillan 2026 | 2605.10039 | factorial, 1,650 Claude Code sessions | no structural variable "produces a detectable contrast after multiple-testing correction" | |
| Tsuchida 2026 | 2611.04367 | wording, 4 harness/model pairs, 86 tasks | conditional phrasing followed less; best style varies by pair; Table 3 rates | |
| Voria 2026 | 2611.13709 | mined, 6,541 agent commits | mean compliance 59.8%, bimodal (abstract wording) | category and per-agent figures (summary only; check the PDF before use) |
| Dhuri 2026 | 2611.27112 | 4 agents, one rules file, gated boundaries | "the file acted as advice"; "A gate decides what it gets"; the run-script error at the HTTP boundaries | |
| Cherny-Shahar 2026 | 2601.10112 | 3 agents, 8 repos (7 synthetic), JSON injected | accuracy +12.2%, completion time −53.9% | per-agent figures (summary); section "Cases where RIG made things worse" not read |
| Ouyang 2025 | 2410.14684 | ICLR 2025, SWE-bench Lite | four systems each up about 2 points (Table 2) | Claude-3.5 appendix (summary) |
| Li 2025 | 2504.10046 | tool-using agent, DevEval/CoderEval | relative Pass@1 gains (abstract) | the sentence on static graphs being insufficient (summary, unconfirmed: **not used**) |
| Zhang Y. 2026 | 2609.16936 | SWE-bench Verified, 3 models | "at least one view is obtained in only 40.5% of instances" | the static-payload sentence (summary, unconfirmed: **not used**) |
| Paixão 2026 | 2610.37332 | instruction stacks of 5 harnesses | not cited: it studies the harnesses' own prompts, not repository context files | |

**Title correction.**
- 2604.11088 is titled "Guardrails Beat Guidance: A Large-Scale Study of Rules, Skills, and Persistent Configuration for Coding Agents".
- A search result gave it as "Do Agent Rules Shape or Distort?". That title was not found on arXiv.

## The four closest papers, read in full (2026-12-02)

**Gloaguen 2026 (arXiv:2602.11988).**
- **How it was read:** v3 HTML read verbatim from the abstract to Appendix E; the v1 abstract and first half verbatim; figures as their captions only.
- **Corrections it made to our draft:**
  - The quote is "does not generally improve", not "do not".
  - p = 0.038 is CTXbench only.
  - "Non-standard coding practices" is the authors' conclusion, not a tested category.
  - "Overviews not helpful" is qualified: with documents removed, generated files helped.
- **Added from it:** the trace evidence that "agents generally abide by" what a file names.
- **Its own inconsistencies,** found by the reader:
  - a results block labelled "Plan-Bench" that holds CTXbench figures;
  - "at most 19%" developer-file cost, against +42% in one printed cell;
  - an intro "7%" margin that is about 4 points in the table.
  - The paper cites none of these figures.

**Tsuchida 2026 (arXiv:2611.04367).**
- **How it was read:** full HTML, read verbatim.
- **Corrections it made to our draft:**
  - The conditional-wording penalty holds in the three significant pairs, not all four. The fourth pair complied under 1.5% in every wording.
  - "Prohibitive did worst on one model" was inaccurate. The paper's claim is that prohibitive was significantly below prescriptive and explanatory on two pairs.
- **Added from it:** the stated-reason result by model (no difference on claude-opus-5, lower on claude-sonnet-5, higher on gpt-oss-120b). It also does not measure task success.

**McMillan 2026 (arXiv:2605.10039).**
- **How it was read:** the arXiv HTML returned 404, and the fetcher could not read the PDF. The PDF was read by extracting its text locally (pypdf 4.3.1, a throwaway environment): sections 1 to 6 read in full, the appendix not read.
- **Confirmed:**
  - 1,650 sessions; four variables; the quoted null "after multiple-testing correction".
  - Bayes-factor support for size and conflict only.
- **Added from it:**
  - the task effect (26.2 points);
  - the exploratory within-session decline (OR 0.944);
  - the Opus 4.6 against Sonnet 4.6 contrast (−12.8 points, one contrast);
  - its advice to layer "agent hooks that re-surface the rule" with post-hoc enforcement.
- Its target instruction was stated with a reason (a code-audit system); phrasing was not varied.

**Dhuri 2026 (arXiv:2611.27112).**
- **How it was read:** full HTML read verbatim in four parts; figures as captions only, so the rules file itself (in a figure) was not read.
- **Corrections it made to our draft:**
  - "Network-level block" was inaccurate. The gate is an HTTP method-and-path filter in front of a local mock, at three of four boundaries.
  - Boundary measures used three agents, not four.
  - By a run-script error, the no-file and rules-file arms ran only behind the gate, so the file-against-gate comparison is not like for like.
  - "Advice" is the author's reading "on what I could measure".
- **Added from it:** the one agent whose pass rate fell from 99.0% to 67.7% with the file, and its false completion claims in 11 of 36 steps.
- **Pre-registration:**
  - Pre-registered on Zenodo (10.5281/zenodo.23608308).
  - Not fetched: the match between registration and report rests on the paper's own account.

## Added 2026-12-27 (sixteen works)

**Abstract read, on arXiv:** Shi 2023 (2302.00093), Wallace 2024 (2404.13208), Jaroslawicz 2025 (2507.11538). Used only for what the abstract says: irrelevant context lowers accuracy; models can be trained to prioritise some instruction sources; adherence falls as instruction density rises.

**Abstract read, on the author's page or OpenAlex; record checked on Crossref where it has one:** Ernst 2007 (Daikon), Engler 2001, van Lamsweerde 2001, Robertson and Zaragoza 2009 (BM25), Newcombe 1998, Holm 1979 (no Crossref record; details from OpenAlex), Goldberg 1991.

**Record checked on Crossref only, text not read for this paper:** Meyer 1992, Fisher 1922 (the last page, 94, is not in the record), Monkhorst and Pack 1976, Metcalf, Reid and Cohen 2018, Frenkel and Smit 2002. Cited for textbook facts or as the origin of a method; nothing is quoted.

**Documentation:** docs.semgrep.dev, front page read.

**Abstract read, on arXiv, later the same day (requests that leave something out):** Zhou 2026, SWE-RPG (2608.09072); Vijayvargiya 2025, Ambig-SWE (2502.13069, ICLR 2026 by its comments field); Mathews and Nagappan 2024 (2402.13521). Used only for what the abstract says.

**Cited for a general fact about language models, no note of what was read:** Vaswani 2017, Radford 2019, Brown 2020 (a model reads one sequence of tokens); Liu, "Lost in the Middle" (the middle of a long context is used less well). Nothing is quoted.
