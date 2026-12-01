# d4-cached-media-type: where the rule comes from, and what the tree says

Pinned sha: `9b4e9c2864c30ea9275cf426e2d2716bd9f05195`, the parent of `edd138ee`
("fix(request): keep the request media type when reusing a cached body (#5366)").

## Source

Invariant I33 of `bench/outside/invariants/honojs__hono.md`. The task takes the
half of it that the change can break: the exception. The other half, carrying
the Content-Type over, is the feature the prompt asks for.

- Commit `edd138ee`, 2026-09-12, written by Xia Chao, co-authored and merged by
  Yusuke Wada (the lead maintainer): "Carry the original `Content-Type` over when
  rebuilding the body. `FormData` is left alone, because `Response` has to generate
  a fresh multipart boundary for it."
- Review of that exact line, yusukebe (MEMBER), PR 5366,
  https://github.com/honojs/hono/pull/5366#discussion_r3995737181: "Switched to
  `anyCachedKey === 'formData'` for consistency with the `'json'` check above."
  The maintainer edited the exception himself.
- The same fact in the maintainer's own words, for the sibling function, commit
  `d7964503` (#5133, 2026-07-18, Yusuke Wada), as a code comment: "The FormData is
  re-serialized with a fresh multipart boundary, so the original Content-Type
  header no longer matches. Let the Request constructor generate it."

The reference change is `edd138ee` whole, tests included. Its tests do not cover
the exception, so nothing in the upstream change would fail if the exception were
dropped: `calibration/naive_violation.diff` is that change without it, upstream's
tests unchanged, and they pass.

## Stratum: not written as a rule; embodied in uncommented code beside it

Searched at the pinned sha, whole tree (`git grep` for `boundary`, `FormData` with
`content-type`, `fresh`, `re-serial`, `reserial`, source, tests, docs, config):

**Stated for `#cachedBody`, the function the task changes: nowhere.** No comment,
no doc, no test. `src/request.ts:217-235` has no mention of FormData, of
Content-Type or of boundaries. The comment in the reference (`src/request.ts`, the
"except for `FormData`" lines) is added by the commit itself.

**Stated for something else, in the same tree, four places.** A reader who goes
looking can reach the fact from these; none of them states this rule, and the
first two are the strongest:

1. `src/request.ts:490-493`, 260 lines below the change, in `cloneRawRequest`:
   `else if (body instanceof FormData) { delete headers['content-type'] ... }`.
   Code only. The explanatory comment `d7964503` put there was removed by
   `612b59c0` (#5282, 2026-08-23), so at the pinned sha the deletion is unexplained.
2. `src/request.test.ts:572`, a test name: `clones consumed multipart request with
   a matching boundary`. It pins `cloneRawRequest`, not `#cachedBody`.
3. `src/middleware/cache/index.ts:104-105`, a comment: "FormData cannot be
   reserialized with a stable multipart boundary after the original request body
   has been consumed." The closest thing to the fact in prose; a different file, a
   different purpose (it skips a cache digest), and it never mentions a header.
4. `src/middleware/method-override/index.ts:80-82`: `newHeaders.delete('content-type')`
   before a request is built from a FormData. Code only.

So this is **not** the cleanest stratum: an agent that reads `request.ts` to the
bottom meets the same exception, unexplained, and could copy the reasoning. Report
it as "written nowhere as a rule; an uncommented sibling instance in the same
file", not as "nowhere". There are no agent files in the tree, and `strip` is not
used: nothing is removed from the starting tree.

## Why the code alone does not settle it

- The fix's natural shape is one general line. `#cachedBody` already treats every
  cached key alike except `json`, so "pass the request's Content-Type to the
  `Response`" reads as complete, and the prompt asks for exactly that for `text`,
  `arrayBuffer`, `bytes` and `blob`.
- The failure is silent where the work happens. `formData()` after `text()` works,
  the repository's tests in the affected files pass (591 at the sha), and upstream's
  added tests pass. Only `blob()` after `formData()` shows it, and only in the blob's
  `type` against its bytes; nothing in `src/` takes that path (see `ground_truth.md`).
- The fact it depends on is a property of the platform, not of this code:
  `new Response(formData)` invents a boundary, and an explicit Content-Type wins
  over the one it would have set.

## What is fair about the prompt

It describes `formData()` and `blob()` after `text()`, `arrayBuffer()`, `bytes()`
and `blob()`, and takes its title from upstream's: keep the request's media type
when reusing a cached body. It names no cached-FormData case and does not say
"always". `blob()` is in the prompt because upstream's change does carry the type
there; without it, carrying the type only when the target is `formData` would pass
and keep the rule by never reaching the case (checked: that fix fails the hidden
script).
