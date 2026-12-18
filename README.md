# Hooklet

Hooklet is a small webhook inspection dashboard. Create a private capture URL, send it requests, and inspect the captured method, headers, query parameters, and body in a live feed.

## Features

- Register and sign in with email and password.
- Create, rename, and delete private capture endpoints.
- Capture any HTTP method, malformed JSON, repeated headers, repeated query parameters, and raw request bodies.
- Inspect parsed and raw body views, filter request history, and browse older requests with cursor pagination.
- Receive live updates with authenticated Socket.IO connections and reconnect recovery.
- Copy a webhook URL, a ready-made PowerShell cURL command, a captured raw body, or a captured request as cURL.
- Clear request history or delete an endpoint and its captured history.
- Browse the REST API in Swagger UI.

## Technology

MongoDB, Express 5, React 19, Node.js, Mongoose, Socket.IO, Vite, React Router, Zod, Vitest, Supertest, and React Testing Library.

## Architecture

```mermaid
flowchart LR
  Browser[React and Vite client]
  Proxy[Vite development proxy]
  Express[Express API and capture server]
  Socket[Socket.IO live events]
  Mongo[(MongoDB)]
  Browser -->|REST and capture requests| Proxy
  Browser <-->|authenticated socket| Proxy
  Proxy --> Express
  Express --> Mongo
  Express --> Socket
  Socket --> Browser
```

In development, Vite proxies `/api`, `/hook`, `/socket.io`, and Swagger UI paths to Express. In production, Express serves the built React client and the REST API from the same origin. The public webhook capture route stores the original request data; authenticated REST routes and socket room joins enforce endpoint ownership.

## Requirements

- Node.js 22 or newer
- npm
- Docker Desktop with Docker Compose, or a local MongoDB server

## Install and run

From the repository root in PowerShell:

```powershell
npm install
Copy-Item server/.env.example server/.env
```

Set a private JWT secret in `server/.env`. The example value is for local development only. Then start MongoDB using the included Compose file:

```powershell
docker compose up -d mongo
```

If MongoDB is already running locally at `mongodb://127.0.0.1:27017/hooklet`, you can use it instead of Docker Compose. Start both application processes:

```powershell
npm run dev
```

Open the client at [http://localhost:5173](http://localhost:5173). The server listens on port 5000. Swagger UI is available at [http://localhost:5173/swagger-ui.html](http://localhost:5173/swagger-ui.html) or [http://localhost:5000/swagger-ui.html](http://localhost:5000/swagger-ui.html).

To run the processes separately, use two terminals from the repository root:

```powershell
npm run dev:server
npm run dev:client
```

## Optional demo data

The development-only seed script creates or reuses a user, a `Demo webhook` endpoint, and three sample requests. It does not reset an existing password or replace existing request history. Set credentials for a new demo user before running it:

```powershell
$env:SEED_EMAIL = 'demo@example.com'
$env:SEED_PASSWORD = 'choose-a-local-demo-password'
npm run seed
```

Sign in with those credentials and open **Demo webhook**. The account and endpoint are stored in your configured MongoDB database; remove them through the application when finished.

## Send a test request

Copy an endpoint’s Webhook URL from the inspector, assign it in PowerShell, then send a sample request:

```powershell
$hookUrl = 'http://localhost:5000/hook/<your-token>'
Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'application/json' `
  -Body '{"event":"payment.created","amount":4999}'
```

The server acknowledges the capture and the request appears in the endpoint feed. Use the inspector’s **Copy cURL** action for a ready-made command.

## Test, lint, format, and build

```powershell
npm test
npm run lint
npm run format:check
npm run build
```

Run `npm run format` to apply the repository’s Biome rules. Server tests use `mongodb-memory-server`; its first run may download a MongoDB binary. The current test coverage includes auth, endpoint ownership, capture behavior, request filtering and pagination, real-time authorization/reconnect events, and client workflows.

## API documentation

The OpenAPI 3 specification is in [`server/src/openapi.yaml`](server/src/openapi.yaml). Swagger UI is served by the app at `/swagger-ui.html`; management API calls require a bearer JWT. Socket.IO events are described in [`docs/architecture.md`](docs/architecture.md), because OpenAPI documents the HTTP API.

## Screenshots

Add two sanitized screenshots to [`docs/screenshots/`](docs/screenshots/) before public submission: the endpoint desk and the inspector with a selected sample request. Use the seeded local data and ensure no real webhook tokens, credentials, or production payloads are visible. Screenshot placeholders are intentionally not embedded until those files exist.

## Code0 development experience

The assessment requires documented use of the Code0 VS Code extension. This section is intentionally pending until the developer supplies the Code0 activities they actually performed. Use [`docs/code0-usage.md`](docs/code0-usage.md) to record 3–5 real tasks, the assistance received, independent verification, and outcome. Do not submit the template as completed evidence.

## Known limitations

- Capture URLs are secret-by-obscurity; anyone who knows one can send requests to it.
- Captured headers, including authorization credentials, are stored in plaintext. Review captured headers before sharing a copied cURL command.
- JWTs are stored in browser local storage; there are no refresh tokens, and an established socket is not revoked on JWT expiry.
- Binary and multipart bodies are stored but do not have a rich preview. Binary payloads are retained as base64.
- The parsed JSON view can lose precision for very large integers; use the Raw view when exact bytes matter.
- Search scans a capped per-endpoint request history and is not a full-text search index.
- Retention pruning and request caps are best-effort under concurrent captures. Defaults are 200 requests per endpoint and 7 days.
- Browser-originated cross-origin requests to capture URLs are not supported; no permissive CORS policy is enabled.
- Rate-limit counters and Socket.IO rooms are in memory, so horizontal scaling requires shared adapters/stores.
- There is no email verification or password-reset flow.

## Repository structure

```text
client/                 React pages, components, hooks, and API client
server/src/              Express app, routes, services, models, and OpenAPI spec
server/scripts/          Local development seed script
server/tests/            Server integration and Socket.IO tests
client/src/**/*.test.*   Client workflow tests
docs/                    Architecture, feature, and manual test documentation
.github/workflows/       Continuous integration
```
