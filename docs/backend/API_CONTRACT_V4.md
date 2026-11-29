# Backend V4 — Admin and feedback (development demo only)
All responses use `{ok:true,data:...}` or `{ok:false,error:{code,message}}`.

## Admin lists
GET `/api/admin/{resource}`; resource is users, drugs, ingredients, interactions, data-sources, data-versions, imports, reviews, feedback, audit-logs. Requires ADMIN; existing `/api/admin/statistics` remains unchanged. Query `page` (1..10000, default 1), `limit` (1..50, default 20), `q` (max 100 chars, case-insensitive substring of relevant name/identifier/category; not accent-folded). Interactions additionally accept `level=RED|YELLOW|GREEN|UNKNOWN`; feedback accepts `status=OPEN|IN_PROGRESS|RESOLVED|REJECTED`. Response data `{items:[],total,page,limit}`. Lists include all versions, not just published; use dataVersionId for provenance. Stable order by id. Reviews list unverified aliases only. No clinical verification or publishing endpoints. No raw import payloads, password hashes, or prescriptions in these lists. Feedback content is visible to authorized admins; users should not include personal health information.

## User feedback
GET `/api/feedback?page=1&limit=20`: own feedback only. POST `/api/feedback` with JSON `{category,subject?,content}`; category 1..60 chars, subject <=150, content 1..2000. Requires authenticated user and exact same-origin header. Returns 201 with feedback fields id, category, subject, content, status, response, createdAt, updatedAt.

## Admin feedback update
PATCH `/api/admin/feedback/{id}` JSON `{status,response?,expectedUpdatedAt}` (ISO timestamp from previous response). Exact same-origin required. 200 returns updated feedback. 409 if stale; reload before retry. Audit record is atomic with update and stores status changes, not message content. 401 unauthenticated, 403 wrong role/origin, 404 missing resource, 400 invalid input. No deletion endpoint.

## Local admin provisioning
Register an account normally first. Project operator may run `node --env-file=.env scripts/grant-admin-v4.mjs EMAIL --apply` locally, using the existing database owner connection. This is not an HTTP endpoint. Only promotes the explicitly named active account; logs the change. Do not share owner connection. Existing demo-only authentication remains unchanged; production deployment is not supported by V4.
