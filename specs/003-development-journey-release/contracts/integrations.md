# External Integration Contracts

The browser calls the authenticated DevTrail REST routes. GitHub tokens and upstream URLs stay on the server. Manual workspace flows remain usable independently of GitHub. [REST contract](rest-api.md) · [Research and source references](../research.md)

## GitHub

| Operation | Provider contract | Safety and failure behavior |
| --- | --- | --- |
| Associate or refresh metadata | `GET /repos/{owner}/{repo}`. Validate and retain immutable repository ID, normalized current coordinates, default branch, and visibility. | Unverified or changed identity stops the operation. Case changes or transfer preserve provenance only after GitHub resolves the same ID. Keep original display coordinates on saved evidence. |
| Discover or verify branches | `GET /repos/{owner}/{repo}/branches` or exact branch lookup. Use Metadata/Contents read access. | Encode path components and validate branch names. Page 30 items at a time, up to three pages per discovery window. Distinguish missing/deleted, inaccessible, empty, throttled, and partial. |
| Find commits | List commits with `sha=<captured branch head SHA>`. Use compact commit summary metadata for discovery and saved context. | Cap selected commits at 20. Apply identity, pinned scope, pagination and rate-limit checks. The signed discovery token carries bounded commit summaries for subsequent local generation. |
| Create branch | With the restricted write PAT, POST `/repos/{owner}/{repo}/git/refs` with `{ref:"refs/heads/<name>",sha:<verified starting head>}`. | Verify exact repository identity, validate Git ref format, resolve default starting branch if omitted, and verify the new name does not already exist. Never update, delete, or force a ref. Use the operation receipt and read the exact ref after an uncertain response. |

Use fixed origin `https://api.github.com`, version `2026-03-10`, explicit accept/header values, and the existing connection timeout and pagination patterns. Restrict redirects for reads to at most one validated HTTPS hop on the fixed origin and allowed GitHub repository resource paths, including numeric-ID routes. Check repository identity after a move. Validate page links with the same host/path/query controls. Deny credentialed writes on redirect. Send an Authorization header only to the fixed host, with the appropriate credential for the operation. Never trust provider-supplied or user-entered outbound URLs. For genuinely public reads, anonymous access is a supported configuration, not a throttle fallback. Enforce a five-second read timeout per provider call and a 12-second aggregate GitHub read budget per operation, also bounded by the enclosing deadline. Cap branch creation POST at eight seconds, followed by one bounded ref lookup when applicable.

Treat provider `403` accompanied by rate-limit headers and `429` as throttles. Respect `Retry-After`, primary reset, or a conservative 60-second secondary cooldown when no reset is supplied. Avoid overlapping provider requests for the same discovery operation. Hold no database transaction during the external call. GitHub read failures affect integration UI and API only. Previously saved session evidence and unsent edits remain available.

Branch receipt states progress from reserved to confirmed, known failure, or uncertain. Before dispatch, atomically claim the receipt and verify the binding ID and revision. A matching-key replay does not create again. If the upstream response was lost or ambiguous, reconcile through the exact fully qualified ref and stored starting SHA, returning confirmed creation only if a prior creation was recorded. A matching ref without a confirmed response is reported as observed, a different SHA is a conflict, and an absent or inaccessible ref remains uncertain. No blind retry of POST. Disable automatic mutation retry in the browser and use the same key when checking the result. The provider may still have created the branch even if the browser stopped waiting.

## Phase 05 Mock AI

The [Mock AI contract](mock-ai.md) defines the backend-only simulation and its read of locally held GitHub evidence. Existing GitHub discovery, sync, save and branch operations retain their external contract.

The OpenAI and Ollama integration designs preceded the revised Phase 05 scope. Their applied migrations, historical consent, provenance and saved Evolution results remain part of the [data compatibility design](../data-model.md#phase-05--mock-ai-data-and-compatibility).
