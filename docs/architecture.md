# Hooklet — Architecture

> **Working title.** The project name is not final, so a find-and-replace on the name is all that's needed later.
> **Companion document:** `features.md` (feature IDs F1–F16 are referenced throughout).
> **Diagrams** use Mermaid and render on GitHub.
> **Versions:** the majors below are the intended targets. Confirm them at install time and pin exact versions in `package.json`.

---

## 1. Purpose and Scope

Hooklet is a webhook inspection tool. A developer creates an endpoint, gets a unique public URL, points a service (or cURL) at it, and watches every received request appear in a dashboard in real time.

This document describes **how the system is built**: the technology choices, the structure of the server and client, the data model, the API contract, the real-time design, security boundaries, testing and deployment, plus the reasoning behind each major decision.

---

## 2. Tech Stack

### 2.1 Core (MERN + realtime)

| Layer            | Choice                                            | Why this choice                                                                                           |
| ---------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Database         | **MongoDB** (Atlas in production, Docker locally) | Flexible documents suit variable request data; TTL indexes give automatic expiry                          |
| ODM              | **Mongoose 9**                                    | Schemas, validation hooks, index declaration, convenient queries                                          |
| Server runtime   | **Node.js** (current LTS)                         | Event loop suits I/O-bound work (DB waits, many open sockets)                                             |
| Web framework    | **Express 5**                                     | Mature middleware model; Express 5 forwards rejected promises from async handlers to the error middleware |
| Realtime         | **Socket.IO 4**                                   | Rooms, automatic reconnection, handshake auth hooks, fallback transport                                   |
| Frontend         | **React 18/19** + **Vite**                        | Component model, fast dev server, simple production build                                                 |
| Routing (client) | **React Router 7**                                | Standard SPA routing, protected routes                                                                    |

### 2.2 Supporting libraries

| Concern               | Choice                                     | Notes                                                                                                                                                    |
| --------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation            | **Zod**                                    | One schema gives runtime validation and clear field-level errors                                                                                         |
| Password hashing      | **bcryptjs**                               | Pure JS, so no native build issues on hosting platforms. Trade-off: slower than native `bcrypt` and runs on the main thread, which is fine at this scale |
| Auth tokens           | **jsonwebtoken** (HS256)                   | Stateless verification, reusable for the socket handshake                                                                                                |
| Security headers      | **helmet**                                 | Sensible defaults                                                                                                                                        |
| Rate limiting         | **express-rate-limit** (memory store)      | Per-token capture limit, per-IP auth limit                                                                                                               |
| Config                | **dotenv** + Zod-validated `config/env.js` | Fail fast on missing or invalid env vars                                                                                                                 |
| Logging               | **morgan**                                 | Request logs. Never log bodies or `Authorization` headers                                                                                                |
| Styling               | **Tailwind CSS**                           | Fast to build a clean UI with little custom CSS                                                                                                          |
| HTTP client (browser) | native **fetch** wrapper                   | One small module, no extra dependency                                                                                                                    |

### 2.3 Tooling and quality

| Concern         | Choice                                                                        |
| --------------- | ----------------------------------------------------------------------------- |
| Server tests    | **Vitest** + **Supertest** + **mongodb-memory-server** + **socket.io-client** |
| Client tests    | **Vitest** + **React Testing Library** (Vite-native)                          |
| Lint and format | **ESLint** + **Prettier**                                                     |
| Local services  | **Docker Compose** (MongoDB)                                                  |
| CI              | **GitHub Actions** (install, lint, test)                                      |
| Dev server      | Node.js `--watch`; Vite dev server                                            |
| Commit style    | Conventional Commits                                                          |

### 2.4 Stack decisions worth knowing

- **Server is CommonJS, not ESM.** Vitest runs the server tests in Node and the client tests in jsdom, so both sides share one maintained test runner.
- **No Redux, no React Query.** The app has two data flows (endpoints list, one endpoint's request feed). A context for auth and two custom hooks are enough. A data-fetching library would also complicate merging live socket events with paged data.
- **No CORS by default.** In development, Vite proxies `/api`, `/hook` and `/socket.io` to the Express server. In production, Express serves the built client. Everything is same-origin, so CORS is not needed. It stays available through the `CLIENT_URL` env var if the client is ever hosted separately.

---

## 3. System Overview

### 3.1 Context diagram

```mermaid
flowchart LR
  S["Sender<br/>cURL, Postman, Stripe, GitHub"] -->|"HTTP, any method"| H
  B["Developer browser<br/>React SPA"] -->|"HTTPS JSON + JWT"| A
  B <-->|"WebSocket + JWT"| IO

  subgraph Server["Node.js + Express process"]
    H["Public door<br/>/hook/TOKEN<br/>capture pipeline"]
    A["Private door<br/>/api/* REST API"]
    IO["Socket.IO server"]
  end

  H --> DB[("MongoDB")]
  A --> DB
  H -->|"emit request:new"| IO
```

### 3.2 Two doors, two different rulebooks

|                     | Public door                                                             | Private door                      |
| ------------------- | ----------------------------------------------------------------------- | --------------------------------- |
| Routes              | `ALL /hook/:token`                                                      | `/api/*`, Socket.IO               |
| Callers             | Anything on the internet                                                | Authenticated dashboard users     |
| Protection          | Unguessable token, size limit, rate limit                               | JWT, ownership checks, validation |
| Policy on odd input | **Accept and record** (a malformed payload is the thing being debugged) | **Reject** with a clear error     |

Every structural decision below follows from keeping these two doors separate.

---

## 4. Backend Architecture

### 4.1 Layers and dependency rule

```
routes  →  controllers  →  services  →  models
   │            │              │
middleware   (HTTP only)   (business logic, no req/res)
```

- **Routes** map URLs to controllers and attach middleware (auth, validation, rate limits).
- **Controllers** are thin: take validated input from `req`, call a service, shape the response. They never touch models directly.
- **Services** hold business logic and know nothing about `req`/`res`. This is what makes them unit-testable and reusable from both REST and Socket.IO.
- **Models** define schemas and indexes.

Rule: dependencies point only downward. The ownership check (`endpointService.getOwned(userId, endpointId)`) lives in one service and is used by REST controllers **and** the socket join handler, so both paths enforce the same rule.

### 4.2 Middleware order (the order is the design)

```js
app.set('trust proxy', 1);                 // real client IP behind the host's proxy
app.use(helmet());
app.use(morgan(...));

// 1. PUBLIC door: raw body, registered BEFORE any body parser
app.all('/hook/:token',
  captureLimiter,
  express.raw({ type: '*/*', limit: config.maxBodyBytes }),
  captureController.handle);

// 2. PRIVATE door
app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/endpoints', requireAuth, endpointRoutes);   // includes nested requests routes

// 3. Production only: serve the built client; SPA fallback comes LAST
//    so it can never swallow /api or /hook paths

app.use(notFound);        // JSON 404 for unknown routes
app.use(errorHandler);    // always last
```

Why the order matters:

- A request body is a stream that can be read once. If `express.json()` ran first on `/hook/...`, malformed JSON would produce a `400` and the capture handler would never see the request.
- The SPA fallback must come after API and hook routes, or `GET /api/typo` would return `index.html`.
- Express 5 changed wildcard syntax (wildcards must be named, e.g. `/{*splat}`). Check the installed version's docs when writing the fallback.

### 4.3 Capture pipeline (F3)

```mermaid
sequenceDiagram
  participant S as Sender
  participant E as Express
  participant D as MongoDB
  participant IO as Socket.IO
  participant B as Dashboard

  S->>E: POST /hook/TOKEN
  E->>E: rate limit, read raw body within size limit
  E->>D: find endpoint by token
  alt unknown token
    E-->>S: 404, nothing stored
  else body over limit
    E-->>S: 413, nothing stored
  else accepted
    E->>D: insert CapturedRequest
    E->>D: update lastRequestAt, prune old requests (errors swallowed)
    E->>IO: emit request:new to the endpoint room (errors swallowed)
    E-->>S: 200 received:true, id
    IO-->>B: request:new (summary)
  end
```

Step by step:

1. **Rate limit** keyed by token.
2. **Read body** as a `Buffer` via `express.raw`. If no body was sent, treat it as an empty buffer (Express 4 and 5 differ on what `req.body` is when empty, so never assume `{}`).
3. **Look up endpoint** by token, selecting only `_id`. Unknown token → `404`, nothing stored.
4. **Decode body:** decode the buffer as UTF-8, then re-encode and compare to the original bytes. If they differ, the body wasn't valid text, so store as base64 and set `bodyEncoding: 'base64'`. (Plain `buf.toString()` silently replaces bad bytes, corrupting data without any error.)
5. **Build the record:** method, `req.originalUrl`, headers from `req.rawHeaders` converted to `[{name, value}]`, body, content type, size, `req.ip`, timestamp.
6. **Persist.** A DB failure here is a real failure: return `500` and let the provider retry.
7. **Side effects** (update `lastRequestAt`, prune beyond the retention cap, emit the socket event) run **before** responding but are wrapped so that none of them can fail the request. Errors are logged. This keeps behavior deterministic for tests while keeping the response dependable.
8. **Respond** `200 { received: true, id }`.

Notes:

- `body-parser`'s raw parser decompresses `gzip`/`deflate` bodies by default, so compressed bodies are stored decompressed. The original `Content-Encoding` header is still preserved in `headers`.
- Browsers calling the capture URL cross-origin would need CORS headers. This is **not** enabled (see limitations).

### 4.4 Read-side processing (F4, F6)

- **List endpoint returns summaries:** id, method, url, contentType, size, receivedAt, and a short `bodyPreview`. Full bodies are returned only by the detail endpoint, which keeps list responses small.
- **Detail endpoint computes a `bodyView`** on the server, in one tested place:

| Condition                                       | `bodyView.kind`                          |
| ----------------------------------------------- | ---------------------------------------- |
| Empty body                                      | `empty`                                  |
| `bodyEncoding` is `base64`                      | `binary`                                 |
| Content type contains `json` and parse succeeds | `json` (with `value`)                    |
| Content type contains `json` and parse fails    | `unparseable` (with `error`)             |
| `application/x-www-form-urlencoded`             | `form` (ordered list of `{name, value}`) |
| `multipart/*`                                   | `multipart` (raw only)                   |
| Anything else                                   | `text`                                   |

No content sniffing: the sender's declared content type decides.

- **Query params** are parsed from the stored `url` with `URLSearchParams` at read time, preserving duplicates and order.
- **Cursor pagination:** results sorted by `(receivedAt desc, _id desc)`. The cursor is an opaque base64 of `{receivedAt, _id}`. The next page query is `receivedAt < t OR (receivedAt = t AND _id < id)`. New arrivals never shift pages, unlike `skip`/`limit`.
- **Filters** are built into one query object: `method $in`, `receivedAt $gte/$lte`, and text search as a case-insensitive regex over `url`, `body` (utf8 only) and header values. The user's text is passed through `escapeRegExp` first.

Performance note: a regex can't use an index. It stays acceptable only because the `endpoint` index narrows the scan first and the retention cap keeps each endpoint at roughly 200 documents. Removing the cap would make search scan unboundedly.

### 4.5 Realtime service

A small module owns the Socket.IO instance:

```
realtime.init(httpServer)                 // called once from server.js
realtime.emitToEndpoint(id, event, data)  // used by capture/request services
```

Services import `emitToEndpoint`, not the `io` object. This keeps them testable (the module can be mocked) and avoids a global.

### 4.6 Error architecture

One `AppError(status, code, message, details?)` class for expected failures. The central `errorHandler` normalizes everything to:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid input", "details": [ ... ] } }
```

| Source                                                  | Mapped to                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------- |
| `ZodError`                                              | `400 VALIDATION_ERROR` with per-field details                          |
| Mongoose `CastError` (bad ObjectId)                     | `400 INVALID_ID`                                                       |
| Mongo duplicate key (`11000`)                           | `409 CONFLICT`                                                         |
| body-parser `entity.too.large`                          | `413 PAYLOAD_TOO_LARGE`                                                |
| body-parser `entity.parse.failed` (management API only) | `400 INVALID_JSON`                                                     |
| `JsonWebTokenError` / `TokenExpiredError`               | `401 UNAUTHORIZED`                                                     |
| `AppError`                                              | its own status and code                                                |
| Anything else                                           | `500 INTERNAL_ERROR`, generic message, details logged server-side only |

Operational errors (bad input, not found) are expected and get clean messages. Programmer errors (bugs) are logged in full and never leak details to the client.

### 4.7 Process lifecycle

- `app.js` builds and exports the Express app **without listening**. `server.js` creates the HTTP server, attaches Socket.IO, connects to MongoDB, and listens. Supertest imports `app` directly, so tests don't open ports.
- On `SIGTERM`: stop accepting connections, close Socket.IO, close Mongoose, exit. Hosting platforms send this during deploys.

---

## 5. Data Architecture

### 5.1 Entity relationships

```mermaid
erDiagram
  USER ||--o{ ENDPOINT : owns
  ENDPOINT ||--o{ CAPTURED_REQUEST : receives

  USER {
    ObjectId _id PK
    string email UK
    string passwordHash
    date createdAt
    date updatedAt
  }
  ENDPOINT {
    ObjectId _id PK
    ObjectId owner FK
    string name
    string token UK
    date lastRequestAt
    date createdAt
    date updatedAt
  }
  CAPTURED_REQUEST {
    ObjectId _id PK
    ObjectId endpoint FK
    string method
    string url
    array headers
    string body
    string bodyEncoding
    string contentType
    int size
    string ip
    date receivedAt
  }
```

### 5.2 Field rules

**User**

| Field          | Rules                                                  |
| -------------- | ------------------------------------------------------ |
| `email`        | string, trimmed, lowercased, unique index              |
| `passwordHash` | string, `select: false` so it never loads accidentally |

**Endpoint**

| Field           | Rules                                                                     |
| --------------- | ------------------------------------------------------------------------- |
| `owner`         | ref `User`, required                                                      |
| `name`          | string, 1–60 chars                                                        |
| `token`         | string, unique index, 16 random bytes as base64url (`crypto.randomBytes`) |
| `lastRequestAt` | date, nullable                                                            |

**CapturedRequest**

| Field          | Rules                                                                 |
| -------------- | --------------------------------------------------------------------- |
| `endpoint`     | ref `Endpoint`, required                                              |
| `method`       | string                                                                |
| `url`          | string: path plus raw query string, as received                       |
| `headers`      | `[{ name, value }]` with `_id: false`, order and duplicates preserved |
| `body`         | string, default `''`                                                  |
| `bodyEncoding` | enum `utf8` \| `base64`                                               |
| `contentType`  | string (may be empty)                                                 |
| `size`         | number, byte length of the raw body                                   |
| `ip`           | string                                                                |
| `receivedAt`   | date, default now                                                     |

### 5.3 Indexes

| Index                                                    | Purpose                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| `Endpoint.token` unique                                  | Capture lookup; guarantees no duplicate tokens even under races |
| `Endpoint {owner: 1, createdAt: -1}`                     | List a user's endpoints                                         |
| `CapturedRequest {endpoint: 1, receivedAt: -1, _id: -1}` | Per-endpoint newest-first listing and cursor pagination         |
| `CapturedRequest.receivedAt` TTL (`RETENTION_DAYS`)      | Automatic cleanup                                               |

Gotchas: the TTL monitor runs roughly every 60 seconds, so expiry is approximate. A TTL index's expiry value is fixed when the index is created, so changing `RETENTION_DAYS` later requires updating the index (e.g. `collMod`), not just the env var.

### 5.4 Modelling decisions

| Decision                                                     | Reason                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requests in their own collection, not an array on `Endpoint` | Unbounded growth, 16 MB document limit, and you couldn't index, paginate, filter or expire individual requests                                                                                                                   |
| Store the **raw body string**, parse on read                 | Capture can't fail from a parse error; sender's exact bytes are preserved; avoids MongoDB field-name problems for payloads with keys like `$set` or `a.b`. Behavior depends on driver and server version, so confirm with a test |
| Headers as an array of pairs                                 | Preserves order and duplicate headers; unusual header names never become field names                                                                                                                                             |
| Counts computed on read, not stored                          | TTL expiry and pruning delete documents without running app code, so a stored counter would drift                                                                                                                                |
| `lastRequestAt` stored on `Endpoint`                         | Cheap to maintain and acceptable if slightly stale                                                                                                                                                                               |

### 5.5 Retention and caps

- **Per endpoint:** keep the latest `MAX_REQUESTS_PER_ENDPOINT` (default 200). After each insert, find the Nth newest and delete older ones. This is best-effort: concurrent bursts can briefly exceed the cap.
- **Per user:** maximum `MAX_ENDPOINTS_PER_USER` (default 10), checked before create. Two simultaneous creates could overshoot by one, which is acceptable here.
- **Time-based:** TTL index as above.

---

## 6. API Design

Base URL: same origin as the client. All JSON. Errors use the shape in section 4.6.

### 6.1 Public capture

| Method | Path           | Auth | Success                      | Errors                                                                          |
| ------ | -------------- | ---- | ---------------------------- | ------------------------------------------------------------------------------- |
| ANY    | `/hook/:token` | none | `200 { received: true, id }` | `404` unknown token, `413` too large, `429` rate limited, `500` storage failure |

### 6.2 Management API

| Method | Path                                     | Auth | Body / query                                   | Success                        |
| ------ | ---------------------------------------- | ---- | ---------------------------------------------- | ------------------------------ |
| POST   | `/api/auth/register`                     | none | `{ email, password }`                          | `201 { token, user }`          |
| POST   | `/api/auth/login`                        | none | `{ email, password }`                          | `200 { token, user }`          |
| GET    | `/api/auth/me`                           | JWT  | none                                           | `200 { user }`                 |
| GET    | `/api/health`                            | none | none                                           | `200 { status, db }`           |
| POST   | `/api/endpoints`                         | JWT  | `{ name }`                                     | `201 { endpoint }`             |
| GET    | `/api/endpoints`                         | JWT  | none                                           | `200 { endpoints }`            |
| GET    | `/api/endpoints/:id`                     | JWT  | none                                           | `200 { endpoint }`             |
| PATCH  | `/api/endpoints/:id`                     | JWT  | `{ name }`                                     | `200 { endpoint }`             |
| DELETE | `/api/endpoints/:id`                     | JWT  | none                                           | `204`                          |
| GET    | `/api/endpoints/:id/requests`            | JWT  | `limit`, `cursor`, `method`, `from`, `to`, `q` | `200 { requests, nextCursor }` |
| GET    | `/api/endpoints/:id/requests/:requestId` | JWT  | none                                           | `200 { request }`              |
| DELETE | `/api/endpoints/:id/requests`            | JWT  | none                                           | `204` (clear history)          |
| DELETE | `/api/endpoints/:id/requests/:requestId` | JWT  | none                                           | `204`                          |

Common errors: `400` validation or bad ID, `401` missing or invalid token, `404` not found **or not yours**, `409` duplicate email, `429` rate limited.

### 6.3 Representative shapes

**Endpoint** (`url` is built from `PUBLIC_BASE_URL`, or from the request host if unset):

```json
{
  "id": "665f...",
  "name": "Stripe test",
  "token": "b3Q1kP0mTq9Xv2LdYw8FzA",
  "url": "https://example.com/hook/b3Q1kP0mTq9Xv2LdYw8FzA",
  "requestCount": 12,
  "lastRequestAt": "2026-01-10T09:30:00.000Z",
  "createdAt": "2026-01-09T18:00:00.000Z"
}
```

**Request summary** (list item, and the payload of `request:new`):

```json
{
  "id": "665f...",
  "method": "POST",
  "url": "/hook/b3Q1...?source=test",
  "contentType": "application/json",
  "size": 31,
  "receivedAt": "2026-01-10T09:30:00.000Z",
  "bodyPreview": "{\"id\":\"evt_123\",\"amount\":4999}"
}
```

**Request detail** adds `headers`, `query` (`[{name, value}]`), `ip`, `body` (raw string), `bodyEncoding`, and `bodyView` (section 4.4).

### 6.4 Validation approach

Zod schemas live in `schemas/`, applied by a `validate({ body, params, query })` middleware. Parsed values replace the raw ones on `req`, so controllers only see typed, trimmed, bounded input. Types are checked explicitly so an operator object like `{"$gt": ""}` can never reach a query (NoSQL injection).

### 6.5 Authentication details

- JWT payload: `sub` (user id), `iat`, `exp`. HS256. Secret of at least 32 random bytes. Default expiry 1 day. No refresh tokens.
- JWT is **signed, not encrypted**; nothing sensitive goes in the payload.
- Login returns the same `401` message for an unknown email and a wrong password.
- The client sends `Authorization: Bearer <jwt>`; the socket handshake sends it as `auth.token`.

---

## 7. Realtime Architecture

### 7.1 Connection and authorization

1. Client connects with `auth: { token }`.
2. A Socket.IO middleware verifies the JWT during the handshake. On failure the connection is refused. On success, `socket.user` is set.
3. The client emits `endpoint:join` with an endpoint id and an acknowledgement callback.
4. The server runs `endpointService.getOwned(socket.user.id, id)`. If it fails, the ack returns `{ ok: false }` and the socket does not join. If it passes, the socket joins room `endpoint:<id>`.

Hardening: set a small `maxHttpBufferSize` (clients send tiny messages), and ignore any event payload that isn't a valid ObjectId string.

### 7.2 Events

| Direction       | Event              | Payload                     | Trigger                                                   |
| --------------- | ------------------ | --------------------------- | --------------------------------------------------------- |
| client → server | `endpoint:join`    | `endpointId`, ack           | Viewing an endpoint                                       |
| client → server | `endpoint:leave`   | `endpointId`                | Leaving the view                                          |
| server → client | `request:new`      | request summary             | Capture saved                                             |
| server → client | `request:deleted`  | `{ endpointId, requestId }` | Single delete                                             |
| server → client | `request:cleared`  | `{ endpointId }`            | History cleared                                           |
| server → client | `endpoint:deleted` | `{ endpointId }`            | Endpoint removed (then sockets are removed from the room) |

### 7.3 Client-side behavior (the parts that bite)

- **Rooms don't survive reconnects.** A reconnected socket is a new connection with no rooms. The client must emit `endpoint:join` inside the socket's `connect` handler (which fires on every reconnect), not only on page mount.
- **No replay.** Events sent while offline are lost. After reconnect the client refetches the latest page and merges, **deduplicating by `id`**, since a request may arrive both ways.
- **Auth is checked at handshake only.** A long-lived socket outlives JWT expiry (listed in limitations).
- **Active filters:** while a filter is active, live items are not injected into the list. Instead a "N new requests, refresh" banner appears. This avoids duplicating the server's filter logic in the browser.
- A **connection badge** shows connected / reconnecting.

---

## 8. Frontend Architecture

### 8.1 Pages and routes

| Route                 | Page                                  | Access    |
| --------------------- | ------------------------------------- | --------- |
| `/login`, `/register` | Auth forms                            | public    |
| `/`                   | Dashboard: endpoint list, create form | protected |
| `/endpoints/:id`      | Request feed, detail panel, filters   | protected |

A `ProtectedRoute` redirects to `/login` when there is no valid session.

### 8.2 Structure

```
client/src/
  main.jsx, App.jsx           routing and providers
  pages/                      LoginPage, RegisterPage, DashboardPage, EndpointPage
  components/                 EndpointCard, CreateEndpointForm, RequestList, RequestRow,
                              RequestDetail, HeadersTable, QueryTable, BodyViewer,
                              FilterBar, ConnectionBadge, ConfirmDialog, EmptyState, Toast
  context/AuthContext.jsx     token, user, login(), logout()
  hooks/                      useEndpoints, useEndpointRequests, useSocket
  api/                        client.js (fetch wrapper), auth.js, endpoints.js
  lib/                        formatters (time, size), copy helpers
```

### 8.3 State and data flow

- **Auth:** React Context holds the token and user. The token is persisted in `localStorage` (trade-off in section 10).
- **API client:** one `fetch` wrapper adds the `Authorization` header, parses the standard error shape, and triggers logout on any `401`.
- **`useEndpointRequests(endpointId, filters)`** owns the whole feed: initial fetch, "Load more" cursor, socket subscription, merge and dedupe, and the "N new" banner when filters are active. Components just render its return value.
- **`BodyViewer`** renders `bodyView` by kind. JSON is displayed with `JSON.stringify(value, null, 2)` inside a `<pre>`, form data as a table, and everything else as raw text. A Parsed / Raw toggle is always available. All payload content is rendered as React text. `dangerouslySetInnerHTML` is never used.

---

## 9. Feature-to-Component Map

| Feature              | Server                                                                                   | Client                                                               |
| -------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| F1 Auth              | `auth.routes/controller/service`, `User`, `requireAuth`, `authLimiter`                   | `AuthContext`, Login/Register pages, `ProtectedRoute`                |
| F2 Endpoints         | `endpoints.routes/controller/service`, `Endpoint`, `token.service`                       | `useEndpoints`, `EndpointCard`, `CreateEndpointForm`                 |
| F3 Capture           | `capture.routes/controller/service`, `body.service`, `captureLimiter`, `CapturedRequest` | (none; this is the public door)                                      |
| F4 Inspector         | `request.service` (list, detail, `bodyView`), cursor utils                               | `RequestList`, `RequestDetail`, `BodyViewer`, `HeadersTable`         |
| F5 Live updates      | `realtime.js`, `sockets/` (handshake, join)                                              | `useSocket`, `ConnectionBadge`, merge logic in `useEndpointRequests` |
| F6 Filters           | `request.service` query builder, `escapeRegExp`                                          | `FilterBar`                                                          |
| F7 Clear/Delete      | `request.service`, emit `request:cleared/deleted`                                        | `ConfirmDialog`                                                      |
| F8 Validation/errors | `schemas/`, `validate`, `errorHandler`, `notFound`                                       | API client error handling, `Toast`                                   |

---

## 10. Security Architecture

### 10.1 Trust boundaries

```mermaid
flowchart LR
  I["Internet<br/>untrusted"] -->|"token only"| P["Public door<br/>accepts anything<br/>stores it, never executes it"]
  U["Logged-in user<br/>partially trusted"] -->|"JWT"| V["Private door<br/>validate every input<br/>scope every query by owner"]
  P --> DB[("MongoDB")]
  V --> DB
```

### 10.2 Controls

| Threat                            | Defense                                                                                                                | Where                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Broken authorization (IDOR)       | Owner filter on every query; `404` not `403`; same check for socket room joins                                         | `endpoint.service.getOwned`         |
| Stored XSS via payloads           | React text rendering; no raw HTML injection                                                                            | `BodyViewer`                        |
| NoSQL injection                   | Zod type checks; escaped regex; Mongoose                                                                               | `schemas/`, `escapeRegExp`          |
| Credential stuffing / brute force | Per-IP limit on auth routes; bcrypt cost                                                                               | `authLimiter`, `auth.service`       |
| Flooding / storage abuse          | 1 MB body cap, per-token rate limit, per-endpoint retention cap, per-user endpoint cap, TTL                            | `captureLimiter`, `capture.service` |
| Token guessing                    | 128-bit random tokens                                                                                                  | `token.service`                     |
| Secret leakage                    | Env vars only, `.env.example`, startup validation; password hash `select: false`; logs exclude bodies and auth headers | `config/env.js`                     |
| Clickjacking / sniffing headers   | `helmet`                                                                                                               | `app.js`                            |

---

## 11. Configuration

| Variable                     | Default              | Purpose                                              |
| ---------------------------- | -------------------- | ---------------------------------------------------- |
| `NODE_ENV`                   | `development`        | Behavior switches (stack traces, static serving)     |
| `PORT`                       | `5000`               | HTTP port                                            |
| `MONGO_URI`                  | required             | MongoDB connection string                            |
| `JWT_SECRET`                 | required, ≥32 chars  | JWT signing key                                      |
| `JWT_EXPIRES_IN`             | `1d`                 | Token lifetime                                       |
| `PUBLIC_BASE_URL`            | derived from request | Base for generated webhook URLs                      |
| `CLIENT_URL`                 | unset                | Enables CORS only if the client is hosted separately |
| `MAX_BODY_BYTES`             | `1048576`            | Capture body limit                                   |
| `MAX_ENDPOINTS_PER_USER`     | `10`                 | Endpoint cap                                         |
| `MAX_REQUESTS_PER_ENDPOINT`  | `200`                | Retention cap                                        |
| `RETENTION_DAYS`             | `7`                  | TTL window                                           |
| `CAPTURE_RATE_LIMIT_PER_MIN` | `120`                | Per-token limit                                      |

`config/env.js` validates these with Zod at startup and exits with a readable error if anything is missing or invalid.

---

## 12. Testing Architecture

| Layer           | Tools                                      | Scope                                                                                                                                  |
| --------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Unit            | Vitest                                     | `decodeBody`, `bodyView` builder, filter-query builder, `escapeRegExp`, cursor encode/decode, token generation                         |
| API integration | Vitest + Supertest + mongodb-memory-server | Every route: success, validation failure, auth failure, ownership failure. Assertions check the response **and** query the DB directly |
| Socket          | Vitest + socket.io-client                  | Handshake rejection, room ownership, event on capture, cleared/deleted events, reconnect behavior                                      |
| Client          | Vitest + React Testing Library             | Request list, body viewer (including an XSS-string test), filter bar                                                                   |
| Manual E2E      | cURL / Postman                             | Pre-submission checklist; one real third-party payload through the deployed instance                                                   |

Conventions:

- Each test file gets a clean database (drop collections in `beforeEach`).
- `mongodb-memory-server` downloads a `mongod` binary on first run, so cache it in CI.
- Tests that matter most are the adversarial ones: malformed JSON capture, `$set` / dotted keys, 1.5 MB body (assert **zero** documents created), cross-user access on every route, unauthenticated socket, search text like `a.b(`, bodyless `GET`.

---

## 13. Deployment Architecture

```
 Browser ──HTTPS──►  Single Node service (Render / Railway / Fly)  ──►  MongoDB Atlas
                       ├─ /api/*      REST
                       ├─ /hook/*     capture
                       ├─ /socket.io  WebSocket
                       └─ /*          built React app (static, SPA fallback)
```

- **One service, one origin:** Express serves the built client in production. No CORS, one set of env vars, and sockets share the origin.
- **Needs a long-lived process** for Socket.IO. Serverless function platforms are a poor fit.
- **Free tiers often sleep** when idle. The first request can take 30 seconds or more, so warm the instance before demos and note it in the README.
- **Real providers can only reach a public URL.** Local development uses cURL (or a tunnel).
- **Local development:** `docker compose up` for MongoDB, then run the server and the Vite dev server, with Vite proxying `/api`, `/hook` and `/socket.io` (with WebSocket support enabled) to Express.
- **CI:** on push, run install, lint, and tests.

---

## 14. Repository Layout

```
.
├── README.md
├── features.md
├── architecture.md
├── docker-compose.yml
├── .github/workflows/ci.yml
├── server/
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/        env.js, db.js
│   │   ├── models/        User.js, Endpoint.js, CapturedRequest.js
│   │   ├── routes/        index.js, auth, endpoints, requests, capture, health
│   │   ├── controllers/   auth, endpoints, requests, capture
│   │   ├── services/      auth, endpoint, request, capture, body, token, realtime
│   │   ├── schemas/       auth, endpoint, request (Zod)
│   │   ├── middleware/    requireAuth, validate, rateLimiters, errorHandler, notFound
│   │   ├── sockets/       handshake auth, join/leave handlers
│   │   └── utils/         AppError, escapeRegExp, cursor
│   ├── scripts/           seed.js
│   └── tests/             unit/, integration/, socket/, helpers/
└── client/
    ├── package.json
    ├── vite.config.js     dev proxy for /api, /hook, /socket.io
    └── src/               (see section 8.2)
```

---

## 15. Key Architecture Decisions

| #   | Decision                                              | Why                                                                                    | Trade-off accepted                                       |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | One catch-all route `/hook/:token` with DB lookup     | Express can't cleanly unregister routes at runtime; routes would vanish on restart     | One extra DB read per capture                            |
| 2   | Raw body stored, parsed on read                       | Capture never fails on bad input; exact bytes preserved; avoids Mongo key restrictions | Parse cost on every detail read; search runs on raw text |
| 3   | Requests in a separate collection                     | Unbounded growth; need to index, filter, paginate, expire                              | Counts need a query rather than a field                  |
| 4   | Cursor pagination                                     | Stable under live inserts; no growing `skip` cost                                      | No "jump to page N"                                      |
| 5   | Same-origin deployment (proxy in dev, static in prod) | No CORS surface; simpler config and sockets                                            | Client and server deploy together                        |
| 6   | Handshake JWT + per-room ownership check              | Authentication once, authorization per resource                                        | Socket outlives JWT expiry                               |
| 7   | Side effects can't fail a capture                     | Provider gets a clean `200` once data is safely stored                                 | Occasional missed live event or stale `lastRequestAt`    |
| 8   | JWT in `localStorage`                                 | Simplest approach that works with the socket handshake                                 | XSS exposure (mitigated by React escaping, no raw HTML)  |
| 9   | Server in CommonJS with Vitest                        | One maintained test runner covers server and client                                    | Vitest is primarily associated with Vite projects        |
| 10  | Context + custom hooks, no Redux/React Query          | Only two data flows; custom merging of live and paged data                             | Hand-written fetch/cursor logic                          |

---

## 16. Known Limitations and Scaling Notes

**Limitations (carry into the README):**

- Capture URLs are secret-by-obscurity: anyone with the URL can post to it.
- Captured headers, including `Authorization`, are stored in plaintext.
- JWT in `localStorage`; no refresh tokens; sockets are authorized only at handshake.
- Multipart and binary bodies are stored raw and not previewed.
- The Parsed JSON view re-serializes values, so very large integers can lose precision. The Raw view is authoritative.
- Text search is a substring scan over a small per-endpoint window, not a full-text index.
- Retention pruning and endpoint caps are best-effort under concurrency.
- Browser-originated cross-origin posts to the capture URL are not supported (no CORS on the public door).
- Rate-limit counters and Socket.IO rooms are in memory.
- No email verification or password reset.

**What would change at larger scale:**

- Multiple server instances need the **Socket.IO Redis adapter** and a **Redis-backed rate-limit store**.
- High capture volume would call for a queue between capture and persistence.
- Large bodies would move to object storage with a pointer in the document.
- Full-text search would use a proper text index or a search service.
