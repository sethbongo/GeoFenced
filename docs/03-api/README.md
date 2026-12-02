# API reference (D3)

- **Specification:** [`openapi.yaml`](openapi.yaml) — OpenAPI 3.0.3, 41 operations, every one with description, roles,
  request schema and example, success and error responses.
- **Live documentation:** `http://<host>:<port>/api/docs` (Swagger UI) and `/api/docs/openapi.json`.
- **Source of truth:** `backend/src/docs/openapi.yaml` is what the server serves. Export after editing:
  `cd backend && npm run docs:export`. The test `openapi-and-failures.test.ts` fails if the two files differ, if a route is
  undocumented or if a documented route does not exist.
- **Lint:** `cd backend && npm run docs:lint` (Redocly; valid, 1 warning: `/api/health` has no 4xx response by design).

Conventions: base path `/api/v1`; `Authorization: Bearer <JWT>`; success `{ "data": … , "meta"? }`; errors
`{ "error": { "code", "message", "details"? } }`; timestamps ISO 8601 UTC; GeoJSON positions `[longitude, latitude]`.
