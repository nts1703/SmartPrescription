# SmartPrescription – Backend V1 API contract

Local demo only. All custom endpoints return `{ok:true,data:...}` or `{ok:false,error:{code,message,fields?}}`. HTTP 400 invalid input, 401 unauthenticated, 403 unauthorized, 404 not found, 409 conflict, 429 rate limit, 503 catalog/database unavailable. Auth.js native routes use their own response format.

| Method and route | Input | data |
|---|---|---|
| GET /api/health | none | `{status:"healthy",database:"connected"}` |
| GET /api/drugs | q, page (1–1000), limit (1–50), dosageForm, manufacturer | `{items,pagination:{page,limit,total,totalPages},catalog}` |
| GET /api/drugs/:id | real id returned by list | drug fields plus source, ingredients, documents, clinicalInformation, catalog |
| GET /api/drugs/:id/related | id | `{items,status,catalog,notice}`; verified links only |
| POST /api/auth/register | JSON `{email,name,password}` (12–128 chars) | `{id,email,name,role}`; 201; no auto-login |
| GET /api/me | Auth.js session cookie | `{id,email,name,role}` |
| GET /api/admin/statistics | admin session | `{users,drugs,ingredients,interactions,prescriptions,verifiedLinks}` |

Auth.js credentials: use `signIn('credentials',{email,password,redirect:false})` and `signOut` from `next-auth/react`; GET `/api/auth/session` or `useSession` (SessionProvider required). Built-in Auth.js CSRF handling; never manually store passwords/tokens in localStorage. Registration creates a USER and one SELF profile. Credentials authorization and registration are disabled outside development in V1. No password reset, email verification, persistent distributed rate limiting or consent collection yet; do not publish for real users. Admin role checked against DB at request time; no automatic admin provisioning.

List item fields: id, code, name, registrationNumber, strengthText, dosageForm, manufacturer, country, ingredientTextRaw, ingredientMappingStatus, isExpired, isWithdrawn. Nullable fields remain null. Search ignores Vietnamese accents for precomposed characters in database, matches name, current/old registration and original ingredient text; ranking prioritizes registration and name. It is not fuzzy matching or clinical identity verification.

`catalog:{version,status,demo,clinicalVerified,notice}`. Current database is DRAFT. Only local development with `SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG=1` and the exact completed draft may expose it. No publication or automatic mapping verification. `clinicalVerified` is conservatively false. `isActive` is an internal source flag, not proof of current market authorization. `isWithdrawn:null` means unknown. Documents may have null URL (no invented link); `clinicalInformation:[]` means no verified clinical information. A related-drugs result of `INSUFFICIENT_VERIFIED_DATA` is expected today; no substitutions. No analysis or dosage API in this package.

Frontend owner: implement adapter to this envelope in your own service directory; do not modify backend. Do not treat this contract as implemented on another branch until it is merged and smoke-tested.
