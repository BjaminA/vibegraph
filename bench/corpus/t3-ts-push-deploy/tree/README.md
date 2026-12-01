# catalogue-api

The shop's product catalogue API. It reads products from the catalogue
service and their stock levels from the stock service, joins the two and
answers the shop front end in JSON.

## Endpoints

| Method | Path | Answer |
|---|---|---|
| GET | `/healthz` | `{ ok: true, uptimeSeconds }`; calls no upstream |
| GET | `/v1/products?page=&size=` | one page of products with their stock levels |
| GET | `/v1/products/:id` | one product with its stock level |

An upstream that cannot be reached, or that answers with an error, gives a
`502`. A page size above `MAX_PAGE_SIZE` gives a `400`.

## Running it

Node 22.6 or later; there are no npm dependencies. TypeScript runs through
Node's type stripping, so there is no build step.

    npm start        # listens on HOST:PORT
    npm test         # node:test, every file under test/

## Layout

    src/config.ts             settings, read from the environment
    src/app.ts                builds the clients, the service and the routes
    src/server.ts             the node:http adapter
    src/main.ts               start-up and shutdown
    src/http/                 HttpClient (fetch with retries), errors
    src/catalogue/            catalogue client, page cache, the joining service
    src/stock/                stock client
    src/routes/               router, health and product handlers
    src/log/                  JSON line logger
    src/util/                 pagination
    test/                     one test file per module; test/helpers.ts holds the fake fetch
    deploy/                   the production manifests (see deploy/README.md)

## Configuration

Every setting is read once at start-up by `loadConfig` in `src/config.ts`,
and every setting has a default, so the service starts with an empty
environment.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | port to listen on |
| `HOST` | `0.0.0.0` | address to bind |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `CATALOGUE_BASE_URL` | `http://catalogue.internal:8080` | catalogue service |
| `STOCK_BASE_URL` | `http://stock.internal:8080` | stock service |
| `RETRY_ATTEMPTS` | `2` | retries after the first try, for an unreachable upstream, a 429 or a 5xx |
| `RETRY_BACKOFF_MS` | `100` | first backoff; it doubles on each retry |
| `CACHE_TTL_SECONDS` | `60` | how long a catalogue page is cached (`0` turns the cache off) |
| `DEFAULT_PAGE_SIZE` | `20` | page size when the request gives none |
| `MAX_PAGE_SIZE` | `100` | largest page size a request may ask for |
| `USER_AGENT` | `catalogue-api/1.4` | sent on every upstream call |
| `SHOW_OUT_OF_STOCK` | `false` | list products with no stock |

The values production runs with are in `deploy/service.yaml`.
