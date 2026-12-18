# Hooklet

Hooklet is a small webhook inspection dashboard. Create a private capture URL, send it requests, and inspect the captured method, headers, query parameters, and body in a live feed.  
It helps developers check what their applications and integrations send to a webhook endpoint.  
Requests appear as they arrive, with tools to filter traffic and browse older captures.  
Use the request inspector to review payload details or copy a captured request as cURL for debugging.

## Features

- Register and sign in with email and password.
- Create, rename, and delete private capture endpoints.
- Capture any HTTP method, malformed JSON, repeated headers, repeated query parameters, and raw request bodies.
- Inspect parsed and raw body views, filter request history, and browse older requests with cursor pagination.
- Receive live updates with authenticated Socket.IO connections and reconnect recovery.
- Copy a webhook URL, a ready-made PowerShell cURL command, a captured raw body, or a captured request as cURL.
- Clear request history or delete an endpoint and its captured history.
- Browse the REST API in Swagger UI.

## Technologies used

| Layer                            | Technologies                                                    |
| -------------------------------- | --------------------------------------------------------------- |
| Frontend                         | React 19, Vite, React Router, Socket.IO Client                  |
| Backend                          | Node.js 22, Express 5, Socket.IO                                |
| Database                         | MongoDB, Mongoose                                               |
| API validation and documentation | Zod, OpenAPI 3, Swagger UI                                      |
| Testing                          | Vitest, Supertest, React Testing Library, MongoDB Memory Server |
| Code quality                     | Biome for linting and formatting                                |
| Local development and CI         | Docker Compose, GitHub Actions                                  |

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

Copy an endpoint’s Webhook URL from the inspector, assign it in PowerShell, then send three sample requests:

```powershell
$hookUrl = 'http://localhost:5000/hook/<your-token>'

Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'application/json' `
  -Body '{"event":"payment.created","amount":4999}'

Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'application/json' `
  -Body '{"event":"user.signed_up","user":{"id":"usr_42","plan":"starter"}}'

Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'application/json' `
  -Body '{"event":"order.shipped","orderId":"ord_105","items":["notebook","pen"]}'
```

Each command sends a separate request, and the server acknowledges each capture. All three should appear in the endpoint feed with different event names and payload shapes. Use the inspector’s **Copy cURL** action for a ready-made command.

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

The screenshots below follow one workflow from creating an endpoint to inspecting captured traffic. Webhook tokens have been redacted in the images.

### 1. Create and manage an endpoint

![Hooklet endpoint desk](docs/screenshots/01-endpoint-desk.png)

- The Endpoint desk is the workspace shown after signing in.
- The form creates a named capture endpoint, and each card shows its request count and management actions.
- This example is ready to receive its first webhook request.

### 2. Open the live capture inspector

![Live endpoint inspector and filters](docs/screenshots/02-live-endpoint.png)

- Opening an endpoint shows its inspector and a **Live** connection status.
- The webhook URL can be copied directly or as a ready-made cURL command for sending test traffic.
- Request retention and method, text, and date filters are available above the request stream.

### 3. Review captured requests in the stream

![Populated request stream with a selected request](docs/screenshots/03-request-stream.png)

- After multiple requests are sent, the stream lists them with the HTTP method, body preview, time, and size.
- Each request carries a sequence value, making the generated test traffic easy to distinguish.
- Selecting a row opens its details; cursor pagination lets the developer load older history as needed.

### 4. Inspect a request’s details

![Request detail panel for a bodyless GET request](docs/screenshots/04-request-details.png)

- The detail panel shows the selected request’s method, received time, size, query parameters, and headers.
- This bodyless GET example shows how Hooklet represents requests with no query parameters and no body.
- A captured request can be copied as cURL or deleted from the history.

## Code0 development experience

Code0 assisted with these development activities:

- Adding Swagger UI and OpenAPI documentation for the HTTP API.
- Explaining the purpose and coverage of the core backend tests.
- Reviewing code and applying formatting and refactoring suggestions with Biome.
- Understanding and contributing to the Docker Compose MongoDB workflow.

I reviewed the implementation and independently checked relevant routes, tests, configuration, lint, and formatting results. The detailed activity record, including each verification and outcome, is in [`docs/code0-usage.md`](docs/code0-usage.md).

## Known limitations

- **Capture URL access:** A capture URL is a bearer secret; anyone who knows it can send requests. Browser-originated cross-origin requests are not supported because the capture route does not enable permissive CORS.
- **Sensitive data and sessions:** Captured headers, including authorization credentials, are stored in plaintext. JWTs are stored in local storage, there are no refresh tokens, and an established socket is not revoked on JWT expiry. Review credentials before sharing a copied cURL command.
- **Body fidelity:** Binary and multipart bodies are stored but have limited previews; binary data is stored as base64. The parsed JSON view can lose precision for very large integers, so use Raw when exact data matters.
- **History and search:** Defaults retain up to 200 recent requests per endpoint for 7 days, with best-effort pruning under concurrent captures. Search scans this capped history rather than using a full-text index.
- **Scaling and account recovery:** Rate limits and Socket.IO rooms are held in memory, so multiple server instances need shared stores/adapters. There is no email verification or password-reset flow.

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
