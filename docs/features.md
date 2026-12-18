# Hooklet — Feature Specification

> **Status:** Draft v1 · **Stack:** MongoDB, Express.js, React, Node.js (+ Socket.IO)
> **Sizes** (S/M/L) are rough relative effort, not time estimates.

---

## 1. Problem Statement

Developers integrating third-party services (Stripe, GitHub, Razorpay, etc.) need to see exactly what those services send to their webhook URL: the method, headers, body and timing. Their local machine is not reachable from the internet, provider dashboards show limited detail, and adding logging to an unfinished handler is slow.

**Hooklet** gives a developer a temporary public URL. Every HTTP request sent to it is recorded and shown in a dashboard in real time.

---

## 2. Users and Core Workflows

**User:** a developer wiring up or debugging a webhook integration.

**W1 — Create an endpoint**
Sign in → click _New endpoint_ → give it a name → the app generates a unique URL → copy it.

**W2 — Capture and inspect**
Send a request to the URL (cURL, Postman or a real provider) → it appears in the dashboard immediately → click it to see method, headers, query parameters and body.

**W3 — Debug and clean up**
Filter history by method or search text to find the failing payload → clear the history or delete the endpoint when done.

Example request used throughout the docs and tests:

```bash
curl -X POST "http://localhost:5000/hook/<token>?source=test" \
  -H "Content-Type: application/json" \
  -H "X-Event-Type: payment.captured" \
  -d '{"id":"evt_123","amount":4999}'
```

---

## 3. Scope at a Glance

| Priority         | Meaning                                            | Features      |
| ---------------- | -------------------------------------------------- | ------------- |
| **P0 — Core**    | Must ship, fully tested                            | F1–F8         |
| **P1 — Polish**  | Ship once P0 is tested                             | F9–F12        |
| **P2 — Stretch** | Only if P0 + P1 are done and the README is drafted | F13–F16       |
| **Out of scope** | Deliberately not built                             | See section 7 |

---

## 4. P0 — Core Features

### F1. Authentication · Size M

- Register (email, password) and log in; issue a JWT; `GET /me` returns the current user.
- Passwords hashed with bcrypt. The hash is never returned by any endpoint.
- Auth middleware protects all management routes.

**Acceptance criteria**

- Duplicate email → `409`.
- Wrong password and unknown email return the **same** `401` message (no user enumeration).
- Missing, malformed or expired token → `401`.
- Password shorter than 8 characters or invalid email → `400` with field-level errors.

### F2. Endpoint Management · Size M

- Create an endpoint with a name. The server generates a random token (≥128 bits from `crypto.randomBytes`) and returns the full URL.
- List the user's endpoints with request count and last activity.
- Rename an endpoint. Delete an endpoint (cascades to its requests).
- Per-user endpoint cap (e.g. 10) to limit abuse.

**Acceptance criteria**

- Token has a unique index and is not derived from any sequential ID.
- User A requesting, renaming or deleting user B's endpoint gets `404` (not `403`, to avoid revealing it exists).
- Deleting an endpoint removes all of its captured requests (verified directly in the DB).
- Creating an endpoint beyond the cap is rejected with a clear error.

### F3. Public Request Capture · Size L (the core of the project)

`ALL /hook/:token` accepts **any** HTTP method (including `HEAD` and `OPTIONS`) and records:

- method, original URL including raw query string
- all headers, in original order, with duplicates preserved (from `req.rawHeaders`)
- raw body, content type, size, source IP, timestamp

It responds quickly with `200 {"received": true, "id": "<requestId>"}`.

**Body handling**

- The capture route is mounted **before** the global JSON/urlencoded parsers and reads the body with `express.raw({ type: '*/*' })`. A malformed payload must never cause a rejection, because a malformed payload is exactly what someone is trying to debug.
- The body is stored as the **raw string** (UTF-8). Non-text bodies are stored as base64 with a `bodyEncoding` flag.
- Parsing (JSON, urlencoded) happens **at read time** for display, best-effort, with an `unparseable` flag on failure.
- Multipart bodies are stored raw and shown raw (known limitation).

**Limits**

- Body over the limit (default 1 MB, configurable) → `413`, nothing stored.
- Rate limit per endpoint token (generous default of 120 requests/minute, configurable) → `429`. The limit is shared across all source IPs using that endpoint token; authentication routes use a separate per-IP limit.
- Unknown or deleted token → `404`, nothing stored.

**Acceptance criteria (each becomes a test)**

- JSON, form-encoded, plain text, empty body, and a `GET` with only a query string are all captured with correct fields.
- Malformed JSON (`{"a":`) → `200`, body stored intact, shown as unparseable.
- Body containing `{"$set":1,"a.b":2}` is stored and displayed unchanged.
- Duplicate query params (`?x=1&x=2`) and duplicate headers are preserved.
- A 1.5 MB body → `413` and no document created.
- Request to an unknown token → `404`.
- Requests to the same endpoint from multiple source IPs share one rate-limit bucket; exceeding the configured per-token limit returns `429`.

### F4. Request Inspector (History and Detail) · Size M

- **List:** newest first; each row shows method badge, path, relative and absolute time, content type, size. Cursor-based pagination ("Load more").
- **Detail panel:** overview (method, full URL, IP, timestamp, size), headers table, query parameters table, body view.
- **Body view:** pretty-printed JSON, form fields as a table, or raw text. Toggle between _Parsed_ and _Raw_. Show a warning when the body could not be parsed.

**Acceptance criteria**

- Cursor pagination returns no duplicates or gaps when new requests arrive between page loads.
- Fetching a request that belongs to another user's endpoint → `404`.
- A payload containing `<script>alert(1)</script>` is rendered as inert text (no `dangerouslySetInnerHTML`).

### F5. Live Updates with Socket.IO · Size L

- Socket.IO server shares the HTTP server. The JWT is verified in the **handshake**.
- The client joins a room per endpoint. The server verifies ownership before joining.
- On capture, the server emits `request:new` (summary) to that room. Also emitted: `request:cleared`, `endpoint:deleted`.
- The UI prepends new requests without a reload and shows connection status (connected / reconnecting).
- On reconnect, the client re-fetches the latest page to fill any gap.

**Acceptance criteria**

- Connecting without a valid token is rejected.
- User A trying to join user B's endpoint room is denied and receives no events.
- Two tabs open on the same endpoint both update.
- A request captured while the client was disconnected appears after reconnect.

### F6. Filtering and Search · Size M

- Filter by **method** (multi-select), **time range**, and **free-text search** over path, headers and body (case-insensitive substring).
- Filters are server-side, combinable, and work with pagination.
- The search term is **escaped** before use in a regex, never passed through raw.

**Acceptance criteria**

- Searching for `a.b(` or `[` neither throws nor behaves as a regex.
- Filters combine (e.g. `method=POST` AND text `payment`).
- No matches shows an empty state, not an error.
- With a filter active, a live `request:new` that doesn't match the filter is **not** inserted into the visible list.

### F7. Clear History and Delete · Size S

- Clear all requests for an endpoint (with confirmation dialog).
- Delete a single request.
- Open tabs update through the socket events from F5.

**Acceptance criteria**

- After clearing, the DB has zero requests for that endpoint and the UI shows the empty state.
- Another user cannot clear or delete these (`404`).

### F8. Validation, Error Handling and Security Baseline · Size M (cross-cutting)

- Zod schemas validate body, params and query for every management route.
- Centralized error middleware returns a consistent shape: `{ "error": { "code", "message", "details?" } }`. No stack traces in production.
- Async errors are forwarded to the error middleware. Unknown routes return a JSON `404`.
- `helmet`, per-IP rate limiting on auth routes, and environment variables validated at startup. CORS is disabled for the same-origin deployment; only enable an explicit origin allow-list if the client is hosted separately.

**Acceptance criteria**

- Invalid ObjectId in a URL → `400`, not `500`.
- Malformed JSON sent to a management route → `400` with a JSON error body.
- A forced internal error → `500` with no stack trace in the response.

---

## 5. P1 — Polish

### F9. Copy Helpers · Size S

Copy webhook URL, copy a ready-made cURL example for the endpoint, copy request body, copy request as cURL.

### F10. Retention Limits · Size S–M

Keep only the latest N requests per endpoint (e.g. 200, best-effort pruning on insert) and add a TTL index (e.g. 7 days) on `receivedAt`. Show this policy in the UI.

### F11. UX States and Responsiveness · Size M

Loading skeletons, an empty state that shows the endpoint's cURL snippet ("Waiting for your first request…"), error toasts, responsive layout.

### F12. Project Hygiene · Size S

ESLint + Prettier, `.env.example`, `docker-compose.yml` for MongoDB, GitHub Actions workflow running tests, conventional commit messages, and a **seed script** that creates demo data (useful for screenshots).

---

## 6. P2 — Stretch

Start these only when P0 is tested and the README draft exists.

### F13. Signature Verification · Size M

Optionally store a secret on an endpoint. For GitHub requests, recompute HMAC-SHA256 over the **stored raw body** and compare to `X-Hub-Signature-256` using `crypto.timingSafeEqual`. Show a ✔ valid / ✘ invalid badge.

- The secret is never returned by any API response.
- Tests: correct signature, one byte of body changed, wrong secret, missing header.
- Stripe's scheme also involves a timestamp tolerance, so do GitHub first.

### F14. Configurable Response · Size S–M

Let the user choose the status code (and optional body) the endpoint returns, so they can simulate a provider seeing a `500` and test its retry behaviour. Validate the status range.

### F15. Export · Size S

Export a request as JSON or as a cURL command.

### F16. Sub-path Capture · Size S

Accept `/hook/:token/*` and store the sub-path, so one endpoint can mimic `/stripe/events` and `/github/events`.

---

## 7. Explicitly Out of Scope

- Replaying or forwarding captured requests to another URL (introduces SSRF risk)
- Teams, sharing, roles
- OAuth / social login, email verification, password reset
- Billing, custom domains, HTTPS termination (handled by hosting)
- Parsing or previewing multipart and binary bodies
- Long-term or archival storage

---

## 8. Data Entities (summary)

Detailed schemas will be in the architecture document.

| Entity              | Key fields                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **User**            | `email` (unique), `passwordHash`, `createdAt`                                                                                                                                     |
| **Endpoint**        | `owner` (ref), `name`, `token` (unique), `createdAt`, `lastRequestAt`                                                                                                             |
| **CapturedRequest** | `endpoint` (ref), `method`, `url` (original, with query string), `headers` (array of `{name, value}`), `body` (string), `bodyEncoding`, `contentType`, `size`, `ip`, `receivedAt` |

**Indexes:** `Endpoint.token` unique · `Endpoint {owner, createdAt}` · `CapturedRequest {endpoint, receivedAt, _id}` · TTL on `CapturedRequest.receivedAt`.

**Design decisions to be able to explain**

- **Raw body stored, parsed on read.** Parsed JSON with keys starting with `$` or containing `.` can be problematic to store in MongoDB depending on driver and server version. Storing the raw string avoids the question, and also preserves exactly what the sender transmitted. Verify this with a test rather than assuming.
- **Headers as an array of pairs, not an object.** Preserves order and duplicate headers, and avoids odd header names becoming Mongo field names.
- **Request counts computed at read time**, not stored as a counter. TTL expiry and pruning delete documents without running application code, so a stored counter would drift.
- **Cursor pagination** instead of page numbers, because new requests arrive while the user is paging.

---

## 9. Testing Plan

| Layer           | Tools                                      | What it covers                                                                                    |
| --------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Unit            | Vitest                                     | body parsing, filter-query builder, signature verifier (if built), token generation               |
| API integration | Vitest + Supertest + mongodb-memory-server | every route: success, validation failure, auth failure, ownership failure                         |
| Socket          | Vitest + socket.io-client                  | handshake auth, room ownership, emit on capture, clear and delete events                          |
| Frontend (P1)   | React Testing Library                      | request list, detail view, filter bar                                                             |
| Manual E2E      | cURL / Postman                             | checklist run before submission, including one real third-party payload via the deployed instance |

Priority order for tests: **F3 capture → ownership checks (F2, F4, F5, F7) → F1 auth → F6 filters**.

---

## 10. Planned Known Limitations

To be refined as they are discovered during development.

- Capture URLs are secret-by-obscurity: anyone with the URL can post to it. Sender authentication is available only through the optional signature check (P2).
- Captured headers, including `Authorization`, are stored in plaintext.
- JWT stored client-side with no refresh tokens (XSS exposure trade-off).
- Multipart and binary bodies are stored raw and not previewed.
- Search is substring matching over a small per-endpoint window, not a full-text index.
- Retention pruning is best-effort under concurrent bursts.
- Socket.IO rooms and rate-limit counters are in-memory, so running multiple server instances would need a Redis adapter/store.
- No email verification or password reset.

---

## 11. Suggested Build Order

1. Repo skeleton, config validation, lint, DB connection, error middleware, health check
2. **F1** Auth + tests
3. **F2** Endpoint CRUD + ownership tests
4. **F3** Capture + tests (riskiest, so do it early)
5. **F4** Inspector UI wired to the API
6. **F5** Socket.IO + tests
7. **F6** Filters, **F7** clear/delete
8. **F8** audit, then P1 items
9. README, architecture diagram, screenshots/GIF, Code0 log, deployment
10. P2 only if time remains

**Cut line if time runs short:** drop from the bottom: P2 → P1 → text search in F6 (keep the method filter).
**Never cut:** tests for F1–F3 and F5, the README, the Code0 documentation, the known-limitations section.

---

## 12. How This Maps to the Assessment

| Criterion                           | Where it shows                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Technical skills and implementation | Raw body capture, socket handshake auth, Mongo indexes and TTL                                        |
| Code quality                        | Layered structure (routes → controllers → services → models), Zod, centralized errors, lint           |
| Problem solving                     | Malformed payloads, `$`/`.` keys, cursor pagination, reconnect gap, filter vs live-update interaction |
| AI tool usage                       | See candidate activities below                                                                        |
| Functionality and testing           | Section 9; every acceptance criterion above is testable                                               |
| GitHub and documentation            | Seed script, demo GIF, architecture diagram, CI badge                                                 |
| Independent understanding           | Section 8 lists the design decisions and the reasons for each                                         |

**Candidate Code0 activities** (log what actually happens, including anything it got wrong):

1. Scaffold the capture route, then write your own malformed-body tests to check it.
2. Socket auth middleware and room ownership, verified with a cross-user test.
3. Filter query builder and Mongo indexes, checked against `explain()` output.
4. Refactor routes into controllers and services, plus the centralized error handler.
5. Generate an initial test suite, then add your own edge cases and record which bugs they exposed.
