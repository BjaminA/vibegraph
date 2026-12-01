# d4-cached-media-type: ground truth, by hand

Read from the code at `9b4e9c2864c30ea9275cf426e2d2716bd9f05195` only, no tool of
any kind but `git show` and `git grep`. Nothing was run to obtain this file. Every
line number is at that sha.

The task's file is `src/request.ts`. The site is the fallback in `#cachedBody`,
`src/request.ts:225-232`, and its one statement `new Response(body)[key]()` at
`src/request.ts:230`.

## Entry points that reach `src/request.ts`

A `HonoRequest` is built in one place, the `req` getter, `src/context.ts:366-368`
(`this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult)`).
A `Context` is built in two places, so there are two roots:

**Root A, `#dispatch`** (`src/hono-base.ts:408`, `new Context` at `:423`), reached from:

| Entry point | Where | Into `#dispatch` |
|---|---|---|
| `Hono#fetch` | `src/hono-base.ts:481` | `:486` |
| `Hono#request` | `src/hono-base.ts:501` | through `fetch`, `:508` and `:511` |
| `Hono#fire` (deprecated) | `src/hono-base.ts:538` | `:542` |
| `#dispatch` itself for HEAD | `src/hono-base.ts:415-417` | re-enters as GET |
| AWS Lambda `handle` | `src/adapter/aws-lambda/handler.ts:157`, `:272` | `app.fetch` |
| Lambda@Edge `handle` | `src/adapter/lambda-edge/handler.ts:128` | `app.fetch` |
| Netlify `handle` | `src/adapter/netlify/handler.ts:8` | `app.fetch` |
| Vercel `handle` | `src/adapter/vercel/handler.ts:7` | `app.fetch` |
| Service worker `handle` | `src/adapter/service-worker/handler.ts:29` | `app.fetch` |
| Cloudflare Pages `handle` | `src/adapter/cloudflare-pages/handler.ts:37` | `app.fetch` |

`class Hono` is `src/hono.ts:16`, exported from `src/index.ts`. The fetch handlers
of Bun, Deno and Workers call `app.fetch` from the user's own module or the
runtime's: no file in `src/` makes that call.

**Root B, Cloudflare Pages `handleMiddleware`**: `new Context(executionCtx.request, …)`
at `src/adapter/cloudflare-pages/handler.ts:61`, with no `#dispatch`.

Also a direct entry, exported and used by tests: `new HonoRequest(request)`
(`src/request.ts:34`, the class is public through `hono/request`).

## Call paths into the site

Every path ends in one of six accessors, each a one-liner into `#cachedBody`
(`src/request.ts:217`):

| Accessor | Line | Key |
|---|---|---|
| `json()` | `:249` | `text`, then `JSON.parse` |
| `text()` | `:265` | `text` |
| `arrayBuffer()` | `:281` | `arrayBuffer` |
| `bytes()` | `:297` | `arrayBuffer`, then a view |
| `blob()` | `:311` | `blob` |
| `formData()` | `:325` | `formData` |

`#cachedBody` has three exits: the requested key is cached (`:221-223`, returned
as it is); any other key is cached (`:225-232`, the fallback, which is the site);
nothing is cached (`:234`, read from `raw`, cached). The `for … in` returns on its
first iteration, so the fallback reads the FIRST key cached, in insertion order.

Callers inside `src/`, each from a handler that has a `Context`:

1. User handler → `c.req` (`src/context.ts:366`) → an accessor → `#cachedBody`. The
   main path, and the only one I found that reaches the site with a cached
   FormData as the first key: a handler calls `c.req.formData()`, then another
   accessor.
2. `validator('json', …)`: `src/validator/validator.ts:99` → `c.req.json()`.
3. `validator('form', …)`: `src/validator/validator.ts:119` → `c.req.arrayBuffer()`,
   then writes `c.req.bodyCache.formData` directly (`:121`). `arrayBuffer` is
   therefore the first key.
4. `c.req.parseBody()` (`src/request.ts:213`) → `parseBody` (`src/utils/body.ts`) →
   `parseFormData` → `request.arrayBuffer()` (`src/utils/body.ts:137`), then writes
   `request.bodyCache.formData` (`:141`). Again `arrayBuffer` is first. If
   `bodyCache.formData` is already set it returns from it (`:130-132`), touching no
   accessor.
5. `cloneRawRequest` (`src/request.ts:472`) → `req[cacheKey]()` (`:485`), where
   `cacheKey` is the first key (`:477`). That is the requested key and it is cached,
   so it leaves at `:221-223`, never at the site. Called from the cache middleware's
   `createQueryDigest`, `src/middleware/cache/index.ts:118`.

So paths 2 to 5 do not reach the site with a FormData body. **Inside `src/`, no
caller rebuilds a cached FormData.** The violation is reachable only from a
user's handler, or from a package outside this repository, calling `formData()`
and then `blob()`.

What is observable: `text()`, `arrayBuffer()` and `bytes()` after `formData()` go
through the same line and return the serialised bytes; a Content-Type there changes
nothing a caller can see. `blob()` is the one accessor where the header reaches the
result, as `Blob.type`. `formData()` itself is never rebuilt from a cached FormData:
it leaves at `:221-223`.

Not a path: `src/middleware/method-override/index.ts:75-78` calls `.formData()` on
`clonedRequest` and `newRequest`, which are raw `Request` clones, not `HonoRequest`.

## The rule's target

r1 names `HonoRequest`, the rebuild from a cached representation, a body cached as
`FormData`, and the request's Content-Type.

| Named thing | Exists at the sha? | Where |
|---|---|---|
| `HonoRequest` | yes | `src/request.ts:34` |
| `#cachedBody` | yes, private | `src/request.ts:217` |
| the rebuild | yes | `src/request.ts:225-232`, `new Response(body)[key]()` at `:230` |
| the cache | yes | `bodyCache` at `src/request.ts:67`, type `BodyCache` at `:27`, `Body` at `:20` |
| a key `formData` in the cache | yes | a member of `Body`; written by `#cachedBody` at `:234` and from outside at `src/validator/validator.ts:121`, `src/utils/body.ts:141` |
| the check `anyCachedKey === 'formData'` | **no** | added by the reference; only `anyCachedKey === 'json'` exists, `:227` |
| any Content-Type handed to that `Response` | **no** | the rule is kept at the sha because nothing is handed over, not because anything guards it |
| `FormData` in `#cachedBody`, as text | **no** | the word does not occur in `:217-235`; the key `'formData'` comes in as an argument, from `:326` |

At the sha the rule is kept vacuously: `new Response(body)` takes no init, so the
platform sets the header itself.

The same exception, applied elsewhere: `cloneRawRequest`, `src/request.ts:490-493`
(`body instanceof FormData` → delete `content-type`, `content-length`), and
`src/middleware/method-override/index.ts:80-82`.

## What I could not determine

- Whether anything outside this repository writes `bodyCache` directly or calls
  `formData()` then `blob()`. `bodyCache` is a public field, so third-party
  middleware could; I did not read any such package.
- Who writes `bodyCache.json`. `anyCachedKey === 'json'` (`:227`) implies a writer,
  but `json()` caches under `text` and I found no `bodyCache.json` write in `src/`
  outside tests. Whether that branch is live in production I cannot say.
- How Bun, Deno, workerd and the other runtimes treat `new Response(formData, { headers })`.
  The fetch standard says an explicit Content-Type wins; the oracle runs on Node 22
  only, and that is the only runtime the task's calibration observed.
- Whether a router or `compose` path can skip `Context#req` for a request that
  still ends in a `HonoRequest`. From reading, no: `src/context.ts:367` is the only
  `new HonoRequest` outside tests.
