# Classbord · ClassNote 2.2.1 · CloudBase

ClassNote is a daily knowledge manager for teachers and classroom displays. The mobile-first interface and API run on Tencent CloudBase Run. Published entries, drafts, versions, sessions, scheduling, queue state, and logs live in CloudBase PostgreSQL. Media and private JSON backups use a private CloudBase Storage bucket.

The classroom display supports standard, immersive, desktop clock, classroom timer, information, and media modes, light/dark/system themes, remote typography and history-panel settings, content and page selection, and safe Markdown with locally bundled KaTeX math rendering. Desktop clock layouts combine real clock faces, widgets, private uploaded wallpapers, and optional restrained effects; they do not require WebGL. The display reads remote state every five seconds and reports terminal heartbeats; the workspace marks a classroom screen online only while its heartbeat is under 30 seconds old. Admin preview frames report separately and do not count as classroom screens.

The control workspace includes persistent course schedules, learning tasks, classroom announcements, and a timer center for countdowns, count-up timing, focus/rest cycles, and target-date countdowns. Remote timer state is anchored to server timestamps. Random selection, student lists, and random grouping are intentionally not part of ClassNote.

## ClassNote 65/35 UI System

The management workspace and classroom display share light and dark surfaces, tabular numerals, fine dividers, and consistent spacing. The existing five-item floating mobile dock keeps its structure and behavior. The desktop clock supports digital, dot-matrix, seven-segment, flip, outline, pixel, particle, and analog faces using browser-native rendering. The admin includes class management, terminal pairing, per-class wallpapers and backups, cross-class copy with independent media copies, a searchable help center, first-run onboarding, product/about information, and a version changelog. The onboarding only opens automatically for an empty, never-configured workspace; existing content and settings are left alone.

The help and about screens describe the access model: server-side administrator password verification creates a signed, HttpOnly session; all management API routes enforce it, while the classroom display remains public. CSRF checks protect authenticated write requests.

## Production URLs

- Classroom display: `https://classbordroom-355239-13-1532707730.sh.run.tcloudbase.com/display.html` (also `/`)
- Management workspace: `https://classbordroom-355239-13-1532707730.sh.run.tcloudbase.com/admin.html`
- The former GPT Site is `https://classnote-2-daily-knowledge.brownacorn65.chatgpt.site`. After cutover it is restricted to its owner and is no longer the public production site.

The CloudBase target is environment `widespread-whippet-d9cyr87cbb986` in `ap-shanghai`, service `classbordroom`, with private bucket `classnote-private`. PostgreSQL schema and bucket are ready.

## Run and deploy

Requires Node.js 20.19+ and the CloudBase CLI. The source is built as a native HTML/CSS/JavaScript bundle; CloudRun serves that bundle and the API on port 3000 (or the injected `PORT`).

```sh
npm install
npm run check
npm run cloudbase:build
npm run cloudbase:deploy
npm run cloudbase:status
```

`cloudbase:deploy` builds the current UI/API and deploys the root Dockerfile to the configured CloudRun service. It reads a private JSON file outside the source tree at `/workspace/data/classnote-cloudbase-runtime-secrets.json`; that file contains the server-side CloudBase service API key and a random session-signing secret. Set `CLOUDBASE_RUNTIME_SECRETS` to another private file path when needed. Never commit that file or put its values in browser code. The runtime calls the CloudBase PostgreSQL and Storage HTTP APIs with the service API key, so it does not depend on CloudRun injecting Tencent SecretId/SecretKey.

The GitHub-connected CloudRun service uses the repository root as its build context; the root `Dockerfile` builds the app bundle and starts the CloudRun adapter. Its environment settings are `CLOUDBASE_ENV_ID`, `CLOUDBASE_REGION`, `CLOUDBASE_STORAGE_BUCKET`, `CLOUDBASE_STORAGE_API_KEY`, `SESSION_SECRET`, and `ADMIN_PASSWORD_HASH`. The API key, session secret, and administrator password hash stay in CloudRun's secret settings, never in GitHub. Automatic deployment is enabled for commits to `main`.

Administrative API routes require a signed session created after password verification. Configure `ADMIN_PASSWORD_HASH` in the private runtime secret file as `pbkdf2-sha256$<iterations>$<base64url-salt>$<base64url-digest>` (150,000–600,000 PBKDF2-SHA256 iterations; 16-byte salt and 32-byte digest). The digest is derived from `password + NUL + SESSION_SECRET`. Deployments fail closed if this hash is absent or malformed; do not use a plaintext password environment variable.

Push changes to the connected GitHub `main` branch for automatic deployment. `npm run cloudbase:deploy` remains available for a manual release. The CloudRun environment ID, region, and service name are in `cloudbaserc.json`. The manual deployment script allows at most one replica and defaults to one minimum instance so scheduled publishing and backup checks can run without waiting for a user request. Set `CLOUDBASE_MIN_NUM=0` only if cold starts and delayed background checks are acceptable. The display remains public while management API routes require administrator authentication.

## Data migration

The source of truth before cutover was the live GPT Site D1 database (`DB`). A final bounded read of all eight application tables found zero rows in `knowledge_entries`, `knowledge_versions`, `knowledge_drafts`, `admin_sessions`, `system_logs`, `migration_history`, `display_queue`, and `scheduled_entries`. There were no content records or sessions to copy. CloudBase PostgreSQL now has the compatible schema and a migration-history record for the source snapshot hash.

The byte-for-byte D1 export and a migration report are kept outside this repository under `/workspace/data/migrations/` and `/workspace/data/reports/`. The migration report records the source project, table counts, target environment, and snapshot hash. No local SQLite database file was present in the workspace at cutover.

## Storage and backups

- The runtime is configured to store media uploads in the private CloudBase Storage bucket and serve them through `/api/media/`; supported formats remain PNG, JPEG, GIF, WebP (up to 10 MB) and MP4/WebM (up to 50 MB).
- Manual JSON snapshots will be stored privately in the same bucket. Restoring a snapshot first creates a `pre-restore` backup. The newest 20 snapshots are retained by default (`BACKUP_RETENTION`).
- CloudRun checks due scheduled publishing every minute while the service process is running and checks again at startup/first request. Scheduled backups are set for daily at 02:00 UTC, weekly on Monday at 02:00 UTC, and monthly on day 1 at 02:00 UTC. If `CLOUDBASE_MIN_NUM=0` is used and the service scales to zero, background work is not guaranteed to run at its target time; due work is picked up when the runtime next starts.
- The database migrations are in `cloudbase/migrations/`. PostgreSQL batches call a `SECURITY DEFINER` function that executes the app's statements in one transaction; its search path is pinned and execution is restricted to the CloudRun database role.
- `20261126170000_display_remote_control.sql` adds the display settings and terminal heartbeat tables without changing knowledge content or entry history. The matching local SQLite migration is `drizzle/0003_display_remote_control.sql`.
- `20261127002500_publish_idempotency.sql` adds an optional client request ID and a partial unique index to make publish retries safe. It does not rewrite existing entries; the matching local SQLite migration is `drizzle/0004_publish_idempotency.sql`.
- `20261127002600_display_terminal_reliability.sql` adds terminal heartbeat metadata and an acknowledged remote-command table. The changes are additive and do not rewrite knowledge records.
- `20261127002700_classroom_tools.sql` adds course schedules, learning tasks, and classroom announcements. Older backup snapshots without these collections remain restorable without deleting the newer tool data.
- `20261127002800_classroom_workspace.sql` adds persistent workspace preferences, temporary schedule changes, information layouts, server-evaluated display plans, scenarios, media playback queues, and whiteboard snapshots. It is additive; existing knowledge records and media remain intact.
- `20261127002900_display_config_history.sql` adds named display configuration presets and per-session undo/redo history. Applying a preset records a reversible configuration change; routine settings edits are coalesced to keep history compact.
- The private bucket is provisioned. The deployed app's public knowledge API returned HTTP 200, and its backup-list endpoint successfully read the private bucket.

## Security boundary

ClassNote uses one administrator password for the management workspace; it does not yet provide per-user accounts or role separation. The classroom display remains public. Management routes require a signed, HttpOnly session after password verification, and write requests also require a matching CSRF token. CloudBase Storage is private, and its service API key, session secret, and password hash are not shipped to the browser.

The former GPT Site source is retained for reference but its public access is restricted. It is not the deployment target for future changes.
