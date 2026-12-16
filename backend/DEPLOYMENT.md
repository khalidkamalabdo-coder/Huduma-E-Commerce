# MongoDB deployment requirements

Seller application reviews update the application, the applicant's role, and the administrative audit record in one MongoDB transaction. Configure `MONGO_URI` to use a transaction-capable MongoDB deployment:

- A replica set (MongoDB 4.0 or later).
- A sharded cluster accessed through `mongos` (MongoDB 4.2 or later).

A standalone MongoDB server is not supported for Seller approvals. The application does not fall back to separate writes: approval requests return HTTP 503 and leave the application and account role unchanged.

At startup, the backend logs the detected deployment and whether Seller approval transactions are supported. Super administrators can also inspect `GET /api/admin/database/capabilities`. A failed audit-record insert aborts the same transaction, so the approval and role promotion are not committed without their audit entry. Other existing audit-log call sites retain their current log-and-continue behavior.

## Public HTTPS authentication deployment

The checked-in application configuration does not provide a public host. A frontend served from a local machine and a backend bound to that machine cannot serve users on unrelated Wi-Fi networks or mobile data. CORS does not make a private backend reachable, and the application does not restrict login by the user's IP address.

Use the secret/environment settings in [`.env.example`](./.env.example) as a template. Set the following in the hosting providers before exposing the app:

- `VITE_API_BASE_URL`: the public HTTPS backend origin, set in the frontend's build environment. Do not include `/api`; this value is embedded into the frontend build.
- `FRONTEND_URL`: the exact public HTTPS frontend origin.
- `BACKEND_URL`: the exact public HTTPS backend origin.
- `CORS_ORIGINS`: optional comma-separated, exact additional frontend origins. `FRONTEND_URL` is already included. Do not use wildcard origins.

The Render Blueprint in `render.yaml` declares `FRONTEND_URL`, `BACKEND_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MONGO_URI`, `JWT_SECRET`, `BREVO_API_KEY`, and `BREVO_SENDER_EMAIL` as values that must be supplied in the Render dashboard. `BREVO_SENDER_EMAIL` must be a sender address verified in Brevo. It generates `SESSION_SECRET` automatically when the Blueprint is synced; if an existing service omits it, the server derives a stable session key from `JWT_SECRET`. Production defaults to Mongo-backed sessions when `SESSION_STORE` is unset, and rejects an explicit non-Mongo session store. In particular, set the two public origins before deploying: the production server intentionally exits if any required setting is missing. Use the actual deployed HTTPS origins, with no trailing slash or path. The service uses Node 22 because the locked `openai` package requires Node 22 or later.

The API host must resolve publicly and accept HTTPS traffic through the hosting provider or reverse proxy. Keep the Node API port private behind that HTTPS entry point where possible. If the frontend and API are on separate origins, configure the provider to forward credentialed requests and `Set-Cookie` headers without changing their host/security attributes.

Production auth cookies are `HttpOnly`, `Secure`, and `SameSite=None`; browsers require HTTPS for these cross-site cookies. The backend trusts one proxy hop in production, so configure the hosting topology accordingly rather than accepting arbitrary client IP headers. The end user's IP is not used as an authentication allowlist.

For Google sign-in, register `FRONTEND_URL` as an authorized JavaScript origin and `${BACKEND_URL}/auth/google/callback` as the authorized redirect URI in Google Cloud Console. The backend requires `FRONTEND_URL`, `BACKEND_URL`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in production and rejects non-HTTPS frontend/backend URLs.

The API also needs outbound access to MongoDB from the backend host. If the database provider has a network access list, allow the backend deployment's documented egress address/range; do not allowlist each buyer's or seller's ISP address. Keep database and provider credentials only in the backend secret manager.

After deploying, test registration, login/OTP, authenticated requests, logout, session persistence, Google sign-in, and Buyer/Seller/Admin authorization from separate networks and browsers. The local development environment cannot verify public DNS, hosting firewalls, provider allowlists, or real cross-site cookie behavior.

## Transactional email with Brevo

Set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` on the backend service in Render. The sender address must be verified in Brevo. The backend sends registration/login verification codes and password-reset codes through Brevo's transactional email API, so it does not depend on Render allowing SMTP. Keep the API key only in the backend secret manager; do not add it to Vercel or a `VITE_*` variable. The password-reset codes expire after 10 minutes and are stored as keyed hashes.

For local Docker Compose, copy this directory's `.env.example` to `.env` and provide local database and OAuth settings. Compose supplies local HTTP origins and runs the API in development mode; the frontend is served on `http://localhost:5173` and the API on `http://localhost:5000`.

## Rotating the MongoDB application credential

The database user password previously exposed in a local environment/IDE view must be considered compromised. No password has been changed or revoked by this workspace: provider credentials are not available here, and the live `MONGO_URI` has not been read or printed. Rotate it in the MongoDB provider's control plane, not by changing application data.

Use a staged replacement to avoid downtime and preserve all database records:

1. In the database provider, create a new application database user with the same minimum database-scoped permissions as the current application user. Do not delete or modify collections.
2. Generate its password in the provider and store the complete new `MONGO_URI` directly in the backend secret manager or local ignored `backend/.env`. URL-encode special characters in the URI user/password components. Do not put this URI in the frontend, source control, terminal arguments, screenshots, chat, or logs.
3. Restart the backend with the new secret. Verify its existing health endpoint reports the database as connected and run the backend tests. The backend test runner explicitly removes `MONGO_URI` and uses a disposable loopback database, so its passing tests alone do not prove the production credential works.
4. Exercise a read-only authenticated workflow and confirm the application is healthy before proceeding.
5. Revoke/delete the old database user in the provider and confirm it is absent from the provider's database-user list. Do not revoke the old user until the new credential is confirmed in use.

If the provider does not support two users during rotation, schedule a short maintenance window: update the provider password, update the backend secret immediately, restart, and verify database health before reopening traffic. Never send either password to this repository or chat.

`backend/.env` is ignored by Git and was not listed as a tracked path in the current workspace. This workspace has no `HEAD` commit and no configured Git remote, so it has no local commit history to inspect and cannot establish whether any separate remote repository exposed the credential. Check the hosting provider's secret history and any remote repository independently.

Run backend integration tests with `npm test` from this directory. The test runner uses a disposable, loopback-only database with a `huduma_test_*` name; it does not use the configured application `MONGO_URI`.
