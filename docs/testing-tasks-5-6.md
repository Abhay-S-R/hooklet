# Testing Tasks 5 and 6

This guide explains the automated checks for authenticated live updates and the React dashboard, then gives a browser walkthrough for verifying the complete flow yourself.

## What the automated tests cover

The tests use Vitest. Server integration tests use an in-memory MongoDB instance, so they do not add test records to your local MongoDB database. Client tests use React Testing Library and mocked HTTP/socket responses; they check UI behavior without starting the app in a browser.

### Task 5: Socket.IO server tests

File: `server/tests/socket/realtime.test.js`

| Scenario                                                    | Expected result                                                                                                                       | Why it matters                                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Socket handshake has no token or an invalid JWT             | Connection is refused with `Authentication required`.                                                                                 | Private live events must not be available to anonymous or unauthenticated clients.                            |
| Authenticated owner joins an endpoint room                  | Acknowledgement is `{ ok: true, endpointId }`.                                                                                        | The browser can subscribe to the endpoint it is viewing.                                                      |
| User joins another owner’s endpoint, or sends an invalid ID | Acknowledgement is `{ ok: false }`; no room is joined.                                                                                | Prevents one user from listening to another user’s captured requests and avoids revealing endpoint ownership. |
| Webhook capture arrives after joining                       | Client receives `request:new` with a summary containing the saved request ID and size, but no full `body`, `headers`, or `ip` fields. | The stream can update immediately while keeping full request details behind the authenticated detail API.     |
| A request is deleted or history is cleared                  | Room receives `request:deleted` with endpoint and request IDs, or `request:cleared` with the endpoint ID.                             | Other open views can remove stale rows without polling.                                                       |
| An endpoint is deleted                                      | Room receives `endpoint:deleted`; its sockets stop receiving later room events.                                                       | Other open views can leave the deleted endpoint and stop listening to it.                                     |
| Client leaves an endpoint room                              | Leave acknowledgement is `{ ok: true, endpointId }`; later room events do not arrive.                                                 | Navigating away should stop updates for the previous endpoint.                                                |

The reconnect-and-refetch behavior is tested on the client in `client/src/pages/EndpointPage.test.jsx`. A reconnect creates a new socket room membership, so the client joins again and fetches the latest page, merging by request ID to avoid duplicates.

### Task 6: React client tests

| File and scenarios                                                                                                                                                                                                                                                    | Expected result                                                                                                                                                                                                                                                     | Why it matters                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `client/src/api/client.test.js` — bearer token and JSON request, normalized API errors, 401 logout callback, 204 response, network failure                                                                                                                            | Requests include the token and JSON body; errors have useful messages/codes; 401 clears the session; no-content requests return `null`.                                                                                                                             | The UI should use one predictable API path and handle failures consistently.                    |
| `client/src/App.test.jsx` — protected routes, registration, login error, endpoint create/list/rename/delete                                                                                                                                                           | A private route redirects to sign-in; successful registration saves the session and opens the dashboard; endpoint operations call the API; endpoint deletion requires confirmation.                                                                                 | Verifies the main account and endpoint management workflows.                                    |
| `client/src/pages/EndpointPage.test.jsx` — request rows/details, duplicate headers and query parameters, inert body display, live event merge/deduplication, filtered new-request banner, method/date/text filters, pagination, clear/delete confirmations, reconnect | Details show the selected request; captured HTML appears as text (no `<img>` element is created); repeated live events produce one row; filtered events show a refresh banner; reconnect rejoins and merges missed rows; destructive actions call the expected API. | Checks the inspector workflow, safe rendering of untrusted payloads, and live-feed consistency. |

### Run the automated checks

Run these commands from the repository root in PowerShell. The first line points MongoMemoryServer to the cached MongoDB binary used by this workspace; it avoids the restricted user-cache directory on this machine.

```powershell
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path '.\node_modules\.cache\mongodb-memory-server\mongod-x64-win32-8.3.16.exe').Path
npm test
npm run build
```

Expected results:

- Server suite: **5 test files passed, 40 tests passed**.
- Client suite: **3 test files passed, 15 tests passed**.
- Production build: Vite completes and writes the app to `client/dist`.

To run only the new Socket.IO tests:

```powershell
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path '.\node_modules\.cache\mongodb-memory-server\mongod-x64-win32-8.3.16.exe').Path
npm --prefix server test -- tests/socket/realtime.test.js
```

Expected result: **1 test file passed, 6 tests passed**.

The MongoDB binary path can change if the MongoMemoryServer version changes. If `Resolve-Path` cannot find it, use the MongoDB binary already cached under `node_modules/.cache/mongodb-memory-server` and set `MONGOMS_SYSTEM_BINARY` to that executable.

## Browser walkthrough

This checks the real API, MongoDB, React app, and Socket.IO connection together. Use two browser tabs for the same account when a step mentions another tab.

### Start the app

1. In the repository root, start MongoDB:

   ```powershell
   docker compose up -d mongo
   ```

2. Make sure `server/.env` exists and has a working `MONGO_URI` and a `JWT_SECRET` of at least 32 characters. Copy `server/.env.example` if needed.
3. Start the backend and frontend:

   ```powershell
   npm run dev
   ```

4. Open the Vite URL printed in the terminal, normally `http://localhost:5173`.

### Account and endpoint flow

1. Choose **Create an account**, register with a valid email and password, and submit.
   - **Expected:** You land on **Endpoint desk** and see an empty endpoint list.
   - **Why:** Registration should establish a session and protect the dashboard from signed-out visitors.
2. Create an endpoint named `Payments sandbox`.
   - **Expected:** Hooklet opens the endpoint inspector and displays its webhook URL and a **Live** connection badge.
   - **Why:** This verifies endpoint creation, route navigation, and authenticated socket room join.
3. Open another tab at the same endpoint URL while signed in.
   - **Expected:** Both tabs show **Live**.
   - **Why:** Each view should establish its own authenticated socket connection.
4. Return to the endpoint desk, rename an endpoint, and save. Try **Cancel** on another rename.
   - **Expected:** Save changes the displayed name; cancel discards the edit.
   - **Why:** Checks endpoint update behavior and its form state.

### Capture and inspect a live request

Copy the webhook URL shown in the inspector into `$hookUrl` in the PowerShell session you’ll use for requests. Keep the URL exactly as displayed. Use `${hookUrl}` when adding a query string so PowerShell clearly separates the variable from the query text.

```powershell
$hookUrl = 'PASTE_THE_WEBHOOK_URL_SHOWN_IN_HOOKLET'

$json = Invoke-RestMethod -Method Post -Uri "${hookUrl}?source=browser-test" `
  -ContentType 'application/json' `
  -Body '{"id":"evt_123","amount":4999}'

$duplicateQuery = Invoke-RestMethod -Method Get -Uri "${hookUrl}?x=1&x=2"

$malformed = Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'application/json' -Body '{"a":'

$plainText = Invoke-RestMethod -Method Post -Uri $hookUrl `
  -ContentType 'text/plain' -Body 'hello webhook'

curl.exe -sS -i -X POST "$hookUrl" `
  -H 'X-Repeat: first' -H 'X-Repeat: second' `
  --data-binary 'payload'
```

For each command, an acknowledgement should include `received: True` and an `id`. The malformed JSON request should also be acknowledged; Hooklet stores it so you can inspect the invalid payload.

In the inspector, verify:

- Each request appears in the stream without refreshing; the second tab updates too.
- The JSON request displays its method, URL, time, size, headers, query parameter, and parsed body.
- The duplicate query values appear as two rows named `x`; the duplicate headers appear as two `X-Repeat` rows.
- The malformed JSON body is marked unparseable and remains available under **Raw**.
- The plain-text body is displayed as text. If you send an HTML-looking string such as `<img src=x onerror=alert(1)>`, it should appear literally; it must not create an image or run code.
- Switching between **Parsed** and **Raw** changes the body view without changing the captured data.

These checks verify that the browser is reading the saved request detail and treating webhook payloads as untrusted text.

### Filters and pagination

1. Select a method such as **POST**, add a search term such as `evt_123`, and optionally set a date/time range. Choose **Apply filters**.
   - **Expected:** Only matching requests remain. A term that matches nothing shows **No matching requests**.
   - **Why:** Confirms method, time, and text filters reach the server and that empty results are explained.
2. Choose **Reset**.
   - **Expected:** The unfiltered request list returns.
3. With a filter active, send another request to `$hookUrl`.
   - **Expected:** The new request is not inserted into the filtered rows. A banner reports a new request and offers to refresh results.
   - **Why:** Prevents live events from making filtered results misleading.
4. To check pagination, create more than 30 requests:

   ```powershell
   1..35 | ForEach-Object {
     $body = @{ sequence = $_ } | ConvertTo-Json -Compress
     Invoke-RestMethod -Method Post -Uri $hookUrl `
       -ContentType 'application/json' -Body $body | Out-Null
   }
   ```

   - **Expected:** The stream initially shows a page of requests and **Load older requests** fetches the next page without duplicates.
   - **Why:** Confirms cursor pagination keeps older rows accessible as new requests arrive.

### Live delete, clear, reconnect, and sign-out

1. Select one request and choose **Delete**. Confirm the dialog.
   - **Expected:** That row disappears from both endpoint tabs.
   - **Why:** Checks the delete API and `request:deleted` event together.
2. Choose **Clear history** and confirm.
   - **Expected:** All request rows disappear in both tabs.
   - **Why:** Checks the bulk delete API and `request:cleared` event.
3. For endpoint deletion, use a disposable endpoint. Choose **Delete endpoint** and confirm.
   - **Expected:** Its request history is removed, the first tab returns to Endpoint desk, and the second tab also leaves the deleted endpoint.
   - **Why:** Checks cascading deletion and `endpoint:deleted` room cleanup.
4. For a backend-only restart, run the server and client in separate terminals from the repository root (`npm run dev:server` and `npm run dev:client`); the combined `npm run dev` command stops both processes together. Keep the inspector open, stop and restart only the server. The badge should change to **Reconnecting**, then return to **Live**. If you can block only `/socket.io` in browser DevTools while leaving `/api` available, send a webhook while the socket is blocked, restore the socket, and verify the missed request appears after reconnect without duplicate rows.
   - **Why:** Socket.IO rooms do not survive a reconnect. The client must rejoin and fetch the newest page to fill the gap.
5. Choose **Sign out**, then open a private endpoint URL or refresh it.
   - **Expected:** The app returns to sign-in; endpoint data is not shown.
   - **Why:** Confirms protected routes and session cleanup.

## What these checks do not cover

The Socket.IO integration tests verify authorization and room events against the server. The client tests simulate socket events and reconnects. The browser walkthrough above is still useful because it confirms that the running frontend, Vite proxy, backend, MongoDB, and live socket work together on your machine.
