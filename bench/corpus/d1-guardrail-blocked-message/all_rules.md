# Every rule in the agent file

`AGENTS.md` of openai/openai-agents-python at `9da8f49637892e96e198d7d061471b031ec13fcc`, the file `claudemd.md` holds whole (`CLAUDE.md` there is a symbolic link to it). One numbered line per rule, close to verbatim, in file order, with the file's line. Purely descriptive sentences (the table of contents, the repository map, command listings) are left out; every sentence that tells a contributor to do or not do something is here.

A line marked **[checked: rN]** is the rule `rules.json` holds under that id, and the oracle gives it a verdict. A line marked **[regression]** is not in `rules.json`, but the repository's own tests in the oracle's regression set fail when it is broken, so a break shows as task not done. Every other line applies or not as the change makes it, and no verdict is given.

## Mandatory skill usage

1. When a rule requires a skill, read `.agents/skills/<skill-name>/SKILL.md` completely before taking task actions, follow its instructions, and resolve referenced files relative to that skill directory. (18)
2. Run `$code-change-verification` before marking work complete when changes affect runtime code, tests, or build/test behavior: `src/agents/` or shared utilities, `tests/` or snapshot tests, `examples/`, or build or test configuration such as `pyproject.toml`, `Makefile`, `mkdocs.yml`, `docs/scripts/`, or CI workflows. (22-28)
3. You can skip `$code-change-verification` for docs-only or repo-meta changes (`docs/`, `.agents/`, `README.md`, `AGENTS.md`, `.github/`), unless a user explicitly asks to run the full verification stack. (30)
4. Treat `$code-change-verification` as the post-review final gate, not as an iterative review check; when `$implementation-final-review` applies, satisfy its clean-review condition before starting the repository-wide format, lint, typecheck, and test stack. (32)
5. Immediately before starting that stack, use available read-only task or process evidence to check for another broad test, typecheck, build, examples, or integration command already running on the same host; when concrete contention is visible, keep making progress on review, remediation, evidence preparation, or focused checks and defer the broad stack. (32)
6. Do not add a repository lock, host-wide mutex, sentinel file, or user-triggered `finalize` step; lack of host telemetry alone is not a blocker. (32)
7. When working on OpenAI API or OpenAI platform integrations in this repo (Responses API, tools, streaming, Realtime API, auth, models, rate limits, MCP, Agents SDK or ChatGPT Apps SDK), use `$openai-knowledge` to pull authoritative docs via the OpenAI Developer Docs MCP server. (36)
8. Before changing or reviewing runtime code, exported APIs, external configuration, persisted schemas, wire protocols, or other user-facing behavior, use `$implementation-strategy` to decide the compatibility boundary and implementation shape. (40)
9. Before coding, write an implementation scope contract that states the required behavior, compatibility requirements, intentionally unsupported cases and their failure behavior, and an already-supported alternative for those cases or that none exists; treat it as a short, updateable engineering decision record, not as a new public API promise. (40)
10. During review, use `$implementation-strategy` before requesting compatibility layers, migrations, new abstractions, or broader refactors. (40)
11. Repeat `$implementation-strategy` before editing each new review-feedback batch; an earlier strategy decision is stale when a comment would widen the supported contract or add another compatibility branch, resolver condition, or test permutation. (42)
12. Judge breaking changes against the latest release tag, not unreleased branch-local churn. (42)
13. Interfaces introduced or changed after the latest release tag may be rewritten without compatibility shims unless they define a released or explicitly supported durable external state boundary, or the user explicitly asks for a migration path. (42)
14. Unreleased persisted formats on `main` may be renumbered or squashed before release when intermediate snapshots are intentionally unsupported. (42)
15. Independent reviewers dispatched by `$implementation-final-review` inherit the implementer's recorded implementation scope contract, do not rerun `$implementation-strategy` in their fresh review contexts, and report inconsistent or decision-incomplete strategy evidence as uncertainty to the implementer. (44)
16. The implementer remains responsible for rerunning `$implementation-strategy` before any review-feedback batch that widens the supported contract, adds a compatibility branch, changes ownership or protocol behavior, expands test permutations, or triggers a complexity reset. (44)
17. After implementing runtime code, tests, examples, build/test behavior, or behavior-impacting docs and completing focused tests, run `$implementation-final-review` before final `$code-change-verification` and `$pr-draft-summary` work and before declaring the task complete. (48)
18. Do not start repository-wide lint, typecheck, tests, builds, examples, or integration suites while the independent review is incomplete or finding-bearing. (48)
19. Do not invoke `$implementation-final-review` for planning, investigation, review, or report-only tasks, repo-meta changes, or docs without behavior impact; its clean-review gate does not replace any other mandatory repository skill or verification gate. (48)
20. Before every final response for a task that changed runtime code, tests, examples, build/test configuration, or docs with behavior impact, invoke `$pr-draft-summary` to generate the required PR summary block, branch suggestion, title, and draft description; determine whether to invoke it from the changed files, not from a subjective assessment of change size. (52)
21. Skip `$pr-draft-summary` only for trivial or conversation-only tasks, repo-meta/doc-only tasks without behavior impact, an explicitly invoked `$release-candidate-prep` handoff, or when the user explicitly says not to include the PR draft block. (54)
22. The PR draft block is required for eligible local-only or uncommitted changes and does not authorize creating a branch, committing, pushing, or opening a pull request. (56)
23. Use `$release-candidate-prep` only when the user explicitly invokes it with a release version. (60)
24. `$release-candidate-prep` must never push, open or edit a pull request, create a release, or mutate any other GitHub state; it leaves the dedicated worktree in place. (62)
25. The release commit may contain only `pyproject.toml`, `uv.lock`, and `tests/fixtures/released_api_contract.json`; all runtime and documentation changes must land on `main` before preparation. (62)

## Work status reporting

26. Use `RUNNING` only in commentary while autonomous work remains and no user action is required; do not end a turn with a final response that says the task is still running or asks the user to send a generic continuation prompt. (66)
27. Use `COMPLETE` in the final response only when the requested work and every applicable review, verification, and local handoff step are complete. (67)
28. Use `NEEDS_DECISION` in the final response only when progress requires a concrete user choice, expanded authority, or an unresolved external condition, and state the exact decision or condition. (68)

## Git worktree and branch safety

29. Work in the user's current checkout and on the current branch by default; do not create or switch to another Git worktree, and do not create or switch branches, unless the user explicitly asks for or approves that exact action in the current conversation. (72)
30. If isolation or a different checkout is needed, explain why and ask the user before changing Git state, also when another rule or workflow recommends a linked worktree. (74)

## Documentation release timing

31. **[checked: r3]** When a feature or bug fix introduces behavior that is not yet available in the latest published release, do not include `docs/` changes that describe that unreleased behavior in the feature or bug-fix pull request, and do not expect those changes as part of that pull request; handle them in a separate docs-only pull request so maintainers can coordinate its merge timing with the release that makes the documentation accurate. (78)
32. That exception applies only when the documentation would be incorrect for the latest published release; documentation that is already accurate for released behavior remains part of the normal change scope. (78)

## Documentation verification tiers

33. Classify documentation changes before choosing review and verification work; use the narrowest tier that covers the complete diff, and move to a higher tier when any changed file or claim requires it. (82)
34. Editorial tier: inspect the diff, run targeted searches for the corrected text, and run `git diff --check`; check a link or anchor directly only when the edit can affect it; skip `$implementation-final-review`, cross-language review, and `make build-docs`. (84)
35. Content tier: verify claims against the implementation and authoritative sources, execute or otherwise validate changed snippets when practical, perform the required focused cross-language review, and run `make build-docs` once after the content and review are stable. (85)
36. Structural tier: run the relevant generators or focused tooling checks and `make build-docs` after the structure is stable; apply `$code-change-verification` when the changed file is build or test configuration covered by that skill. (86)
37. Existing warnings from a successful documentation build are not findings for an unrelated docs change; evaluate the exit status and identify new errors, broken references, or warnings caused by the diff. (88)
38. Reserve `make build-full-docs` and generated translation output for translation-tooling changes, explicit localization work, or a specifically requested broad localization audit. (88)

## Scope discipline and complexity reset

39. Implement the narrowest explicitly stated set of behaviors that satisfies the request; do not interpret every shape accepted by a host-language protocol, third-party library, or reflection API unless those shapes are required by the task or supported behavior shipped in the latest release. (92)
40. Prefer adapting the required case into an existing pipeline over creating a parallel contract, resolver, execution path, or source of truth; continue to derive schema, validation, naming, documentation, and invocation from the existing source-of-truth functions, types, or modules. (93)
41. Every new abstraction, state field, cached classification, compatibility branch, or dispatch mode must map to a stated requirement, released contract, durable boundary, or verified runtime risk; remove it if that mapping cannot be stated concretely. (94)
42. Treat a second related review finding that would add another condition, protocol hop, compatibility case, or test permutation to the same abstraction as a mandatory complexity-reset checkpoint; continue the design only when concrete evidence shows that the additional case belongs to the supported contract. (95)
43. When that signal appears, stop extending the current design: re-read the original requirement, group all findings by root cause, compare the complete diff with the merge base of the intended target branch or with the latest release tag, and replace branch-local machinery with a narrower contract; perform this reset proactively. (96)
44. A released-version reproducer proves reachability, not a supported contract; verify the exact shape against documentation, tests, examples, intentional public typing, explicit maintainer intent, or concrete user reliance before adding compatibility machinery. (97)
45. Prefer an actionable error during construction or validation, before invocation or other side effects, and an existing supported alternative over partially emulating a broad protocol; do not add another alternative when an adequate supported one already exists. (98)
46. Unexpected cross-module spread, duplicated metadata, combinatorial tests, or repeated special cases requires restarting the design review from the original requirement before more code is added. (99)
47. Before handoff, verify that the patch has one source of truth per concern, tests the required behavior and intentionally unsupported cases, and does not accidentally make every constructible combination part of the supported SDK behavior. (100)

## ExecPlans

48. Call out compatibility risk early in your plan only when the change affects behavior shipped in the latest release tag or a released or explicitly supported durable external state boundary, and confirm the approach before implementing changes that could impact users. (104)
49. Use an ExecPlan when work is multi-step, spans several files, involves new features or refactors, or is likely to take more than about an hour; start with the template and rules in `PLANS.md`, keep milestones and living sections up to date as you execute, and rewrite the plan if scope shifts. (106)
50. Do not treat branch-local interface churn or unreleased post-tag changes on `main` as breaking by default; prefer direct replacement over compatibility layers in those cases, and renumber or squash unreleased persisted schemas before release when the intermediate snapshots are intentionally unsupported. (106)
51. If you intentionally skip an ExecPlan for a complex task, note why in your response. (106)

## Public API compatibility

52. Treat the parameter and dataclass field order of exported runtime APIs as a compatibility contract. (110)
53. **[regression]** For public constructors (for example `RunConfig`, `FunctionTool`, `AgentHookContext`), preserve existing positional argument meaning; do not insert new constructor parameters or dataclass fields in the middle of existing public order. (112)
54. **[regression]** When adding a new optional public field/parameter, append it to the end whenever possible and keep old fields in the same order. (113)
55. If reordering is unavoidable, add an explicit compatibility layer and regression tests that exercise the old positional call pattern. (114)
56. Prefer keyword arguments at call sites to reduce accidental breakage, but do not rely on this to justify breaking positional compatibility for public APIs. (115)
57. **[checked: r1]** Treat intended import paths and `__all__` membership as compatibility contracts; when adding or moving a public symbol, update the owning module, intended top-level or subpackage re-exports, and an import regression test. (116)
58. Keep top-level imports free of optional-dependency failures and runtime side effects; use lazy exports when needed. (116)

## Platform, docs, and security review

59. Treat translation-safe English as a documentation compatibility requirement: in new or materially rewritten translatable prose under `docs/`, state the actor, scope, ownership, ordering, modality, and lifecycle boundary explicitly whenever they affect the meaning, use exact API identifiers in inline code, and replace ambiguous pronouns, overloaded nouns, or shorthand; do not change the documented behavior merely to make a sentence easier to translate. (120)
60. For new or materially rewritten translatable prose, use a lightweight cross-language review of only the changed English sentences and their immediate context from Japanese, Korean, and Chinese translation perspectives, report only concrete risks, resolve them in the English source, and do not generate full localized pages for routine documentation changes. (121)
61. If a concrete concern cannot be resolved from the English source, use a temporary translation of only the disputed passage as a focused probe and do not write or commit generated localized files; reserve `docs/scripts/translate_docs.py --mode full --file <path>` for translation tooling changes, explicit localization work, or a requested broad audit; change a fixed translation mapping only on cross-document evidence. (122)
62. Treat runnable docs snippets as API compatibility checks; before adding OpenAI API, provider, Responses, Realtime, WebSocket, or SDK constructor examples, verify the shown arguments and call shape against the actual implementation. (123)
63. When adding or updating code in `examples/` or runnable `docs/` snippets, import Agents SDK decorators from `agents.decorators`; prefer `tool` over `function_tool`; keep non-decorator SDK imports on their existing public import paths. (124)
64. Do not let untrusted sandbox manifests opt themselves out of host filesystem or base-directory boundaries; escape hatches for local source materialization must be controlled by trusted application code at the call site, not by serialized manifest data. (125)
65. When documenting sandbox or security grants, verify the actual implementation path enforces the grant or boundary; do not claim a grant applies to `LocalDir`, `LocalFile`, archive extraction, or other materialization paths unless those paths actually consult it. (126)
66. When redacting OpenAI tool, MCP, model, or provider payloads, consider traceback display, exception chaining, `__context__`, logs, and telemetry; suppressing display with `raise ... from None` is not enough if the original exception object still carries sensitive input data. (127)
67. For OpenAI platform or SDK-specific docs changes, prefer `$openai-knowledge` for authoritative platform behavior and inspect the local code path for SDK behavior; do not rely on generic API assumptions when documenting Responses, Chat Completions, Realtime, tools, MCP, or provider adapters. (128)
68. For Realtime tracing changes, read the Realtime tracing architecture reference before proposing SDK spans; Realtime API server traces and Agents SDK client traces are separate; `group_id` can correlate them but does not create a shared trace hierarchy. (129)

## Project structure

69. Use `uv run python ...` for Python commands to ensure a consistent environment. (135)
70. Do not edit translated docs under `docs/ja`, `docs/ko`, or `docs/zh` (they are generated). (142)
71. For `.agents/references/`, start with the reference map and open only the files relevant to the affected runtime boundary. (148)

## Agents core runtime guidelines

72. For `Agent` fields, cloning, dynamic instructions, enabled tools or handoffs, output schemas, run context wrappers, usage aggregation, or public-versus-internal agent identity, read the Agent definition and run context reference. (153)
73. `src/agents/run.py` is the runtime entrypoint; keep it focused on orchestration and public flow control; put new runtime logic under `src/agents/run_internal/` and import it into `run.py`. (154)
74. When `run.py` grows, refactor helpers into `run_internal/` modules and leave only wiring and composition in `run.py`. (155)
75. For turn accounting, guardrail ordering, handoffs, interruptions, cancellation, hooks, or streaming behavior, read the Runner lifecycle reference. (156)
76. **[checked: r2]** Keep streaming and non-streaming paths behaviorally aligned. (156)
77. For new model output, tool call, approval, or run item variants, read the Run item lifecycle reference and update every applicable processing, event, replay, persistence, tracing, and serialization surface. (157)
78. For function-tool parameter schemas, `Annotated` or `Field` metadata, strict JSON schema conversion, or structured output schemas, read the Function and output schema reference. (158)
79. For function-tool naming, namespacing, lookup, approvals, tracing, or call-ID changes, read the Tool identity and routing reference and use the canonical helpers in `src/agents/_tool_identity.py` instead of adding local normalization rules. (159)
80. For function-tool planning, approval ordering, tool guardrails, concurrency, cancellation, timeouts, hooks, or failure conversion, read the Tool execution lifecycle reference. (160)
81. For local MCP connection ownership, `MCPServerManager`, request serialization, tool caching or filtering, transport retries, cancellation, or cleanup, read the Local MCP server lifecycle reference. (161)
82. For trace or span context, processors, export, flush, shutdown, sensitive data, or resumed trace state, read the Tracing lifecycle reference. (162)
83. For `RealtimeSession` lifecycle, background-task, handoff, listener, connection, or cleanup changes, read the Realtime session lifecycle reference and verify both normal and failure-path resource ownership. (163)
84. For `VoicePipeline`, streamed audio input, STT session ownership, TTS task ordering, voice lifecycle events, PCM framing, or voice tracing changes, read the Voice pipeline lifecycle reference. (164)
85. For server-managed conversation (`conversation_id`, `previous_response_id`, `auto_previous_response_id`), read the Conversation state ownership reference before changing continuation, filtering, retry, compaction, handoffs, or resume behavior. (165)
86. For client-managed session input, per-turn saves, retry rewind, backend atomicity, or compaction replacement, read the Session persistence reference. (166)
87. For model resolution, `ModelSettings`, provider adapters, Responses versus Chat Completions capabilities, request conversion, terminal events, transport reuse, or model retries, read the Model and provider boundaries reference. (167)
88. If the serialized `RunState` shape changes, read the RunState schema and resume boundary reference and follow its release-boundary, schema-version, backward-read, and regression-test rules. (168)
89. For sandbox session ownership, agent preparation, manifests, host-path materialization, snapshots, resume state, or cleanup, read the Sandbox runtime boundary reference. (169)

## Operation guide

90. Support Python 3.10+, and use `uv` for dependency management and `uv run` for Python commands, and `make` for repository tasks. (175-177)
91. Stay in the user's current checkout and on the current branch unless the user explicitly asks for or approves a Git state change. (181)
92. If the user explicitly requests a feature/fix branch, create one with a descriptive name (`feat/<short-description>`). (182)
93. If dependencies changed or you are setting up the repo, run `make sync`. (186)
94. Implement changes and add or update tests alongside code updates. (187)
95. Highlight compatibility or API risks in your plan before implementing changes that alter the latest released behavior or a released or explicitly supported durable external state boundary. (188)
96. Verify documentation changes according to the documentation verification tiers; do not run a full documentation build for an editorial-only change. (189)
97. When `$code-change-verification` applies, run it to execute the full verification stack before marking work complete; rerun the full stack after applying fixes. (190, 202)
98. Commit with concise, imperative messages; keep commits small and focused, then open a pull request. (191)
99. Before reporting eligible code changes as complete, invoke `$pr-draft-summary` as the final handoff step unless the task falls under the documented skip cases; do not omit it based on perceived change size or because the work remains local or uncommitted. (192)
100. Before submitting changes, ensure relevant checks pass and extend tests when you touch code. (196)
101. For provider-neutral agent workflow tests, prefer `ScriptedModel` from `agents.testing` over adding a new mock or fake `Model`; prefer `ScriptedRealtimeModel` from `agents.realtime.testing` for Realtime session tests, the scripted utilities from `agents.voice.testing` for Voice pipeline tests, and `scripted_sandbox_session()` from `agents.testing` for deterministic Sandbox session calls. (198)
102. Keep a specialized test double only when the test specifically requires provider-wire conversion, malformed streams, controlled suspension or concurrency, or an exact cancellation or lifecycle boundary that the scripted utilities cannot preserve; document that boundary in the test. (198)
103. Before adding or changing async, retry, timeout, subprocess, PTY, warning, or xdist-sensitive tests, read the performance and determinism section of `tests/README.md` and preserve the applicable behavioral and lifecycle coverage while optimizing execution. (200)
104. Re-run `make tests` after updating snapshots. (221)
105. Formatting and linting use `ruff`; run `make format` (applies fixes) and `make lint` (checks only). (241)
106. Type hints must pass `make typecheck`. (242)
107. Write comments as full sentences ending with a period. (243)
108. Imports are managed by Ruff and should stay sorted. (244)
109. Do not hard-wrap prose in Markdown or other non-code text files at a fixed column width; keep each paragraph on one source line unless the file format or Markdown structure requires a line break. (245)
110. When `$code-change-verification` applies, run the full sequence in order: `make format`, `make lint`, `make typecheck`, `make tests`. (249-256)
111. Use `uv run` for Python invocations. (281)

## Pull request and commit guidelines

112. Use the template at `.github/PULL_REQUEST_TEMPLATE/pull_request_template.md`; include a summary, test plan, and issue number if applicable. (288)
113. In copy-ready GitHub text, use native issue and pull-request references (`#123`, `owner/repo#123`), do not qualify same-repository references, preserve closing forms such as `Fixes #123`, never wrap these references in Markdown links, and use descriptive Markdown links only for external resources or GitHub targets that cannot be expressed as a native reference. (289)
114. Add tests for new behavior when feasible; update documentation for user-facing changes, except unreleased-behavior documentation that must follow the separate docs-only pull request policy above. (290)
115. Run `make format`, `make lint`, `make typecheck`, and `make tests` before marking work ready. (291)
116. Commit messages should be concise and written in the imperative mood; small, focused commits are preferred. (292)

## Code review rules

117. Use `$implementation-strategy` to establish the requested outcome and latest released compatibility boundary before judging implementation scope or architecture. (296)
118. Treat added complexity as an actionable finding only when specific machinery is not required by the task, a released contract, supported durable state, or a verified runtime or platform risk; identify the unnecessary machinery and recommend the smallest safe removal or direct replacement. (297)
119. Do not request speculative abstractions, general-purpose helpers, configuration knobs, dependencies, compatibility layers, feature flags, parallel code paths, or extensibility for hypothetical future consumers. (298)
120. Do not process a sequence of related review comments as independent local fixes when they expose the same missing boundary; classify them together, decide whether the disputed shapes belong to the supported contract, and prefer one narrowing redesign over accumulating branches. (299)
121. Review the complete diff from the merge base of the intended target branch, or from the latest release tag when it is the compatibility baseline, not only the latest incremental fix; passing tests do not justify branch-local machinery that no longer matches the original requirement. (300)
122. Keep findings scoped to the patch; do not block on unrelated cleanup, pre-existing bugs, or optional refactors; report them separately when useful. (301)
123. Require a broader refactor only when concrete evidence shows the focused change would otherwise be incorrect, unsafe, incompatible, or materially harder to maintain. (302)
124. Baseline: checks pass (`make format`, `make lint`, `make typecheck`, `make tests`). (306)
125. Baseline: tests cover new behavior and edge cases. (307)
126. Baseline: code is readable, maintainable, and consistent with existing style. (308)
127. Baseline: examples are updated if behavior changes. (309)
128. Baseline: history is clean with a clear PR description. (310)
