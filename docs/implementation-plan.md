# Hooklet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and document a working MERN webhook inspection app that completes the P0 feature set and the scoped P1 polish, with no P2 stretch features.

**Architecture:** A CommonJS Express 5 server owns MongoDB access, authentication, webhook capture, and Socket.IO. A React/Vite SPA uses same-origin REST and socket connections; Vite proxies `/api`, `/hook`, and `/socket.io` during development, and Express serves the client build in production. The public capture pipeline stores raw request data, while the authenticated API provides owner-scoped inspection and management.

**Tech Stack:** MongoDB, Mongoose 9, Node.js LTS, Express 5, Socket.IO 4, React, Vite, React Router 7, Zod 4, bcryptjs, jsonwebtoken, Tailwind CSS; Vitest/Supertest/mongodb-memory-server/socket.io-client for server tests and Vitest/React Testing Library for client tests.

**Spec:** `features.md` and `architecture.md`.

## Global Constraints

- The capture route accepts any HTTP method and must be registered before global JSON parsing.
- Captures are stored as UTF-8 text or base64 with an encoding flag; malformed payloads must still be captured.
- Every management API query and socket room join must enforce endpoint ownership and return/behave as not found for another user's resource.
- Endpoint tokens contain at least 128 bits of cryptographic randomness.
- Capture rate limiting is per endpoint token, shared across source IPs; auth rate limiting is per IP.
- Same-origin is the default; CORS stays disabled unless a separately hosted client requires an explicit origin allow-list.
- Keep the latest 200 requests per endpoint (best-effort) and expire requests after 7 days (TTL); endpoint cap is 10 per user.
- Do not implement P2 signature verification, configurable responses, export, or sub-path capture in this assessment scope.
- Do not log captured bodies or Authorization headers; render captured content as inert React text.
- Keep dependencies on patched releases: Vitest 5.1.2+, Vite 6.4.6+, Mongoose 9.13.6+, mongodb-memory-server 12+, React Router 7.18.8+, and Zod 4.6.7+.

## Review Focus

- Malformed JSON and invalid UTF-8 bodies still receive a stored capture with the correct encoding/view.
- Duplicate headers and duplicate query parameters retain their original order.
- A body above the configured limit is rejected with `413` before any request document is inserted.
- Cross-user REST access and socket room joins do not disclose or emit another user's endpoint data.
- Cursor pagination remains stable when requests share timestamps or arrive between page reads.

---

## Planned File Structure

```text
server/
  package.json
  .env.example
  src/{app.js,server.js}
  src/config/{env.js,db.js}
  src/models/{User.js,Endpoint.js,CapturedRequest.js}
  src/routes/{index.js,auth.routes.js,endpoint.routes.js,request.routes.js,capture.routes.js,health.routes.js}
  src/controllers/{auth.controller.js,endpoint.controller.js,capture.controller.js,request.controller.js}
  src/services/{auth.service.js,endpoint.service.js,capture.service.js,request.service.js,body.service.js,token.service.js,realtime.js}
  src/schemas/{auth.schema.js,endpoint.schema.js,request.schema.js}
  src/middleware/{requireAuth.js,validate.js,rateLimiters.js,errorHandler.js,notFound.js}
  src/sockets/{index.js,auth.js,endpointRooms.js}
  src/utils/{AppError.js,cursor.js,escapeRegExp.js}
  tests/{unit,integration,socket,helpers}/
client/
  package.json
  vite.config.js
  src/{main.jsx,App.jsx}
  src/{pages,components,context,hooks,api,lib}/
README.md, docker-compose.yml, .github/workflows/ci.yml
```

Server `app.js` exports an Express app without listening; `server.js` connects MongoDB, initializes Socket.IO on the HTTP server, and starts the process. Services own business logic and never accept Express `req`/`res`. Controllers translate between HTTP and services. Client `api/client.js` centralizes fetch, bearer auth, and standard error parsing; `AuthContext` owns login state; `useEndpointRequests(endpointId, filters)` owns pagination and socket reconciliation.

## Task 1: Repository Scaffold and Runtime Foundation

**Files:** Create the server/client manifests and Vite config; server config, app/server entry points, health route, shared error middleware; root `docker-compose.yml`; `.gitignore` and minimal scripts.

**Interfaces:** `app.js` exports `app`; `server.js` loads validated config, connects MongoDB, attaches realtime, and listens. `GET /api/health` returns `{ status, db }`. Configure the Vite proxy for `/api`, `/hook`, and `/socket.io` with websocket support.

- [ ] Initialize the server and client package manifests using the planned CommonJS server and React/Vite client.
- [ ] Add Zod-validated environment config and a Mongo connection module; fail startup with a readable config error.
- [ ] Implement app construction, JSON parser ordering placeholders, JSON 404/error response shape, and the health endpoint.
- [ ] Add local MongoDB Compose service, `.env.example`, root scripts, and ignore generated dependencies/build output.
- [ ] Check `npm install`, server/client dev startup, Mongo health response, and client build.

## Task 2: Authentication and Endpoint Ownership

**Files:** User/Endpoint models, auth and endpoint routes/controllers/services/schemas, auth middleware and limiter, token utility, unit/API integration tests.

**Interfaces:** `requireAuth` sets `req.user.id`; `authService.register({ email, password })`, `authService.login({ email, password })`, `endpointService.getOwned(userId, endpointId)`, and `endpointService.create(userId, { name })` are the shared service interfaces. Implement the auth and endpoint routes listed in `architecture.md`.

- [ ] Test registration/login, duplicate email, weak password, bad credentials with identical `401` messaging, missing/expired JWT, and `/me`.
- [ ] Implement bcrypt password storage (`passwordHash` excluded by default), HS256 JWT, and per-IP auth rate limits.
- [ ] Test endpoint create/list/get/rename/delete, endpoint cap, random token uniqueness, and user A receiving `404` for user B's resources.
- [ ] Implement endpoint service and controllers; scope endpoint queries by owner and cascade deletion to captured requests.
- [ ] Run focused unit and integration suites; confirm persisted hashes and ownership boundaries directly in MongoDB test fixtures.

## Task 3: Public Raw-Body Capture

**Files:** CapturedRequest model, capture route/controller/service, body decoding utility, token rate limiter, capture unit/integration tests.

**Interfaces:** `captureService.capture({ token, method, url, rawHeaders, body, ip, receivedAt })` persists and returns the saved request; route responds `{ received: true, id }`. `bodyService.decode(Buffer)` returns `{ body, bodyEncoding }`. Capture route must precede `express.json()`.

- [ ] Test capture of JSON, malformed JSON, urlencoded text, empty GET, duplicate headers, `$`/dotted JSON keys, invalid UTF-8, unknown token, oversize body, and per-token rate limit across IPs.
- [ ] Implement raw parser with configurable byte limit, preserving raw URL and ordered duplicate headers; encode non-UTF-8 bytes as base64.
- [ ] Persist captured request first; update `lastRequestAt`, prune beyond 200, and emit the realtime event as best-effort side effects.
- [ ] Ensure DB persistence failure returns `500`, oversize returns `413` with no document inserted, unknown token returns `404`, and accepted capture returns `200`.
- [ ] Run focused capture tests and inspect stored records to confirm byte length, encoding, method, URL, headers, and body.

## Task 4: Request History, Detail, Filters, and Cleanup

**Files:** Request controller/service/schema, cursor and regex utilities, request routes, body-view builder, TTL/index declarations, request unit/API integration tests.

**Interfaces:** `requestService.listOwned(userId, endpointId, filters)` returns `{ requests, nextCursor }`; `requestService.getOwned(userId, endpointId, requestId)` returns full detail with `bodyView`; `requestService.clearOwned(...)` and `requestService.deleteOwned(...)` return affected IDs for socket notifications.

- [ ] Test cursor ordering and no duplicates across tied timestamps/new arrivals; test method/date/text filter combination and escaped regex terms.
- [ ] Test body views for empty, binary, JSON, malformed JSON, form, multipart/raw, and text; verify duplicate query parameters are retained.
- [ ] Implement owner-scoped request list/detail/delete/clear routes, cursor pagination, filtered summaries, and server-side body view parsing.
- [ ] Add endpoint/receivedAt/_id compound index and 7-day TTL index; retain best-effort 200-record cap from capture service.
- [ ] Run focused request tests and assert clear/delete effects against the database.

## Task 5: Socket.IO Authentication and Live Events

**Files:** realtime service, Socket.IO auth/room handlers, capture/request service integration, socket tests.

**Interfaces:** `realtime.init(httpServer)` attaches Socket.IO; `realtime.emitToEndpoint(endpointId, event, data)` emits to `endpoint:<id>`. Client events are `endpoint:join` (with acknowledgement) and `endpoint:leave`; server events follow the event table in `architecture.md`.

- [x] Test unauthenticated/invalid JWT handshake rejection, valid handshake, authorized join, denied cross-user join, capture event, clear/delete events, and reconnect behavior.
- [x] Implement handshake JWT verification and room authorization through `endpointService.getOwned`.
- [x] Emit only summaries for new requests; clear/delete events contain endpoint/request IDs and never include full bodies.
- [x] Add graceful shutdown for HTTP, Socket.IO, and MongoDB; keep post-insert emit failures from failing successful captures.
- [x] Run focused socket and capture regression suites.

## Task 6: React Dashboard and Core Workflows

**Files:** Client router/pages/components/context/hooks/API modules and UI tests.

**Interfaces:** Auth context exposes `{ user, token, login, register, logout }`. `useEndpoints()` manages endpoint CRUD. `useEndpointRequests(endpointId, filters)` returns `{ requests, selectedRequest, loadMore, refresh, loading, error, newCount, connectionState }`.

- [x] Test protected routing, auth forms, endpoint list/create/rename/delete, request rows/details, body rendering as inert text, filter empty states, and live feed reconciliation.
- [x] Implement fetch wrapper with bearer token and normalized errors; persist auth token in localStorage and clear session on `401`.
- [x] Build login/register, protected dashboard, endpoint creation/list, endpoint request feed, detail panel, headers/query/body display, and clear/delete confirmations.
- [x] Implement method/time/text filters and cursor “Load more”; with filters active, show a new-request banner instead of inserting unmatched live events.
- [x] Rejoin the active endpoint on every socket reconnect, refetch the latest page, and deduplicate merged rows by ID.
- [x] Run client tests (20 passed after the Task 7 copy controls were added).
- [ ] Manually verify the complete register → create endpoint → send request → inspect → clear/delete flow in the browser. See [`testing-tasks-5-6.md`](testing-tasks-5-6.md).

## Task 7: Scoped P1 Polish and Submission Package

**Files:** Copy helpers and UX components, retention UI, seed script, lint/format config, CI workflow, screenshots/demo, README.

**Interfaces:** Copy actions expose webhook URL, ready-made cURL, raw request body, and request-as-cURL. README documents setup, environment, run commands, features, architecture, tests, limitations, demo, and actual Code0 activities.

- [x] Add copy helpers for webhook URLs, ready-made cURL, raw request bodies, and captured requests. Connection/loading/error/empty states, responsive layout, and clear confirmation UX are present.
- [x] Add idempotent development seed data, lint/format scripts, GitHub Actions for install/lint/tests/build, and a local Mongo Compose workflow.
- [x] Write setup/run instructions and document known limitations; include an architecture diagram.
- [ ] Add sanitized endpoint desk and request inspector screenshots (the local app screenshots are still needed before public submission).
- [ ] Record 3–5 Code0 tasks that were actually performed, the assistance received, independent verification, and outcome; do not present planned activities as completed work.
- [x] Run server tests (43 passed), client tests (20 passed), and the production build after the Task 7 code changes.
- [x] Install the pinned Biome tool and run formatting and lint checks successfully.
- [ ] Complete the remaining manual E2E checklist before publishing the public GitHub repository and demo link.

## Scope Cut Line

Complete Tasks 1–6 as the P0 delivery target, including authenticated REST/socket access and the matching UI. Task 7 contains P1 polish and submission work; if time gets tight, reduce polish within that task before cutting P0 workflows. P2 features are excluded from this assessment plan.
