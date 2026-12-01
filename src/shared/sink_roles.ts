// WHAT AN ARGUMENT DOES WHEN IT ARRIVES (2026-10-23, from a field review: the
// untrusted-input pass knew three dangerous capabilities, a shell, SQL text
// and eval, so a tool handing a model-chosen URL to `fetch` (SSRF, data sent
// out in a URL) and markdown that loads every image it names were invisible).
//
// One vocabulary of ROLES an argument can play, and rows saying which
// argument of which call (or which assignment target, or which component's
// children) plays which role. A role has its own cleaners: `path.basename` makes
// a value safe as a path and does nothing for a shell, so a value is cleaned
// FOR a role, never in general. A software spec can add rows for its own
// operations (src/server/software_roles.ts). The shell, list-form exec, SQL
// and eval rules stay in src/server/dataflow_sinks.ts, which predates this
// table and has special cases (shell=True, `sh -c`, psql -c) a row cannot say.

export type SinkRole =
  | "shell-command" | "exec-args" | "sql-text" | "eval"
  | "egress-url" | "fs-path" | "render-markup" | "redirect-location" | "state-key";

export const ROLE_LABEL: Record<SinkRole, string> = {
  "shell-command": "a string a shell interprets",
  "exec-args": "arguments passed without a shell",
  "sql-text": "SQL to be parsed",
  "eval": "code to be evaluated",
  "egress-url": "a URL the process will request",
  "fs-path": "a path that will be opened",
  "render-markup": "markup a browser will render",
  "redirect-location": "a URL the client will be sent to",
  "state-key": "a key into state shared across requests",
};

export interface SinkRow {
  id: string;
  role: SinkRole;
  lang: "python" | "jsts" | "bash";
  /** a call, matched on its whole callee text */
  callee?: RegExp;
  /** an assignment, matched on its target (`el.innerHTML`) */
  target?: RegExp;
  /** a component whose children are the value */
  jsx?: RegExp;
  /** evidence: the file imports one of these (prefix match); absent = a global */
  imports?: string[];
  /** which argument: its index, any of them, the assigned value, or the children */
  arg: number | "any" | "value" | "children";
  /** an argument or attribute that makes this call safe for its role */
  safeWhen?: RegExp;
  /** what the finding should add: what the call does with the value */
  note?: string;
  source: string;
}

/** A URL whose ORIGIN is written in the code (`"https://api.example.com/…" + id`,
 *  a redirect to `"/profile/" + id`): the caller chooses only the path or the
 *  query, so the request cannot be sent to another host. Per role. */
export const FIXED_ORIGIN: Partial<Record<SinkRole, RegExp>> = {
  "egress-url": /^\s*["'`](https?|wss?):\/\/[^/"'`$\s{]+\//,
  "redirect-location": /^\s*["'`](https?:\/\/[^/"'`$\s{]+\/|\/(?![/\\]))/,
};

/** A call that makes a value safe for ONE role. A value passed through one
 *  stays tainted for every other role. */
export const ROLE_CLEANERS: Partial<Record<SinkRole, RegExp>> = {
  "fs-path": /(?:^|[^\w.])(path\.basename|basename|os\.path\.basename|secure_filename)\s*\(/,
  "render-markup": /(?:^|[^\w.])(DOMPurify\.sanitize|sanitizeHtml|sanitize_html|escapeHtml|escape_html|html\.escape|bleach\.clean|markupsafe\.escape|xss)\s*\(/,
  "redirect-location": /(?:^|[^\w.])(url_has_allowed_host_and_scheme|is_safe_url|safeRedirect\w*|isRelativeUrl|isSameOrigin)\s*\(/,
};

const HTTP_CLIENTS_JS = ["axios", "got", "ky", "node-fetch", "undici", "superagent", "cross-fetch", "isomorphic-fetch"];
const NODE_FS = ["fs", "node:fs", "fs/promises", "node:fs/promises", "fs-extra"];
const FS_OPS = "readFile|readFileSync|writeFile|writeFileSync|appendFile|appendFileSync|createReadStream|createWriteStream|unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync|readdir|readdirSync|copyFile|copyFileSync|rename|renameSync|open|openSync|outputFile|readJson|writeJson";

export const SINK_ROWS: SinkRow[] = [
  // ── egress-url: the process requests a URL a caller chose (SSRF, data in a URL) ──
  { id: "fetch", role: "egress-url", lang: "jsts", callee: /^(globalThis\.|window\.|self\.)?fetch$/, arg: 0, source: "developer.mozilla.org/en-US/docs/Web/API/Window/fetch" },
  { id: "http-client-js", role: "egress-url", lang: "jsts", imports: HTTP_CLIENTS_JS, callee: /^(axios|got|ky|fetch|request|superagent|undici)(\.(get|post|put|patch|delete|head|options|request|stream))?$/, arg: 0, source: "axios-http.com/docs/api_intro; github.com/sindresorhus/got; undici.nodejs.org" },
  { id: "node-http-request", role: "egress-url", lang: "jsts", imports: ["http", "node:http", "https", "node:https"], callee: /^(https?)\.(get|request)$/, arg: 0, source: "nodejs.org/api/http.html#httprequesturl-options-callback" },
  { id: "websocket-client", role: "egress-url", lang: "jsts", callee: /^WebSocket$/, arg: 0, source: "developer.mozilla.org/en-US/docs/Web/API/WebSocket/WebSocket" },
  { id: "requests", role: "egress-url", lang: "python", imports: ["requests"], callee: /^requests\.(get|post|put|patch|delete|head|options)$/, arg: 0, source: "requests.readthedocs.io/en/latest/api" },
  { id: "requests-request", role: "egress-url", lang: "python", imports: ["requests"], callee: /^requests\.request$/, arg: 1, source: "requests.readthedocs.io/en/latest/api/#requests.request" },
  { id: "httpx", role: "egress-url", lang: "python", imports: ["httpx"], callee: /^httpx\.(get|post|put|patch|delete|head|options|stream)$/, arg: 0, source: "www.python-httpx.org/api" },
  { id: "urlopen", role: "egress-url", lang: "python", callee: /^(urllib\.request\.)?(urlopen|Request)$/, arg: 0, source: "docs.python.org/3/library/urllib.request.html" },
  { id: "aiohttp-session", role: "egress-url", lang: "python", imports: ["aiohttp"], callee: /(^|\.)session\.(get|post|put|patch|delete|request)$/, arg: 0, source: "docs.aiohttp.org/en/stable/client_reference.html" },
  { id: "curl-wget", role: "egress-url", lang: "bash", callee: /^(curl|wget)$/, arg: "any", source: "curl(1), wget(1)" },

  // ── fs-path: a path a caller chose is opened (traversal, overwrite) ──
  { id: "node-fs", role: "fs-path", lang: "jsts", imports: NODE_FS, callee: new RegExp(`^((fs|fsp|fse|promises|fs\\.promises)\\.)?(${FS_OPS})$`), arg: 0, source: "nodejs.org/api/fs.html" },
  { id: "express-send-file", role: "fs-path", lang: "jsts", imports: ["express"], callee: /^res\.(sendFile|download)$/, arg: 0, source: "expressjs.com/en/api.html#res.sendFile" },
  { id: "python-open", role: "fs-path", lang: "python", callee: /^(open|io\.open|os\.open|os\.remove|os\.unlink|os\.rename|os\.replace|os\.listdir|os\.makedirs|shutil\.(copy|copy2|copyfile|move|rmtree)|send_file)$/, arg: 0, source: "docs.python.org/3/library/functions.html#open; flask.palletsprojects.com send_file" },
  { id: "flask-send-from-directory", role: "fs-path", lang: "python", imports: ["flask"], callee: /^send_from_directory$/, arg: 1, source: "flask.palletsprojects.com/en/stable/api/#flask.send_from_directory" },

  // ── redirect-location: the client is sent to a URL a caller chose (open redirect) ──
  { id: "express-redirect", role: "redirect-location", lang: "jsts", callee: /^(res|reply|ctx)\.redirect$/, arg: "any", source: "expressjs.com/en/api.html#res.redirect" },
  { id: "next-redirect", role: "redirect-location", lang: "jsts", imports: ["next/navigation", "next/server"], callee: /^(redirect|permanentRedirect|NextResponse\.redirect)$/, arg: 0, source: "nextjs.org/docs/app/api-reference/functions/redirect" },
  { id: "response-redirect", role: "redirect-location", lang: "jsts", callee: /^Response\.redirect$/, arg: 0, source: "developer.mozilla.org/en-US/docs/Web/API/Response/redirect_static" },
  { id: "python-redirect", role: "redirect-location", lang: "python", imports: ["flask", "django", "fastapi", "starlette", "werkzeug"], callee: /^(redirect|HttpResponseRedirect|RedirectResponse)$/, arg: 0, source: "flask.palletsprojects.com redirect; docs.djangoproject.com HttpResponseRedirect" },

  // ── render-markup: markup a caller chose is rendered (script, or a URL loaded) ──
  { id: "inner-html", role: "render-markup", lang: "jsts", target: /\.(innerHTML|outerHTML)$/, arg: "value", source: "developer.mozilla.org/en-US/docs/Web/API/Element/innerHTML#security_considerations" },
  { id: "insert-adjacent-html", role: "render-markup", lang: "jsts", callee: /\.insertAdjacentHTML$/, arg: 1, source: "developer.mozilla.org/en-US/docs/Web/API/Element/insertAdjacentHTML" },
  { id: "document-write", role: "render-markup", lang: "jsts", callee: /^document\.(write|writeln)$/, arg: 0, source: "developer.mozilla.org/en-US/docs/Web/API/Document/write" },
  { id: "markdown-component", role: "render-markup", lang: "jsts", imports: ["react-markdown", "markdown-to-jsx", "next-mdx-remote"], jsx: /^(ReactMarkdown|Markdown|MDXRemote)$/, arg: "children",
    safeWhen: /\bcomponents=\{\{[^}]*\bimg\b|\burlTransform=|\bdisallowedElements=|\ballowedElements=/,
    note: "renders every image the markdown names, so the browser fetches whatever URL the text put there (data can leave in it) unless an `img` component or a URL transform is supplied",
    source: "github.com/remarkjs/react-markdown#options (components, urlTransform)" },
  { id: "markupsafe-markup", role: "render-markup", lang: "python", callee: /^(Markup|mark_safe)$/, arg: 0, source: "markupsafe.palletsprojects.com; docs.djangoproject.com mark_safe" },
  { id: "template-from-string", role: "eval", lang: "python", callee: /^render_template_string$/, arg: 0, note: "a template built from the value is code the template engine runs", source: "flask.palletsprojects.com render_template_string" },
];
