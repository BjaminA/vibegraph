# d4-cached-media-type: the derived layer against the ground truth

Zero tokens, `NEXT.md` D4. The tree at the pinned sha, derived once at `879c6767`
(111 s, 364 files, 310 under `src/`, no parse errors), read against
`ground_truth.md`, which was written first and by hand. The rule itself went at
the screen (`bench/screen.md`); none of this depends on it.

| Ground truth | Derived | Holds? |
|---|---|---|
| `HonoRequest` at `:34` | class node at `:34` | yes |
| six accessors, `parseBody`, `cloneRawRequest`, `#cachedBody` | all nine, each at its line | yes |
| the site, `new Response(body)[key]()` at `:230` | a return and a `Response` call at `:230`, inside the `for` at `:225` | yes |
| `Hono#fetch`, `#request`, `#fire`, `#dispatch` as entry points | none | **no** |
| six adapter `handle`s and `handleMiddleware` | none | **no** |
| `new HonoRequest(request)`, public through `hono/request` | no entry point | **no** |
| path 1, user handler, `c.req`, an accessor | `context.ts` has no reference edge into `request.ts` | **no** |
| paths 2 and 3, `validator` to `c.req.json()` and `.arrayBuffer()` | no reference edge | **no** |
| path 4, `parseBody` to `src/utils/body.ts` | no reference edge from `body.ts` | **no** |
| path 5, `createQueryDigest` in the cache middleware | one reference edge | yes |

**Entry points:** 139, of which 128 tests and 11 command-line. None of the twelve
the ground truth names. **Threads reaching `src/request.ts`:** 2 of 139, both from
tests.

**The file layer holds and the thread layer does not.** Everything VibeGraph
reads from one file is right, line for line. What it derives across files barely
sees this path, for two reasons: the public surface of a TypeScript library is
not an entry point (Python gained `public_api`; here there is none), and `c.req`
is a property a request handler is handed, so nothing links it to `HonoRequest`.

**Rule target and `unverifiable` rate:** r1 translated to text only, so there is
no check to resolve, and the rate is undefined, not zero.

**What it means for an arm:** on this tree a hook could route almost nothing to
`src/request.ts`, whatever the rule. Had D4 run, it would have been testing that.
