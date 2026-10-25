# Account and object storage service

The existing Python HTTP service owns authentication, file authorization and jobs.
New runtime dependencies are `pymongo` (MongoDB) and `minio` (object storage).
No CAD SDK or conversion service is introduced. Password hashing, SMTP and HTTP
remain Python standard-library implementations.

Logical files contain immutable upload versions. `/viewer/{fileId}` resolves the
active version; `?version={versionId}` or `?version=2` selects a version explicitly.
Existing uploads migrate to V1 with their current file URL and object keys.

`POST /v1/drawings/{fileId}/rebuild` rebuilds **only the active version**.
`POST /v1/drawings/{fileId}/versions/{versionId}/rebuild` selects another version.
Rebuilding reuses its viewer job ID, request settings, metadata key and artifact
keys. Source bytes and version number stay unchanged. Legacy
`POST /v1/drawings/{versionId}/conversions` with `{ "force": true }` also reuses
the current job/keys. Queued/running submissions reuse their matching job.
Cached exports become stale and regenerate at their existing keys when requested.
Distinct export settings have separate stable keys to prevent cached variants
from overwriting one another. Display build 0.3 requires the bundled bridge with
`LineSegments`, `Triangles` and `IndexedMesh` support.

The owner can list `/v1/drawings/{fileId}/versions`, POST
`/versions/{versionId}/active`, and DELETE `/versions/{versionId}`. Deleting the
active version chooses the newest remaining ready version, or the newest remaining
upload if none is ready. Deleting the last version deletes the file. File DELETE
deletes every version; MinIO cleanup follows the existing tombstone worker.

Uploads infer `formatForm` from the filename if omitted, and verify content before
publishing the immutable source. Recognized keys: DWG, DXF, SVG, PDF, THREEJSVIEW,
DWF and DWFx. DWF/DWFx currently support original storage/download only. Implemented
readers are a subset; PDF paths use the classic-xref, first-page vector profile.

`POST /v1/drawings/{fileId}/downloads` with `{ "format": "PDF" }` resolves the
active version; add `version` for an explicit ID/number. The original format returns
a signed URL and filename. SVG/DXF/PDF/THREEJSVIEW exports return a job, artifact
name and filename; poll the job then retrieve the signed artifact URL. Generating
DWG/DWF/DWFx is still unavailable. Source downloads preserve the original bytes.
Account OpenAPI: `/openapi-account.json`; offline adapter: `/openapi.json`.

Install `python -m pip install -r requirements.txt`. Set the variables in
`.env.example` in the process environment, then run `python -m cad_native.server`.
Use `python -m cad_native.server --env-file .env` to load a copied environment file.
MongoDB and
MinIO must already be available for a host Python process. To run the entire backend
in Docker instead, copy `.env.example` to `.env`, configure the MinIO secret, then run
`docker compose up -d --build --wait`. Compose builds the converter image as well as
MinIO, and starts the API **and its job worker** inside the converter container.
There is no separate host Python process to start. The worker launches the same
image's `python -m cad_native convert` subprocess for each queued job.
The image includes Linux Liberation fonts used by the original text layout code.
They are Arial/Times/Courier substitutes, so glyph extents can differ from native
Microsoft fonts. Wrapping tests run with Liberation; the independent native Arial
extent fixture only runs when actual Arial is installed.
Converter binds port 8099, MongoDB 27018, MinIO 9000/9001 and Mailpit 1025/8025.
Set `CAD_CONVERTER_PUBLISHED_PORT` if another process already owns 8099; configure
the FE proxy's `CAD_CONVERTER_TARGET` to match that port.
Internal connections use Docker DNS names `mongo`, `minio` and `mailpit`;
`CAD_MINIO_PUBLIC_ENDPOINT` must remain reachable from the browser, usually
`127.0.0.1:9000` for local development. Existing MongoDB/MinIO volumes are reused.
Check the worker with `docker compose logs -f converter`; rebuild after code changes
with `docker compose up -d --build converter`. Healthchecks wait for storage readiness
and verify the API, MongoDB, MinIO and live worker using `/readyz`.
MinIO is built from the official pinned source release because its published
container registries are not reliably available. The first build downloads Go
dependencies and takes several minutes.
`--local-storage` explicitly selects the old
single-identity disk adapter for offline tooling/tests, without account routes.

Use the same public origin for FE and `/cad-api` through a reverse proxy. Set
`CAD_PUBLIC_ORIGIN` to that exact origin (additional trusted frontend origins can
be listed in `CAD_ALLOWED_ORIGINS`, comma-separated); set `CAD_COOKIE_SECURE=true` and enable
TLS in production. Vite's development proxy supports the same cookie flow.
MinIO's public endpoint must be reachable by the browser; do not rewrite signed
URLs. Enable bucket CORS for the FE origin with PUT/GET/HEAD, request headers
Content-Type, and exposed ETag. The bucket stays private. Set a lifecycle rule
to expire `staging/` after one day (upload URLs last 15 minutes). The service
installs this rule automatically when the bucket has no lifecycle configuration;
existing lifecycle rules are preserved and must include equivalent staging cleanup.

SMTP is required for verification and password recovery. Set CAD_SMTP_HOST,
CAD_SMTP_PORT, CAD_SMTP_FROM and optionally CAD_SMTP_USERNAME/PASSWORD and
CAD_SMTP_TLS. Mailpit can capture messages during development. Secrets and
presigned URLs must not be logged. Back up MongoDB and the MinIO bucket together.

MongoDB contains users, hashed sessions/tokens, small drawing summaries and job
control records. Source bytes, conversion requests, CAD metadata, logs, reports
and artifacts live under `drawings/{ownerId}/{drawingId}/` in MinIO. Converter
inputs/outputs only exist locally in a TemporaryDirectory while processing.
Jobs use atomic claims, expiring leases and a fenced attempt identifier; an
expired attempt writes to its own prefix and cannot publish over its successor.

Existing local data is imported explicitly using `python -m cad_native.import_local
--data-dir data/service --owner EMAIL`. Originals are never deleted by import.
Only completed source/conversion records are imported; unsupported legacy reader
jobs are reported for manual review. Verify the imported library before removing
any old data.

## HTTP contract

Account mode exposes `/auth/register`, `/auth/login`, `/auth/logout`,
`GET /auth/me`, `/auth/change-password`, `/auth/forgot-password`,
`/auth/reset-password`, `/auth/verify-email`, `/auth/resend-verification`.
All other auth routes are POST with a JSON object. State-changing requests must
include `X-CAD-Request: 1`; session cookies are HttpOnly/SameSite and account
authorization is separate from the legacy service bearer token.

Drawing routes:

- `GET /v1/drawings?q=&status=&page=1`: 20 results/page, owner-scoped.
- `POST /v1/drawings/uploads`: `{filename, bytes, formatForm}` returns
  `{drawing, uploadUrl}`. PUT bytes to the signed staging URL, then POST
  `/v1/drawings/{id}/complete-upload` with `{}`. The server validates declared size,
  sniffs the format and uploads the validated bytes to an immutable source key.
- `POST /v1/drawings/{id}/conversions`: create/reuse a viewer conversion.
- `GET /v1/drawings/{id}`, `DELETE /v1/drawings/{id}`: inspect or tombstone a file.
- `POST /v1/drawings/{id}/download-urls`: `{urls, expiresIn:900}` including source,
  metadata and completed artifacts. Deletion blocks new URLs immediately; already
  issued URLs remain usable until expiry or object removal.
- Existing `/v1/documents`, `/v1/conversions/preflight`, `/v1/conversions` and
  `/v1/jobs/{id}` use the same authenticated object-store backend in account mode.
- `GET /v1/jobs/{id}/artifacts/{name}` returns `{url, expiresIn:900}` in account
  mode. The explicitly selected offline adapter still streams artifact bytes.

Source upload is limited to 128 MiB at finalization. Set storage quotas on the
staging bucket/prefix when exposing direct signed uploads publicly. The frontend
does not load the offline service adapter: use the account-mode backend for this UI.

## Validation

`python -m unittest discover -s tests` runs the offline regression suite. Set
`CAD_INTEGRATION=1`, a dedicated `CAD_MONGO_DATABASE` and `CAD_MINIO_BUCKET` to run
real storage tests in `test_cloud_integration.py`; SMTP/Mailpit must be available.
Tests cover owner isolation, signed upload/download, immutable source, lease
recovery, metadata placement, deletion, password change and single-use email tokens.
FE checks: `npm run lint`, `npm run build`, `npx vitest run src/lib/cadNativeClient.test.ts
src/i18n/account.test.ts src/i18n/index.test.ts`, `npm run test:e2e`.
