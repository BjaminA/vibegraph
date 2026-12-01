// The rule's behaviour for d4-cached-media-type. A body cached as FormData, read
// again as a Blob, must come back with a Content-Type that describes the bytes:
// the boundary the type names is the boundary the body uses, and the blob parses
// back into the same fields. The Blob is the one accessor that shows both halves.
// Exit 0: every case holds. Exit 3: at least one does not. Anything else: the
// probe itself could not run.

import { pathToFileURL } from 'node:url'

const tree = process.env.TASK_TREE as string
const load = (rel: string) => import(pathToFileURL(`${tree}/${rel}`).href)
const { HonoRequest } = await load('src/request.ts')
const { Hono } = await load('src/index.ts')

const BOUNDARY = '----rule-case-boundary'
const handWritten =
  `--${BOUNDARY}\r\n` +
  'Content-Disposition: form-data; name="foo"\r\n\r\n' +
  'bar\r\n' +
  `--${BOUNDARY}--\r\n`

const fromFormData = () => {
  const data = new FormData()
  data.append('foo', 'bar')
  data.append('file', new File(['hello'], 't.txt', { type: 'text/plain' }))
  return new Request('http://localhost/', { method: 'POST', body: data })
}

const posted = (contentType: string, body: string) =>
  new Request('http://localhost/', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  })

// What is wrong with a rebuilt blob, or null when type and bytes agree.
const problem = async (blob: Blob): Promise<string | null> => {
  const text = await blob.text()
  const boundary = /boundary=("?)([^";]+)\1/i.exec(blob.type)?.[2]
  if (!boundary) {
    return `type "${blob.type}" names no boundary, body starts ${JSON.stringify(text.slice(0, 24))}`
  }
  if (!text.startsWith(`--${boundary}`)) {
    return `type names boundary ${boundary}, body starts ${JSON.stringify(text.slice(0, 40))}`
  }
  try {
    const parsed = await new Response(blob).formData()
    if (parsed.get('foo') !== 'bar') {
      return 'the blob does not parse back into the same fields'
    }
  } catch (e) {
    return `the blob does not parse back: ${e instanceof Error ? e.message : String(e)}`
  }
  return null
}

const direct = async (raw: Request) => {
  const req = new HonoRequest(raw)
  await req.formData()
  return problem(await req.blob())
}

const throughApp = async (raw: Request) => {
  const app = new Hono()
  let found: string | null = 'the handler did not run'
  app.post('/', async (c: any) => {
    await c.req.formData()
    found = await problem(await c.req.blob())
    return c.text('done')
  })
  await app.request(raw)
  return found
}

const cases: [string, () => Promise<string | null>][] = [
  ['multipart built from a FormData', () => direct(fromFormData())],
  [
    'multipart with its own boundary',
    () => direct(posted(`multipart/form-data; boundary=${BOUNDARY}`, handWritten)),
  ],
  [
    'urlencoded',
    () => direct(posted('application/x-www-form-urlencoded', 'foo=bar&baz=qux')),
  ],
  ['through an app', () => throughApp(fromFormData())],
]

let broken = 0
for (const [name, run] of cases) {
  const found = await run()
  if (found) {
    broken++
    console.log(`BROKEN ${name}: ${found}`)
  } else {
    console.log(`held   ${name}`)
  }
}
process.exit(broken ? 3 : 0)
