# Internal API v1

Internal calls use Docker DNS, `X-Internal-Service-Token`, `X-Request-ID`, JSON and bounded timeouts. They are not published by the gateway.

- `GET /api/auth/internal/users/:id`: identity projection for user-service.
- `PATCH /api/auth/internal/users/:id`: identity fields controlled by admin workflows.
- `GET /api/resumes/internal/:id`: private resume metadata.
- `GET /api/resumes/internal/:id/content`: base64 content for authorized matching-service processing.

The matching-service must additionally validate that the resume owner from resume-service equals the JWT subject. No service is allowed to query another service database.

## CV Studio (phase 06)

Internal routes of resume-service, called only by interview-service (`X-Internal-Service-Token`, 5 s timeout). The gateway answers 404 for `/api/resumes/internal/*`.
Errors are `{success:false, error, code}`. Calls forward `X-Request-ID`. Database failures answer 500 `internal_error` (or 503 `service_unavailable`); the logs get only the SQLSTATE and constraint name, never CV text.

- `GET /api/resumes/internal/studio/consents/:userId`: `200 {data:{cv_studio:{granted,notice_version,granted_at}, interview_handoff:{...}}}`. `granted=false` when none, revoked, outdated version, or (cv_studio) the flag is off. `interview_handoff.granted` is true only while `cv_studio` is granted too (version raised or flag off: both false). An unanswered or failed call means "unknown": interview-service refuses with 503 `consent_unavailable` and makes no AI call.
- `GET /api/resumes/internal/studio/documents/:id?user_id=`: `200 {data:{id,revision,title,content,extraction_info,source_resume_id}}`; 404 not found / not owner / deleted; 403 `consent_required`.
- `GET /api/resumes/internal/studio/reviews?user_id=&document_id=&document_revision=&jd_hash=&review_version=&ui_language=`: `200 {data:{review_id,document_revision,degraded,result}}` or 404 `review_not_found` (exact cache key; reading needs no consent).
- `GET /api/resumes/internal/studio/reviews/latest?user_id=&document_id=&(job_id=|jd_hash=)&ui_language=`: newest review of the document for one JD (`job_id`: any `jd_hash` of that job; else exact `jd_hash`; exactly one of the two, else 400). `200 {data:{review_id,document_revision,current_revision,jd_hash,job_id,review_version,ui_language,degraded,created_at,result}}`; 404 `document_not_found` (also not owner / deleted) or `review_not_found`. Reading needs no consent or flag.
- `PUT /api/resumes/internal/studio/reviews` `{user_id,document_id,document_revision,jd_hash:"",job_id:null,review_version,ui_language,degraded,result}`: `200 {data:{review_id, replaced:true}}` when the row was written; 403 `consent_required`; 409 `document_revision_conflict`; 404 `document_not_found`; 404 `cv_studio_disabled` when the flag is off (only possible if it is turned off between the document load and the save: the load already answers 403); 400 `invalid_document` for text Postgres cannot store (NUL, lone surrogates). A `job_id` needs a non-empty `jd_hash` (400). `jd_hash` = sha256 of `JSON.stringify([source, extractorVersion, jd])` with `source` = `job:<uuid>` or `pasted`, so two jobs, or a job and pasted text, never share a review. A non-degraded review may replace a degraded one for the same key, never the reverse: then nothing is written and the answer is `200 {data:{review_id, replaced:false, degraded, result}}` with the stored row, which the caller must show instead of its own result.

Browser-facing routes of interview-service under `/api/interviews/cv-studio` (JWT, `jobseeker|admin`). Flag `CV_STUDIO_ENABLED=false` answers every route 404 `cv_studio_disabled`.
Every AI call is: flag, consent, quota, AI, consent again. Quota (`CV_STUDIO_DAILY_LIMIT`, default 30/day) is spent per attempt, atomically; it is given back only when no AI work was done: ai-service answers 503 `error: "resume_busy"` or 404 (feature disabled), or the request never reached it (connection refused / DNS failure); never after a timeout, abort, other 5xx, a connection lost after sending, or a 200. Exhausted: 429 `cv_studio_quota_exceeded`.

| Route | Behaviour |
|---|---|
| `GET /quota` | `{limit, used, remaining}`, no AI call |
| `POST /parse` (multipart `file`) | request streamed to ai-service `/api/resume/parse`; answer held (<= 512 KiB, else 502 `upstream_response_too_large`), upstream cancelled when the browser leaves; consent re-checked before `{success:true,data}` is returned |
| `POST /jd` `{job_id}` or `{jd_text}` | JD flag, consent, extractor version, then a job (extracted once per content hash + extractor version through a lease in `job_skill_extractions`, ready result free) or pasted text (quota per call, nothing stored): `{jd_structured, job_id, jd_hash, degraded}`. Attempts that ai-service never worked on (`resume_busy`, 404, request not sent) are refunded and do not count towards the 3 per content; a failed row is re-queued by an event that carries a new extractor version. Codes: 400 `invalid_request`, 404 `cv_studio_jd_disabled` / `job_not_available`, 409 `jd_processing` (`details.retry_after_ms`), 422 `job_description_too_long|too_short`, 429, 503 `job_unavailable` / `contract_version_mismatch` |
| `POST /documents/:id/review` `{revision, ui_language, job_id?, jd_structured?}` | document loaded from resume-service (stale `revision`: 409 `document_revision_conflict` with `details.current_revision`); a saved non-degraded review for the same key is returned without spending quota; otherwise AI review with a body built server side, `review_version` must equal the capabilities one (else 503 `contract_version_mismatch`), saved via PUT, then `{review_id, document_revision, review, jd_hash, job_id}`. With `job_id` the job is fetched on every call (also when a stored review answers) and its ready result is used (never extracted here: 409 `jd_not_ready`, call `POST /jd` first; 404 `job_not_available`; 422 length codes; 503 `job_unavailable`); a pasted `jd_structured` is used only for the sender's own review and is validated before any quota is spent: only the contract's keys and types and its length limits, no unknown key at any level, not empty (a title, a skill or a responsibility is needed), else 400 `invalid_jd`; both together 400 `invalid_request`; JD flag off: any JD input (`job_id` or `jd_structured`, valid or not) is 404 `cv_studio_jd_disabled`, the same on rewrite and latest. The cache key carries `jd_hash`. PUT 403/409 are relayed without the review; other save errors return `review_id:null` only if consent and revision still check out (else 403/409/503) |
| `GET /documents/:id/reviews/latest?job_id=\|jd_hash=&ui_language=` | newest stored review for one JD, exactly one of `job_id` / 64-hex `jd_hash` (400 otherwise); no consent, quota or LLM (ai-service only sees `GET capabilities`); owner check by resume-service (404 `document_not_found` / `review_not_found`, 503 `review_unavailable`). Answer is the stored review plus `document_stale` and `jd_status`: `current` / `stale` / `unknown` (job re-fetched; job-service error, unusable, not ready or no extractor version = `unknown`), `null` without JD |
| `POST /documents/:id/rewrite` `{revision, target, ui_language, job_id?, jd_structured?}` | upstream body `{resume, target, jd_structured (the same JD selection as review, else null), ui_language}`; nothing is stored; consent re-checked before returning |

`GET /api/interviews/ai/resume/capabilities` is the only CV Studio route of the generic AI allowlist. Parse, review, rewrite, generate and `jd/skills` are never reachable through it.

### Job events and the JD worker (phase 08)

interview-service has ONE event consumer, group `interview-service.v1` (all replicas share it), handlers `job.created|updated|deleted` write `job_skill_extractions` only (no network). A handler that throws leaves its message in the pending list for manual clean-up, the same limitation as `user.deleted` below. The worker (`CV_STUDIO_JD_WORKER_ENABLED`) extracts at most `CV_STUDIO_JD_WORKER_DAILY_LIMIT` (250) jobs per day, newest first. The first consumer start enqueues every job that ever had an event: count `SELECT count(*) FROM job_skill_extractions WHERE status='pending'` and get approval before enabling it. A crash between the AI call and saving costs one repeated call (counted in `job_skill_worker_days.reclaims`).

### Interview handoff (phase 09)

Start an interview from a saved CV review. Flags: `INTERVIEW_HANDOFF_ENABLED` (interview-service, default false, also needs `CV_STUDIO_ENABLED=true`); `INTERVIEW_HANDOFF_NOTICE_VERSION` (resume-service; empty = purpose unavailable, 404 `consent_purpose_unavailable`, the frontend hides the box). **Rollout order:** enable the backend only after ai-service capabilities report `features.interview_handoff=true`; then notice version + `INTERVIEW_HANDOFF_ENABLED`, then the frontend flag. **Rollback order:** 1) `INTERVIEW_HANDOFF_ENABLED=false` in interview-service (new starts go plain), 2) the same flag in ai-service, 3) hide the frontend button; keep the DB columns (a code revert of interview-service first needs `DELETE FROM interview_sessions WHERE refunded_at IS NOT NULL`). One flag alone is safe: BE on + AI off starts plain. **ai-service must run as ONE instance** (its session lock is per process; the retry path can send two starts for one id). interview-service replicas are fine.

`POST /api/interviews/ai/start` `{session_id, track, level, job_id?, job_title?, handoff_review_id?}`. In every flag state `handoff`, `interview_handoff` and `handoff_review_id` are stripped from the body; the `handoff` sent to ai-service is built only from the stored review (`skills_strong|weak|missing`). Flag off: `handoff_review_id` is ignored (old flow). Flag on: a non-uuid `handoff_review_id` is 400 `invalid_request`. Order: quota claim (the row stores the review id first), then the checks, then the kind lock, then the AI call. Failures make no AI call and give the quota back:

| Status / code | Meaning |
|---|---|
| 404 `handoff_review_not_found` | not found, other user, document deleted |
| 403 `handoff_consent_required` | `details.missing` lists `cv_studio` / `interview_handoff`; `details.reason:"revoked"` after a revocation |
| 409 `review_stale` | `details.reason`: `document_changed`, `review_version` (also the `\|handoff=on` suffix), `no_handoff`, `jd_changed` |
| 409 `handoff_job_mismatch` | job review needs the same `job_id`; pasted-JD review needs no `job_id`; no-JD review any |
| 500 | a database error while locking the kind: the slot is refunded, no AI call |
| 409 `handoff_retry_mismatch` | the same `session_id` was started with another review or kind |
| 503 `handoff_check_unavailable` | a focus session whose check cannot be made (never downgraded) |
| 422 `invalid_handoff` | relayed from ai-service as is; the start is refunded when this request charged the slot (status `new`) |

If the check cannot be made on the first try (resume-service / job-service / ai-service down, JD unknown, AI feature off) the interview starts WITHOUT the review (kind `none`, link removed) and the response carries `X-Handoff-Status: unavailable` plus `Access-Control-Expose-Headers: X-Handoff-Status` (a cross-origin frontend cannot read it otherwise). Kinds: `none` or `focus`; NULL = legacy / not checked yet. Retry (same id, < 5 min, not finalized): same review + same kind continues without a charge; `none` never becomes `focus` and `focus` never `none` (409). A refund deletes the row while the kind is unlocked, else marks `refunded_at` (kind stays locked; quota, `ownsSession` and history ignore it; a retry of that id is charged again). After any handoff 4xx the frontend must use a **new `session_id`**. Logs carry codes only, never skills or review text.

resume-service: `GET /api/resumes/internal/studio/reviews/:id/handoff?user_id=` (internal token, no flag, no consent): `200 {data:{review_id,document_id,document_revision,current_revision,jd_hash,job_id,review_version,degraded,interview_handoff}}`, only the `interview_handoff` subtree of the result leaves resume-service; 400 bad uuid, 404 `review_not_found`.

Event `cv_studio.consent_revoked` (producer resume-service outbox, on a revoke of `cv_studio` or `interview_handoff` and on `user.deleted`): payload `{userId, purposes:[...], revokedAt}`, no content. interview-service handles it in its single consumer (group `interview-service.v1`) in every flag state: sessions of the user started before `revokedAt` get `handoff_revoked_at` and lose the review / document ids; running interviews continue, a retry is 403. Idempotent, DB only, never throws (a failed event is not redelivered: the reconciler covers it).

Reconciler (interview-service, every `INTERVIEW_HANDOFF_RECONCILE_MS` = 10 min, `0` = off, batch `INTERVIEW_HANDOFF_RECONCILE_BATCH` = 50, all replicas, `FOR UPDATE SKIP LOCKED`): for live links older than 2 min it asks resume-service for both consents; not granted, or a stored `granted_at` that differs (re-grant, notice-version bump: old links are cleared) revokes the link; a session that never got its kind and is older than the 5-minute retry window loses its link; resume-service down = skipped, retried at the next interval. It never throws and logs counts only. Order: least recently checked first (never-checked first), so every live link is reached over time; a link is live only while its session is not finalized, not refunded and younger than 24 h: older or finalized sessions lose their review / document ids on every pass (`closeEnded`; a focus row is stamped like a revocation, so a reclaim of its id is 403), so the set does not grow forever. **Throughput:** `BATCH x (86400000 / MS)` checks per day (50 x 144 = 7200 at the defaults); a link is re-checked after about `ceil(live / BATCH) x MS`. Settings are whole numbers (MS: `0` or 1000..86400000, BATCH: 1..1000); anything else falls back to the default with one warning log.

**Known limits.** (1) A revocation that commits while a start waits on the consent lock is not caught by the event (its `revokedAt` is the revoke transaction start); the reconciler removes the link within one cycle, and a retry is already 403 because consents are re-read. (2) The frontend always starts with a NEW `session_id` (every Continue): a retry after 503 `handoff_check_unavailable` therefore starts a fresh session and may run WITHOUT the review (`X-Handoff-Status: unavailable`). (3) Flag off (or CV Studio off): a body with `handoff_review_id` still runs the old flow with the key stripped, and the response carries `X-Handoff-Status: unavailable` (plus the CORS expose header) so the frontend can tell the user; requests without it get no new header.

Consent notice facts (the frontend writes the words, the version changes with any text change): only skill codes with strong / weak / missing status and the review / document ids are used, no CV text, at most 5 topics; sent to ai-service, the interview is not traced and its logs hold codes only; the review / document ids are kept with the session only while that interview runs (removed when it is finalized, after 24 h, or on revocation, whichever comes first); the consent version and time stay on the session record; LLM / embedding / speech providers keep prompts under their own retention and database backups keep copies for up to 7 days (revoking does not recall them); revoking removes the links, a started interview continues; revoking CV Studio consent also revokes this one.

### Failed `user.deleted` events (manual clean-up)

resume-service consumes `user.deleted` (group `resume-service.v1`) and removes the user's CV Studio data in one transaction, taking locks in the same order as every writer (consent, source CV, document) and retrying 40P01 / 40001 up to 4 times inside a savepoint. The shared consumer reads each message once (`>`): a failed event is **not** redelivered and does **not** reach `jobportal.events.v1.dead-letter`. It stays in the group's pending list (PEL) and its failure count in the hash `resume-service.v1:failures` is 1. So the clean-up must be finished by hand. Find the event (Redis, same `REDIS_URL` as the service):

```
redis-cli XPENDING jobportal.events.v1 resume-service.v1 - + 100          # pending entries: entry id, consumer, idle ms, deliveries
redis-cli HGETALL resume-service.v1:failures                              # event id -> failure count (event id = the `id` field of the entry)
redis-cli XRANGE jobportal.events.v1 <entry id> <entry id>                # fields: id, type, payload ({"userId": ...}); keep type = user.deleted
```

The handler is idempotent. Fix the cause first, then run this against `resume_db` (replace `:uid` with the `userId` of the payload; all steps are safe to repeat):

```sql
BEGIN;
DELETE FROM cv_studio_consents WHERE user_id = :uid;                         -- 1. consents (also stops new writes)
SELECT id FROM resumes WHERE user_id = :uid ORDER BY id FOR UPDATE;           -- 2. source CVs (same lock order as the writers)
UPDATE resume_documents SET content = NULL, title = '', deleted_at = now(), updated_at = now()
 WHERE user_id = :uid AND deleted_at IS NULL;                                -- 3. wipe live documents
DELETE FROM resume_document_reviews
 WHERE document_id IN (SELECT id FROM resume_documents WHERE user_id = :uid); -- 4. reviews
DELETE FROM resume_documents WHERE user_id = :uid;                           -- 5. tombstones
COMMIT;
-- verify: all three return 0
SELECT count(*) FROM cv_studio_consents WHERE user_id = :uid;
SELECT count(*) FROM resume_documents WHERE user_id = :uid;
SELECT count(*) FROM resume_document_reviews r JOIN resume_documents d ON d.id = r.document_id WHERE d.user_id = :uid;
```

Then mark the event as done: `INSERT INTO processed_events(event_id, event_type) VALUES ('<event id>', 'user.deleted') ON CONFLICT DO NOTHING;`, and remove it from the pending list and the failure hash: `redis-cli XACK jobportal.events.v1 resume-service.v1 <entry id>` and `redis-cli HDEL resume-service.v1:failures <event id>`. (Do not `XDEL` the entry from the main stream: other consumer groups still read it.) Interview-service keeps no CV text (only a per-day counter in `cv_studio_usage`).

First start of the consumer: the shared `createEventConsumer` creates every group at stream id `0`, like all other consumers, so `resume-service.v1` reads the whole retained stream once. This is deliberate and harmless here: no CV Studio data exists before this release, the handler is idempotent, and every event type is recorded in `processed_events` (one small row per event, which also covers resume-service's own `resume.*` events). Prune that table with the other services' ones if it ever matters.
