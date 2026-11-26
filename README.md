# Classbord · ClassNote 2.0 · CloudBase

ClassNote is a daily knowledge manager for teachers and classroom displays. The mobile-first interface and API run on Tencent CloudBase Run. Published entries, drafts, versions, sessions, scheduling, queue state, and logs live in CloudBase PostgreSQL. Media and private JSON backups use a private CloudBase Storage bucket.

The classroom display supports standard, immersive, and standby clock modes, light/dark/system themes, remote typography and history-panel settings, content and page selection, and safe Markdown with locally bundled KaTeX math rendering. It reads remote state every five seconds and reports terminal heartbeats; the workspace marks a classroom screen online only while its heartbeat is under 30 seconds old. Admin preview frames report separately and do not count as classroom screens.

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

The GitHub-connected CloudRun service uses the repository root as its build context; the root `Dockerfile` builds the app bundle and starts the CloudRun adapter. Its environment settings are `CLOUDBASE_ENV_ID`, `CLOUDBASE_REGION`, `CLOUDBASE_STORAGE_BUCKET`, `CLOUDBASE_STORAGE_API_KEY`, and `SESSION_SECRET`. The API key and session secret stay in CloudRun's secret settings, never in GitHub. Automatic deployment is enabled for commits to `main`.

Push changes to the connected GitHub `main` branch for automatic deployment. `npm run cloudbase:deploy` remains available for a manual release. The CloudRun environment ID, region, and service name are in `cloudbaserc.json`. The manual deployment script keeps the service at one maximum replica and scales to zero when idle; the service is publicly reachable so the display and workspace can open without a separate login.

## Data migration

The source of truth before cutover was the live GPT Site D1 database (`DB`). A final bounded read of all eight application tables found zero rows in `knowledge_entries`, `knowledge_versions`, `knowledge_drafts`, `admin_sessions`, `system_logs`, `migration_history`, `display_queue`, and `scheduled_entries`. There were no content records or sessions to copy. CloudBase PostgreSQL now has the compatible schema and a migration-history record for the source snapshot hash.

The byte-for-byte D1 export and a migration report are kept outside this repository under `/workspace/data/migrations/` and `/workspace/data/reports/`. The migration report records the source project, table counts, target environment, and snapshot hash. No local SQLite database file was present in the workspace at cutover.

## Storage and backups

- The runtime is configured to store media uploads in the private CloudBase Storage bucket and serve them through `/api/media/`; supported formats remain PNG, JPEG, GIF, WebP (up to 10 MB) and MP4/WebM (up to 50 MB).
- Manual JSON snapshots will be stored privately in the same bucket. Restoring a snapshot first creates a `pre-restore` backup. The newest 20 snapshots are retained by default (`BACKUP_RETENTION`).
- CloudRun checks due scheduled publishing every minute while running and checks again at startup/first request. Scheduled backups are set for daily at 02:00 UTC, weekly on Monday at 02:00 UTC, and monthly on day 1 at 02:00 UTC. With scale-to-zero, a missed task catches up at the first request after its due time.
- The database migrations are in `cloudbase/migrations/`. PostgreSQL batches call a `SECURITY DEFINER` function that executes the app's statements in one transaction; its search path is pinned and execution is restricted to the CloudRun database role.
- `20261126170000_display_remote_control.sql` adds the display settings and terminal heartbeat tables without changing knowledge content or entry history. The matching local SQLite migration is `drizzle/0003_display_remote_control.sql`.
- The private bucket is provisioned. The deployed app's public knowledge API returned HTTP 200, and its backup-list endpoint successfully read the private bucket.

## Security boundary

There is no per-user ClassNote login or password. Anyone who can reach the public management URL can manage content. Write requests still require a server-issued HttpOnly session and matching CSRF token, but that is request forgery protection, not user authorization. Keep the service on a trusted network or behind a controlled reverse proxy if the editor should be limited to teachers. CloudBase Storage is private, and its server API key and session secret are not shipped to the browser.

The former GPT Site source is retained for reference but its public access is restricted. It is not the deployment target for future changes.
